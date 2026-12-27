// Race rules: a 1:1 port of the Roblox GameServer simulation, running locally in the browser.
import { CFG } from './config.js';
import { TRACK as T, wrapS, mulberry32 } from './track.js';

const L = T.length;
const LAPS = CFG.laps;
const MAX = CFG.maxRacers;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function crossed(prevS, newS, marker) {
  if (prevS <= newS) return marker > prevS && marker <= newS;
  return marker > prevS || marker <= newS;
}

function gridFor(id) {
  const gp = CFG.gridSlot[id - 1] || id;
  const row = Math.floor((gp - 1) / 2);
  const col = (gp - 1) % 2;
  return { d: -10 - row * 7.6, lane: col === 0 ? -3.2 : 3.2, gridPos: gp };
}

function freshRacer(id, rng, human) {
  const g = gridFor(id);
  return {
    id,
    isHuman: human,
    name: human ? 'YOU' : CFG.rosterNames[id - 1],
    color: CFG.colors[id - 1],
    d: g.d,
    lane: g.lane,
    gridPos: g.gridPos,
    pos: g.gridPos,
    speed: 0,
    finished: false,
    finishTime: 0,
    finishOrder: 0,
    dnf: false,
    lapStart: 0,
    startTime: 0,
    bestLap: null,
    laps: [],
    boostMeter: 0,
    boostTimer: 0,
    slowTimer: 0,
    ebrakeCharge: 0,
    ebrakeActive: false,
    ebrakeDir: 0,
    score: 0,
    padCooldown: 0,
    mudCooldown: 0,
    boostHeld: false,
    aiTarget: g.lane,
    aiBoostCooldown: 4 + rng() * 5,
    aiPhase: rng() * 6.283,
    aiBias: (rng() * 2 - 1) * 3.2,
    // Visual / HUD helpers (kept in sync by the step function).
    steerShown: 0,
    lastBoostSource: null,
  };
}

export class Race {
  constructor(seed = 1) {
    this.seed = seed >>> 0 || 1;
    this.rng = mulberry32(this.seed);
    this.input = { throttle: 0, steer: 0, ebrake: false, boost: false };
    this.events = [];
    this.racers = [];
    this.idols = [];
    this.state = 'idle';
    this.stateT = 0;
    this.raceElapsed = 0;
    this.finishCounter = 0;
    this.reset();
  }

  // Put everyone back on the grid. Stays idle until startCountdown() is called.
  reset() {
    this.finishCounter = 0;
    this.raceElapsed = 0;
    this.state = 'idle';
    this.stateT = 0;
    this.input.throttle = 0;
    this.input.steer = 0;
    this.input.ebrake = false;
    this.input.boost = false;
    this.racers = [];
    for (let id = 1; id <= MAX; id++) this.racers.push(freshRacer(id, this.rng, id === 1));
    this.idols = T.idols.map(() => ({ active: true, respawnAt: 0 }));
    this.events.length = 0;
    this._rank();
  }

  startCountdown() {
    this.reset();
    this.state = 'countdown';
    this.stateT = CFG.countdownDuration;
    this.events.push({ type: 'countdown' });
  }

  human() {
    return this.racers[0];
  }

  lapOf(r) {
    return clamp(Math.floor(Math.max(0, r.d) / L) + 1, 1, LAPS);
  }

  // Countdown display: 3, 2, 1 (1.2 s each) and how many start lamps are lit.
  countdownView() {
    const elapsed = CFG.countdownDuration - this.stateT;
    const stage = clamp(Math.floor(elapsed / 1.2), 0, 2);
    return { num: 3 - stage, lamps: stage + 1 };
  }

  step(dtRaw) {
    let remaining = Math.min(dtRaw, 0.1);
    while (remaining > 1e-5) {
      const dt = Math.min(remaining, 1 / 60);
      remaining -= dt;
      this._stepOnce(dt);
    }
  }

