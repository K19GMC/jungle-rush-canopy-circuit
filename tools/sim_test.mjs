// Headless rule checks for src/game.js (run: node tools/sim_test.mjs)
import { Race } from '../src/game.js';
import { CFG } from '../src/config.js';
import { TRACK, pose, wrapS, nearestTrack } from '../src/track.js';

let failed = 0;
function check(name, cond, detail = '') {
  if (cond) console.log('  ok  ', name, detail ? '| ' + detail : '');
  else { console.log('  FAIL', name, detail); failed++; }
}

// --- track sampling sanity
{
  let maxJump = 0, minUp = 1, maxOrtho = 0;
  for (let i = 0; i < TRACK.count; i++) {
    const s = i * TRACK.spacing;
    const a = pose(s), b = pose(s + 0.5), c = pose(s + TRACK.spacing);
    maxJump = Math.max(maxJump, Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z));
    const ul = Math.hypot(a.ux, a.uy, a.uz);
    minUp = Math.min(minUp, ul);
    maxOrtho = Math.max(maxOrtho, Math.abs(a.fx * a.rx + a.fy * a.ry + a.fz * a.rz), Math.abs(ul - 1));
  }
  console.log('track');
  check('length 966.71', Math.abs(TRACK.length - 966.7126) < 0.01, String(TRACK.length));
  check('sample spacing constant', maxJump < 2.75, maxJump.toFixed(3));
  check('pose basis orthonormal', maxOrtho < 2e-3 && minUp > 0.999, maxOrtho.toExponential(2));
  const near = nearestTrack(20, -68);
  check('nearestTrack works', near.dist > 10 && near.dist < 60, 'dist=' + near.dist.toFixed(1) + ' s=' + near.s.toFixed(1));
  check('wrapS handles negatives', Math.abs(wrapS(-25.2) - (TRACK.length - 25.2)) < 1e-9);
  check('32 idols, 6 pads, 6 muds, 7 signs', TRACK.idols.length === 32 && TRACK.pads.length === 6 && TRACK.muds.length === 6 && TRACK.signs.length === 7);
}

function run(label, seed, policy) {
  const race = new Race(seed);
  race.startCountdown();
  let guard = 0, goAt = -1, events = [];
  const dt = 1 / 60;
  while (race.state !== 'finished' && guard++ < 60 * 260) {
    const inp = policy(race) || {};
    race.input.throttle = inp.throttle || 0;
    race.input.steer = inp.steer || 0;
    race.input.ebrake = !!inp.ebrake;
    race.input.boost = !!inp.boost;
    race.step(dt);
    for (const e of race.events) { events.push(e); if (e.type === 'go') goAt = guard; }
    race.events.length = 0;
  }
  const human = race.human();
  return { race, human, goAt, events, t: race.raceElapsed };
}

// policy helpers
function autopilot(opts = {}) {
  let ebrakeHold = false, boostPulse = 0, prevBoost = false;
  return (race) => {
    if (race.state !== 'racing') return {};
    const h = race.human();
    const s = wrapS(h.d);
    // Where to steer: next mud to dodge, next pad to grab, next idol if close.
    let target = h.lane * 0.6;
    let wantsPad = null, nearestIdol = null, avoidMud = null;
    for (const [ps, pl, pw] of TRACK.pads) {
      const ds = wrapS(ps - s);
      if (ds > 2 && ds < 75 && (!wantsPad || ds < wantsPad.ds)) wantsPad = { ds, pl };
    }
    for (const [ms, ml, mw] of TRACK.muds) {
      const ds = wrapS(ms - s);
      if (ds > 1 && ds < 40 && Math.abs(h.lane - ml) < mw + 3.2) avoidMud = { ds, ml, mw };
    }
    for (let i = 0; i < TRACK.idols.length; i++) {
      if (!race.idols[i].active) continue;
      const [is, il] = TRACK.idols[i];
      const ds = wrapS(is - s);
      if (ds > 1 && ds < 28 && (!nearestIdol || ds < nearestIdol.ds)) nearestIdol = { ds, il };
    }
    if (wantsPad && wantsPad.ds < 42) target = wantsPad.pl;
    else if (avoidMud) target = avoidMud.ml >= 0 ? avoidMud.ml - avoidMud.mw - 3.6 : avoidMud.ml + avoidMud.mw + 3.6;
    else if (nearestIdol && nearestIdol.ds < 24) target = nearestIdol.il;
    else if (wantsPad) target = wantsPad.pl;
    target = Math.max(-8.4, Math.min(8.4, target));
    const steer = Math.max(-1, Math.min(1, (target - h.lane) * 0.9));
    // Nitro: pulse when banked and not already boosting.
    let boost = false;
    if (opts.nitro && boostPulse <= 0 && !prevBoost && h.boostMeter >= CFG.boostCost && h.boostTimer <= 0.22 && h.speed > 40) boostPulse = 2;
    prevBoost = boost;
    if (boostPulse > 0) { boost = true; boostPulse--; if (boostPulse === 0) boost = false; }
    // Emergency brake: hold through firm steering until charged, then release for the slingshot.
    let ebrake = false;
    if (opts.ebrake) {
      if (!ebrakeHold && Math.abs(steer) > 0.55 && h.speed > 55) ebrakeHold = true;
      else if (ebrakeHold && (Math.abs(steer) < 0.3 || h.ebrakeCharge >= CFG.ebrakeThreshold + 0.12 || h.speed < CFG.ebrakeLaunchMinSpeed + 4)) ebrakeHold = false;
      ebrake = ebrakeHold;
    }
    return { throttle: 1, steer, ebrake, boost };
  };
}

