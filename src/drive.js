// Free-roam driving simulation: one 4x4, real steering and slide, soft obstacles, water and bridge limits.
// No laps, rivals, positions, coins, mud or finish line — just driving around the jungle.
import { CFG } from './config.js';
import { TRACK as T, pose, nearestTrack } from './track.js';
import { ROAD_HALF, waterEdge, onBridge, offRoadAmount, roadOffset, surfaceHeight } from './surface.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
function smooth01(x, a, b) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

// Turbo strips sit on the old boost-pad spots. They remain as a fun speed toy, not a race rule.
export const PADS = T.pads.map(([s, lane, halfW]) => {
  const P = pose(s, lane, 0, {});
  return { s, lane, halfW, x: P.x, z: P.z, r: halfW + 2.0 };
});

// Six named places worth finding. The HUD shows which ones the driver has discovered.
export const PLACES = ['Base Camp', 'Temple Ruins', 'Waterfall', 'Canopy Bridge', 'Tiki Lagoon', 'River Run'];

const ZONES = [
  // Base Camp covers the gate, the start straight and the market camp, so the drive begins there.
  ['Base Camp', (x, z) => x > -80 && x < 100 && z > 118 && z < 205],
  ['Temple Ruins', (x, z) => Math.hypot(x - 20, z + 68) < 45],
  ['Waterfall', (x, z) => Math.hypot(x + 104, z + 163) < 44],
  ['Canopy Bridge', (x, z) => { const r = roadOffset(x, z); return r.s > T.bridgeStart - 16 && r.s < T.bridgeEnd + 16 && r.dist < 36; }],
  ['Tiki Lagoon', (x, z) => Math.hypot(x - 22, z - 38) < 55],
  ['River Run', (x, z) => { const r = roadOffset(x, z); return r.s > 700 && r.s < 872 && r.dist < 34; }],
];

export function areaAt(x, z) {
  for (const [name, test] of ZONES) if (test(x, z)) return name;
  const r = roadOffset(x, z);
  return r.dist < 30 ? 'Old Jungle Road' : 'Deep Jungle';
}

// Heading convention: yaw = 0 faces world -Z; forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw).
export function yawFromForward(fx, fz) { return Math.atan2(-fx, -fz); }

const RAIL_LAT = ROAD_HALF - 1.4;      // solid timber rail on the canopy bridge
// How far the car's centre stays outside the water's edge. The river ribbon and the two pools are
// drawn about a unit wider than waterEdge()'s zero line, so 3.6 leaves the nose right at the bank
// (where the terrain rises to the waterline) instead of floating over the river surface.
const SHORE = 3.6;
const _curN = {}, _newN = {}, _P = {};

export class Drive {
  constructor({ colliders = null } = {}) {
    this.input = { throttle: 0, steer: 0, ebrake: false, boost: false };
    this.events = [];
    this.colliders = colliders || { circles: [], boxes: [] };
    this.racing = false; // explicit: this game has no race mode
    this.state = 'idle';
    this._spawn();
    this.events.length = 0;
  }

  _spawn() {
    const P = pose(CFG.spawnS, 0, 0, {});
    const area = areaAt(P.x, P.z);
    this.car = {
      x: P.x, z: P.z, y: P.y,
      yaw: yawFromForward(P.fx, P.fz),
      vx: 0, vz: 0,
      speed: 0, speedAbs: 0, lateral: 0,
      steerAngle: 0, steerInput: 0, throttleInput: 0, braking: false, reversing: false,
      boostMeter: 60, boostTimer: 0, boostHeld: false, padCooldown: 0,
      ebrakeActive: false, ebrakeCharge: 0, ebrakeDir: 0,
      bumpCooldown: 0, bump: 0,
      odometer: 0, driveTime: 0, topSpeed: 0,
      offRoad: 0, surface: 'road', area, zone: area,
    };
  }

  // Called by the title screen's "Start Driving" button (and only there).
  start() {
    this._spawn();
    this.state = 'driving';
    this.input.throttle = 0; this.input.steer = 0; this.input.ebrake = false; this.input.boost = false;
    this.events.length = 0;
    this.events.push({ type: 'go' });
  }

