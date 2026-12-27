// Headless rule checks for the free-roam driving simulation (run: node tools/sim_test.mjs)
// Covers src/drive.js + src/surface.js + the pure HUD formatters. No three.js or DOM needed.
import { Drive, PADS, PLACES, areaAt } from '../src/drive.js';
import { CFG } from '../src/config.js';
import { TRACK as T, pose, wrapS, nearestTrack } from '../src/track.js';
import { WORLD, WATER_Y, waterEdge, roadOffset, offRoadAmount } from '../src/surface.js';
import { fmtTime, fmtDist } from '../src/hud.js';

let failed = 0;
function check(name, cond, detail = '') {
  if (cond) console.log('  ok  ', name, detail ? '| ' + detail : '');
  else { console.log('  FAIL', name, detail); failed++; }
}

const kmh = (v) => v * 3.6;
const wrapPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// Advance a Drive at 60 Hz, collecting every event it emits.
function advance(d, seconds, each) {
  const evs = [];
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    if (each) each(d.car, i);
    d.step(1 / 60);
    if (d.events.length) evs.push(...d.events.splice(0, d.events.length));
  }
  return evs;
}

// Teleport the car onto the road at track distance `s`, facing along it with a given forward speed.
function placeOnRoad(d, s, lane, speed) {
  const P = pose(s, lane, 0, {});
  const c = d.car;
  c.x = P.x; c.z = P.z; c.y = P.y;
  c.yaw = Math.atan2(-P.fx, -P.fz);
  c.vx = P.fx * speed; c.vz = P.fz * speed;
  c.speed = speed; c.speedAbs = Math.abs(speed); c.lateral = 0;
  c.offRoad = 0; c.surface = 'road';
  return P;
}

// Road-following cruise controller: pure pursuit with a speed-scaled look-ahead, plus a lift/brake
// when the heading error grows so corners are taken at a believable pace.
function cruiseInputs(d) {
  const c = d.car;
  const n = nearestTrack(c.x, c.z, {});
  const look = 9 + Math.max(0, c.speed) * 0.32;
  let lane = 0;
  for (const [ps, pl] of T.pads) {
    let ds = ps - n.s;
    if (ds < -T.length / 2) ds += T.length;
    if (ds > T.length / 2) ds -= T.length;
    if (ds > 2 && ds < 55) lane = pl;
  }
  const P = pose(n.s + look, lane, 0, {});
  const err = wrapPi(Math.atan2(-(P.x - c.x), -(P.z - c.z)) - c.yaw);
  const steer = Math.max(-1, Math.min(1, -err * 2.2));
  const ae = Math.abs(err);
  const lim = c.boostTimer > 0.05 ? 0.05 : 0.09;
  const throttle = ae > 0.24 ? (c.speed > 12 ? -0.6 : 0.25) : ae > lim ? 0 : 1;
  return { steer, throttle, ebrake: false, boost: false };
}

// ============================================================ track + map sanity
{
  let maxJump = 0, minUp = 1, maxOrtho = 0;
  for (let i = 0; i < T.count; i++) {
    const s = i * T.spacing;
    const a = pose(s), b = pose(s + 0.5), c = pose(s + T.spacing);
    maxJump = Math.max(maxJump, Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z));
    const ul = Math.hypot(a.ux, a.uy, a.uz);
    minUp = Math.min(minUp, ul);
    maxOrtho = Math.max(maxOrtho, Math.abs(a.fx * a.rx + a.fy * a.ry + a.fz * a.rz), Math.abs(ul - 1));
  }
  console.log('map + track');
  check('track length 966.71', Math.abs(T.length - 966.7126) < 0.01, String(T.length));
  check('sample spacing constant', maxJump < 2.75, maxJump.toFixed(3));
  check('pose basis orthonormal', maxOrtho < 2e-3 && minUp > 0.999, maxOrtho.toExponential(2));
  const near = nearestTrack(20, -68);
  check('nearestTrack works', near.dist > 10 && near.dist < 60, 'dist=' + near.dist.toFixed(1) + ' s=' + near.s.toFixed(1));
  check('wrapS handles negatives', Math.abs(wrapS(-25.2) - (T.length - 25.2)) < 1e-9);
  check('6 turbo strips + 6 named places', PADS.length === 6 && PLACES.length === 6, `pads=${PADS.length} places=${PLACES.length}`);
  check('roaming map is wider than the old circuit', WORLD.X1 - WORLD.X0 >= 540 && WORLD.Z1 - WORLD.Z0 >= 520,
    `${WORLD.X1 - WORLD.X0} x ${WORLD.Z1 - WORLD.Z0}`);
  check('no race state on Drive', !('racers' in new Drive()) && !('laps' in new Drive()) && new Drive().racing === false);
}

