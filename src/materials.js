// Procedural PBR texture synthesis + the shared material library for the golden-hour realism pass.
// Everything is generated in-page (no external assets) and stays inside three.js core, so the site
// remains a zero-build static ES-module project.
import * as THREE from 'three';
import { LIGHTING } from './config.js';

/* ------------------------------------------------------------------ tileable noise */
function hash2(ix, iy, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const wrapI = (v, p) => ((v % p) + p) % p;
function vnoise(x, y, period, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const p = period;
  const a = hash2(wrapI(x0, p), wrapI(y0, p), seed);
  const b = hash2(wrapI(x0 + 1, p), wrapI(y0, p), seed);
  const c = hash2(wrapI(x0, p), wrapI(y0 + 1, p), seed);
  const d = hash2(wrapI(x0 + 1, p), wrapI(y0 + 1, p), seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
// Tileable FBM over the unit square (u, v in [0, 1)); `freq` must be an integer.
function tileFbm(u, v, freq, octaves, seed, gain = 0.5) {
  let amp = 1, sum = 0, norm = 0, f = freq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(u * f, v * f, f, seed + o * 131);
    norm += amp; amp *= gain; f *= 2;
  }
  return sum / norm;
}
const sstep = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ------------------------------------------------------------------ texture synthesis */
// Runs `sample(u, v, out)` over a tile, derives a tangent-space normal map and an ORM map
// (R = ambient occlusion, G = roughness, B = unused) from the height field, and returns DataTextures.
function synthSet(size, aniso, sample, { normalStrength = 2.2, aoStrength = 2.4, aoFloor = 0.5 } = {}) {
  const n = size * size;
  const height = new Float32Array(n);
  const rough = new Float32Array(n);
  const det = new Float32Array(n * 3);
  const out = { h: 0, rough: 0.8, r: 1, g: 1, b: 1 };
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      out.h = 0; out.rough = 0.8; out.r = 1; out.g = 1; out.b = 1;
      sample(u, v, out);
      const i = y * size + x;
      height[i] = out.h; rough[i] = out.rough;
      det[i * 3] = out.r; det[i * 3 + 1] = out.g; det[i * 3 + 2] = out.b;
    }
  }
  // Blurred height field gives cavity / crevice ambient occlusion.
  const tmp = new Float32Array(n), blur = new Float32Array(n);
  const R = 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let s = 0;
      for (let k = -R; k <= R; k++) s += height[y * size + wrapI(x + k, size)];
      tmp[y * size + x] = s / (2 * R + 1);
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let s = 0;
      for (let k = -R; k <= R; k++) s += tmp[wrapI(y + k, size) * size + x];
      blur[y * size + x] = s / (2 * R + 1);
    }
  }
  const detData = new Uint8Array(n * 4), norData = new Uint8Array(n * 4), ormData = new Uint8Array(n * 4);
  const ns = normalStrength * size * 0.02;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const xm = wrapI(x - 1, size), xp = wrapI(x + 1, size), ym = wrapI(y - 1, size), yp = wrapI(y + 1, size);
      const dx = (height[y * size + xp] - height[y * size + xm]) * ns;
      const dy = (height[yp * size + x] - height[ym * size + x]) * ns;
      let nx = -dx, ny = -dy, nz = 1;
      const il = 1 / Math.hypot(nx, ny, nz);
      nx *= il; ny *= il; nz *= il;
      norData[i * 4] = Math.round((nx * 0.5 + 0.5) * 255);
      norData[i * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      norData[i * 4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      norData[i * 4 + 3] = 255;

      const ao = clamp01(1 - Math.max(0, blur[i] - height[i]) * aoStrength);
      ormData[i * 4] = Math.round(clamp01(aoFloor + (1 - aoFloor) * ao) * 255);
      ormData[i * 4 + 1] = Math.round(clamp01(rough[i]) * 255);
      ormData[i * 4 + 2] = 0;
      ormData[i * 4 + 3] = 255;

      detData[i * 4] = Math.round(clamp01(det[i * 3]) * 255);
      detData[i * 4 + 1] = Math.round(clamp01(det[i * 3 + 1]) * 255);
      detData[i * 4 + 2] = Math.round(clamp01(det[i * 3 + 2]) * 255);
      detData[i * 4 + 3] = 255;
    }
  }
  return {
    detail: dataTex(detData, size, aniso),
    normalMap: dataTex(norData, size, aniso),
    ormMap: dataTex(ormData, size, aniso),
  };
}

