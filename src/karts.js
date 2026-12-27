// Kart models: the hero karts use smooth, beveled bodywork split across clear-coat paint, metallic
// gold, matte hardware and HDR emissive meshes, with shared smooth wheels and clear-coat paint.
import * as THREE from 'three';
import { pose, wrapS } from './track.js';
import { clamp, shade, GeoBuilder, G_BOX, G_SPHERE, G_CYL_X, G_CYL_Z, G_CONE, roundedBoxGeometry, worldM, scaleM } from './geo.js';
import * as TX from './textures.js';

const TIRE = '#121716', CREAM = '#f7f1df', GOLD = '#ffd23f', METAL = '#aebbb4', SKIN = '#e8b88a';
const INK = '#141d1a', LEATHER = '#2b211a';

// Cache beveled boxes by their real dimensions so the whole grid shares one geometry per part.
const RBOX = new Map();
function rbox(sx, sy, sz, r = 0.16, seg = 4) {
  const key = `${sx.toFixed(3)}|${sy.toFixed(3)}|${sz.toFixed(3)}|${r.toFixed(3)}|${seg}`;
  let g = RBOX.get(key);
  if (!g) { g = roundedBoxGeometry(sx, sy, sz, r, seg).toNonIndexed(); RBOX.set(key, g); }
  return g;
}
function addRBox(b, x, y, z, sx, sy, sz, r, color, ry = 0) {
  b.add(rbox(sx, sy, sz, r), worldM(x, y, z, ry), color);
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

  // Dual-lobe clear-coat car paint: metallic flake base under a glossy clearcoat layer.
  const paintMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.4, metalness: 0.42,
    clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.05,
  });
  const trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.32, envMapIntensity: 0.9 });
  const goldMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.3, metalness: 0.95, clearcoat: 0.3, clearcoatRoughness: 0.12, envMapIntensity: 1.1,
    emissive: new THREE.Color(0x3a2400), emissiveIntensity: 0.1,
  });
  // HDR emissive multiplier (>1) so tail lights, exhaust tips and headlights feed the bloom pass.
  const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  neonMat.color.setRGB(1.75, 1.75, 1.75);
  const flameMat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  flameMat.color.setRGB(1.75, 1.25, 0.8);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xc6f04a, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
  });
  ringMat.color.setRGB(0.95, 1.9, 0.42);
  const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3, envMapIntensity: 0.95 });

  // One shared smooth wheel: rounded slick tyre + cream spokes + gold hub, all in vertex colours.
  const wb = new GeoBuilder();
  addBall(wb, 0, 0, 0, 0.86, 1.84, 1.84, TIRE);
  addCylX(wb, 0, 0, 0, 0.84, 1.86, 1.86, TIRE);
  addCylX(wb, 0, 0, 0, 0.9, 0.66, 0.66, GOLD);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const m = new THREE.Matrix4().makeRotationX(a).multiply(new THREE.Matrix4().makeScale(0.92, 1.56, 0.2));
    wb.add(G_BOX, m, CREAM);
  }
  const wheelGeo = wb.build();

  // Boost flame: two outer cones and two hot cores merged; base sits at local z = 0 and flame points to +Z.
  const fb = new GeoBuilder();
  for (const sx of [-0.48, 0.48]) {
    fb.add(G_CONE, scaleM(worldM(sx, 0, 0.95, 0, Math.PI / 2, 0), 0.62, 1.9, 0.62), '#ff8a2a');
    fb.add(G_CONE, scaleM(worldM(sx, 0, 0.62, 0, Math.PI / 2, 0), 0.32, 1.24, 0.32), '#fff0b0');
  }
  const flameGeo = fb.build();

  SHARED = { paintMat, trimMat, goldMat, neonMat, flameMat, ringMat, wheelMat, wheelGeo, flameGeo };
  return SHARED;
}

