// Road ribbon, curbs, start/finish gate, canopy bridge and banners.
import * as THREE from 'three';
import { PAL } from './config.js';
import { TRACK as T, pose, wrapS } from './track.js';
import { clamp, lerp, smoothstep, wbox, wball, wcylY, tbox, tball, trackM, flatM, worldM, scaleM, GeoBuilder, G_BOX, G_SPHERE } from './geo.js';
import * as TX from './textures.js';
import { dress } from './materials.js';

const SP = T.spacing, N = T.count, L = T.length;
export const B0 = Math.round(T.bridgeStart / SP);
export const B1 = Math.round(T.bridgeEnd / SP);

// Builds a triangle strip between two lateral offsets along a list of sample-index ranges.
function ribbonGeometry(ranges, latA, latB, yA, yB, colorFn, uvFn) {
  const pos = [], col = [], uv = [];
  const P = {};
  const push = (s, lat, y) => { pose(s, lat, y, P); pos.push(P.x, P.y, P.z); };
  for (const [i0, i1] of ranges) {
    for (let i = i0; i < i1; i++) {
      const s0 = i * SP, s1 = (i + 1) * SP;
      const c = colorFn(i);
      push(s0, latA, yA); push(s0, latB, yB); push(s1, latB, yB);
      push(s0, latA, yA); push(s1, latB, yB); push(s1, latA, yA);
      for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
      if (uvFn) {
        const a = uvFn(i, 0), b = uvFn(i, 1), c2 = uvFn(i + 1, 1), d = uvFn(i + 1, 0);
        uv.push(a[0], a[1], b[0], b[1], c2[0], c2[1], a[0], a[1], c2[0], c2[1], d[0], d[1]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (uvFn) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function makeStartTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 96;
  const g = c.getContext('2d');
  for (let r = 0; r < 2; r++) for (let q = 0; q < 12; q++) {
    g.fillStyle = (r + q) % 2 === 0 ? PAL.cream : '#1b2421';
    g.fillRect(q * (1024 / 12), r * 48, 1024 / 12 + 1, 49);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function buildRoad(scene, B, mats, lib) {
  const stone = { light: new THREE.Color('#d7b47c'), dark: new THREE.Color('#c39a62') };
  const red = new THREE.Color('#e54b42'), cream = new THREE.Color('#f7f1df');
  const goldDeep = new THREE.Color('#e8a521');
  const stoneRanges = [[0, B0 - 1], [B1, N]];
  const bridgeRanges = [[B0, B1]];
  const chunkColor = (i) => ((Math.floor(i / 2) % 2) === 0 ? stone.light : stone.dark);
  const curbColor = (i) => ((Math.floor(i / 2) % 2) === 0 ? red : cream);

  // Stone road deck: world-scaled UVs so the paver / puddle / roughness maps line up along the lap.
  const roadUv = (i, side) => [side === 0 ? 0 : 3.0, (i * SP) / 8.0];
  const roadMat = dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0.0, envMapIntensity: 1.15 }), lib.stone, { normalScale: 1.2, aoIntensity: 1.0 });
  const road = new THREE.Mesh(ribbonGeometry(stoneRanges, -12.3, 12.3, 0, 0, chunkColor, roadUv), roadMat);
  road.receiveShadow = true; road.castShadow = false;
  scene.add(road);

  // Wooden bridge deck with plank texture
  const deckTex = TX.makeDeckTexture();
  const deckMat = dress(new THREE.MeshStandardMaterial({ map: deckTex, roughness: 1.0, metalness: 0.0, color: 0xffffff, envMapIntensity: 0.6 }), lib.wood, { detail: false, normalScale: 1.15, aoIntensity: 1.0 });
  const bridgeDeck = new THREE.Mesh(
    ribbonGeometry(bridgeRanges, -12.3, 12.3, 0, 0, () => cream, (i, side) => [side === 0 ? 0 : 2.4, (i * SP) / 12]),
    deckMat
  );
  bridgeDeck.receiveShadow = true; bridgeDeck.castShadow = true;
  scene.add(bridgeDeck);

  // Curbs: raised red / cream blocks on both sides
  const curbMat = dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.7 }), lib.stone, { detail: false, normalScale: 0.85, aoIntensity: 0.8 });
  const curbUv = (i, side) => [side * 0.4, (i * SP) / 4.0];
  const curbGeos = [
    ribbonGeometry(stoneRanges, 11.775, 14.325, 0.43, 0.43, curbColor, curbUv),
    ribbonGeometry(stoneRanges, -14.325, -11.775, 0.43, 0.43, curbColor, curbUv),
    ribbonGeometry(stoneRanges, 11.775, 11.775, 0.0, 0.43, curbColor, curbUv),
    ribbonGeometry(stoneRanges, -11.775, -11.775, 0.43, 0.0, curbColor, curbUv),
    ribbonGeometry(stoneRanges, 14.325, 14.325, 0.43, -0.95, curbColor, curbUv),
    ribbonGeometry(stoneRanges, -14.325, -14.325, -0.95, 0.43, curbColor, curbUv),
  ];
  for (const g of curbGeos) {
    const m = new THREE.Mesh(g, curbMat);
    m.receiveShadow = true; m.castShadow = false;
    scene.add(m);
  }

  // Gold lane trim just inside the curbs
  const trimMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.24, metalness: 1.0, clearcoat: 0.4, clearcoatRoughness: 0.1, envMapIntensity: 1.5, emissive: 0x3a2600, emissiveIntensity: 0.22 });
  for (const [a, b] of [[11.18, 11.52], [-11.52, -11.18]]) {
    const m = new THREE.Mesh(ribbonGeometry(stoneRanges, a, b, 0.07, 0.07, () => goldDeep), trimMat);
    m.receiveShadow = true;
    scene.add(m);
  }

  // Start / finish checker strip at s = 0
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(23.0, 2.25),
    dress(new THREE.MeshStandardMaterial({ map: makeStartTexture(), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), lib.stone, { detail: false, normalScale: 0.8 })
  );
  {
    const m = scaleM(flatM(0, 0, 0.045), 1, 1, 1);
    m.decompose(startLine.position, startLine.quaternion, startLine.scale);
    startLine.receiveShadow = true;
    scene.add(startLine);
  }

  // Grid boxes painted behind the line
  const gridMat = new THREE.MeshBasicMaterial({ color: 0xf7f1df, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const gridGeo = new THREE.PlaneGeometry(4.3, 5.4);
  for (let id = 0; id < 8; id++) {
    const gp = [5, 7, 3, 1, 2, 4, 6, 8][id];
    const row = Math.floor((gp - 1) / 2), col = (gp - 1) % 2;
    const gd = -10 - row * 7.6, glane = col === 0 ? -3.2 : 3.2;
    const box = new THREE.Mesh(gridGeo, gridMat);
    scaleM(flatM(gd, glane, 0.04), 1, 1, 1).decompose(box.position, box.quaternion, box.scale);
    box.renderOrder = 1;
    scene.add(box);
  }
}

// ------------------------------------------------------------------ start / finish gate
export function buildGate(scene, mats, lib) {
  const gm = trackM(0, 0, 0);
  const gate = new THREE.Group();
  gm.decompose(gate.position, gate.quaternion, gate.scale);
  scene.add(gate);

  const gStd = new GeoBuilder(), gGold = new GeoBuilder(), gNeon = new GeoBuilder();
  const STONE = '#c39a62', WOOD_DARK = '#694327', GOLD = '#ffd23f', DEEP = '#134437', LEAF_MID = '#2b7a43', LEAF_LIGHT = '#45a153';
  for (const side of [-1, 1]) {
    const x = side * 15.1;
    wbox(gStd, x, 5.8, 0, 2.3, 17.6, 2.3, STONE);
    wbox(gStd, x, 0.35, 0, 2.9, 1.1, 2.9, WOOD_DARK);
    wbox(gGold, x, 9.55, 0, 2.52, 0.55, 2.52, GOLD);
    wbox(gStd, x, 14.25, 0, 2.9, 0.85, 2.9, DEEP);
    wball(gNeon, x, 16.15, 0, 1.25, 1.25, 1.25, '#f28b30');
    wball(gStd, x + side * 1.4, 14.9, 0, 2.6, 2.2, 2.6, LEAF_MID);
    wball(gStd, x - side * 0.9, 15.25, 0, 2.0, 1.8, 2.0, LEAF_LIGHT);
  }
  wbox(gStd, 0, 13.95, 0, 33.6, 1.65, 2.5, DEEP);
  wbox(gGold, 0, 9.6, 0, 28.0, 0.32, 0.85, GOLD);
  for (const side of [-1, 1]) {
    wbox(gStd, side * 13.35, 10.7, 0, 2.2, 1.9, 0.55, '#1b2421');
    wbox(gStd, side * 13.35, 11.65, 0, 2.2, 0.95, 0.61, '#f7f1df');
  }
  wbox(gGold, 0, 11.85, 0, 26.2, 4.05, 0.34, GOLD);
  gate.add(gStd.mesh(mats.stdMat));
  gate.add(gGold.mesh(mats.goldMat));
  gate.add(gNeon.mesh(mats.neonMat, { cast: false, receive: false }));

  // Banner: "JUNGLE RUSH / CANOPY CIRCUIT" on both faces
  const bannerTex = TX.makeBannerTexture('JUNGLE RUSH', 'CANOPY CIRCUIT', { w: 1280, h: 166 });
  const bannerMat = dress(new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.9, envMapIntensity: 0.5 }), lib.detail, { detail: false, normalScale: 0.7 });
  const bannerGeo = new THREE.PlaneGeometry(25.4, 3.3);
  const front = new THREE.Mesh(bannerGeo, bannerMat);
  front.position.set(0, 11.85, 0.21);
  const back = new THREE.Mesh(bannerGeo, bannerMat);
  back.position.set(0, 11.85, -0.21); back.rotation.y = Math.PI;
  gate.add(front, back);

  // Three start lamps + additive glow sprites
  const glowTex = TX.makeGlowTexture();
  const lamps = [];
  for (const lat of [-3.4, 0, 3.4]) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x26322c, roughness: 0.45, emissive: 0x000000, emissiveIntensity: 0 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.775, 20, 14), mat);
    bulb.position.set(lat, 15.55, 0);
    gate.add(bulb);
    const gMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff3b30, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const glow = new THREE.Sprite(gMat);
    glow.position.set(lat, 15.55, 0.9); glow.scale.set(6.5, 6.5, 1);
    gate.add(glow);
    lamps.push({ mat, glowMat: gMat, bulb });
  }

  const OFF = new THREE.Color(0x26322c);
  const api = {
    group: gate, lamps,
    setLamps(redCount, green) {
      for (let i = 0; i < lamps.length; i++) {
        const L = lamps[i];
        if (green) {
          L.mat.color.set(0x6dff8a); L.mat.emissive.set(0x2bff62); L.mat.emissiveIntensity = 2.6;
          L.glowMat.color.set(0x4dff7a); L.glowMat.opacity = 0.95;
        } else if (i < redCount) {
          L.mat.color.set(0xff4a3c); L.mat.emissive.set(0xff2a1a); L.mat.emissiveIntensity = 2.6;
          L.glowMat.color.set(0xff3b30); L.glowMat.opacity = 0.9;
        } else {
          L.mat.color.copy(OFF); L.mat.emissive.set(0x000000); L.mat.emissiveIntensity = 0;
          L.glowMat.opacity = 0;
        }
      }
    },
  };
  return api;
}

