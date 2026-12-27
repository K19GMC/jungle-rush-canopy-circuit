// Hand-placed landmarks from the Roblox place: stepped temple, tiki island and base camp.
import * as THREE from 'three';
import { PAL } from './config.js';
import { wbox, wball, wcylY, GeoBuilder, G_BOX, G_SPHERE, G_CYL, G_CONE } from './geo.js';
import { TEMPLE, TEMPLE_Y, WATER_Y, heightAt } from './terrain.js';
import * as TX from './textures.js';

const STONE = '#c39a62', STONE_LIGHT = '#d7b47c', STONE_DARK = '#9e7948', WOOD = '#8f5e3a', WOOD_LIGHT = '#a87249', WOOD_DARK = '#694327';
const CREAM = '#f7f1df', GOLD = '#ffd23f', GOLD_DEEP = '#e8a521', CORAL = '#f06a55', ORANGE = '#f28b30', INK = '#0e2a22';

// ------------------------------------------------------------------ stepped temple ruin (Temple Twist)
export function buildTemple(B) {
  const gy = TEMPLE_Y + 1.1;
  const tx = TEMPLE.x, tz = TEMPLE.z;
  const tiers = [
    [33.0, 1.2, -1.6, STONE_DARK], [28.0, 2.2, 0.1, STONE], [22.0, 2.2, 2.3, STONE_LIGHT],
    [16.0, 2.2, 4.5, STONE], [10.0, 3.2, 7.2, STONE_DARK],
  ];
  for (const [w, h, y, c] of tiers) wbox(B.std, tx, gy + y, tz, w, h, w, c);
  wbox(B.gold, tx, gy + 9.1, tz, 12.4, 0.6, 12.4, GOLD);
  wbox(B.gold, tx, gy + 9.7, tz, 7.8, 0.65, 7.8, GOLD_DEEP);
  wball(B.neon, tx, gy + 11.15, tz, 2.25, 2.25, 2.25, '#ffe66b');
  wbox(B.std, tx, gy + 6.9, tz - 5.12, 2.9, 2.9, 0.25, INK);
  wbox(B.gold, tx, gy + 8.45, tz - 5.18, 3.9, 0.5, 0.35, GOLD);
  for (const sx of [-1, 1]) {
    wbox(B.gold, tx + sx * 4.1, gy + 7.2, tz - 5.12, 0.75, 3.1, 0.75, GOLD_DEEP);
    const px = tx + sx * 17.3, pz = tz - 17.3;
    wbox(B.std, px, gy + 0.2, pz, 0.7, 5.0, 0.7, WOOD_DARK);
    wbox(B.gold, px, gy + 2.85, pz, 1.3, 0.55, 1.3, GOLD_DEEP);
    wball(B.neon, px, gy + 3.65, pz, 1.2, 1.2, 1.2, ORANGE);
  }
  const steps = [[8.5, 1.2, tz - 16.55, -1.6, STONE], [8.8, 0.8, tz - 17.7, -1.9, STONE_LIGHT], [9.1, 0.5, tz - 18.8, -2.04, STONE]];
  steps.forEach(([w, h, z, y, c]) => wbox(B.std, tx, gy + y, z, w, h, 1.35, c));
  // decorative gold glyph panels on the front face of tier 2
  for (const sx of [-1, 1]) {
    wbox(B.gold, tx + sx * 8.6, gy + 2.4, tz + 11.04, 2.2, 1.1, 0.16, GOLD_DEEP);
  }
}