  // Back to the road at spawn, keeping the drive running.
  resetToSpawn(emit = true) {
    if (this.state !== 'driving') return;
    this._spawn();
    if (emit) this.events.push({ type: 'recover', where: 'spawn' });
  }

  // Recover the car onto the nearest point of the old road, facing along it.
  recover() {
    if (this.state !== 'driving') return;
    const n = nearestTrack(this.car.x, this.car.z, {});
    const P = pose(n.s, 0, 0, {});
    const keepMeter = this.car.boostMeter;
    const keepDist = this.car.odometer;
    const keepTime = this.car.driveTime;
    const keepTop = this.car.topSpeed;
    this._spawn();
    this.car.x = P.x; this.car.z = P.z; this.car.y = P.y;
    this.car.yaw = yawFromForward(P.fx, P.fz);
    this.car.boostMeter = keepMeter; this.car.odometer = keepDist; this.car.driveTime = keepTime; this.car.topSpeed = keepTop;
    this.car.area = areaAt(P.x, P.z); this.car.zone = this.car.area;
    this.events.push({ type: 'recover', where: 'road' });
  }

  // Top speed allowed at the car's current place; used by the HUD and audio too.
  currentMaxSpeed() {
    const c = this.car;
    let v = CFG.maxSpeed * (1 - (1 - CFG.offRoadSpeed) * c.offRoad);
    if (c.boostTimer > 0) v *= CFG.boostMultiplier;
    if (c.ebrakeActive) v *= CFG.ebrakeMaxSpeedScale;
    return v;
  }

  step(dtRaw) {
    if (this.state !== 'driving') return;
    let remaining = Math.min(Math.max(dtRaw, 0), 0.1);
    while (remaining > 1e-5) {
      const dt = Math.min(remaining, 1 / 60);
      remaining -= dt;
      this._stepOnce(dt);
    }
  }