// ============================================================ title, idle, start
console.log('\nstart / idle');
{
  const d = new Drive();
  const spawn = pose(CFG.spawnS, 0, 0, {});
  check('new Drive is idle at the gate', d.state === 'idle' && Math.abs(d.car.x - spawn.x) < 1e-9 && Math.abs(d.car.z - spawn.z) < 1e-9,
    `x=${d.car.x.toFixed(2)} z=${d.car.z.toFixed(2)}`);
  check('spawns in Base Camp with 60% nitro', d.car.area === 'Base Camp' && d.car.boostMeter === 60, `${d.car.area} ${d.car.boostMeter}%`);
  d.input.throttle = 1; d.input.steer = 1;
  const evIdle = advance(d, 1.0);
  check('idle ignores throttle (title screen holds still)', d.car.speedAbs === 0 && Math.abs(d.car.x - spawn.x) < 1e-9 && evIdle.length === 0 && d.car.driveTime === 0);
  d.input.throttle = 0; d.input.steer = 0;
  d.start();
  check('start() emits go and zeroes the trip', d.state === 'driving' && d.events.length === 1 && d.events[0].type === 'go' && d.car.driveTime === 0 && d.car.odometer === 0);
  d.events.length = 0;
  const evPark = advance(d, 3.0);
  check('no input: car stays parked for 3 s', d.car.speedAbs < 1e-9 && d.car.odometer < 1e-9 && evPark.length === 0, `odo=${d.car.odometer}`);
}

// ============================================================ throttle, top speed, brake, reverse
console.log('\nthrottle / brake / reverse');
{
  const d = new Drive();
  d.start(); d.events.length = 0;
  d.input.throttle = 1;
  const evAcc = advance(d, 2.3);
  const c = d.car;
  check('full throttle reaches the 166 km/h tarmac cap', kmh(c.speed) >= 164 && kmh(c.speed) <= 166.0, kmh(c.speed).toFixed(1) + ' km/h');
  check('acceleration run is on the paved road', c.surface === 'road' && c.offRoad === 0, c.surface);
  check('odometer + top speed track the run', c.odometer > 50 && Math.abs(c.topSpeed - c.speedAbs) < 1e-6, `odo=${c.odometer.toFixed(1)} top=${kmh(c.topSpeed).toFixed(1)}`);
  check('no boost before the first turbo strip', evAcc.every((e) => e.type !== 'boost') && c.boostTimer === 0);

  d.input.throttle = -1;
  advance(d, 0.85);
  check('brake pedal stops the 4x4 in under 0.9 s', c.speed < 1.0, `speed=${kmh(c.speed).toFixed(1)} km/h`);
  advance(d, 2.0);
  check('holding B from rest reverses to 58 km/h', c.speed < -14 && c.reversing === true && kmh(c.speedAbs) <= kmh(CFG.reverseSpeed) + 0.05,
    `speed=${kmh(c.speed).toFixed(1)} km/h reversing=${c.reversing}`);
  d.input.throttle = 0;
  advance(d, 4.0);
  check('coasting brings the car back to rest', Math.abs(c.speed) < 0.05 && c.reversing === false, `speed=${c.speed.toFixed(3)}`);
}