// ------------------------------------------------------------------ lagoon island + tiki statue
export function buildTiki(B) {
  const LX = 22, LZ = 38;
  const io = -0.26; // vertical offset so the island floats at the web water level
  wcylY(B.std, LX, io + 0.12, LZ, 29, 1.15, 24, '#d8b77a');
  wcylY(B.std, LX, io + 0.58, LZ, 24, 0.32, 19, PAL.leafMid);
  // little sandbar ring for a softer shore
  wcylY(B.std, LX, io + 0.0, LZ, 31.5, 0.5, 26.5, '#c9a86c');
  wbox(B.std, LX, io + 1.28, LZ + 0.8, 7.8, 1.4, 5.8, STONE_DARK);
  wbox(B.std, LX, io + 4.35, LZ, 4.7, 4.9, 3.3, STONE);
  wbox(B.gold, LX, io + 4.55, LZ + 1.72, 2.5, 1.9, 0.35, GOLD_DEEP);
  wbox(B.std, LX, io + 8.45, LZ - 0.05, 4.3, 3.5, 3.7, STONE_LIGHT);
  wbox(B.std, LX, io + 9.3, LZ + 1.72, 4.8, 0.65, 0.75, STONE_DARK);
  for (const sx of [-1, 1]) {
    wball(B.neon, LX + sx * 1.15, io + 8.75, LZ + 1.85, 0.8, 0.8, 0.8, GOLD);
    wbox(B.std, LX + sx * 3.15, io + 4.75, LZ, 1.3, 3.1, 1.5, STONE);
    wbox(B.std, LX + sx * 0.62, io + 7.08, LZ + 1.9, 0.4, 0.66, 0.3, CREAM);
  }
  wbox(B.std, LX, io + 8.05, LZ + 2.02, 0.75, 1.35, 0.75, STONE_DARK);
  wbox(B.std, LX, io + 7.08, LZ + 1.86, 2.8, 0.82, 0.35, INK);
  wbox(B.gold, LX, io + 10.35, LZ - 0.05, 4.9, 0.5, 4.2, GOLD);
  for (const [off, col, top] of [[-1.45, CORAL, 12.0], [0.0, GOLD, 12.55], [1.45, '#4ce4e0', 12.0]]) {
    wbox(B.std, LX + off, io + (10.6 + top) * 0.5, LZ - 0.05, 0.85, top - 10.6, 0.55, col);
    wball(B.std, LX + off, io + top + 0.12, LZ - 0.05, 0.8, 0.8, 0.8, col);
  }
  for (const sx of [-1, 1]) {
    const tx = LX + sx * 11.2, tz = LZ + 7.2;
    wbox(B.std, tx, io + 2.05, tz, 0.5, 2.6, 0.5, WOOD_DARK);
    wball(B.neon, tx, io + 3.55, tz, 0.85, 0.85, 0.85, ORANGE);
  }
  // extra palms on the island
  for (const [px, pz, hgt, lean] of [[12.5, 43.5, 7.5, 0.18], [30.5, 46.5, 8.4, -0.14], [31.5, 31.0, 7.0, 0.12], [13.0, 33.0, 6.2, -0.2]]) {
    palmTree(B.std, px, io + 0.5, pz, hgt, lean, 1.0);
  }
}

// A stylised palm: slightly bent trunk segments and drooping fronds.
export function palmTree(b, x, y, z, h, lean, scale = 1, ry = 0) {
  const segs = 5;
  let px = x, pz = z, py = y;
  const dx = Math.cos(ry) * lean * h, dz = Math.sin(ry) * lean * h;
  for (let i = 0; i < segs; i++) {
    const t = (i + 0.5) / segs;
    const sx = x + dx * t * t, sz = z + dz * t * t, sy = y + h * (i + 0.5) / segs;
    const thick = (0.62 - 0.22 * t) * scale;
    b.add(G_CYL, new THREE.Matrix4().compose(new THREE.Vector3(sx, sy, sz), new THREE.Quaternion(), new THREE.Vector3(thick, h / segs + 0.08, thick)), '#6b4a2c');
    px = x + dx * ((i + 1) / segs) ** 2; pz = z + dz * ((i + 1) / segs) ** 2; py = y + h * (i + 1) / segs;
  }
  const fronds = 7;
  for (let k = 0; k < fronds; k++) {
    const a = (k / fronds) * Math.PI * 2 + ry * 0.5 + 0.3;
    const len = (4.2 + (k % 2) * 0.9) * scale;
    const droop = 0.55;
    // frond = two flattened ellipsoids angled down from the crown
    const ex = px + Math.cos(a) * len * 0.55, ez = pz + Math.sin(a) * len * 0.55, ey = py + 0.55 * scale - len * 0.1;
    b.add(G_SPHERE, new THREE.Matrix4().compose(
      new THREE.Vector3(ex, ey, ez),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, -droop * 0.75, 'YXZ')),
      new THREE.Vector3(len, 0.34 * scale, 1.5 * scale)
    ), k % 2 === 0 ? '#2f8a48' : '#3fa054');
    const tx2 = px + Math.cos(a) * len * 0.98, tz2 = pz + Math.sin(a) * len * 0.98, ty2 = py - len * 0.32 + 0.25 * scale;
    b.add(G_SPHERE, new THREE.Matrix4().compose(
      new THREE.Vector3(tx2, ty2, tz2),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, -1.05, 'YXZ')),
      new THREE.Vector3(len * 0.72, 0.28 * scale, 1.15 * scale)
    ), '#54b45a');
  }
  b.add(G_SPHERE, new THREE.Matrix4().compose(new THREE.Vector3(px, py + 0.1, pz), new THREE.Quaternion(), new THREE.Vector3(1.1 * scale, 0.9 * scale, 1.1 * scale)), '#7a5a30');
}