function buildBody(racer) {
  const C = new THREE.Color(racer.color);
  const dark = shade(racer.color, 0.58);
  const light = C.clone().lerp(new THREE.Color(0xffffff), 0.22);
  const p = new GeoBuilder();   // clear-coat paint
  const t = new GeoBuilder();   // matte trim, leather, engine, rubber
  const g = new GeoBuilder();   // metallic gold
  const n = new GeoBuilder();   // HDR emissive lights & exhausts

  // ---- floor pan, chassis, nose cone
  addRBox(t, 0, 0.62, 0.05, 3.62, 0.3, 5.0, 0.1, INK);
  addRBox(p, 0, 1.04, 0.42, 2.35, 0.78, 2.65, 0.26, dark);
  addRBox(p, 0, 1.14, -1.78, 2.5, 0.64, 1.9, 0.26, C);
  addRBox(p, 0, 1.0, -2.82, 1.9, 0.46, 1.15, 0.2, C);
  addRBox(g, 0, 1.0, -3.3, 2.2, 0.3, 0.36, 0.1, GOLD);
  // ---- front wing with gold leading edge and uprights
  addRBox(p, 0, 0.72, -3.46, 4.25, 0.18, 0.78, 0.08, light);
  addRBox(g, 0, 0.82, -3.82, 4.32, 0.12, 0.14, 0.05, GOLD);
  for (const sx of [-1, 1]) addRBox(t, sx * 1.5, 0.88, -3.35, 0.16, 0.42, 0.5, 0.06, INK);

  // ---- side pods + gold strakes + pod supports
  for (const sx of [-1, 1]) {
    addRBox(p, sx * 2.0, 0.98, 0.28, 0.82, 0.72, 2.7, 0.28, C);
    addRBox(g, sx * 2.43, 1.02, 0.28, 0.12, 0.18, 2.25, 0.05, GOLD);
    addRBox(t, sx * 1.62, 0.86, -1.1, 0.22, 0.5, 1.1, 0.07, INK);
  }
  addRBox(t, 0, 0.82, 2.98, 4.0, 0.4, 0.52, 0.16, INK);

  // ---- engine block, gold intake stacks and chrome exhausts with glowing tips
  addRBox(t, 0, 1.5, 1.92, 1.3, 0.92, 1.0, 0.22, '#35433d');
  addRBox(g, 0, 2.02, 1.92, 0.95, 0.22, 0.78, 0.08, GOLD);
  for (const sx of [-0.3, 0.3]) addCylZ(g, sx, 2.2, 1.66, 0.2, 0.34, GOLD);
  for (const sx of [-0.48, 0.48]) {
    addCylZ(t, sx, 1.42, 2.62, 0.3, 1.5, METAL);
    addCylZ(n, sx, 1.42, 3.4, 0.4, 0.26, '#ff9438');
  }

  // ---- seat + driver (suit shares the clear-coat paint, visor is glossy trim)
  addRBox(t, 0, 1.33, 0.3, 1.8, 0.34, 1.3, 0.13, LEATHER);
  addRBox(t, 0, 1.86, 1.0, 1.9, 1.12, 0.42, 0.17, LEATHER);
  addRBox(p, 0, 2.04, 0.44, 1.24, 1.24, 0.86, 0.34, C);
  addRBox(p, 0, 2.47, 0.44, 1.66, 0.42, 0.86, 0.2, light);
  addBall(t, 0, 2.98, 0.12, 0.96, 0.98, 0.96, SKIN);
  addBall(p, 0, 3.22, 0.36, 1.3, 1.3, 1.32, C);
  addRBox(t, 0, 3.06, -0.27, 1.02, 0.34, 0.3, 0.12, '#0c1a1e');
  addRBox(g, 0, 3.86, 0.38, 0.24, 0.16, 1.1, 0.06, GOLD);
  addCylZ(t, 0, 1.86, -0.86, 0.12, 0.72, INK);
  const ringGeo = new THREE.TorusGeometry(0.36, 0.075, 8, 20).toNonIndexed();
  t.add(ringGeo, worldM(0, 1.98, -0.58, 0, -0.45, 0), INK);

  // ---- rear wing, end plates and supports
  addRBox(p, 0, 2.78, 2.5, 4.15, 0.2, 0.95, 0.08, light);
  addRBox(g, 0, 2.9, 2.5, 2.35, 0.12, 1.0, 0.05, GOLD);
  for (const sx of [-1, 1]) {
    addRBox(t, sx * 1.12, 2.34, 2.38, 0.18, 0.72, 0.24, 0.06, INK);
    addRBox(g, sx * 2.16, 2.62, 2.5, 0.17, 0.74, 1.12, 0.07, GOLD);
  }

  // ---- HDR lights: tail lights, headlights and glowing exhaust rings
  for (const sx of [-1, 1]) {
    addRBox(n, sx * 1.1, 1.78, 3.16, 0.46, 0.2, 0.12, 0.05, '#ff4636');
    addRBox(n, sx * 0.9, 1.16, -3.62, 0.38, 0.2, 0.12, 0.05, '#fff0c4');
  }

  return { paint: p.build(), trim: t.build(), gold: g.build(), neon: n.build() };
}

export function createKart(racer, glowTex, flameTex) {
  const S = shared();
  const root = new THREE.Group();
  root.name = 'kart-' + racer.id;

  const body = buildBody(racer);
  const shell = new THREE.Mesh(body.paint, S.paintMat);
  shell.castShadow = true; shell.receiveShadow = false;
  const trim = new THREE.Mesh(body.trim, S.trimMat);
  trim.castShadow = true; trim.receiveShadow = false;
  const gold = new THREE.Mesh(body.gold, S.goldMat);
  gold.castShadow = true; gold.receiveShadow = false;
  const neon = new THREE.Mesh(body.neon, S.neonMat);
  neon.castShadow = false; neon.receiveShadow = false;
  root.add(shell, trim, gold, neon);

  // ---- wheels (pivot steers, inner spin rotates the single wheel mesh)
  const wheels = [];
  for (const [name, wx, wz] of [['FL', -2.15, -1.75], ['FR', 2.15, -1.75], ['RL', -2.15, 1.75], ['RR', 2.15, 1.75]]) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.94, wz);
    const spin = new THREE.Group();
    const wheel = new THREE.Mesh(S.wheelGeo, S.wheelMat);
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
  const flameGlowMat = new THREE.SpriteMaterial({
    map: flameTex, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  flameGlowMat.color.setRGB(1.8, 1.15, 0.55);
  const flameGlow = new THREE.Sprite(flameGlowMat);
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
    if (r.ebrakeActive) {
      roll += clamp(laneVel * 0.02, -0.08, 0.08);
      yawExtra = -(r.ebrakeDir || 0) * 0.24;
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