// ============================================================ steering
console.log('\nsteering');
{
  const base = new Drive(); base.start();
  placeOnRoad(base, 420, 0, 25); base.car.boostMeter = 0;
  const yaw0 = base.car.yaw;
  base.input.steer = 1; base.input.throttle = 0.3;
  advance(base, 0.8);
  const right = base.car;
  check('steer right lowers yaw and turns the nose right', right.yaw < yaw0 - 0.3 && right.steerInput > 0.9 && right.lateral < -0.5,
    `dyaw=${(right.yaw - yaw0).toFixed(2)} lat=${right.lateral.toFixed(2)}`);

  const left = new Drive(); left.start();
  placeOnRoad(left, 420, 0, 25); left.car.boostMeter = 0;
  left.input.steer = -1; left.input.throttle = 0.3;
  advance(left, 0.8);
  check('steer left raises yaw and turns the nose left', left.car.yaw > yaw0 + 0.3 && left.car.steerInput < -0.9 && left.car.lateral > 0.5,
    `dyaw=${(left.car.yaw - yaw0).toFixed(2)} lat=${left.car.lateral.toFixed(2)}`);

  // Steering lock shrinks with speed (calm high-speed corrections).
  const slow = new Drive(); slow.start(); slow.input.steer = 1; advance(slow, 0.5);
  const fast = new Drive(); fast.start(); placeOnRoad(fast, 420, 0, 40); fast.input.steer = 1; advance(fast, 0.5);
  check('steering lock is reduced at speed', Math.abs(fast.car.steerAngle) < Math.abs(slow.car.steerAngle) * 0.5,
    `slow=${slow.car.steerAngle.toFixed(2)} fast=${fast.car.steerAngle.toFixed(2)}`);

  // Steering returns to centre when released.
  base.input.steer = 0;
  advance(base, 1.2);
  check('steering recentres when released', Math.abs(base.car.steerInput) < 0.01 && Math.abs(base.car.steerAngle) < 0.01);
}

// ============================================================ off-road
console.log('\noff-road');
{
  const spot = [160, -180]; // deep jungle clearing, far from road and water
  check('clearing is genuinely off-road', offRoadAmount(spot[0], spot[1]) > 0.99 && waterEdge(spot[0], spot[1]) > 100);
  const d = new Drive(); d.start(); d.events.length = 0;
  const c = d.car;
  c.x = spot[0]; c.z = spot[1]; c.yaw = Math.PI / 2; // facing world -X, away from the map edge
  d.input.throttle = 1;
  let maxSp = 0, minW = Infinity, minOff = 1;
  advance(d, 5.0, (car, i) => {
    maxSp = Math.max(maxSp, car.speedAbs);
    minW = Math.min(minW, waterEdge(car.x, car.z));
    if (i > 0) minOff = Math.min(minOff, car.offRoad); // skip the teleport frame (still flagged as road)
  });
  check('dirt caps speed at 78% of tarmac', kmh(maxSp) <= kmh(CFG.maxSpeed * CFG.offRoadSpeed) + 0.3 && kmh(maxSp) > 125,
    kmh(maxSp).toFixed(1) + ' km/h vs cap ' + kmh(CFG.maxSpeed * CFG.offRoadSpeed).toFixed(1));
  check('stays off-road, dry and in Deep Jungle', minOff === 1 && minW > 20 && c.surface === 'dirt' && c.area === 'Deep Jungle',
    `minOff=${minOff} minWater=${minW.toFixed(1)} ${c.surface}/${c.area}`);
  check('off-road dust factor active for effects', c.offRoad > 0.9);
}

