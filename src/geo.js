// Shared low-level geometry helpers: a tiny vertex-colour mesh merger plus track-relative matrices.
import * as THREE from 'three';
import { pose } from './track.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(x, a, b) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
export function shade(hex, f) {
  const c = new THREE.Color(hex);
  c.r = Math.min(1, c.r * f); c.g = Math.min(1, c.g * f); c.b = Math.min(1, c.b * f);
  return c;
}

function ni(g) { return g.index ? g.toNonIndexed() : g; }

export const G_BOX = ni(new THREE.BoxGeometry(1, 1, 1));
export const G_SPHERE = ni(new THREE.SphereGeometry(0.5, 16, 12));
export const G_SPHERE_LO = ni(new THREE.SphereGeometry(0.5, 10, 8));
export const G_ICO = ni(new THREE.IcosahedronGeometry(0.5, 1));
export const G_DODE = ni(new THREE.DodecahedronGeometry(0.5, 0));
export const G_CYL = ni(new THREE.CylinderGeometry(0.5, 0.5, 1, 20));
export const G_CYL_LO = ni(new THREE.CylinderGeometry(0.5, 0.5, 1, 10));
export const G_CYL_X = ni(new THREE.CylinderGeometry(0.5, 0.5, 1, 12).rotateZ(Math.PI / 2));
export const G_CYL_Z = ni(new THREE.CylinderGeometry(0.5, 0.5, 1, 12).rotateX(Math.PI / 2));
export const G_CONE = ni(new THREE.ConeGeometry(0.5, 1, 10));
export const G_CIRCLE = ni(new THREE.CircleGeometry(1, 24));

// Smooth, beveled box with analytic normals: a subdivided cube whose vertices are pushed out of
// an inner box by radius `r`. Used for the expedition 4x4's high-poly bodywork (proper highlight roll-off).
export function roundedBoxGeometry(w, h, d, r = 0.1, seg = 4) {
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const rr = Math.max(0.0001, Math.min(r, hx, hy, hz));
  const ix = hx - rr, iy = hy - rr, iz = hz - rr;
  const pos = [], nor = [], uv = [], idx = [];
  const faces = [
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], eu: hz, ev: hy, en: hx },
    { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], eu: hz, ev: hy, en: hx },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], eu: hx, ev: hz, en: hy },
    { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], eu: hx, ev: hz, en: hy },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], eu: hx, ev: hy, en: hz },
    { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], eu: hx, ev: hy, en: hz },
  ];
  for (const f of faces) {
    const base = pos.length / 3;
    for (let j = 0; j <= seg; j++) {
      for (let i = 0; i <= seg; i++) {
        const su = (i / seg * 2 - 1) * f.eu, sv = (j / seg * 2 - 1) * f.ev, sn = f.en;
        let px = f.n[0] * sn + f.u[0] * su + f.v[0] * sv;
        let py = f.n[1] * sn + f.u[1] * su + f.v[1] * sv;
        let pz = f.n[2] * sn + f.u[2] * su + f.v[2] * sv;
        const cx = clamp(px, -ix, ix), cy = clamp(py, -iy, iy), cz = clamp(pz, -iz, iz);
        const qx = px - cx, qy = py - cy, qz = pz - cz;
        const ql = Math.hypot(qx, qy, qz);
        let nx, ny, nz;
        if (ql > 1e-7) {
          nx = qx / ql; ny = qy / ql; nz = qz / ql;
          px = cx + nx * rr; py = cy + ny * rr; pz = cz + nz * rr;
        } else { nx = f.n[0]; ny = f.n[1]; nz = f.n[2]; }
        pos.push(px, py, pz); nor.push(nx, ny, nz); uv.push(i / seg, j / seg);
      }
    }
    for (let j = 0; j < seg; j++) {
      for (let i = 0; i < seg; i++) {
        const a = base + j * (seg + 1) + i, b = a + 1, c = a + seg + 1, dd = c + 1;
        idx.push(a, b, dd, a, dd, c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Accumulates transformed primitives into one BufferGeometry with per-vertex colour (one draw call).
export class GeoBuilder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; }
  get empty() { return this.pos.length === 0; }
  add(geo, matrix, color) {
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.col.push(c.r, c.g, c.b);
      if (uv) this.uv.push(uv.getX(i), uv.getY(i));
    }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
  mesh(material, { cast = true, receive = true } = {}) {
    const m = new THREE.Mesh(this.build(), material);
    m.castShadow = cast; m.receiveShadow = receive;
    return m;
  }
}

// ------------------------------------------------------------------ matrices
const P = {};
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _b = new THREE.Vector3();
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);

// Rigid frame on the circuit: local +X = track right, +Y = up, -Z = forward, +Z = backward.
export function trackM(s, lat = 0, h = 0, yaw = 0, rx = 0, rz = 0) {
  pose(s, lat, h, P);
  _r.set(P.rx, P.ry, P.rz); _u.set(P.ux, P.uy, P.uz); _b.set(-P.fx, -P.fy, -P.fz);
  const m = new THREE.Matrix4().makeBasis(_r, _u, _b);
  m.setPosition(P.x, P.y, P.z);
  if (yaw || rx || rz) {
    _e.set(rx, yaw, rz, 'YXZ'); _q.setFromEuler(_e);
    m.multiply(new THREE.Matrix4().makeRotationFromQuaternion(_q));
  }
  return m;
}

// Frame lying on the road: local +X = lateral (right), +Y = forward, +Z = up.
export function flatM(s, lat = 0, h = 0, yaw = 0) {
  pose(s, lat, h, P);
  _r.set(P.rx, P.ry, P.rz); _b.set(P.fx, P.fy, P.fz); _u.set(P.ux, P.uy, P.uz);
  const m = new THREE.Matrix4().makeBasis(_r, _b, _u);
  m.setPosition(P.x, P.y, P.z);
  if (yaw) { _e.set(0, 0, yaw, 'YXZ'); _q.setFromEuler(_e); m.multiply(new THREE.Matrix4().makeRotationFromQuaternion(_q)); }
  return m;
}

export function worldM(x, y, z, ry = 0, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(1, 1, 1));
}