  _stepOnce(dt) {
    if (this.state === 'countdown') {
      this.stateT -= dt;
      if (this.stateT <= 0) {
        this.stateT = 0;
        this.state = 'racing';
        this.raceElapsed = 0;
        for (const r of this.racers) { r.lapStart = 0; r.startTime = 0; }
        this.events.push({ type: 'go' });
      }
      return;
    }
    if (this.state === 'racing') {
      this.raceElapsed += dt;
      this._stepRacing(dt);
      const human = this.racers[0];
      if (human.finished || this.raceElapsed >= CFG.raceLimit) {
        if (!human.finished) {
          human.finished = true;
          human.dnf = true;
          human.finishTime = this.raceElapsed;
          human.finishOrder = ++this.finishCounter;
        }
        this._rank();
        this.state = 'finished';
        this.stateT = CFG.resultsDuration;
        this.events.push({ type: 'raceover', place: human.pos, dnf: human.dnf });
      }
      return;
    }
    if (this.state === 'finished') {
      this.stateT -= dt;
      this._coast(dt);
      if (this.stateT <= 0) {
        this.stateT = 0;
        this.events.push({ type: 'autorestart' });
      }
    }
  }

  _aiDesiredLane(r, s) {
    let desired = r.aiBias + Math.sin(s * 0.011 + r.aiPhase) * 2.8;
    for (const [ms, ml, mw] of T.muds) {
      const ds = wrapS(ms - s);
      if (ds > 1 && ds < 46 && Math.abs(desired - ml) < mw + 2.6) {
        desired = ml >= 0 ? ml - mw - 3.6 : ml + mw + 3.6;
      }
    }
    if (r.boostTimer <= 0.1) {
      for (let pi = 0; pi < T.pads.length; pi++) {
        const [ps, pl] = T.pads[pi];
        const ds = wrapS(ps - s);
        if (ds > 1 && ds < 46 && (r.id + (pi + 1)) % 2 === 0) {
          if (Math.abs(desired - pl) < 5.4) desired = pl;
          break;
        }
      }
    }
    return clamp(desired, -CFG.driveHalf + 0.4, CFG.driveHalf - 0.4);
  }