// ============================================================ nitro bottle
console.log('\nnitro bottle');
{
  const d = new Drive(); d.start(); d.events.length = 0;
  placeOnRoad(d, 20, 0, 20);
  d.car.boostMeter = 60;
  d.input.throttle = 1;
  d.input.boost = true;
  const ev1 = advance(d, 1 / 60);
  d.input.boost = false;
  const nitroEv = ev1.filter((e) => e.type === 'boost' && e.source === 'nitro');
  check('pressing nitro fires one boost', nitroEv.length === 1 && Math.abs(d.car.boostMeter - 25) < 0.2, `meter=${d.car.boostMeter.toFixed(1)}`);
  check('nitro boost timer is ~1.7 s', d.car.boostTimer > CFG.boostDuration - 0.05 && d.car.boostTimer <= CFG.boostDuration, d.car.boostTimer.toFixed(2));
  let maxSp = 0;
  advance(d, 1.6, (car) => { maxSp = Math.max(maxSp, car.speedAbs); });
  check('nitro pushes past the tarmac cap (215 km/h)', kmh(maxSp) > 200 && kmh(maxSp) <= kmh(CFG.maxSpeed * CFG.boostMultiplier) + 0.3, kmh(maxSp).toFixed(1) + ' km/h');
  const meterAtEnd = d.car.boostMeter;
  advance(d, 2.0);
  check('bottle slowly refills after the boost', d.car.boostTimer === 0 && d.car.boostMeter > meterAtEnd + 3.5 && d.car.boostMeter < meterAtEnd + 5,
    `${meterAtEnd.toFixed(1)}% -> ${d.car.boostMeter.toFixed(1)}%`);

  // Holding the key must not drain a second charge.
  d.car.boostMeter = 100; d.car.boostTimer = 0;
  d.input.boost = true;
  const evHold = advance(d, 0.6);
  check('holding nitro fires only once per press', evHold.filter((e) => e.source === 'nitro').length === 1 && Math.abs(d.car.boostMeter - 65) < 1.0,
    `meter=${d.car.boostMeter.toFixed(1)}`);
  d.input.boost = false;

  // Not enough charge: nothing happens.
  const low = new Drive(); low.start(); low.events.length = 0;
  placeOnRoad(low, 20, 0, 20);
  low.car.boostMeter = CFG.boostCost - 5;
  low.input.boost = true;
  const evLow = advance(low, 0.2);
  check('nitro is refused below 35%', evLow.every((e) => e.type !== 'boost') && low.car.boostTimer === 0 && low.car.boostMeter >= CFG.boostCost - 5);
}

// ============================================================ emergency brake + slingshot
console.log('\nemergency brake');
{
  const d = new Drive(); d.start(); d.events.length = 0;
  placeOnRoad(d, 420, 0, 30);
  d.car.boostMeter = 20;
  d.input.throttle = 1; d.input.steer = 0.6; d.input.ebrake = true;
  advance(d, 0.5);
  const c = d.car;
  check('e-brake locks the rears and charges', c.ebrakeActive === true && c.ebrakeCharge >= CFG.ebrakeThreshold && c.ebrakeDir === 1,
    `charge=${c.ebrakeCharge.toFixed(2)} dir=${c.ebrakeDir}`);
  check('sliding builds nitro charge', c.boostMeter > 26, c.boostMeter.toFixed(1) + '%');
  check('e-brake slide carries real sideways slip', Math.abs(c.lateral) > 3, `lat=${c.lateral.toFixed(1)}`);
  d.input.ebrake = false;
  const evRel = advance(d, 1 / 60);
  check('releasing a charged e-brake fires the slingshot', evRel.some((e) => e.type === 'boost' && e.source === 'ebrake') && c.ebrakeActive === false && c.boostTimer > 0.9,
    `timer=${c.boostTimer.toFixed(2)}`);

  // A short tap does not launch.
  const tap = new Drive(); tap.start(); tap.events.length = 0;
  placeOnRoad(tap, 420, 0, 30);
  tap.input.throttle = 1; tap.input.steer = 0.6; tap.input.ebrake = true;
  advance(tap, 0.12);
  tap.input.ebrake = false;
  const evTap = advance(tap, 0.3);
  check('short e-brake tap does not launch', evTap.every((e) => !(e.type === 'boost' && e.source === 'ebrake')) && tap.car.boostTimer === 0);

  // Below the minimum speed the e-brake is just a parking brake.
  const slow = new Drive(); slow.start(); slow.events.length = 0;
  slow.car.vx = 0; slow.car.vz = -4;
  slow.input.ebrake = true;
  advance(slow, 0.4);
  check('e-brake at walking pace holds the car still', slow.car.ebrakeActive === false && Math.abs(slow.car.speed) < 0.1, `speed=${slow.car.speed.toFixed(2)}`);
}