function dataTex(data, size, aniso) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/* ------------------------------------------------------------------ sample recipes */
// Grass / earth ground detail: clumpy FBM, fine blades and damp soil pockets.
function sampleGround(u, v, o) {
  const big = tileFbm(u, v, 3, 4, 101);
  const mid = tileFbm(u, v, 12, 3, 207);
  const fine = tileFbm(u, v, 48, 2, 311);
  const blades = vnoise(u * 96, v * 96, 96, 407);
  o.h = big * 0.44 + mid * 0.34 + fine * 0.15 + blades * 0.07;
  const tone = 0.70 + 0.36 * big + 0.18 * (fine - 0.5);
  o.r = tone * 1.02;
  o.g = tone * 1.03 + 0.03 * (mid - 0.5);
  o.b = tone * 0.86;
  const damp = sstep((0.43 - tileFbm(u, v, 5, 3, 509)) * 5.0, 0, 1);
  o.rough = 0.86 + 0.12 * (fine - 0.5) - damp * 0.36;
  o.r *= 1 - damp * 0.2; o.g *= 1 - damp * 0.16; o.b *= 1 - damp * 0.12;
}

// Staggered stone pavers with mortar grooves, chipped edges and low-roughness rain puddles.
function sampleStone(u, v, o) {
  const cols = 4, rows = 4;
  const rv = v * rows, row = Math.floor(rv), fy = rv - row;
  const ru = u * cols + (row % 2) * 0.5, col = Math.floor(ru), fx = ru - col;
  const ex = Math.min(fx, 1 - fx), ey = Math.min(fy, 1 - fy);
  const edge = Math.min(ex, ey);
  const groove = sstep(edge, 0.012, 0.062);
  const slabTone = hash2(wrapI(col, cols * 2), wrapI(row, rows), 77);
  const grain = tileFbm(u, v, 24, 4, 613);
  const micro = tileFbm(u, v, 72, 2, 709);
  const tilt = (hash2(wrapI(col, cols * 2), wrapI(row, rows), 91) - 0.5) * 0.1 * (fx - 0.5);
  const dome = 1 - edge * 2;
  let h = groove * (0.6 + 0.1 * dome + tilt) + groove * (grain - 0.5) * 0.2 + micro * 0.05;

  const wetN = tileFbm(u, v, 3, 3, 811);
  const wet = sstep((wetN - 0.53) * 6.5, 0, 1) * (0.45 + 0.55 * groove);
  h = h * (1 - wet * 0.88) + (0.5 + 0.025 * (wetN - 0.5)) * wet * 0.88;

  const tone = (0.8 + slabTone * 0.22 + (grain - 0.5) * 0.24) * (0.5 + 0.5 * groove);
  o.h = h;
  o.r = tone * 1.05 * (1 - wet * 0.24);
  o.g = tone * 0.98 * (1 - wet * 0.2);
  o.b = tone * 0.86 * (1 - wet * 0.16);
  o.rough = (0.76 + (grain - 0.5) * 0.28 + (1 - groove) * 0.14) * (1 - wet) + 0.065 * wet;
}

// Timber deck planks running along V, with seams, stretched grain and worn traffic sheen.
function sampleWood(u, v, o) {
  const planks = 5;
  const pu = u * planks, pi = Math.floor(pu), fx = pu - pi;
  const ex = Math.min(fx, 1 - fx);
  const seam = sstep(ex, 0.014, 0.055);
  const grainN = tileFbm(u, v, 4, 3, 907);
  const streak = vnoise(u * 40, v * 4, 40, 919) * 0.6 + vnoise(u * 80, v * 8, 80, 929) * 0.4;
  const fine = tileFbm(u, v, 40, 2, 937);
  const tone = hash2(wrapI(pi, planks), 3, 941);
  const h = seam * (0.58 + 0.18 * (1 - ex * 2) + (streak - 0.5) * 0.22 + (grainN - 0.5) * 0.14 + (fine - 0.5) * 0.06);
  o.h = h;
  const k = (0.56 + 0.44 * seam) * (0.8 + streak * 0.36) * (0.9 + tone * 0.18);
  o.r = k * 1.04; o.g = k * 0.95; o.b = k * 0.8;
  o.rough = 0.6 + (1 - streak) * 0.26 + (1 - seam) * 0.14;
}