// ------------------------------------------------------------------ canopy bridge
export function buildBridge(scene, B, mats, lib) {
  const postS = [];
  for (let s = T.bridgeStart + 2.2; s < T.bridgeEnd - 0.5; s += 4 * SP) postS.push(s);
  const WOOD_DARK = '#694327', WOOD = '#8f5e3a', ROPE = '#c89b5c', STONE_DARK = '#9e7948', GOLD = '#ffd23f', ORANGE = '#f28b30', DEEP = '#134437';

  for (const side of [-1, 1]) {
    for (let k = 0; k < postS.length; k++) {
      const s = postS[k];
      tbox(B.std, s, side * 13.55, 1.7, 0.5, 4.5, 0.5, WOOD_DARK);
      tball(B.std, s, side * 13.55, 4.08, 0.85, 0.85, 0.85, WOOD);
      if (k < postS.length - 1) {
        const mid = (s + postS[k + 1]) * 0.5;
        const chord = (postS[k + 1] - s) + 0.2;
        for (const level of [1.5, 2.75]) tbox(B.std, mid, side * 13.55, level, 0.24, 0.24, chord, ROPE);
      }
    }
  }
  // Under-deck beams and rims
  for (let i = B0; i < B1; i++) {
    const s = (i + 0.5) * SP;
    for (const side of [-1, 1]) {
      tbox(B.std, s, side * 12.4, -0.72, 1.1, 0.95, SP + 0.3, WOOD_DARK);
      tbox(B.std, s, side * 13.55, 0.12, 0.55, 0.5, SP + 0.2, WOOD_DARK);
    }
  }
  // Tall timber pylons down to the river
  const P = {};
  for (const s of [596, 628, 660, 690]) {
    for (const side of [-1, 1]) {
      pose(s, side * 10.4, 0, P);
      const top = P.y - 0.55, bottom = -3.2;
      wbox(B.std, P.x, (top + bottom) * 0.5, P.z, 1.75, top - bottom, 1.75, WOOD_DARK);
      wbox(B.std, P.x, -1.1, P.z, 2.7, 0.8, 2.7, STONE_DARK);
    }
    tbox(B.std, s, 0, -0.98, 28.0, 0.8, 1.5, WOOD_DARK);
  }
  // Entrance arch just before the first plank
  for (const side of [-1, 1]) {
    const lat = side * 13.7;
    tbox(B.std, 577.5, lat, 4.3, 1.15, 8.6, 1.15, WOOD_DARK);
    tbox(B.std, 577.5, lat, 0.5, 1.75, 1.1, 1.75, STONE_DARK);
    tball(B.neon, 577.5, lat, 9.25, 1.15, 1.15, 1.15, ORANGE);
    tbox(B.gold, 577.5, lat, 6.7, 1.35, 0.4, 1.35, GOLD);
  }
  tbox(B.std, 577.5, 0, 8.95, 29.6, 1.3, 1.4, DEEP);
  tbox(B.gold, 577.15, 0, 7.95, 21.2, 2.45, 0.34, GOLD);

  const g = new THREE.Group();
  trackM(577.15, 0, 7.95).decompose(g.position, g.quaternion, g.scale);
  const tex = TX.makeSignTexture('CANOPY BRIDGE', { w: 1024, h: 96, size: 62 });
  const mat = dress(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, envMapIntensity: 0.5 }), lib.wood, { detail: false, normalScale: 0.8 });
  const geo = new THREE.PlaneGeometry(20.6, 1.9);
  const f = new THREE.Mesh(geo, mat); f.position.z = 0.19;
  const b = new THREE.Mesh(geo, mat); b.position.z = -0.19; b.rotation.y = Math.PI;
  g.add(f, b);
  scene.add(g);
}