  _stepRacing(dt) {
    const now = this.raceElapsed;
    const human = this.racers[0];
    const referenceHumanD = !human.finished ? human.d : null;

    for (const r of this.racers) {
      const controllable = !r.finished;
      if (!controllable) {
        // Coast through the finish line so the camera and pack keep rolling.
        r.boostTimer = Math.max(0, r.boostTimer - dt);
        r.slowTimer = 0;
        r.ebrakeActive = false;
        r.ebrakeCharge = 0;
        r.speed = r.speed + (36 - r.speed) * Math.min(1, dt * 1.6);
        r.lane = r.lane + (0 - r.lane) * Math.min(1, dt * 0.55);
        r.d = r.d + r.speed * dt;
        continue;
      }

      let throttle = 1, steer = 0, ebrakeHeld = false, boostHeld = false;
      if (r.isHuman) {
        throttle = clamp(+this.input.throttle || 0, -1, 1);
        steer = clamp(+this.input.steer || 0, -1, 1);
        ebrakeHeld = this.input.ebrake === true;
        boostHeld = this.input.boost === true;
      }
      r.steerShown = steer;

      r.boostTimer = Math.max(0, r.boostTimer - dt);
      r.slowTimer = Math.max(0, r.slowTimer - dt);
      r.padCooldown = Math.max(0, r.padCooldown - dt);
      r.mudCooldown = Math.max(0, r.mudCooldown - dt);

      // Nitro: tap with at least 35 banked.
      if (r.isHuman) {
        if (boostHeld && !r.boostHeld && r.boostMeter >= CFG.boostCost && r.boostTimer <= 0.25 && r.speed > 18) {
          r.boostMeter -= CFG.boostCost;
          r.boostTimer = Math.max(r.boostTimer, CFG.boostDuration);
          r.lastBoostSource = 'nitro';
          this.events.push({ type: 'boost', racerId: r.id, source: 'nitro' });
        }
        r.boostHeld = boostHeld;
      }

      // Emergency brake: locks the rear wheels at speed. The kart scrubs speed quickly but bites
      // harder into the steering; hold a slide for 0.35 s and the release fires a slingshot launch.
      const ebrakeOn = ebrakeHeld && r.speed > CFG.ebrakeMinSpeed && r.speed > 0.5;
      if (ebrakeOn) {
        if (!r.ebrakeActive) r.ebrakeDir = steer < -0.2 ? -1 : 1;
        if (Math.abs(steer) > 0.2) r.ebrakeDir = steer >= 0 ? 1 : -1;
        r.ebrakeActive = true;
        r.ebrakeCharge = Math.min(CFG.ebrakeMaxCharge, r.ebrakeCharge + dt);
        r.boostMeter = Math.min(100, r.boostMeter + CFG.ebrakeMeterRate * dt);
      } else if (r.ebrakeActive) {
        if (r.ebrakeCharge >= CFG.ebrakeThreshold && r.speed >= CFG.ebrakeLaunchMinSpeed) {
          r.boostTimer = Math.max(r.boostTimer, CFG.ebrakeBoostDuration);
          if (r.isHuman) {
            r.lastBoostSource = 'ebrake';
            this.events.push({ type: 'boost', racerId: r.id, source: 'ebrake' });
          }
        }
        r.ebrakeActive = false;
        r.ebrakeCharge = 0;
      }

      // Target speed.
      let maxSpeed = CFG.playerMaxSpeed;
      if (!r.isHuman) {
        const skill = CFG.aiSkills[r.id - 1] || 88;
        let band = 0;
        if (referenceHumanD !== null) band = clamp((referenceHumanD - r.d) / 150, -1, 1);
        maxSpeed = skill * (1 + band * 0.035);
        r.aiBoostCooldown -= dt;
        if (r.aiBoostCooldown <= 0 && r.speed > 48 && r.boostTimer <= 0.1) {
          r.boostTimer = 1.35;
          r.aiBoostCooldown = 4.4 + this.rng() * 3.8;
          this.events.push({ type: 'boost', racerId: r.id, source: 'ai' });
        }
      }
      if (r.boostTimer > 0) maxSpeed *= CFG.boostMultiplier;
      else if (r.ebrakeActive) maxSpeed *= CFG.ebrakeMaxSpeedScale;
      if (r.slowTimer > 0) maxSpeed *= 0.58;

      if (throttle > 0.05) {
        if (r.speed < maxSpeed) r.speed = Math.min(maxSpeed, r.speed + CFG.accel * throttle * dt);
        else r.speed = Math.max(maxSpeed, r.speed + (maxSpeed - r.speed) * Math.min(1, dt * 2.4));
      } else if (throttle < -0.05) {
        r.speed = Math.max(0, r.speed + throttle * CFG.brake * dt);
      } else {
        r.speed = Math.max(0, r.speed - CFG.coastDecel * dt);
      }
      // Locked rear wheels scrub speed on top of whatever the pedals are doing.
      if (r.ebrakeActive) r.speed = Math.max(0, r.speed - CFG.ebrakeDecel * dt);

      // Lateral steering.
      if (r.isHuman) {
        let grip = 0.58 + 0.42 * clamp(r.speed / CFG.playerMaxSpeed, 0, 1);
        if (r.ebrakeActive) grip *= CFG.ebrakeSteer;
        r.lane = clamp(r.lane + steer * CFG.laneSpeed * grip * dt, -CFG.driveHalf, CFG.driveHalf);
      } else {
        const s = wrapS(r.d);
        r.aiTarget = this._aiDesiredLane(r, s);
        const aiSteer = clamp((r.aiTarget - r.lane) / 2.2, -1, 1);
        r.lane = clamp(r.lane + aiSteer * CFG.laneSpeed * 1.04 * dt, -CFG.driveHalf, CFG.driveHalf);
      }

      // Advance along the closed spline.
      const oldD = r.d;
      const newD = oldD + r.speed * dt;
      const prevS = wrapS(oldD);
      const newS = wrapS(newD);
      r.d = newD;

      // Boost pads.
      if (r.padCooldown <= 0) {
        for (const [ps, pl, pw] of T.pads) {
          if (crossed(prevS, newS, ps) && Math.abs(r.lane - pl) <= pw) {
            r.boostTimer = Math.max(r.boostTimer, CFG.padBoostDuration);
            r.padCooldown = 1.2;
            if (r.isHuman) r.lastBoostSource = 'pad';
            this.events.push({ type: 'boost', racerId: r.id, source: 'pad' });
            break;
          }
        }
      }

      // Mud slicks.
      if (r.mudCooldown <= 0) {
        for (const [ms, ml, mw] of T.muds) {
          if (crossed(prevS, newS, ms) && Math.abs(r.lane - ml) <= mw) {
            r.slowTimer = Math.max(r.slowTimer, 0.95);
            r.mudCooldown = 1.0;
            this.events.push({ type: 'mud', racerId: r.id });
            break;
          }
        }
      }

      // Golden idols.
      for (let i = 0; i < T.idols.length; i++) {
        const idol = this.idols[i];
        if (idol.active && crossed(prevS, newS, T.idols[i][0]) && Math.abs(r.lane - T.idols[i][1]) <= 2.6) {
          idol.active = false;
          idol.respawnAt = now + CFG.idolRespawn;
          r.boostMeter = Math.min(100, r.boostMeter + CFG.idolBoost);
          r.score += 1;
          this.events.push({ type: 'idol', idx: i, racerId: r.id, active: false });
        }
      }

      // Lap counting: before the grid launch floor(d/L) is -1; crossing 0 starts lap 1.
      const oldIndex = Math.floor(oldD / L);
      const newIndex = Math.floor(newD / L);
      if (newIndex > oldIndex && newIndex >= 1) {
        const lapTime = now - r.lapStart;
        if (lapTime > 0.5 && (r.bestLap === null || lapTime < r.bestLap)) r.bestLap = lapTime;
        r.laps.push(lapTime);
        r.lapStart = now;
        if (r.isHuman) this.events.push({ type: 'lap', lap: newIndex, lapTime });
        if (newIndex >= LAPS) {
          r.finished = true;
          r.finishTime = Math.max(0, now - r.startTime);
          r.finishOrder = ++this.finishCounter;
          r.ebrakeActive = false;
          r.ebrakeCharge = 0;
          this.events.push({ type: 'finish', racerId: r.id, place: r.finishOrder });
        }
      }
    }

    // Gentle kart-to-kart separation so racers never sit inside each other.
    for (let i = 0; i < MAX - 1; i++) {
      for (let j = i + 1; j < MAX; j++) {
        const a = this.racers[i], b = this.racers[j];
        if (a.finished || b.finished) continue;
        if (Math.abs(a.d - b.d) < 5.2) {
          const diff = b.lane - a.lane;
          if (Math.abs(diff) < 4.1) {
            const push = (4.1 - Math.abs(diff)) * 0.5;
            const dir = diff >= 0 ? 1 : -1;
            a.lane = clamp(a.lane - dir * push, -CFG.driveHalf, CFG.driveHalf);
            b.lane = clamp(b.lane + dir * push, -CFG.driveHalf, CFG.driveHalf);
          }
        }
      }
    }

    // Respawn collected idols while the race is live.
    for (let i = 0; i < this.idols.length; i++) {
      const idol = this.idols[i];
      if (!idol.active && idol.respawnAt > 0 && now >= idol.respawnAt) {
        idol.active = true;
        idol.respawnAt = 0;
        this.events.push({ type: 'idol', idx: i, racerId: 0, active: true });
      }
    }

    this._rank();
  }

  _coast(dt) {
    for (const r of this.racers) {
      r.boostTimer = Math.max(0, r.boostTimer - dt);
      r.slowTimer = 0;
      r.ebrakeActive = false;
      r.ebrakeCharge = 0;
      r.speed = r.speed + (28 - r.speed) * Math.min(1, dt * 1.4);
      r.d = r.d + r.speed * dt;
      r.lane = r.lane + (0 - r.lane) * Math.min(1, dt * 0.5);
      r.padCooldown = 0;
    }
  }

  _rank() {
    const order = this.racers.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishOrder - b.finishOrder;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.d - a.d;
    });
    for (let i = 0; i < order.length; i++) order[i].pos = i + 1;
    this.order = order;
    return order;
  }

  standings() {
    return this.order;
  }
}
