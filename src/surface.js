// Pure map math (no three.js): terrain heights, water edge, road/bridge surface queries.
// Kept separate so the driving rules can be unit-tested in plain Node.
import { TRACK as T, nearestTrack, noise2, fbm } from './track.js';

export const WATER_Y = -0.42;
// A larger roaming map than the old race circuit: open forest, extra trail around the landmarks.
export const WORLD = { X0: -290, X1: 270, Z0: -280, Z1: 260, CELL: 4 };
const RIVER = T.river;
export const ROAD_HALF = T.halfWidth;
export const BRIDGE_MARGIN = 2.5;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export function smoothstep(x, a, b) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

// Signed distance to the nearest water edge (negative inside river, lagoon or plunge pool).
export function waterEdge(x, z) {
  let best = Infinity;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const ax = RIVER[i][0], az = RIVER[i][1], bx = RIVER[i + 1][0], bz = RIVER[i + 1][1];
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    const hw = 8.2 - 2.5 * ((i + t) / (RIVER.length - 1));
    if (d - hw < best) best = d - hw;
  }
  let ex = (x - 22) / 38, ez = (z - 38) / 30;
  let e = Math.sqrt(ex * ex + ez * ez);
  if ((e - 1) * 31 < best) best = (e - 1) * 31;
  ex = (x + 104) / 18; ez = (z + 163) / 15.5;
  e = Math.sqrt(ex * ex + ez * ez);
  if ((e - 1) * 16 < best) best = (e - 1) * 16;
  return best;
}

const _near = {};
function rawHeight(x, z) {
  const base = -2.05 + (fbm(x * 0.021 + 11.3, z * 0.021 + 5.7, 3) - 0.5) * 2.5 + (noise2(x * 0.09 + 3, z * 0.09 + 8) - 0.5) * 0.4;
  const near = nearestTrack(x, z, _near);
  const yT = near.y - 0.52;
  const t = smoothstep(near.dist, 14.2, 54.0);
  let h = base + (yT - base) * (1 - t);
  const edge = waterEdge(x, z);
  if (edge < 13) {
    const m = 1 - smoothstep(edge, -2.0, 12.5);
    h += (-3.0 - h) * m;
  }
  return h;
}

export const TEMPLE = { x: 20, z: -68 };
export const TEMPLE_Y = rawHeight(TEMPLE.x, TEMPLE.z);

// Terrain height, with a flattened clearing for the temple ruin.
export function heightAt(x, z) {
  let h = rawHeight(x, z);
  const td = Math.hypot(x - TEMPLE.x, z - TEMPLE.z);
  if (td < 32) h += (TEMPLE_Y - h) * (1 - smoothstep(td, 21, 32));
  return h;
}

// True when the point is on the Canopy Bridge deck span.
export function onBridge(x, z) {
  const n = nearestTrack(x, z, _near);
  return n.s > T.bridgeStart - BRIDGE_MARGIN && n.s < T.bridgeEnd + BRIDGE_MARGIN && n.dist < ROAD_HALF + 1.3;
}

// Signed lateral offset from the road centre (positive = right of driving direction).
const _side = {};
export function roadOffset(x, z) {
  const n = nearestTrack(x, z, _side);
  const i = Math.round(n.s / T.spacing) % T.count;
  const pts = T.pts, fwd = T.fwd;
  // Nearest sample forward direction; sign of perpendicular tells which side of the road.
  let fx = fwd[i * 3], fz = fwd[i * 3 + 2];
  const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
  const cx = pts[i * 3], cz = pts[i * 3 + 2];
  // right = (-fz, fx) in x,z for this coordinate convention
  const lat = (x - cx) * (-fz) + (z - cz) * fx;
  return { s: n.s, dist: n.dist, lat, roadY: n.y, fwdX: fx, fwdZ: fz };
}

// Walkable surface height: road deck inside the kerbs, blended into terrain at the shoulders.
export function surfaceHeight(x, z) {
  const n = nearestTrack(x, z, _near);
  if (n.dist <= ROAD_HALF - 0.2) return n.y;
  if (n.dist < ROAD_HALF + 3.4) {
    const t = smoothstep(n.dist, ROAD_HALF - 0.2, ROAD_HALF + 3.4);
    return n.y + (heightAt(x, z) - n.y) * t;
  }
  return heightAt(x, z);
}

// Smooth 0..1 off-road factor used for engine feel, dust and throttle response.
export function offRoadAmount(x, z) {
  const n = nearestTrack(x, z, _near);
  return smoothstep(n.dist, ROAD_HALF - 1.0, ROAD_HALF + 4.0);
}

export { clamp };
