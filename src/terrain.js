// Terrain, sky, lights and water for the Canopy Circuit.
import * as THREE from 'three';
import { PAL } from './config.js';
import { TRACK as T, nearestTrack, fbm, noise2, mulberry32 } from './track.js';
import { clamp, lerp, smoothstep } from './geo.js';
import { makeCloudTexture, makeGlowTexture } from './textures.js';

export const WATER_Y = -0.42;
export const WORLD = { X0: -250, X1: 230, Z0: -240, Z1: 220, CELL: 4 };
const RIVER = T.river;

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

// Final terrain height, with a flattened clearing for the temple ruin.
export function heightAt(x, z) {
  let h = rawHeight(x, z);
  const td = Math.hypot(x - TEMPLE.x, z - TEMPLE.z);
  if (td < 32) h += (TEMPLE_Y - h) * (1 - smoothstep(td, 21, 32));
  return h;
}

// ------------------------------------------------------------------ sky + lights
export function buildSky(scene, renderer) {
  const sunDir = new THREE.Vector3(0.46, 0.7, 0.55).normalize();
  scene.fog = new THREE.Fog(0xbfe7d8, 200, 660);
  scene.background = new THREE.Color(0xbfe7d8);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color('#2a86d6') },
      uMid: { value: new THREE.Color('#8fd3f0') },
      uHorizon: { value: new THREE.Color('#d9f4e2') },
      uSun: { value: sunDir.clone() },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uSun; varying vec3 vDir;',
      'void main(){',
      '  vec3 d = normalize(vDir); float h = d.y;',
      '  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.16, h));',
      '  col = mix(col, uTop, smoothstep(0.1, 0.62, h));',
      '  float sd = max(dot(d, normalize(uSun)), 0.0);',
      '  col += vec3(1.0, 0.88, 0.62) * pow(sd, 260.0) * 2.0;',
      '  col += vec3(1.0, 0.8, 0.5) * pow(sd, 10.0) * 0.22;',
      '  col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.25, h));',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 18), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xd4ecff, 0x2c4a30, 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.5);
  sun.position.copy(sunDir).multiplyScalar(330).add(new THREE.Vector3(-10, 0, 0));
  sun.target.position.set(-10, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -215; sc.right = 215; sc.top = 215; sc.bottom = -215; sc.near = 30; sc.far = 720;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.7;
  scene.add(sun);
  scene.add(sun.target);

  // Chunky cartoon clouds drifting around the horizon.
  const cloudTex = makeCloudTexture();
  const clouds = [];
  const rng = mulberry32(4242);
  for (let i = 0; i < 16; i++) {
    const mat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.82, depthWrite: false, fog: false });
    const sp = new THREE.Sprite(mat);
    const ang = (i / 16) * Math.PI * 2 + rng() * 0.35;
    const rad = 430 + rng() * 190;
    const w = 110 + rng() * 110;
    sp.scale.set(w, w * 0.46, 1);
    sp.position.set(-10 + Math.cos(ang) * rad, 120 + rng() * 100, 0 + Math.sin(ang) * rad);
    sp.userData = { ang, rad, speed: 0.004 + rng() * 0.004, y: sp.position.y };
    clouds.push(sp);
    scene.add(sp);
  }
  // Warm sun glow sprite
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), color: 0xfff2c0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glow.position.copy(sunDir).multiplyScalar(880);
  glow.scale.set(260, 260, 1);
  scene.add(glow);

  return {
    sun, hemi, clouds,
    update(dt) {
      for (const c of clouds) {
        const u = c.userData; u.ang += u.speed * dt;
        c.position.x = -10 + Math.cos(u.ang) * u.rad;
        c.position.z = Math.sin(u.ang) * u.rad;
      }
    },
  };
}

