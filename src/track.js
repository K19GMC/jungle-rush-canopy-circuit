// Sampling helpers for the closed Catmull-Rom circuit exported from the Roblox project.
import { TRACK_DATA as D } from './trackData.js';

export const TRACK = D;
const N = D.count;
const L = D.length;
const SP = D.spacing;

export function wrapS(s) {
  s %= L;
  return s < 0 ? s + L : s;
}

// Interpolated pose on the road: world point plus orthonormal right / up / forward.
// The coordinate frame is identical to Roblox (x right, y up, -z driving forward at the line).
export function pose(s, lateral = 0, height = 0, out = {}) {
  const w = wrapS(s);
  const idx = w / SP;
  const i0 = Math.floor(idx) % N;
  const i1 = (i0 + 1) % N;
  const t = idx - Math.floor(idx);
  const a = i0 * 3;
  const b = i1 * 3;
  const pts = D.pts;
  const fw = D.fwd;
  const rt = D.right;

  let fx = fw[a] + (fw[b] - fw[a]) * t;
  let fy = fw[a + 1] + (fw[b + 1] - fw[a + 1]) * t;
  let fz = fw[a + 2] + (fw[b + 2] - fw[a + 2]) * t;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;

  let rx = rt[a] + (rt[b] - rt[a]) * t;
  let ry = rt[a + 1] + (rt[b + 1] - rt[a + 1]) * t;
  let rz = rt[a + 2] + (rt[b + 2] - rt[a + 2]) * t;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; ry /= rl; rz /= rl;

  out.x = pts[a] + (pts[b] - pts[a]) * t + rx * lateral;
  out.y = pts[a + 1] + (pts[b + 1] - pts[a + 1]) * t + ry * lateral + height;
  out.z = pts[a + 2] + (pts[b + 2] - pts[a + 2]) * t + rz * lateral;

  out.fx = fx; out.fy = fy; out.fz = fz;
  out.rx = rx; out.ry = ry; out.rz = rz;
  // up = right x forward (matches the Roblox pose basis)
  out.ux = ry * fz - rz * fy;
  out.uy = rz * fx - rx * fz;
  out.uz = rx * fy - ry * fx;
  return out;
}

// Nearest point on the circuit for terrain shaping: point-to-segment distance for all 360 spans.
export function nearestTrack(x, z, out = {}) {
  const pts = D.pts;
  let best = Infinity, bestS = 0, bestY = 0;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const ax = pts[i * 3], az = pts[i * 3 + 2];
    const bx = pts[j * 3], bz = pts[j * 3 + 2];
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + dx * t, pz = az + dz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < best) {
      best = d2;
      bestS = (i + t) * SP;
      bestY = pts[i * 3 + 1] + (pts[j * 3 + 1] - pts[i * 3 + 1]) * t;
    }
  }
  out.dist = Math.sqrt(best);
  out.s = bestS;
  out.y = bestY;
  return out;
}

// Smooth 2D value noise used for terrain relief and colour variation (deterministic).
function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + 1442695041;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, oct = 3) {
  let amp = 0.5, f = 1, sum = 0, norm = 0;
  for (let o = 0; o < oct; o++) { sum += noise2(x * f, z * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
  return sum / norm;
}

// Deterministic PRNG for world dressing.
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