  _stepOnce(dt) {
    const c = this.car;
    const inp = this.input;
    c.driveTime += dt;

    // ---------------------------------------------------------------- inputs
    const throttle = clamp(+inp.throttle || 0, -1, 1);
    const steerIn = clamp(+inp.steer || 0, -1, 1);
    const wantsEbrake = inp.ebrake === true;
    const wantsBoost = inp.boost === true;
    c.throttleInput = throttle;

    let fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    let rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
    let vLong = c.vx * fx + c.vz * fz;
    let vLat = c.vx * rx + c.vz * rz;
    const speedAbs0 = Math.hypot(c.vx, c.vz);
    c.braking = throttle < -0.05 || (wantsEbrake && vLong > 0.5);

    // Smooth steering input and reduce lock at speed so small corrections stay calm.
    const steerK = steerIn === 0 ? CFG.steerReturn : CFG.steerRate;
    c.steerInput += (steerIn - c.steerInput) * Math.min(1, dt * steerK);
    if (Math.abs(c.steerInput) < 0.002) c.steerInput = 0;
    const speedT = clamp(speedAbs0 / CFG.maxSpeed, 0, 1);
    const limit = lerp(CFG.maxSteer, CFG.highSpeedSteer, smooth01(speedT, 0.12, 0.85));
    const targetAngle = c.steerInput * limit;
    const angleRate = Math.abs(targetAngle) < Math.abs(c.steerAngle) ? CFG.steerReturn : CFG.steerRate;
    c.steerAngle += clamp(targetAngle - c.steerAngle, -angleRate * dt, angleRate * dt);

    const off = c.offRoad;

    // ---------------------------------------------------------------- emergency brake + slingshot
    const ebrakeOn = wantsEbrake && speedAbs0 > CFG.ebrakeMinSpeed && vLong > 2;
    if (ebrakeOn) {
      if (!c.ebrakeActive) {
        c.ebrakeDir = c.steerInput >= 0 ? 1 : -1;
        c.ebrakeCharge = 0;
      }
      if (Math.abs(c.steerInput) > 0.25) c.ebrakeDir = c.steerInput > 0 ? 1 : -1;
      c.ebrakeActive = true;
      c.ebrakeCharge = Math.min(CFG.ebrakeMaxCharge, c.ebrakeCharge + dt);
      c.boostMeter = Math.min(100, c.boostMeter + CFG.ebrakeMeterRate * dt);
    } else if (c.ebrakeActive) {
      const launch = c.ebrakeCharge >= CFG.ebrakeThreshold && speedAbs0 >= CFG.ebrakeLaunchMinSpeed && vLong > 0;
      if (launch) {
        c.boostTimer = Math.max(c.boostTimer, CFG.ebrakeBoostDuration);
        this.events.push({ type: 'boost', source: 'ebrake' });
      }
      c.ebrakeActive = false;
      c.ebrakeCharge = 0;
    }

    // ---------------------------------------------------------------- nitro bottle (press = one shot)
    if (wantsBoost && !c.boostHeld && !ebrakeOn && c.boostMeter >= CFG.boostCost && c.boostTimer <= 0.2 && vLong > 4) {
      c.boostMeter -= CFG.boostCost;
      c.boostTimer = Math.max(c.boostTimer, CFG.boostDuration);
      this.events.push({ type: 'boost', source: 'nitro' });
    }
    c.boostHeld = wantsBoost;
    c.boostTimer = Math.max(0, c.boostTimer - dt);
    c.padCooldown = Math.max(0, c.padCooldown - dt);
    c.bumpCooldown = Math.max(0, c.bumpCooldown - dt);
    c.bump = Math.max(0, c.bump - dt * 2.5);
    if (c.boostTimer <= 0) c.boostMeter = Math.min(100, c.boostMeter + CFG.nitroRegen * dt);

    // ---------------------------------------------------------------- longitudinal forces
    const maxSpeed = this.currentMaxSpeed();
    if (throttle > 0.05) {
      if (vLong < -0.5) {
        vLong = Math.min(0, vLong + CFG.brake * throttle * dt);
      } else {
        const sf = clamp(vLong / Math.max(maxSpeed, 1), 0, 1);
        const acc = CFG.accel * throttle * (1 - (1 - CFG.offRoadAccel) * off) * (c.boostTimer > 0 ? 1.38 : 1) * (1 - 0.42 * sf * sf);
        vLong = Math.min(Math.max(vLong, maxSpeed), vLong + acc * dt);
      }
    } else if (throttle < -0.05) {
      if (vLong > 0.6) vLong = Math.max(0, vLong + throttle * CFG.brake * dt);
      else vLong = Math.max(-CFG.reverseSpeed, vLong + throttle * CFG.accel * 0.62 * dt);
    } else {
      vLong -= Math.sign(vLong) * Math.min(Math.abs(vLong), CFG.coastDecel * dt);
    }

    if (ebrakeOn) {
      vLong -= Math.sign(vLong) * Math.min(Math.abs(vLong), CFG.ebrakeDecel * dt);
    } else if (wantsEbrake && Math.abs(vLong) > 0.05) {
      // Low-speed handbrake: holds the car still for tidy three-point turns.
      vLong -= Math.sign(vLong) * Math.min(Math.abs(vLong), 34 * dt);
    }
    if (vLong > maxSpeed) vLong += (maxSpeed - vLong) * Math.min(1, dt * 2.4);
    if (vLong < -CFG.reverseSpeed) vLong += (-CFG.reverseSpeed - vLong) * Math.min(1, dt * 3.5);

    // ---------------------------------------------------------------- heading + tyre grip
    let yawRate = 0;
    if (Math.abs(vLong) > 0.2) {
      // Bicycle steering, capped by lateral acceleration so high-speed turns stay believable.
      const bicycle = (vLong / CFG.wheelbase) * Math.tan(c.steerAngle);
      const latMax = CFG.latAccel * (1 - (1 - CFG.offRoadLatAccel) * off) * (ebrakeOn ? CFG.ebrakeYaw : 1);
      const cap = latMax / Math.max(Math.abs(vLong), 4);
      yawRate = clamp(bicycle, -cap, cap);
    }
    // Positive steerAngle is a right turn, which lowers yaw in our heading convention.
    const yawDelta = -yawRate * dt;
    c.yaw += yawDelta;

    // Carry the post-force body velocity through the yaw change, then scrub sideways slip with grip.
    let wx = fx * vLong + rx * vLat;
    let wz = fz * vLong + rz * vLat;
    fx = -Math.sin(c.yaw); fz = -Math.cos(c.yaw);
    rx = Math.cos(c.yaw); rz = -Math.sin(c.yaw);
    let nLong = wx * fx + wz * fz;
    let nLat = wx * rx + wz * rz;
    const grip = ebrakeOn ? CFG.ebrakeGrip : lerp(CFG.gripRoad, CFG.gripOffRoad, off);
    nLat *= Math.exp(-grip * dt);
    // Drifting scrubs a little speed; light scrub keeps slides lively without killing momentum.
    const scrub = Math.min(0.35, Math.abs(nLat) * 0.012 * dt * 60 * 0.06);
    nLong -= Math.sign(nLong) * Math.min(Math.abs(nLong), scrub);
    wx = fx * nLong + rx * nLat;
    wz = fz * nLong + rz * nLat;

    // ---------------------------------------------------------------- integrate + world constraints
    const prevX = c.x, prevZ = c.z;
    let nx = prevX + wx * dt, nz = prevZ + wz * dt;
    let impact = 0;

    // Canopy bridge rails: while on the deck, the timber rails keep the car between them.
    const curN = nearestTrack(prevX, prevZ, _curN);
    const curOnDeck = curN.s > T.bridgeStart - 1.5 && curN.s < T.bridgeEnd + 1.5 && curN.dist < ROAD_HALF - 0.8;
    const newN = nearestTrack(nx, nz, _newN);
    const inSpan = newN.s > T.bridgeStart - 1.5 && newN.s < T.bridgeEnd + 1.5;
    let onDeck = curOnDeck && inSpan;
    if (curOnDeck && inSpan && newN.dist > RAIL_LAT) {
      const i = Math.round(newN.s / T.spacing) % T.count;
      const cx = T.pts[i * 3], cz = T.pts[i * 3 + 2];
      const fx0 = T.fwd[i * 3], fz0 = T.fwd[i * 3 + 2];
      const lat = (nx - cx) * (-fz0) + (nz - cz) * fx0;
      const side = lat >= 0 ? 1 : -1;
      pose(newN.s, side * RAIL_LAT, 0, _P);
      nx = _P.x; nz = _P.z;
      // Remove the outward velocity component so the car slides along the rail instead of sticking.
      const nxn = side * (-fz0), nzn = side * fx0;
      const vOut = wx * nxn + wz * nzn;
      if (vOut > 0) { wx -= nxn * vOut; wz -= nzn * vOut; impact = Math.max(impact, vOut); }
      onDeck = true;
    }

    // Water: the river, lagoon and waterfall pool are too deep to ford. Only a move that crosses
    // into the shore buffer is rejected; if the car somehow starts inside it (e.g. pushed by an
    // obstacle), it can still drive out.
    if (!onDeck && waterEdge(nx, nz) < SHORE && waterEdge(prevX, prevZ) >= SHORE) {
      const v = Math.hypot(wx, wz);
      nx = prevX; nz = prevZ;
      // Bounce softly off the bank instead of sinking or sticking to the throttle.
      wx *= -0.18; wz *= -0.18;
      impact = Math.max(impact, v * 0.35);
    }

    // Obstacles: tree trunks, boulders, palms, sign posts, gate pillars, bridge pylons, ruins and the camp deck.
    const R = CFG.carRadius;
    const cols = this.colliders;
    for (let iter = 0; iter < 2; iter++) {
      let moved = false;
      if (cols.circles) {
        for (let i = 0; i < cols.circles.length; i++) {
          const o = cols.circles[i];
          const dx = nx - o.x, dz = nz - o.z, rr = o.r + R;
          const d2 = dx * dx + dz * dz;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2);
          let nX, nZ;
          if (d > 1e-4) { nX = dx / d; nZ = dz / d; }
          else { nX = 1; nZ = 0; }
          const push = rr - d;
          nx += nX * push; nz += nZ * push; moved = true;
          const vn = wx * nX + wz * nZ;
          if (vn < 0) {
            wx -= nX * vn * 1.3; wz -= nZ * vn * 1.3;
            impact = Math.max(impact, -vn);
          }
        }
      }
      if (cols.boxes) {
        for (let i = 0; i < cols.boxes.length; i++) {
          const b = cols.boxes[i];
          const qx = clamp(nx, b.x0, b.x1), qz = clamp(nz, b.z0, b.z1);
          let dx = nx - qx, dz = nz - qz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= R * R) continue;
          let nX, nZ, push;
          if (d2 > 1e-6) {
            const d = Math.sqrt(d2);
            nX = dx / d; nZ = dz / d; push = R - d;
          } else {
            // Centre is inside the box: leave by the nearest face.
            const l = nx - b.x0, r = b.x1 - nx, t = nz - b.z0, bt = b.z1 - nz;
            const m = Math.min(l, r, t, bt);
            if (m === l) { nX = -1; nZ = 0; push = l + R; }
            else if (m === r) { nX = 1; nZ = 0; push = r + R; }
            else if (m === t) { nX = 0; nZ = -1; push = t + R; }
            else { nX = 0; nZ = 1; push = bt + R; }
          }
          nx += nX * push; nz += nZ * push; moved = true;
          const vn = wx * nX + wz * nZ;
          if (vn < 0) {
            wx -= nX * vn * 1.3; wz -= nZ * vn * 1.3;
            impact = Math.max(impact, -vn);
          }
        }
      }
      if (!moved) break;
    }

    // Soft outer boundary of the roaming map.
    const B = CFG.bounds;
    let edgeHit = 0;
    if (nx < B.x0) { nx = B.x0; if (wx < 0) { edgeHit = Math.max(edgeHit, -wx); wx = 0; } }
    if (nx > B.x1) { nx = B.x1; if (wx > 0) { edgeHit = Math.max(edgeHit, wx); wx = 0; } }
    if (nz < B.z0) { nz = B.z0; if (wz < 0) { edgeHit = Math.max(edgeHit, -wz); wz = 0; } }
    if (nz > B.z1) { nz = B.z1; if (wz > 0) { edgeHit = Math.max(edgeHit, wz); wz = 0; } }

    // ---------------------------------------------------------------- settle on the ground
    c.x = nx; c.z = nz;
    c.vx = wx; c.vz = wz;
    c.y = surfaceHeight(nx, nz);
    const nAfter = nearestTrack(nx, nz, _newN);
    const bridgeNow = onDeck && nAfter.s > T.bridgeStart - 1.5 && nAfter.s < T.bridgeEnd + 1.5 && nAfter.dist <= ROAD_HALF + 0.6;
    c.offRoad = bridgeNow ? 0 : offRoadAmount(nx, nz);
    c.surface = bridgeNow ? 'bridge' : (c.offRoad < 0.35 ? 'road' : 'dirt');
    const fxN = -Math.sin(c.yaw), fzN = -Math.cos(c.yaw), rxN = Math.cos(c.yaw), rzN = -Math.sin(c.yaw);
    c.speed = wx * fxN + wz * fzN;
    c.lateral = wx * rxN + wz * rzN;
    c.speedAbs = Math.hypot(wx, wz);
    c.reversing = c.speed < -0.5;
    if (c.speedAbs > c.topSpeed) c.topSpeed = c.speedAbs;

    const movedDist = Math.hypot(nx - prevX, nz - prevZ);
    c.odometer += movedDist;

    // ---------------------------------------------------------------- turbo strips
    if (c.padCooldown <= 0 && c.speed > 3) {
      for (let i = 0; i < PADS.length; i++) {
        const p = PADS[i];
        const dx = nx - p.x, dz = nz - p.z;
        if (dx * dx + dz * dz < p.r * p.r) {
          c.boostTimer = Math.max(c.boostTimer, CFG.padBoostDuration);
          c.boostMeter = Math.min(100, c.boostMeter + CFG.padMeterBonus);
          c.padCooldown = 1.6;
          this.events.push({ type: 'boost', source: 'pad' });
          break;
        }
      }
    }

    // ---------------------------------------------------------------- bumps + places
    if (impact > 3.5 && c.bumpCooldown <= 0) {
      c.bumpCooldown = 0.45;
      c.bump = Math.min(1, impact / 28);
      this.events.push({ type: 'bump', impact: Math.min(40, impact) });
    } else if (edgeHit > 2 && c.bumpCooldown <= 0) {
      c.bumpCooldown = 0.8;
      c.bump = 0.25;
      this.events.push({ type: 'bump', impact: 4, edge: true });
    }

    const area = areaAt(nx, nz);
    if (area !== c.area) {
      c.area = area;
      c.zone = area;
      this.events.push({ type: 'zone', name: area });
    }
  }
}