// Generic micro detail for the merged props, rocks, walls and foliage cards.
function sampleDetail(u, v, o) {
  const a = tileFbm(u, v, 6, 4, 1103);
  const b = tileFbm(u, v, 32, 3, 1201);
  const c = tileFbm(u, v, 96, 1, 1213);
  o.h = a * 0.5 + b * 0.34 + c * 0.16;
  const t = 0.86 + (a - 0.5) * 0.24 + (b - 0.5) * 0.2 + (c - 0.5) * 0.08;
  o.r = t; o.g = t; o.b = t * 0.97;
  o.rough = 0.8 + (b - 0.5) * 0.28 + (c - 0.5) * 0.1;
}

/* ------------------------------------------------------------------ library (cached) */
let LIB = null;
export function getSurfaceLibrary(renderer) {
  if (LIB) return LIB;
  const maxAniso = renderer && renderer.capabilities ? renderer.capabilities.getMaxAnisotropy() : 4;
  const aniso = Math.min(8, maxAniso || 4);
  const size = 256;
  LIB = {
    ground: synthSet(size, aniso, sampleGround, { normalStrength: 2.0, aoStrength: 3.0, aoFloor: 0.52 }),
    stone: synthSet(size, aniso, sampleStone, { normalStrength: 2.6, aoStrength: 3.4, aoFloor: 0.42 }),
    wood: synthSet(size, aniso, sampleWood, { normalStrength: 2.4, aoStrength: 3.2, aoFloor: 0.45 }),
    detail: synthSet(size, aniso, sampleDetail, { normalStrength: 1.6, aoStrength: 2.6, aoFloor: 0.55 }),
  };
  return LIB;
}

// Wires a PBR set onto a MeshStandardMaterial / MeshPhysicalMaterial. Pass `detail: false` to keep
// an existing colour map and only add the normal / roughness / AO maps.
export function dress(mat, set, { normalScale = 1, aoIntensity = 1, roughness = 1, detail = true, metalness = null } = {}) {
  if (detail) mat.map = set.detail;
  mat.normalMap = set.normalMap;
  mat.normalScale.set(normalScale, normalScale);
  mat.roughnessMap = set.ormMap;
  mat.aoMap = set.ormMap;
  mat.aoMapIntensity = aoIntensity;
  mat.roughness = roughness;
  if (metalness !== null) mat.metalness = metalness;
  return mat;
}

/* ------------------------------------------------------------------ environment (IBL) */
// A tiny procedural golden-hour sky/ground dome baked through PMREM: gives clear-coat paint, gold
// trim, wet stone and water real image-based reflections without loading an HDR file.
export function buildEnvironmentMap(renderer) {
  const envScene = new THREE.Scene();
  const sunDir = new THREE.Vector3().fromArray(LIGHTING.sunDir).normalize();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir },
      uTop: { value: new THREE.Color('#2c5f9e') },
      uMid: { value: new THREE.Color('#7fb1d9') },
      uHorizon: { value: new THREE.Color('#ffc37a') },
      uGround: { value: new THREE.Color('#2a3a20') },
      uSun: { value: new THREE.Color(1.0, 0.72, 0.4) },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform vec3 uSunDir, uTop, uMid, uHorizon, uGround, uSun; varying vec3 vDir;',
      'void main(){',
      '  vec3 d = normalize(vDir); float h = d.y;',
      '  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));',
      '  col = mix(col, uTop, smoothstep(0.18, 0.75, h));',
      '  col = mix(col, uGround, smoothstep(0.0, -0.22, h));',
      '  float sd = max(dot(d, normalize(uSunDir)), 0.0);',
      '  col += uSun * (pow(sd, 800.0) * 42.0 + pow(sd, 28.0) * 1.35 + pow(sd, 5.0) * 0.32);',
      // Dark canopy silhouette band hugging the horizon so glossy paint picks up contrasty reflections.
      '  float band = smoothstep(0.015, 0.05, h) * (1.0 - smoothstep(0.07, 0.19, h));',
      '  float trees = 0.55 + 0.45 * sin(d.x * 31.0 + d.z * 17.0) * sin(d.z * 37.0 - d.x * 19.0);',
      '  col = mix(col, vec3(0.022, 0.05, 0.022), band * clamp(trees, 0.0, 1.0) * 0.88);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
  });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), mat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.035, 0.1, 200);
  pmrem.dispose();
  mat.dispose();
  return rt.texture;
}

export { tileFbm, vnoise, sstep as smooth };