export function scaleM(m, sx, sy, sz) {
  return m.multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
}

// World-space primitives
export function wbox(b, x, y, z, sx, sy, sz, color, ry = 0) { b.add(G_BOX, scaleM(worldM(x, y, z, ry), sx, sy, sz), color); }
export function wball(b, x, y, z, dx, dy, dz, color, geo = G_SPHERE) { b.add(geo, scaleM(worldM(x, y, z), dx, dy, dz), color); }
export function wcylY(b, x, y, z, dx, h, dz, color, geo = G_CYL) { b.add(geo, scaleM(worldM(x, y, z), dx, h, dz), color); }
export function wcylX(b, x, y, z, len, dy, dz, color, geo = G_CYL_X) { b.add(geo, scaleM(worldM(x, y, z), len, dy, dz), color); }
export function wcylZ(b, x, y, z, dx, dy, len, color, geo = G_CYL_Z) { b.add(geo, scaleM(worldM(x, y, z), dx, dy, len), color); }

// Track-space primitives
export function tbox(b, s, lat, h, sx, sy, sz, color, yaw = 0, rx = 0, rz = 0) {
  b.add(G_BOX, scaleM(trackM(s, lat, h, yaw, rx, rz), sx, sy, sz), color);
}
export function tball(b, s, lat, h, dx, dy, dz, color, geo = G_SPHERE) {
  b.add(geo, scaleM(trackM(s, lat, h), dx, dy, dz), color);
}
export function tcylY(b, s, lat, h, dx, dy, dz, color, geo = G_CYL) {
  b.add(geo, scaleM(trackM(s, lat, h), dx, dy, dz), color);
}
export function fquad(b, s, lat, h, sx, sy, color, geo = G_CIRCLE) {
  b.add(geo, scaleM(flatM(s, lat, h), sx, sy, 1), color);
}