// ============================================================ turbo strips
console.log('\nturbo strips');
{
  const p = PADS[0];
  const d = new Drive(); d.start(); d.events.length = 0;
  const P = placeOnRoad(d, p.s - 7, p.lane, 20);
  d.car.boostMeter = 40;
  d.input.throttle = 1;
  let padAt = -1;
  const ev = advance(d, 1.0, (car, i) => {
    if (padAt < 0 && Math.hypot(car.x - p.x, car.z - p.z) < p.r + 2) padAt = i;
  });
  const padEv = ev.filter((e) => e.type === 'boost' && e.source === 'pad');
  check('driving over a turbo strip fires a pad boost', padEv.length === 1, `at frame ${padAt}`);
  check('pad boost adds 18% nitro and a 1.6 s boost', d.car.boostMeter > 57.5 && d.car.boostMeter < 60 && d.car.padCooldown > 0,
    `meter=${d.car.boostMeter.toFixed(1)}% cd=${d.car.padCooldown.toFixed(2)}`);
  check('pad boost timer active', d.car.boostTimer > 0.5 && d.car.boostTimer <= CFG.padBoostDuration, d.car.boostTimer.toFixed(2));
  check('all 6 pads sit on the road corridor', PADS.every((q) => roadOffset(q.x, q.z).dist < 6), PADS.map((q) => roadOffset(q.x, q.z).dist.toFixed(1)).join(','));
}

