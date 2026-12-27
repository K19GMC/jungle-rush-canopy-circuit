// Trackside props: signs, boost pads, mud slicks, golden idols and the waterfall.
import * as THREE from 'three';
import { PAL } from './config.js';
import { TRACK as T, pose } from './track.js';
import { wbox, wball, tbox, tball, fquad, trackM, flatM, worldM, scaleM, GeoBuilder, G_BOX, G_SPHERE, G_CIRCLE, G_ICO, G_DODE } from './geo.js';
import { heightAt, WATER_Y } from './terrain.js';
import * as TX from './textures.js';

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// ------------------------------------------------------------------ signs
export function buildSigns(scene, B, mats) {
  const P = {};
  for (const sign of T.signs) {
    tbox(B.gold, sign.s, sign.lat, sign.height, sign.width + 0.55, 2.8, 0.36, PAL.gold);
    const g = new THREE.Group();
    trackM(sign.s, sign.lat, 0).decompose(g.position, g.quaternion, g.scale);
    const tex = TX.makeSignTexture(sign.text, { w: 768, h: 180, size: 82 });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
    const geo = new THREE.PlaneGeometry(sign.width, 2.25);
    const f = new THREE.Mesh(geo, mat); f.position.set(0, sign.height, 0.21);
    const b = new THREE.Mesh(geo, mat); b.position.set(0, sign.height, -0.21); b.rotation.y = Math.PI;
    g.add(f, b);
    scene.add(g);
    // Posts stand just outside the board edges so they never cover the lettering.
    for (const off of [-1, 1]) {
      pose(sign.s, sign.lat + off * (sign.width * 0.5 + 0.55), 0, P);
      const top = P.y + sign.height + 1.62;
      const bottom = heightAt(P.x, P.z) - 0.6;
      wbox(B.std, P.x, (top + bottom) * 0.5, P.z, 0.52, top - bottom, 0.52, PAL.woodDark);
      wbox(B.std, P.x, top + 0.04, P.z, 0.7, 0.22, 0.7, PAL.woodLight);
      wball(B.neon, P.x, top + 0.4, P.z, 0.74, 0.74, 0.74, PAL.gold);
    }
  }
}