// ------------------------------------------------------------------ terrain mesh
export function buildTerrain(scene) {
  const { X0, X1, Z0, Z1, CELL } = WORLD;
  const cols = Math.round((X1 - X0) / CELL) + 1;
  const rows = Math.round((Z1 - Z0) / CELL) + 1;
  const count = cols * rows;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const heights = new Float32Array(count);
  const dists = new Float32Array(count);
  const edges = new Float32Array(count);

  for (let iz = 0; iz < rows; iz++) {
    const z = Z0 + iz * CELL;
    for (let ix = 0; ix < cols; ix++) {
      const x = X0 + ix * CELL;
      const i = iz * cols + ix;
      heights[i] = heightAt(x, z);
      pos[i * 3] = x; pos[i * 3 + 1] = heights[i]; pos[i * 3 + 2] = z;
      dists[i] = nearestTrack(x, z, _near).dist;
      edges[i] = waterEdge(x, z);
    }
  }

  const C = {
    grassDark: new THREE.Color('#235a3a'), grassMid: new THREE.Color('#2f7042'), grassLight: new THREE.Color('#4b8c4c'),
    grassSun: new THREE.Color('#6fa64e'), dirt: new THREE.Color('#8a7a50'), rock: new THREE.Color('#756f5c'),
    sand: new THREE.Color('#d8b77a'), sandWet: new THREE.Color('#b3915c'), under: new THREE.Color('#3c5a4a'),
  };
  const c = new THREE.Color(), c2 = new THREE.Color();
  for (let iz = 0; iz < rows; iz++) {
    for (let ix = 0; ix < cols; ix++) {
      const i = iz * cols + ix;
      const x = X0 + ix * CELL, z = Z0 + iz * CELL;
      const hL = heights[iz * cols + Math.max(0, ix - 1)], hR = heights[iz * cols + Math.min(cols - 1, ix + 1)];
      const hU = heights[Math.max(0, iz - 1) * cols + ix], hD = heights[Math.min(rows - 1, iz + 1) * cols + ix];
      const slope = Math.hypot((hR - hL) / (2 * CELL), (hD - hU) / (2 * CELL));
      const n1 = fbm(x * 0.045 + 3.1, z * 0.045 + 9.4, 2);
      const n2 = noise2(x * 0.17 + 5, z * 0.17 + 2);
      c.copy(C.grassDark).lerp(C.grassMid, clamp(n1 * 1.25, 0, 1));
      c.lerp(C.grassLight, clamp((n2 - 0.45) * 1.3, 0, 1) * 0.7);
      // sunlit patches on higher ground
      c.lerp(C.grassSun, smoothstep(heights[i], 3, 10) * 0.18 * n2);
      // steep banks turn to earth and rock
      c2.copy(C.dirt).lerp(C.rock, clamp(n2 * 1.2, 0, 1));
      c.lerp(c2, smoothstep(slope, 0.24, 0.62) * 0.85);
      // dusty shoulder next to the road
      const d = dists[i];
      if (d < 21) c.lerp(C.dirt, (1 - smoothstep(d, 14.2, 21)) * 0.72);
      // sand and silt around water
      const e = edges[i];
      if (e < 8) {
        c2.copy(C.sand).lerp(C.sandWet, 1 - smoothstep(e, 0.2, 2.6));
        c.lerp(c2, 1 - smoothstep(e, 1.0, 8.0));
        if (e < -1.2) c.lerp(C.under, smoothstep(-e, 1.2, 4.5) * 0.7);
      }
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
  }

  const idx = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let k = 0;
  for (let iz = 0; iz < rows - 1; iz++) {
    for (let ix = 0; ix < cols - 1; ix++) {
      const a = iz * cols + ix, b = a + 1, cc = a + cols, dd = cc + 1;
      idx[k++] = a; idx[k++] = cc; idx[k++] = b;
      idx[k++] = b; idx[k++] = cc; idx[k++] = dd;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  scene.add(mesh);
  return mesh;
}

// ------------------------------------------------------------------ water
function riverSamples() {
  const pts = RIVER, out = [], sub = 14;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let j = 0; j < sub; j++) {
      const t = j / sub, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push({ x, z, q: (i + t) / (pts.length - 1) });
    }
  }
  const last = pts[pts.length - 1];
  out.push({ x: last[0], z: last[1], q: 1 });
  return out;
}

export function buildWater(scene) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color('#1580a8') },
        uLight: { value: new THREE.Color('#63d9e6') },
        uShallow: { value: new THREE.Color('#a9f1ec') },
        uSun: { value: new THREE.Vector3(0.46, 0.7, 0.55).normalize() },
      },
    ]),
    vertexShader: [
      'varying vec3 vWorld;',
      '#include <fog_pars_vertex>',
      'void main(){',
      '  vec4 wp = modelMatrix * vec4(position, 1.0);',
      '  vWorld = wp.xyz;',
      '  vec4 mvPosition = viewMatrix * wp;',
      '  gl_Position = projectionMatrix * mvPosition;',
      '  #include <fog_vertex>',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform float uTime; uniform vec3 uDeep; uniform vec3 uLight; uniform vec3 uShallow; uniform vec3 uSun;',
      'varying vec3 vWorld;',
      '#include <fog_pars_fragment>',
      'void main(){',
      '  vec2 p = vWorld.xz;',
      '  float t = uTime;',
      '  float w1 = sin(p.x * 0.31 + t * 1.25 + sin(p.y * 0.12) * 1.4);',
      '  float w2 = sin(p.y * 0.39 - t * 1.05 + sin(p.x * 0.09 + 1.7) * 1.6);',
      '  float w3 = sin((p.x + p.y) * 0.72 + t * 2.0);',
      '  float w4 = sin((p.x - p.y * 0.6) * 1.25 - t * 2.6);',
      '  float k = w1 * 0.32 + w2 * 0.32 + w3 * 0.2 + w4 * 0.1;',
      '  vec3 col = mix(uDeep, uLight, smoothstep(-0.65, 0.75, k));',
      '  col = mix(col, uShallow, smoothstep(0.35, 0.95, k) * 0.45);',
      '  float sp = pow(max(0.0, sin(p.x * 2.4 + t * 3.4) * sin(p.y * 2.9 - t * 2.9)), 10.0);',
      '  col += vec3(1.0, 0.97, 0.86) * sp * 0.9;',
      '  vec3 V = normalize(cameraPosition - vWorld);',
      '  float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);',
      '  col = mix(col, vec3(0.80, 0.95, 0.98), fres * 0.35);',
      '  float alpha = mix(0.86, 0.97, fres);',
      '  gl_FragColor = vec4(col, alpha);',
      '  #include <fog_fragment>',
      '}',
    ].join('\n'),
  });

  const group = new THREE.Group();
  // River ribbon
  const rs = riverSamples();
  const pos = [], idx = [];
  for (let i = 0; i < rs.length; i++) {
    const a = rs[Math.max(0, i - 1)], b = rs[Math.min(rs.length - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const rx = -tz, rz = tx;
    const hw = 9.2 - 3.0 * rs[i].q;
    pos.push(rs[i].x - rx * hw, WATER_Y, rs[i].z - rz * hw, rs[i].x + rx * hw, WATER_Y, rs[i].z + rz * hw);
  }
  for (let i = 0; i < rs.length - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, d, a, d, c);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rg.setIndex(idx);
  rg.computeVertexNormals();
  const river = new THREE.Mesh(rg, mat);
  river.renderOrder = 2;
  group.add(river);

  const disc = new THREE.CircleGeometry(1, 56);
  const lagoon = new THREE.Mesh(disc, mat);
  lagoon.rotation.x = -Math.PI / 2; lagoon.scale.set(38.5, 30.5, 1); lagoon.position.set(22, WATER_Y, 38); lagoon.renderOrder = 2;
  group.add(lagoon);
  const pool = new THREE.Mesh(disc, mat);
  pool.rotation.x = -Math.PI / 2; pool.scale.set(18.5, 16, 1); pool.position.set(-104, WATER_Y, -163); pool.renderOrder = 2;
  group.add(pool);
  scene.add(group);

  // Lily pads + lotus flowers on the lagoon
  const lilyGeo = new THREE.CircleGeometry(1, 14, 0.3, Math.PI * 2 - 0.6);
  const lilyMat = new THREE.MeshStandardMaterial({ color: PAL.leafMid, roughness: 0.7, side: THREE.DoubleSide });
  const lotusMat = new THREE.MeshStandardMaterial({ color: 0xff8fb5, roughness: 0.6, emissive: 0x4a1a28, emissiveIntensity: 0.35 });
  const lotusGeo = new THREE.SphereGeometry(0.42, 8, 6);
  for (const [lx, lz, d] of [[4, 48, 3.0], [10, 53, 2.2], [36, 26, 3.2], [41, 48, 2.4], [-30, -12, 2.6], [28, 52, 2.0], [-14, 54, 2.6], [50, 36, 2.2]]) {
    const pad = new THREE.Mesh(lilyGeo, lilyMat);
    pad.rotation.x = -Math.PI / 2; pad.rotation.z = lx * 0.7; pad.scale.set(d, d * 0.9, 1); pad.position.set(lx, WATER_Y + 0.05, lz);
    group.add(pad);
    const lotus = new THREE.Mesh(lotusGeo, lotusMat);
    lotus.scale.set(d * 0.24, d * 0.16, d * 0.24); lotus.position.set(lx + d * 0.15, WATER_Y + 0.14, lz);
    group.add(lotus);
  }

  return { group, mat, update(time) { mat.uniforms.uTime.value = time; } };
}
