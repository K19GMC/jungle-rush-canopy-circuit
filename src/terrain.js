// Terrain, sky, lights and water for the Canopy Circuit.
import * as THREE from 'three';
import { PAL, LIGHTING } from './config.js';
import { getSurfaceLibrary, dress } from './materials.js';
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
  const sunDir = new THREE.Vector3().fromArray(LIGHTING.sunDir).normalize();
  scene.fog = new THREE.FogExp2(LIGHTING.fogColor, LIGHTING.fogDensity);
  scene.background = new THREE.Color(LIGHTING.fogColor);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color('#1f4f8c') },
      uMid: { value: new THREE.Color('#6ea6cf') },
      uHorizon: { value: new THREE.Color('#ffb56b') },
      uSun: { value: sunDir.clone() },
      uTime: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uSun; uniform float uTime; varying vec3 vDir;',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float noise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
      '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
      'float fbm(vec2 p){ float a = 0.5; float s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }',
      'void main(){',
      '  vec3 d = normalize(vDir); float h = d.y;',
      '  float sd = max(dot(d, normalize(uSun)), 0.0);',
      // dusk-blue zenith fading into a warm, sun-lit horizon band
      '  vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.20, h));',
      '  col = mix(col, uTop, smoothstep(0.14, 0.72, h));',
      '  col += vec3(1.0, 0.46, 0.20) * (1.0 - smoothstep(0.0, 0.26, h)) * (0.28 + 0.55 * pow(sd, 2.0));',
      // wispy high clouds, lit peach and gold on the sun side
      '  vec2 cp = d.xz / max(h + 0.16, 0.06) * 0.55;',
      '  float cl = fbm(cp * 0.9 + vec2(uTime * 0.006, 3.7));',
      '  float cl2 = fbm(cp * 2.1 - vec2(uTime * 0.004, 1.3));',
      '  float cm = smoothstep(0.46, 0.78, cl * 0.72 + cl2 * 0.34) * smoothstep(0.015, 0.12, h) * (1.0 - smoothstep(0.42, 0.85, h));',
      '  vec3 cloudCol = mix(vec3(0.32, 0.30, 0.42), vec3(1.9, 1.05, 0.58), pow(sd, 2.6));',
      '  cloudCol = mix(cloudCol, vec3(2.4, 1.35, 0.72), pow(sd, 9.0) * 0.8);',
      '  col = mix(col, cloudCol, cm * 0.8);',
      // low sun disc and layered bloom-friendly glow
      '  col += vec3(1.0, 0.58, 0.26) * (pow(sd, 2400.0) * 26.0 + pow(sd, 220.0) * 2.4 + pow(sd, 22.0) * 0.55 + pow(sd, 4.0) * 0.16);',
      '  col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.22, h));',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 40, 22), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // Golden-hour key light, cool sky fill and hemisphere bounce.
  const hemi = new THREE.HemisphereLight(LIGHTING.hemiSky, LIGHTING.hemiGround, LIGHTING.hemiIntensity);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(LIGHTING.sunColor, LIGHTING.sunIntensity);
  sun.position.copy(sunDir).multiplyScalar(330).add(new THREE.Vector3(-10, 0, 0));
  sun.target.position.set(-10, 0, 0);
  sun.castShadow = true;
  const maxTex = renderer && renderer.capabilities ? renderer.capabilities.maxTextureSize : 2048;
  const shadowSize = maxTex >= 4096 ? 2048 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const sc = sun.shadow.camera;
  sc.left = -220; sc.right = 220; sc.top = 220; sc.bottom = -220; sc.near = 30; sc.far = 760;
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.65;
  sun.shadow.radius = 3.2;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(LIGHTING.fillColor, LIGHTING.fillIntensity);
  fill.position.set(-sunDir.x * 200, 120, -sunDir.z * 200);
  scene.add(fill);

  // Warm sprite clouds for depth + parallax in front of the shader sky.
  const cloudTex = makeCloudTexture();
  const clouds = [];
  const rng = mulberry32(4242);
  const tints = ['#ffd9b0', '#ffbe93', '#ffad9e', '#ffe4c4'];
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.SpriteMaterial({
      map: cloudTex, color: tints[i % tints.length], transparent: true, opacity: 0.5,
      depthWrite: false, fog: false, blending: THREE.NormalBlending,
    });
    const sp = new THREE.Sprite(mat);
    const ang = (i / 14) * Math.PI * 2 + rng() * 0.35;
    const rad = 560 + rng() * 240;
    const w = 170 + rng() * 150;
    sp.scale.set(w, w * 0.42, 1);
    sp.position.set(-10 + Math.cos(ang) * rad, 105 + rng() * 150, 0 + Math.sin(ang) * rad);
    sp.userData = { ang, rad, speed: 0.003 + rng() * 0.003, y: sp.position.y };
    clouds.push(sp);
    scene.add(sp);
  }
  // HDR sun bloom sprite (feeds the selective bloom pass)
  const glowMat = new THREE.SpriteMaterial({ map: makeGlowTexture(), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  glowMat.color.setRGB(2.6, 1.45, 0.65);
  const glow = new THREE.Sprite(glowMat);
  glow.position.copy(sunDir).multiplyScalar(1180);
  glow.scale.set(420, 420, 1);
  scene.add(glow);

  return {
    sun, hemi, fill, clouds, sunDir, sky, skyMat,
    update(dt, time = 0) {
      skyMat.uniforms.uTime.value = time;
      for (const c of clouds) {
        const u = c.userData; u.ang += u.speed * dt;
        c.position.x = -10 + Math.cos(u.ang) * u.rad;
        c.position.z = Math.sin(u.ang) * u.rad;
      }
    },
  };
}

// ------------------------------------------------------------------ terrain mesh
export function buildTerrain(scene, lib = getSurfaceLibrary(null)) {
  const { X0, X1, Z0, Z1, CELL } = WORLD;
  const cols = Math.round((X1 - X0) / CELL) + 1;
  const rows = Math.round((Z1 - Z0) / CELL) + 1;
  const count = cols * rows;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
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
      uv[i * 2] = x / 23; uv[i * 2 + 1] = z / 23;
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
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mat = dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0.0 }), lib.ground, { normalScale: 1.15, aoIntensity: 0.9 });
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