// ------------------------------------------------------------------ boost pads
export function buildPads(scene) {
  const padTex = canvasTex(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#062a2d';
    rr(g, 4, 4, w - 8, h - 8, 34); g.fill();
    g.strokeStyle = '#7ff2ee'; g.lineWidth = 8; rr(g, 8, 8, w - 16, h - 16, 30); g.stroke();
    const cols = ['#4ce4e0', '#ffd23f', '#4ce4e0'];
    for (let k = 0; k < 3; k++) {
      const y = 398 - k * 132;
      g.strokeStyle = cols[k]; g.lineWidth = 30; g.lineJoin = 'miter'; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(54, y); g.lineTo(128, y - 72); g.lineTo(202, y); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(64, y - 12); g.lineTo(128, y - 76); g.lineTo(192, y - 12); g.stroke();
    }
    g.fillStyle = 'rgba(244,255,248,0.9)'; g.fillRect(20, 44, 6, 424); g.fillRect(230, 44, 6, 424);
  });
  const padMat = new THREE.MeshBasicMaterial({ map: padTex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const glowMat = new THREE.MeshBasicMaterial({ map: TX.makeGlowTexture(), color: 0x4ce4e0, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const plane = new THREE.PlaneGeometry(1, 1);
  for (const [s, lane, w] of T.pads) {
    const base = new THREE.Mesh(plane, padMat);
    scaleM(flatM(s, lane, 0.06), w * 2.0, 5.7, 1).decompose(base.position, base.quaternion, base.scale);
    base.renderOrder = 2;
    scene.add(base);
    const glow = new THREE.Mesh(plane, glowMat);
    scaleM(flatM(s, lane, 0.1), w * 4.2, 9.6, 1).decompose(glow.position, glow.quaternion, glow.scale);
    glow.renderOrder = 3;
    scene.add(glow);
  }
  return {
    update(time) { glowMat.opacity = 0.26 + 0.12 * Math.sin(time * 4.2); },
  };
}

// ------------------------------------------------------------------ mud slicks
export function buildMuds(B) {
  for (const [s, lane, w] of T.muds) {
    fquad(B.mud, s, lane, 0.035, w * 1.075, 2.75, PAL.mud);
    fquad(B.mud, s - 1.35, lane - 0.7, 0.042, 1.65, 1.8, PAL.mudLight);
    fquad(B.mud, s + 1.4, lane + 0.6, 0.042, 1.4, 1.55, '#3d2515');
    for (const [os, ol, d] of [[-1.9, 1.2, 1.1], [1.8, -1.3, 0.9], [0.2, 1.5, 0.7]]) {
      B.mud.add(G_SPHERE, scaleM(flatM(s + os, lane + ol, 0.16), d, d, d * 0.45), PAL.mudLight);
    }
    // a couple of glossy highlights
    fquad(B.mud, s + 0.9, lane - 1.2, 0.048, 0.55, 0.9, '#7a5434');
  }
}

// ------------------------------------------------------------------ golden idols
export function buildIdols(scene) {
  const ig = new GeoBuilder();
  ig.add(G_BOX, scaleM(worldM(0, 0, 0), 1.15, 1.35, 0.65), PAL.gold);
  ig.add(G_BOX, scaleM(worldM(0, -0.12, 0), 1.5, 0.2, 0.78), '#ffe66b');
  ig.add(G_SPHERE, scaleM(worldM(0, 1.08, 0), 0.95, 0.95, 0.95), '#ffe66b');
  ig.add(G_BOX, scaleM(worldM(0, 0.35, 0.34), 0.5, 0.3, 0.12), '#fff2a8');
  const geo = ig.build();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.5, emissive: 0xffb81e, emissiveIntensity: 0.42 });
  const glowMat = new THREE.SpriteMaterial({ map: TX.makeGlowTexture(), color: 0xffd23f, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const P = {};
  const idols = [];
  T.idols.forEach(([s, lane], i) => {
    pose(s, lane, 0, P);
    const g = new THREE.Group();
    g.position.set(P.x, P.y + 2.15, P.z);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    const sprite = new THREE.Sprite(glowMat);
    sprite.scale.set(4.8, 4.8, 1);
    g.add(mesh, sprite);
    scene.add(g);
    idols.push({ group: g, mesh, baseY: P.y + 2.15, phase: i * 0.9 });
  });
  return idols;
}

// ------------------------------------------------------------------ waterfall + cliff
export function buildWaterfall(scene, B) {
  const cx = -104, cz = -184;
  const rocks = [
    [0, 9, 0, 40, 24, 13, '#5b6459'], [-15, 14, 2, 14, 15, 12, '#7a8172'], [15, 12, 1, 15, 17, 11, '#7a8172'],
    [-4, 23, 1, 18, 12, 10, '#7a8172'], [7, 20, -1, 11, 10, 9, '#5b6459'], [-22, 5, 4, 13, 12, 11, '#6b7367'],
    [23, 4, 3, 12, 11, 10, '#6b7367'], [2, 2, 6, 16, 7, 9, '#5b6459'],
  ];
  for (const [dx, dy, dz, sx, sy, sz, c] of rocks) wball(B.std, cx + dx, dy, cz + dz, sx, sy, sz, c, G_ICO);
  // mossy boulders at the pool rim
  for (const [x, y, z, d, c] of [[-124, -1.4, -176, 5, '#6b7367'], [-86, -1.6, -178, 4.2, '#7a8172'], [-116, -1.5, -150, 3.6, '#6b7367'], [-92, -1.5, -152, 3.0, '#7a8172']]) {
    wball(B.std, x, y, z, d, d * 0.8, d, c, G_ICO);
  }

  const fallTex = canvasTex(128, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#a9f1f4'); grd.addColorStop(0.5, '#63d5e6'); grd.addColorStop(1, '#c9f8ff');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const rng = (() => { let a = 99; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
    for (let i = 0; i < 26; i++) {
      const x = rng() * w, sw = 3 + rng() * 10, a = 0.25 + rng() * 0.6;
      g.fillStyle = rng() > 0.4 ? `rgba(255,255,255,${a})` : `rgba(190,246,255,${a})`;
      g.fillRect(x, 0, sw, h);
    }
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(0, 0, w, 26);
  });
  fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping; fallTex.repeat.set(1, 1);
  const fallMat = new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0.94, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 22.5), fallMat);
  sheet.position.set(cx, 13.4, cz + 7.15);
  scene.add(sheet);
  const core = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 21.5), new THREE.MeshBasicMaterial({ color: 0xe8fdff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  core.position.set(cx - 1.2, 14.0, cz + 7.5);
  scene.add(core);
  const lip = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 3.0), new THREE.MeshBasicMaterial({ color: 0x9feaf5, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  lip.rotation.x = -Math.PI / 2; lip.position.set(cx, 24.5, cz + 8.6);
  scene.add(lip);

  const mistTex = TX.makeMistTexture();
  const mist = [];
  for (const [dx, dy, dz, d] of [[-4, 1.6, 8.2, 8.5], [3.5, 1.2, 8.8, 7.2], [0, 3.0, 8.4, 6.0], [-7, 2.0, 7.4, 5.2], [6, 2.4, 7.0, 5.0], [1, 5.2, 7.6, 4.4]]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: 0.5, depthWrite: false, color: 0xf2fdff }));
    sp.position.set(cx + dx, dy, cz + dz); sp.scale.set(d, d * 0.8, 1);
    sp.userData = { bx: cx + dx, by: dy, bz: cz + dz, ph: mist.length * 1.3 };
    scene.add(sp); mist.push(sp);
  }
  return {
    update(dt, time) {
      fallTex.offset.y = (fallTex.offset.y - dt * 1.15) % 1;
      core.material.opacity = 0.45 + 0.15 * Math.sin(time * 9.0);
      for (const m of mist) {
        const u = m.userData;
        m.position.x = u.bx + Math.sin(time * 0.5 + u.ph) * 1.1;
        m.position.y = u.by + Math.sin(time * 0.9 + u.ph * 2.0) * 0.45;
        m.material.opacity = 0.36 + 0.14 * Math.sin(time * 1.4 + u.ph);
      }
    },
  };
}