console.log('\nrace rules');
{
  const r = run('idle', 7, () => ({}));
  check('idle: times out as DNF P8', r.human.finished && r.human.dnf && r.human.pos === 8, `t=${r.t.toFixed(1)} pos=P${r.human.pos}`);
  check('idle: race limit is 180 s', Math.abs(r.t - 180) < 0.1, r.t.toFixed(2));
}
for (const seed of [1, 7, 21, 42, 99]) {
  const r = run('basic', seed, () => ({ throttle: 1 }));
  const aiDone = r.race.racers.filter(x => !x.isHuman && x.finished).length;
  check(`basic seed ${seed}: human finishes P${r.human.pos}`, r.human.finished && r.human.laps.length === 3 && aiDone === 7,
    `time=${r.human.finishTime.toFixed(2)}s best=${r.human.bestLap?.toFixed(2)} pos=P${r.human.pos} aiDone=${aiDone}`);
  const firstGo = r.goAt / 60;
  if (seed === 1) check('countdown lasts 3.6 s', Math.abs(firstGo - 3.6) < 0.05, firstGo.toFixed(2));
}
for (const seed of [1, 7, 21, 42, 99]) {
  const r = run('planner', seed, autopilot({}));
  check(`planner seed ${seed}: P${r.human.pos}`, r.human.finished && r.human.pos <= 5 && r.human.finishTime < 30,
    `time=${r.human.finishTime.toFixed(2)}s best=${r.human.bestLap?.toFixed(2)} idols=${r.human.score}`);
}
for (const seed of [1, 7, 21, 42, 99]) {
  const r = run('skilled', seed, autopilot({ nitro: true, ebrake: true }));
  check(`skilled seed ${seed}: P${r.human.pos}`, r.human.finished && r.human.pos <= 2,
    `time=${r.human.finishTime.toFixed(2)}s best=${r.human.bestLap?.toFixed(2)} idols=${r.human.score}`);
}
{
  // Event and restart flow
  const race = new Race(3);
  race.startCountdown();
  const seen = new Set();
  let t = 0;
  race.input.throttle = 1;
  while (race.state !== 'finished' && t < 120) { race.step(1 / 60); t += 1 / 60; for (const e of race.events) seen.add(e.type); race.events.length = 0; }
  race.input.throttle = 0;
  let auto = false, steps = 0;
  while (!auto && steps++ < 60 * 12) { race.step(1 / 60); for (const e of race.events) if (e.type === 'autorestart') auto = true; race.events.length = 0; }
  check('events include go/boost/finish/raceover', ['go', 'boost', 'finish', 'raceover'].every(k => seen.has(k)), [...seen].join(','));
  check('results hold 10 s then autorestart', auto && Math.abs(steps / 60 - 10) < 0.1, `${(steps / 60).toFixed(2)} s`);
  // Mid-race restart resets state cleanly
  race.startCountdown();
  check('new countdown resets grid and idols', race.state === 'countdown' && race.human().d === -25.2 && race.idols.every(i => i.active) && race.human().score === 0);
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nall rule checks passed');
process.exit(failed ? 1 : 0);
