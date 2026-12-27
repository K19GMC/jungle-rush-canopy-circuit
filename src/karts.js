// Kart models: every kart's bodywork is merged into two vertex-coloured meshes (lit shell + neon bits)
// with four single-mesh wheels, so the whole grid stays light on draw calls.
import * as THREE from 'three';
import { pose, wrapS } from './track.js';
import { clamp, shade, GeoBuilder, G_BOX, G_SPHERE, G_CYL_X, G_CYL_Z, G_CONE, worldM, scaleM } from './geo.js';
import * as TX from './textures.js';

const TIRE = '#131917', CREAM = '#f7f1df', GOLD = '#ffd23f', METAL = '#b8c3bc', SKIN = '#e8b88a';

function addBox(b, x, y, z, sx, sy, sz, color) {
  b.add(G_BOX, scaleM(worldM(x, y, z), sx, sy, sz), color);
}
function addBall(b, x, y, z, dx, dy, dz, color) {
  b.add(G_SPHERE, scaleM(worldM(x, y, z), dx, dy, dz), color);
}
function addCylZ(b, x, y, z, dia, len, color) {
  b.add(G_CYL_Z, scaleM(worldM(x, y, z), dia, dia, len), color);
}
function addCylX(b, x, y, z, len, dia, color) {
  b.add(G_CYL_X, scaleM(worldM(x, y, z), len, dia, dia), color);
}

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;

  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.2 });
  const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const flameMat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.92,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xc6f04a, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
  });

  // One shared wheel geometry: tyre + cream cross spokes + gold hub, all in vertex colours.
  const wb = new GeoBuilder();
  wb.add(G_CYL_X, scaleM(worldM(0, 0, 0), 0.84, 1.85, 1.85), TIRE);
  addBox(wb, 0, 0, 0, 0.9, 0.24, 1.62, CREAM);
  addBox(wb, 0, 0, 0, 0.9, 1.62, 0.24, CREAM);
  addCylX(wb, 0, 0, 0, 0.94, 0.5, GOLD);
  const wheelGeo = wb.build();

  // Boost flame: two outer cones and two hot cores merged; base sits at local z = 0 and flame points to +Z.
  const fb = new GeoBuilder();
  for (const sx of [-0.48, 0.48]) {
    fb.add(G_CONE, scaleM(worldM(sx, 0, 0.95, 0, Math.PI / 2, 0), 0.62, 1.9, 0.62), '#ff8a2a');
    fb.add(G_CONE, scaleM(worldM(sx, 0, 0.62, 0, Math.PI / 2, 0), 0.32, 1.24, 0.32), '#fff0b0');
  }
  const flameGeo = fb.build();

  SHARED = { bodyMat, neonMat, flameMat, ringMat, wheelGeo, flameGeo };
  return SHARED;
}