// ============================================================ water, bridge rails, bounds
console.log('\nwater / bridge / bounds');
{
  // Find a dry bank spot ~10 units from the river, then drive straight at the water.
  let bank = null;
  for (let i = 0; i < T.river.length - 1 && !bank; i++) {
    const a = T.river[i], b = T.river[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L;
    for (let o = 14; o < 80; o += 1) {
      const x = a[0] + nx * o, z = a[1] + nz * o;
      const w = waterEdge(x, z);
      if (w > 8.5 && w < 11 && roadOffset(x, z).dist > 30 && Math.hypot(x + 104, z + 163) > 55) {
        bank = { x, z, tx: a[0], tz: a[1] };
        break;
      }
    }
  }
  check('found a river bank test spot', !!bank, bank ? `(${bank.x.toFixed(1)}, ${bank.z.toFixed(1)}) edge=${waterEdge(bank.x, bank.z).toFixed(2)}` : '');
  if (bank) {
    const d = new Drive(); d.start(); d.events.length = 0;
    const c = d.car;
    c.x = bank.x; c.z = bank.z;
    const fx = bank.tx - bank.x, fz = bank.tz - bank.z, L = Math.hypot(fx, fz);
    c.yaw = Math.atan2(-fx / L, -fz / L);
    c.vx = (fx / L) * 22; c.vz = (fz / L) * 22;
    d.input.throttle = 1;
    let minW = Infinity;
    const ev = advance(d, 3.0, (car, i) => { if (i > 0) minW = Math.min(minW, waterEdge(car.x, car.z)); });
    check('car cannot drive into the river (stops at the 3.6 shore buffer)', minW >= 3.59 && minW < 4.2 && waterEdge(c.x, c.z) >= 3.59, `minEdge=${minW.toFixed(2)}`);
    check('hitting the bank reports a bump', ev.some((e) => e.type === 'bump'), ev.map((e) => e.type).join(','));
    // The river ribbon is drawn ~1.0 unit wider than waterEdge()'s zero line, so the car centre
    // stopping at 3.6 keeps the whole 4x4 (radius 1.75) clear of the visible water surface.
    check('car body stays clear of the visible river ribbon', minW - CFG.carRadius > 1.0, `nose edge=${(minW - CFG.carRadius).toFixed(2)} ribbon edge≈1.0`);
    // The low jungle floor dips towards the water; the river bed itself is carved to -3.0.
    check('car stops on the bank shelf, above the carved river bed', c.y > -2.9 && c.y < WATER_Y + 1.0, `y=${c.y.toFixed(2)} water=${WATER_Y} bed=-3.0`);
  }
}
{
  // Bridge: full right lock from the middle of the deck must stay between the rails.
  const d = new Drive(); d.start(); d.events.length = 0;
  placeOnRoad(d, 640, 0, 30);
  d.input.throttle = 1; d.input.steer = 1;
  let maxDist = 0, minY = Infinity, wet = 0;
  const surfs = new Set();
  const ev = advance(d, 2.0, (car) => {
    const n = nearestTrack(car.x, car.z, {});
    maxDist = Math.max(maxDist, n.dist);
    minY = Math.min(minY, car.y);
    surfs.add(car.surface);
    if (car.y < WATER_Y) wet++;
  });
  const rail = T.halfWidth - 1.4;
  check('bridge rails hold the car on the deck', maxDist <= rail + 0.02 && !surfs.has('dirt') && wet === 0,
    `maxDist=${maxDist.toFixed(2)} rail=${rail.toFixed(2)} surfs=${[...surfs].join(',')}`);
  check('bridge surface + height stay valid', surfs.has('bridge') && minY > 4, `minY=${minY.toFixed(1)}`);
  check('scraping the rail reports a bump', ev.some((e) => e.type === 'bump'), ev.map((e) => e.type).join(','));
}
{
  // Outer map bounds clamp position and report an edge bump.
  const d = new Drive(); d.start(); d.events.length = 0;
  const c = d.car;
  c.x = CFG.bounds.x1 - 30; c.z = 150; c.yaw = -Math.PI / 2; c.vx = 25; c.vz = 0;
  d.input.throttle = 1;
  let maxX = -Infinity;
  const ev = advance(d, 3.0, (car) => { maxX = Math.max(maxX, car.x); });
  check('soft map boundary stops the car', maxX <= CFG.bounds.x1 + 1e-6 && Math.abs(c.x - CFG.bounds.x1) < 0.01, `maxX=${maxX.toFixed(2)} limit=${CFG.bounds.x1}`);
  check('edge contact reports an edge bump', ev.some((e) => e.type === 'bump' && e.edge === true), ev.map((e) => e.type + (e.edge ? ':edge' : '')).join(','));
}

// ============================================================ obstacles
console.log('\nobstacles');
{
  const R = CFG.carRadius;
  const d = new Drive({ colliders: { circles: [{ x: 0, z: -40, r: 1.5 }], boxes: [] } });
  d.start(); d.events.length = 0;
  const c = d.car;
  c.x = 0; c.z = -20; c.yaw = 0; c.vz = -25;
  let minD = Infinity;
  const ev = advance(d, 1.5, (car) => { minD = Math.min(minD, Math.hypot(car.x, car.z + 40)); });
  check('tree-style circle collider blocks the 4x4', minD >= 1.5 + R - 0.01, `minDist=${minD.toFixed(3)} need=${(1.5 + R).toFixed(2)}`);
  check('circle impact reports a bump with impact speed', ev.some((e) => e.type === 'bump' && e.impact > 10), ev.map((e) => e.type + ':' + Math.round(e.impact || 0)).join(','));
}
{
  const R = CFG.carRadius;
  const d = new Drive({ colliders: { circles: [], boxes: [{ x0: -2, z0: -45, x1: 2, z1: -37 }] } });
  d.start(); d.events.length = 0;
  const c = d.car;
  c.x = 0; c.z = -20; c.yaw = 0; c.vz = -25;
  let minZ = Infinity;
  const ev = advance(d, 1.5, (car) => { minZ = Math.min(minZ, car.z); });
  check('box collider (temple / camp deck) blocks the 4x4', minZ >= -37 + R - 0.01, `minZ=${minZ.toFixed(3)} need>=${(-37 + R).toFixed(2)}`);
  check('box impact reports a bump', ev.some((e) => e.type === 'bump' && e.impact > 10), ev.map((e) => e.type + ':' + Math.round(e.impact || 0)).join(','));
}

// ============================================================ recovery + places
console.log('\nrecovery / places');
{
  const d = new Drive(); d.start(); d.events.length = 0;
  d.input.throttle = 1;
  advance(d, 8.0);
  const before = d.car;
  const kept = { odo: before.odometer, time: before.driveTime, top: before.topSpeed, meter: before.boostMeter };
  d.recover();
  const ev = d.events.splice(0);
  const c = d.car;
  const n = nearestTrack(c.x, c.z, {});
  const P = pose(n.s, 0, 0, {});
  const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
  check('recover puts the 4x4 back on the road centreline', n.dist < 0.05, `dist=${n.dist.toFixed(3)} s=${n.s.toFixed(1)}`);
  check('recover faces along the road and stops the car', fx * P.fx + fz * P.fz > 0.999 && c.speedAbs === 0, `align=${(fx * P.fx + fz * P.fz).toFixed(4)}`);
  check('recover keeps trip stats + nitro', Math.abs(c.odometer - kept.odo) < 1e-9 && Math.abs(c.driveTime - kept.time) < 1e-9 && c.boostMeter === kept.meter && c.topSpeed === kept.top,
    `odo=${c.odometer.toFixed(1)} t=${c.driveTime.toFixed(1)}`);
  check('recover emits recover event', ev.some((e) => e.type === 'recover' && e.where === 'road'), ev.map((e) => e.type).join(','));
  d.resetToSpawn();
  const ev2 = d.events.splice(0);
  const fresh = d.car; // _spawn() swaps in a new car object
  const spawn = pose(CFG.spawnS, 0, 0, {});
  check('resetToSpawn returns to the gate with a fresh trip',
    Math.abs(fresh.x - spawn.x) < 1e-9 && Math.abs(fresh.z - spawn.z) < 1e-9 && fresh.odometer === 0 && fresh.driveTime === 0
    && fresh.area === 'Base Camp' && ev2.some((e) => e.type === 'recover' && e.where === 'spawn'),
    `x=${fresh.x.toFixed(2)} z=${fresh.z.toFixed(2)} ${fresh.area}`);
}
{
  const spots = {
    'Base Camp': [50, 166], 'Temple Ruins': [20, -68], 'Waterfall': [-104, -163],
    'Tiki Lagoon': [22, 38], 'Canopy Bridge': [pose(640).x, pose(640).z], 'River Run': [pose(786).x, pose(786).z],
  };
  let allOk = true; const bad = [];
  for (const name of PLACES) {
    const sp = spots[name];
    const got = sp ? areaAt(sp[0], sp[1]) : '(no spot)';
    if (got !== name) { allOk = false; bad.push(`${name}->${got}`); }
  }
  check('all six named places resolve in areaAt', allOk, bad.join(' '));
  check('unmarked forest + plain road fall back to generic areas', areaAt(160, -180) === 'Deep Jungle' && areaAt(pose(200).x, pose(200).z) === 'Old Jungle Road',
    `${areaAt(160, -180)} / ${areaAt(pose(200).x, pose(200).z)}`);
}

// ============================================================ HUD formatters
console.log('\nHUD formatting');
check('fmtTime 1 decimal', fmtTime(7.34, 1) === '0:07.3' && fmtTime(59.96, 1) === '1:00.0' && fmtTime(125.27, 1) === '2:05.3', fmtTime(125.27, 1));
check('fmtTime 2 decimals', fmtTime(62.47, 2) === '1:02.47' && fmtTime(0, 2) === '0:00.00');
check('fmtDist metres then km', fmtDist(0) === '0 m' && fmtDist(999.4) === '999 m' && fmtDist(1000) === '1.00 km' && fmtDist(1234) === '1.23 km', fmtDist(1234));
check('fmtTime handles missing values', fmtTime(null, 1) === '--:--.-' && fmtDist(NaN) === '0 m');

// ============================================================ 90-second cruise (road + bridge + pads + zones)
console.log('\n90 s road cruise');
{
  const d = new Drive(); d.start(); d.events.length = 0;
  const c = d.car;
  const seen = {};
  const found = new Set();
  let bumps = 0, offFrames = 0, wetFrames = 0, maxDist = 0, minEdgeDry = Infinity, maxBoost = 0, maxSp = 0, nan = false;
  const t0 = Date.now();
  const dt = 1 / 60;
  for (let i = 0; i < 60 * 90; i++) {
    const inp = cruiseInputs(d);
    d.input.throttle = inp.throttle; d.input.steer = inp.steer; d.input.ebrake = false; d.input.boost = false;
    d.step(dt);
    for (const e of d.events) {
      const k = e.type + (e.source ? ':' + e.source : '');
      seen[k] = (seen[k] || 0) + 1;
      if (e.type === 'bump') bumps++;
    }
    d.events.length = 0;
    const r = roadOffset(c.x, c.z);
    const n = nearestTrack(c.x, c.z, {});
    const onDeck = n.s > T.bridgeStart - 1.5 && n.s < T.bridgeEnd + 1.5 && n.dist < T.halfWidth - 0.8;
    const w = waterEdge(c.x, c.z);
    if (!onDeck) { minEdgeDry = Math.min(minEdgeDry, w); if (w < 1.0) wetFrames++; }
    if (c.offRoad > 0.5) offFrames++;
    maxDist = Math.max(maxDist, r.dist);
    maxBoost = Math.max(maxBoost, c.boostTimer > 0.05 ? c.speedAbs : 0);
    maxSp = Math.max(maxSp, c.speedAbs);
    if (!isFinite(c.x) || !isFinite(c.z) || !isFinite(c.y) || !isFinite(c.yaw) || !isFinite(c.speed)) nan = true;
    if (PLACES.includes(c.area)) found.add(c.area);
  }
  const ms = Date.now() - t0;
  check('90 s cruise completes with finite state', !nan && c.driveTime > 89.9 && c.odometer > 2000, `odo=${c.odometer.toFixed(0)} m t=${c.driveTime.toFixed(1)} s (${ms} ms)`);
  check('cruise stays on the road / bridge the whole way', offFrames === 0 && maxDist <= 8, `offFrames=${offFrames} maxDist=${maxDist.toFixed(1)}`);
  check('cruise never touches the water off the deck', wetFrames === 0 && minEdgeDry > 5, `wetFrames=${wetFrames} minEdge=${minEdgeDry.toFixed(1)}`);
  check('cruise has zero bumps', bumps === 0, String(bumps));
  check('turbo strips fire during the cruise', (seen['boost:pad'] || 0) >= 8, `pads=${seen['boost:pad'] || 0}`);
  check('boosted top speed respects the 215.6 km/h limit', kmh(maxBoost) > 190 && kmh(maxBoost) <= kmh(CFG.maxSpeed * CFG.boostMultiplier) + 0.3, kmh(maxBoost).toFixed(1) + ' km/h');
  check('cruise visits road + bridge and finds at least 4 places', found.size >= 4 && found.has('Canopy Bridge') && found.has('River Run'),
    `${found.size}/6: ${[...found].join(', ')}`);
  check('zone changes are emitted while driving', (seen.zone || 0) >= 6, `zones=${seen.zone || 0}`);
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nall rule checks passed');
process.exit(failed ? 1 : 0);