// ------------------------------------------------------------------ base camp (behind the start straight)
export function buildCamp(scene, B) {
  const campY = heightAt(50, 165.2) + 2.1;
  const cz = 165.2;
  wbox(B.std, 50, campY + 1.2, cz, 78, 0.8, 27, WOOD);
  wbox(B.std, 50, campY + 1.62, cz - 13.4, 78.4, 0.22, 0.55, GOLD_DEEP);
  // plank seams across the deck
  for (let i = 0; i < 12; i++) wbox(B.std, 11.8 + i * 6.95, campY + 1.605, cz, 0.16, 0.03, 26.6, '#7a5030');
  for (const px of [14, 32, 50, 68, 86]) for (const pz of [154.2, 176.2]) wbox(B.std, px, campY - 1.3, pz, 1.15, 6.0, 1.15, WOOD_DARK);
  // spawn pad
  wbox(B.std, 19, campY + 1.63, 168, 8.0, 0.14, 8.0, '#6fd8d2');
  wbox(B.std, 19, campY + 1.71, 168, 6.6, 0.05, 6.6, '#1c9aa0');

  // market stalls with striped awnings
  for (const sx of [43.5, 66.5]) {
    const sz = 169.2;
    for (const dx of [-4.05, 4.05]) for (const dz of [-2.55, 2.55]) wbox(B.std, sx + dx, campY + 3.3, sz + dz, 0.32, 3.4, 0.32, WOOD_DARK);
    [-3.08, 0.0, 3.08].forEach((dx, k) => wbox(B.std, sx + dx, campY + 5.15, sz, 3.12, 0.36, 6.6, k % 2 === 0 ? CORAL : CREAM));
    wbox(B.std, sx, campY + 2.3, sz - 1.8, 7.8, 1.3, 1.65, WOOD_LIGHT);
    wbox(B.std, sx, campY + 2.98, sz - 1.8, 8.1, 0.22, 1.95, CREAM);
    [[-2.1, ORANGE], [-0.7, '#9bd84d'], [0.7, '#ff6a55'], [2.1, GOLD]].forEach(([dx, col]) => wball(B.std, sx + dx, campY + 3.45, sz - 1.85, 0.72, 0.72, 0.72, col, G_SPHERE));
  }
  // crates
  for (const [x, y, z, s] of [[81.5, 2.7, 158.0, 2.2], [84.1, 2.25, 159.1, 1.7], [81.4, 4.35, 158.2, 1.5]]) {
    wbox(B.std, x, campY + y, z, s, s, s, WOOD_LIGHT);
    wbox(B.std, x, campY + y, z, s + 0.1, 0.3, s + 0.1, WOOD_DARK);
  }
  // barrels
  for (const [x, z] of [[29.5, 174.6], [32.1, 174.9]]) {
    wcylY(B.std, x, campY + 2.85, z, 1.9, 2.5, 1.9, WOOD);
    wcylY(B.std, x, campY + 3.55, z, 2.04, 0.3, 2.04, GOLD_DEEP);
    wcylY(B.std, x, campY + 2.15, z, 2.04, 0.3, 2.04, GOLD_DEEP);
    wcylY(B.std, x, campY + 4.12, z, 1.7, 0.08, 1.7, '#5b3b25');
  }
  // camp sign facing the start straight; posts flank the board so the face stays clear
  for (const x of [42.65, 57.35]) {
    const top = campY + 7.75, bottom = heightAt(x, 150.1) - 0.6;
    wbox(B.std, x, (top + bottom) * 0.5, 150.1, 0.6, top - bottom, 0.6, WOOD_DARK);
    wball(B.neon, x, campY + 8.15, 150.1, 0.76, 0.76, 0.76, GOLD);
  }
  wbox(B.gold, 50, campY + 5.85, 150.0, 13.55, 3.0, 0.36, GOLD);
  const g = new THREE.Group();
  g.position.set(50, campY + 5.85, 150.0); g.rotation.y = Math.PI;
  const tex = TX.makeSignTexture('BASE CAMP', { w: 768, h: 145, size: 86 });
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
  const geo = new THREE.PlaneGeometry(13.0, 2.45);
  const f = new THREE.Mesh(geo, mat); f.position.z = 0.21;
  const b = new THREE.Mesh(geo, mat); b.position.z = -0.21; b.rotation.y = Math.PI;
  g.add(f, b); scene.add(g);

  for (const [x, z] of [[15.5, 152.8], [85.5, 152.8]]) {
    wbox(B.std, x, campY + 3.1, z, 0.55, 3.2, 0.55, WOOD_DARK);
    wball(B.neon, x, campY + 5.1, z, 0.95, 0.95, 0.95, ORANGE);
  }
  return { campY };
}