function buildBody(racer) {
  const C = new THREE.Color(racer.color);
  const dark = shade(racer.color, 0.62);
  const light = C.clone().lerp(new THREE.Color(0xffffff), 0.2);
  const b = new GeoBuilder();   // lit shell
  const n = new GeoBuilder();   // self-lit bits (basic material)

  // ---- floor, chassis, nose, pods
  addBox(b, 0, 0.68, 0.05, 3.7, 0.32, 5.2, '#202b27');
  addBox(b, 0, 1.05, 0.15, 3.1, 0.82, 4.2, dark);
  addBox(b, 0, 1.14, -2.0, 2.55, 0.62, 1.95, C);
  addBox(b, 0, 1.02, -2.95, 1.85, 0.42, 0.72, GOLD);
  addBox(b, 0, 0.73, -3.32, 4.25, 0.34, 0.48, '#202b27');
  addBox(b, 0, 0.94, -3.3, 3.55, 0.18, 0.56, GOLD);
  addBox(b, 0, 0.8, 2.92, 4.15, 0.4, 0.5, '#202b27');
  for (const sx of [-2.02, 2.02]) {
    addBox(b, sx, 0.98, 0.15, 0.7, 0.7, 2.65, C);
    addBox(b, sx + Math.sign(sx) * 0.39, 1.0, 0.15, 0.12, 0.22, 2.3, GOLD);
  }

  // ---- seat + driver
  addBox(b, 0, 1.31, 0.32, 1.75, 0.36, 1.25, '#2b211a');
  addBox(b, 0, 1.86, 0.98, 1.85, 1.05, 0.42, '#2b211a');
  addBox(b, 0, 2.02, 0.42, 1.2, 1.22, 0.82, C);
  addBox(b, 0, 2.46, 0.42, 1.62, 0.42, 0.8, light);
  addBall(b, 0, 2.98, 0.12, 0.98, 0.98, 0.98, SKIN);
  addBall(b, 0, 3.23, 0.36, 1.34, 1.34, 1.34, C);
  addBox(b, 0, 3.2, -0.27, 1.0, 0.3, 0.3, '#10211d');
  addBox(b, 0, 3.86, 0.38, 0.26, 0.16, 1.15, GOLD);
  addBox(b, 0, 1.72, -0.28, 0.12, 0.12, 0.66, '#202b27');
  addCylZ(b, 0, 1.94, -0.5, 0.9, 0.16, '#202b27');

  // ---- engine + exhausts
  addBox(b, 0, 1.52, 1.95, 1.15, 0.9, 0.9, '#35433d');
  addBox(b, 0, 2.05, 1.95, 0.8, 0.24, 0.8, GOLD);
  for (const sx of [-0.48, 0.48]) {
    addCylZ(b, sx, 1.42, 2.62, 0.3, 1.45, METAL);
    addCylZ(n, sx, 1.42, 3.38, 0.38, 0.28, '#ff8a3c');   // glowing exhaust tip
  }

  // ---- wing + lights
  addBox(b, 0, 2.72, 2.45, 4.2, 0.26, 0.95, light);
  addBox(b, 0, 2.87, 2.45, 2.3, 0.14, 0.99, GOLD);
  for (const sx of [-1, 1]) {
    addBox(b, sx, 2.3, 2.3, 0.2, 0.9, 0.25, '#202b27');
    addBox(b, sx * 2.16, 2.6, 2.45, 0.22, 0.72, 1.12, GOLD);
    addBox(n, sx * 1.1, 1.72, 3.2, 0.42, 0.22, 0.14, '#ff4c3e');     // tail lights
    addBox(n, sx * 0.95, 1.2, -2.98, 0.34, 0.2, 0.14, '#fff2b0');   // head lights
  }

  return { shell: b.build(), neon: n.build() };
}

export function createKart(racer, glowTex, flameTex) {
  const S = shared();
  const root = new THREE.Group();
  root.name = 'kart-' + racer.id;

  const body = buildBody(racer);
  const shell = new THREE.Mesh(body.shell, S.bodyMat);
  shell.castShadow = true; shell.receiveShadow = false;
  const neon = new THREE.Mesh(body.neon, S.neonMat);
  neon.castShadow = false; neon.receiveShadow = false;
  root.add(shell, neon);

  // ---- wheels (pivot steers, inner spin rotates the single wheel mesh)
  const wheels = [];
  for (const [name, wx, wz] of [['FL', -2.15, -1.75], ['FR', 2.15, -1.75], ['RL', -2.15, 1.75], ['RR', 2.15, 1.75]]) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.94, wz);
    const spin = new THREE.Group();
    const wheel = new THREE.Mesh(S.wheelGeo, S.bodyMat);
    wheel.castShadow = true; wheel.receiveShadow = false;
    spin.add(wheel);
    pivot.add(spin);
    root.add(pivot);
    wheels.push({ name, pivot, spin, front: name[0] === 'F' });
  }

  // ---- boost flames + glow
  const flame = new THREE.Mesh(S.flameGeo, S.flameMat);
  flame.position.set(0, 1.42, 3.44);
  flame.visible = false;
  flame.frustumCulled = false;
  root.add(flame);
  const flameGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: flameTex, color: 0xffb040, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  flameGlow.position.set(0, 1.6, 4.3);
  flameGlow.scale.set(5.2, 4.2, 1);
  root.add(flameGlow);

  // ---- selection ring for the player's kart (opponents get a floating name tag instead)
  if (racer.isHuman) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.55, 32), S.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.09;
    ring.renderOrder = 3;
    root.add(ring);
  }
  const tagTex = TX.makeNameTexture(racer.name, racer.color, racer.isHuman);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, transparent: true, depthWrite: false, toneMapped: false }));
  tag.scale.set(racer.isHuman ? 4.8 : 4.0, racer.isHuman ? 1.2 : 1.0, 1);
  tag.position.set(0, 5.0, 0);
  tag.renderOrder = 6;
  tag.visible = !racer.isHuman;
  root.add(tag);

  return {
    id: racer.id, group: root, wheels, flames: [flame], flameGlow, tag,
    vis: { d: racer.d, lane: racer.lane, prevLane: racer.lane, speed: racer.speed, wheelSpin: 0, steer: 0, flame: 0 },
  };
}