export function buildWater(scene, { lib = null, envMap = null, quality = 'high' } = {}) {
  const usePlanar = quality !== 'low';
  const sunDir = new THREE.Vector3().fromArray(LIGHTING.sunDir).normalize();
  const reflectRT = usePlanar
    ? new THREE.WebGLRenderTarget(640, 360, {
      type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    })
    : null;
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6);
  const texMatrix = new THREE.Matrix4();
  const virtualCam = new THREE.PerspectiveCamera();
  const _fwd = new THREE.Vector3(), _tgt = new THREE.Vector3(), _up = new THREE.Vector3();

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color('#0a465e') },
        uLight: { value: new THREE.Color('#25879b') },
        uShallow: { value: new THREE.Color('#ffb877') },
        uSunDir: { value: sunDir.clone() },
        uSunColor: { value: new THREE.Color(1.9, 1.18, 0.62) },
        uSkyTop: { value: new THREE.Color('#1f4f8c') },
        uSkyHorizon: { value: new THREE.Color('#ffb56b') },
        uMistColor: { value: new THREE.Color(LIGHTING.mistColor) },
        uReflect: { value: null },
        uReflectOn: { value: 0 },
        uReflectStrength: { value: 0.86 },
        uTexMatrix: { value: new THREE.Matrix4() },
      },
    ]),
    vertexShader: [
      'uniform mat4 uTexMatrix;',
      'varying vec3 vWorld;',
      'varying vec4 vReflect;',
      '#include <fog_pars_vertex>',
      'void main(){',
      '  vec4 wp = modelMatrix * vec4(position, 1.0);',
      '  vWorld = wp.xyz;',
      '  vReflect = uTexMatrix * wp;',
      '  vec4 mvPosition = viewMatrix * wp;',
      '  gl_Position = projectionMatrix * mvPosition;',
      '  #include <fog_vertex>',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform float uTime; uniform vec3 uDeep; uniform vec3 uLight; uniform vec3 uShallow;',
      'uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSkyTop; uniform vec3 uSkyHorizon; uniform vec3 uMistColor;',
      'uniform sampler2D uReflect; uniform float uReflectOn; uniform float uReflectStrength;',
      'varying vec3 vWorld; varying vec4 vReflect;',
      '#include <fog_pars_fragment>',
      'void main(){',
      '  vec2 p = vWorld.xz; float t = uTime;',
      // analytic wave train normals (cheap, no texture fetch): swell + wind chop + fine ripples
      '  float a1 = p.x * 0.23 + p.y * 0.11 + t * 1.1;',
      '  float a2 = p.x * 0.16 - p.y * 0.29 - t * 0.9;',
      '  float a3 = p.x * 0.61 + p.y * 0.43 + t * 2.0;',
      '  float a4 = p.x * 0.95 - p.y * 0.81 - t * 2.7;',
      '  float a5 = p.x * 2.3 + p.y * 1.7 + t * 3.9;',
      '  vec2 grad = vec2(0.23, 0.11) * cos(a1) * 0.55',
      '            + vec2(0.16, -0.29) * cos(a2) * 0.5',
      '            + vec2(0.61, 0.43) * cos(a3) * 0.2',
      '            + vec2(0.95, -0.81) * cos(a4) * 0.1',
      '            + vec2(2.3, 1.7) * cos(a5) * 0.035;',
      '  vec3 N = normalize(vec3(-grad.x * 0.55, 1.0, -grad.y * 0.55));',
      '  vec3 V = normalize(cameraPosition - vWorld);',
      '  float ndv = max(dot(N, V), 0.0);',
      '  float fres = 0.025 + 0.975 * pow(1.0 - ndv, 5.0);',
      '  vec3 R = reflect(-V, N);',
      '  vec3 skyRefl = mix(uSkyHorizon, uSkyTop, smoothstep(0.0, 0.55, R.y));',
      '  float sdot = max(dot(R, normalize(uSunDir)), 0.0);',
      '  skyRefl += uSunColor * (pow(sdot, 220.0) * 7.0 + pow(sdot, 18.0) * 0.45);',
      '  vec3 refl = skyRefl;',
      '  if (uReflectOn > 0.5) {',
      '    vec2 ruv = vReflect.xy / max(vReflect.w, 0.0001);',
      '    ruv += N.xz * 0.045;',
      '    ruv = clamp(ruv, vec2(0.002), vec2(0.998));',
      '    vec3 planar = texture2D(uReflect, ruv).rgb;',
      '    refl = mix(skyRefl, planar, uReflectStrength);',
      '  }',
      '  float crest = smoothstep(-0.1, 0.75, sin(a1) * 0.45 + sin(a2) * 0.35 + sin(a3) * 0.25);',
      '  vec3 body = mix(uDeep, uLight, crest);',
      '  body = mix(body, uShallow, pow(1.0 - ndv, 2.0) * 0.22);',
      '  vec3 col = mix(body, refl, clamp(fres * 1.1 + 0.08, 0.0, 0.94));',
      '  vec3 H = normalize(V + normalize(uSunDir));',
      '  col += uSunColor * pow(max(dot(N, H), 0.0), 520.0) * 6.0;',
      '  col += uSunColor * pow(max(dot(N, H), 0.0), 60.0) * 0.2;',
      '  float alpha = mix(0.84, 0.985, fres);',
      '  gl_FragColor = vec4(col, alpha);',
      '  #include <fog_fragment>',
      '  float mistAmt = clamp((1.0 - exp(-vFogDepth * 0.012)) * 0.5, 0.0, 0.55);',
      '  gl_FragColor.rgb = mix(gl_FragColor.rgb, uMistColor, mistAmt);',
      '}',
    ].join('\n'),
  });
  if (usePlanar) {
    mat.uniforms.uReflect.value = reflectRT.texture;
    mat.uniforms.uReflectOn.value = 1;
  }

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
  const lilyMat = new THREE.MeshStandardMaterial({ color: PAL.leafMid, roughness: 0.62, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  if (lib) dress(lilyMat, lib.detail, { detail: false, normalScale: 0.6 });
  const lotusMat = new THREE.MeshStandardMaterial({ color: 0xff8fb5, roughness: 0.55, emissive: 0x4a1a28, emissiveIntensity: 0.35 });
  const lotusGeo = new THREE.SphereGeometry(0.42, 8, 6);
  for (const [lx, lz, d] of [[4, 48, 3.0], [10, 53, 2.2], [36, 26, 3.2], [41, 48, 2.4], [-30, -12, 2.6], [28, 52, 2.0], [-14, 54, 2.6], [50, 36, 2.2]]) {
    const pad = new THREE.Mesh(lilyGeo, lilyMat);
    pad.rotation.x = -Math.PI / 2; pad.rotation.z = lx * 0.7; pad.scale.set(d, d * 0.9, 1); pad.position.set(lx, WATER_Y + 0.05, lz);
    group.add(pad);
    const lotus = new THREE.Mesh(lotusGeo, lotusMat);
    lotus.scale.set(d * 0.24, d * 0.16, d * 0.24); lotus.position.set(lx + d * 0.15, WATER_Y + 0.14, lz);
    group.add(lotus);
  }

  function setSize(w, h) {
    if (!reflectRT) return;
    const rw = Math.min(1024, Math.max(256, Math.floor(w * 0.45)));
    const rh = Math.min(576, Math.max(144, Math.floor(h * 0.45)));
    reflectRT.setSize(rw, rh);
  }

  // Pass 3: planar reflection – mirrors the camera under the water plane into a half-res HDR target.
  function renderReflection(renderer, scn, camera) {
    if (!usePlanar || !reflectRT) return;
    camera.updateMatrixWorld();
    const p = camera.position;
    virtualCam.position.set(p.x, 2 * WATER_Y - p.y, p.z);
    _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _tgt.set(p.x + _fwd.x, 2 * WATER_Y - (p.y + _fwd.y), p.z + _fwd.z);
    _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _up.y = -_up.y;
    virtualCam.up.copy(_up);
    virtualCam.lookAt(_tgt);
    virtualCam.fov = camera.fov; virtualCam.aspect = camera.aspect; virtualCam.near = camera.near; virtualCam.far = camera.far;
    virtualCam.updateProjectionMatrix();
    virtualCam.updateMatrixWorld();
    texMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(virtualCam.projectionMatrix).multiply(virtualCam.matrixWorldInverse);
    mat.uniforms.uTexMatrix.value.copy(texMatrix);

    const prevRT = renderer.getRenderTarget();
    group.visible = false;
    clipPlane.constant = -(WATER_Y + 0.08);
    renderer.setRenderTarget(reflectRT);
    renderer.clear();
    renderer.render(scn, virtualCam);
    renderer.setRenderTarget(prevRT);
    clipPlane.constant = 1e6;
    group.visible = true;
  }

  return {
    group, mat, reflectRT, clipPlane, usePlanar, renderReflection, setSize,
    update(time) { mat.uniforms.uTime.value = time; },
  };
}