const _P = {}, _r = new THREE.Vector3(), _u = new THREE.Vector3(), _b = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();

// Poses every kart from the authoritative race state.
export function updateKarts(karts, race, time, dt) {
  for (const r of race.racers) {
    const k = karts[r.id - 1];
    if (!k) continue;
    const v = k.vis;
    // snap after restarts / teleports, otherwise blend gently for smooth motion
    if (Math.abs(r.d - v.d) > 25 || Math.abs(r.lane - v.lane) > 8) {
      v.d = r.d; v.lane = r.lane; v.prevLane = r.lane; v.speed = r.speed;
    } else {
      v.d += (r.d - v.d) * Math.min(1, dt * 24);
      v.lane += (r.lane - v.lane) * Math.min(1, dt * 20);
      v.speed += (r.speed - v.speed) * Math.min(1, dt * 14);
    }
    const laneVel = (v.lane - v.prevLane) / Math.max(dt, 0.001);
    v.prevLane = v.lane;
    v.wheelSpin = (v.wheelSpin + v.speed * dt / 0.925) % (Math.PI * 2);
    const steerTarget = -clamp(laneVel * 0.06, -0.45, 0.45);
    v.steer += (steerTarget - v.steer) * Math.min(1, dt * 12);
    const boosting = r.boostTimer > 0 && !r.finished;
    v.flame += ((boosting ? 1 : 0) - v.flame) * Math.min(1, dt * 9);

    const s = wrapS(v.d);
    pose(s, v.lane, 0, _P);
    _r.set(_P.rx, _P.ry, _P.rz); _u.set(_P.ux, _P.uy, _P.uz); _b.set(-_P.fx, -_P.fy, -_P.fz);
    _m.makeBasis(_r, _u, _b);
    _q.setFromRotationMatrix(_m);

    let roll = clamp(laneVel * 0.026, -0.2, 0.2);
    let yawExtra = 0;
    if (r.driftActive) {
      roll += clamp(laneVel * 0.02, -0.08, 0.08);
      yawExtra = -(r.driftDir || 0) * 0.24;
    }
    const pitch = boosting ? 0.04 : 0;
    const bounce = Math.sin(time * 16 + r.id * 1.7) * 0.018 * clamp(v.speed / 60, 0, 1) + (r.slowTimer > 0 ? Math.sin(time * 38 + r.id) * 0.035 : 0);
    _e.set(pitch, yawExtra, roll, 'YXZ');
    _q2.setFromEuler(_e);
    k.group.quaternion.copy(_q).multiply(_q2);
    k.group.position.set(_P.x, _P.y + bounce, _P.z);

    for (const w of k.wheels) {
      w.pivot.rotation.y = w.front ? v.steer : 0;
      w.spin.rotation.x = -v.wheelSpin;
    }

    const fl = v.flame;
    for (let i = 0; i < k.flames.length; i++) {
      const f = k.flames[i];
      f.visible = fl > 0.03;
      if (f.visible) {
        const flick = 0.82 + 0.18 * Math.sin(time * 46 + i * 2.1 + r.id);
        f.scale.set(0.78 + 0.28 * fl, 0.78 + 0.28 * fl, fl * 1.3 * flick);
      }
    }
    k.flameGlow.material.opacity = 0.75 * fl;
    const gs = 0.75 + 0.35 * fl + 0.08 * Math.sin(time * 30 + r.id);
    k.flameGlow.scale.set(5.2 * gs, 4.2 * gs, 1);
    k.tag.visible = !r.isHuman;
  }
}
