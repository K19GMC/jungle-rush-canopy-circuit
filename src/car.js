// Hero vehicle: a detailed expedition 4x4 (two-tone copper body, cream roof, roof rack, spare wheel).
// Built entirely from procedural geometry with clear-coat paint, chrome, tinted glass and HDR lamps.
import * as THREE from 'three';
import { clamp, GeoBuilder, G_BOX, G_CYL, G_SPHERE, roundedBoxGeometry, worldM, scaleM } from './geo.js';
import { surfaceHeight } from './surface.js';

// Local frame: +X = right, +Y = up, -Z = forward (matches the track/camera convention).
const BODY = '#b44a20', BODY_DARK = '#8f3a18', CREAM = '#e9e1cf', CREAM_DARK = '#cfc5b0';
const TRIM = '#1b2022', TRIM2 = '#2b3336', RUBBER = '#121618', CHROME = '#d2dadd';
const RIM = '#c9d2d4', HUB = '#22282a', RIM_DARK = '#3a4346';
const LIGHT_W = '#fff3d1', LIGHT_R = '#ff3524', LIGHT_A = '#ff9d33', PLATE = '#f2ecd9';
const TAN = '#b08c5c', OLIVE = '#5f6e4c', REDCAN = '#a8392a', SEAT = '#2a2420';

const WHEEL_R = 0.49;
const AXLE_F = -1.58, AXLE_R = 1.67, TRACK_X = 0.93;

const RBOX = new Map();
function rboxGeo(sx, sy, sz, r = 0.08, seg = 3) {
  const key = `${sx.toFixed(3)}|${sy.toFixed(3)}|${sz.toFixed(3)}|${r.toFixed(3)}|${seg}`;
  let g = RBOX.get(key);
  // GeoBuilder expands indexed geometry vertex by vertex, so beveled boxes are flattened once here.
  if (!g) { g = roundedBoxGeometry(sx, sy, sz, r, seg).toNonIndexed(); RBOX.set(key, g); }
  return g;
}
// Adds a smooth beveled box in the car's local frame. rx tilts around the axle axis (nose up = +rx).
function rb(b, x, y, z, sx, sy, sz, r, color, ry = 0, rx = 0, rz = 0, seg = 3) {
  b.add(rboxGeo(sx, sy, sz, r, seg), worldM(x, y, z, ry, rx, rz), color);
}
function cylX(b, x, y, z, dia, len, color, geo = G_CYL_X) {
  b.add(geo, scaleM(worldM(x, y, z), len, dia, dia), color);
}
function cylY(b, x, y, z, dia, len, color, geo = G_CYL) {
  b.add(geo, scaleM(worldM(x, y, z), dia, len, dia), color);
}
function cylZ(b, x, y, z, dia, len, color, geo = G_CYL_Z) {
  b.add(geo, scaleM(worldM(x, y, z), dia, dia, len), color);
}
function ball(b, x, y, z, dx, dy, dz, color, geo = G_SPHERE) {
  b.add(geo, scaleM(worldM(x, y, z), dx, dy, dz), color);
}

const G_CYL_X = new THREE.CylinderGeometry(0.5, 0.5, 1, 26).rotateZ(Math.PI / 2).toNonIndexed();
const G_CYL_Z = new THREE.CylinderGeometry(0.5, 0.5, 1, 26).rotateX(Math.PI / 2).toNonIndexed();
const G_CYL_Y = new THREE.CylinderGeometry(0.5, 0.5, 1, 26).toNonIndexed();
const G_FLARE = new THREE.TorusGeometry(0.655, 0.065, 8, 22, Math.PI).toNonIndexed();
const G_STEER = new THREE.TorusGeometry(0.155, 0.026, 8, 20).toNonIndexed();

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;

  // Metallic base coat under a glossy clear coat, lit by the PMREM environment map.
  const paintMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.34, metalness: 0.48,
    clearcoat: 1.0, clearcoatRoughness: 0.045, envMapIntensity: 1.2,
  });
  // Matte plastics, rubber, cargo and interior.
  const trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0.16, envMapIntensity: 0.8 });
  // Bumpers, grille bars, mirrors, exhausts and brightwork.
  const chromeMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.2, metalness: 0.96, clearcoat: 0.5, clearcoatRoughness: 0.07, envMapIntensity: 1.45,
  });
  // HDR lamps and lenses (values above 1 feed the bloom pass).
  const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  neonMat.color.setRGB(1.95, 1.95, 1.95);
  // Deeply tinted privacy glass.
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1b22, roughness: 0.05, metalness: 0.3, clearcoat: 1.0, clearcoatRoughness: 0.03,
    envMapIntensity: 1.9, transparent: true, opacity: 0.9,
  });
  // Tyres, alloy rims, hubs and brake discs share one vertex-coloured mesh per wheel.
  const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.42, envMapIntensity: 1.05 });
  const flameMat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  flameMat.color.setRGB(1.8, 1.25, 0.8);

  // ---------------------------------------------------------------- wheel
  const wb = new GeoBuilder();
  // tread + rounded sidewall shoulders
  cylX(wb, 0, 0, 0, 0.98, 0.3, RUBBER, G_CYL_X);
  cylX(wb, 0.015, 0, 0, 0.94, 0.36, '#191e20', G_CYL_X);
  cylX(wb, -0.015, 0, 0, 0.94, 0.36, '#191e20', G_CYL_X);
  // raised tread blocks around the circumference
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const m = new THREE.Matrix4().makeRotationX(a).multiply(new THREE.Matrix4().makeTranslation(0, 0.49, 0))
      .multiply(new THREE.Matrix4().makeScale(0.34, 0.045, 0.11));
    wb.add(G_BOX, m, '#0d1012');
  }
  // alloy rim barrel, lip and dark inner barrel
  cylX(wb, 0, 0, 0, 0.68, 0.37, RIM_DARK, G_CYL_X);
  cylX(wb, 0, 0, 0, 0.62, 0.385, RIM, G_CYL_X);
  cylX(wb, 0, 0, 0, 0.5, 0.395, '#2b3336', G_CYL_X);
  // five twin spokes
  for (let i = 0; i < 5; i++) {
    for (const off of [-0.115, 0.115]) {
      const a = (i / 5) * Math.PI * 2 + off;
      const m = new THREE.Matrix4().makeRotationX(a).multiply(new THREE.Matrix4().makeTranslation(0, 0.155, 0))
        .multiply(new THREE.Matrix4().makeScale(0.41, 0.25, 0.036));
      wb.add(G_BOX, m, '#dde4e6');
    }
  }
  // hub, centre cap and lug nuts
  cylX(wb, 0, 0, 0, 0.2, 0.42, RIM_DARK, G_CYL_X);
  cylX(wb, 0, 0, 0, 0.12, 0.435, HUB, G_CYL_X);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const m = new THREE.Matrix4().makeRotationX(a).multiply(new THREE.Matrix4().makeTranslation(0, 0.075, 0));
    wb.add(G_CYL_X, m.multiply(new THREE.Matrix4().makeScale(0.42, 0.028, 0.028)), '#cfd7d9');
  }
  const wheelGeo = wb.build();

  // ---------------------------------------------------------------- boost flame (exhaust afterburner)
  const fb = new GeoBuilder();
  for (const sx of [-0.58, 0.58]) {
    fb.add(G_CYL_Z, scaleM(worldM(sx, 0, 0.42), 0.34, 0.34, 1.1), '#ff8a2a');
    fb.add(G_CYL_Z, scaleM(worldM(sx, 0, 0.28), 0.18, 0.18, 0.72), '#fff0b0');
  }
  const flameGeo = fb.build();

  SHARED = { paintMat, trimMat, chromeMat, neonMat, glassMat, wheelMat, flameMat, wheelGeo, flameGeo };
  return SHARED;
}

// Builds the static body shell, returning one merged geometry per material.
function buildBody() {
  const p = new GeoBuilder();   // clear-coat paint (copper + cream)
  const t = new GeoBuilder();   // matte trim, plastics, rubber, interior, cargo
  const c = new GeoBuilder();   // chrome / brightwork
  const n = new GeoBuilder();   // HDR lamps
  const g = new GeoBuilder();   // tinted glass

  // ================================================================ lower body
  rb(t, 0, 0.56, 0.02, 1.72, 0.16, 4.18, 0.05, TRIM, 0, 0, 0, 2);          // underbody / chassis
  rb(p, 0, 0.93, 0.0, 1.96, 0.64, 4.46, 0.14, BODY, 0, 0, 0, 4);            // main hull
  rb(t, 0, 0.64, 0.02, 1.99, 0.2, 4.44, 0.06, TRIM2, 0, 0, 0, 2);           // lower rocker cladding
  rb(p, 0, 1.265, -1.52, 1.84, 0.13, 1.34, 0.1, BODY, 0, -0.05, 0, 4);      // hood
  rb(t, 0, 1.34, -1.44, 0.6, 0.05, 0.42, 0.03, TRIM, 0, -0.05, 0, 2);       // hood vent
  rb(c, 0, 1.345, -1.18, 0.46, 0.025, 0.05, 0.02, CHROME, 0, -0.05, 0, 2);  // vent trim
  rb(t, 0, 1.25, -0.9, 1.7, 0.06, 0.16, 0.03, TRIM, 0, 0, 0, 2);            // wiper cowl

  // front and rear fenders + arch liners + flares
  for (const sx of [-1, 1]) {
    rb(p, sx * 0.92, 1.13, AXLE_F, 0.26, 0.34, 1.2, 0.13, BODY, 0, 0, 0, 3);
    rb(p, sx * 0.92, 1.13, AXLE_R, 0.26, 0.34, 1.22, 0.13, BODY, 0, 0, 0, 3);
    for (const az of [AXLE_F, AXLE_R]) {
      cylX(t, sx * 0.95, 0.5, az, 1.24, 0.5, '#0b0e0f', G_CYL_X);            // dark wheel well
      p.add(G_FLARE, worldM(sx * 1.05, WHEEL_R, az, -Math.PI / 2), BODY);    // painted arch flare
      rb(t, sx * 1.05, 0.5, az + 0.5, 0.2, 0.07, 0.5, 0.03, TRIM, 0, 0, 0, 2); // mud flap
    }
    // running board with a chrome step strip
    rb(t, sx * 1.02, 0.48, 0.05, 0.22, 0.07, 2.02, 0.03, TRIM2, 0, 0, 0, 2);
    rb(c, sx * 1.11, 0.51, 0.05, 0.06, 0.025, 1.78, 0.012, CHROME, 0, 0, 0, 2);
  }

  // ================================================================ front fascia
  rb(t, 0, 1.03, -2.24, 1.08, 0.38, 0.12, 0.06, '#101415', 0, 0, 0, 2);      // grille surround
  for (const gy of [0.93, 1.03, 1.13]) rb(c, 0, gy, -2.305, 0.96, 0.035, 0.035, 0.015, CHROME, 0, 0, 0, 2);
  for (const gx of [-0.3, 0.3]) rb(t, gx, 1.03, -2.3, 0.04, 0.3, 0.035, 0.015, '#101415', 0, 0, 0, 2);
  rb(c, 0, 1.03, -2.335, 0.15, 0.11, 0.04, 0.025, CHROME, 0, 0, 0, 2);      // badge
  for (const sx of [-1, 1]) {
    rb(c, sx * 0.74, 1.05, -2.235, 0.44, 0.3, 0.07, 0.05, CHROME, 0, 0, 0, 3);  // headlight bezel
    rb(n, sx * 0.74, 1.05, -2.265, 0.36, 0.22, 0.06, 0.04, LIGHT_W, 0, 0, 0, 3); // lens
    cylZ(n, sx * 0.69, 1.05, -2.3, 0.13, 0.04, '#ffffff', G_CYL_Z);             // projector core
    rb(n, sx * 0.965, 1.05, -2.2, 0.1, 0.2, 0.07, 0.03, LIGHT_A, 0, 0, 0, 2);   // indicator
  }
  // bumper bar, chrome over-rider, skid plate, fog lamps, plate and recovery hooks
  rb(t, 0, 0.67, -2.2, 2.08, 0.3, 0.44, 0.1, TRIM2, 0, 0, 0, 3);
  rb(c, 0, 0.77, -2.4, 1.25, 0.1, 0.07, 0.03, CHROME, 0, 0, 0, 2);
  rb(c, 0, 0.5, -2.26, 1.25, 0.12, 0.34, 0.04, CHROME, 0, -0.22, 0, 2);      // brushed skid plate
  for (const sx of [-1, 1]) {
    rb(n, sx * 0.74, 0.65, -2.43, 0.15, 0.1, 0.05, 0.025, '#ffe6ae', 0, 0, 0, 2);
    rb(c, sx * 0.48, 0.49, -2.41, 0.08, 0.1, 0.12, 0.03, '#e0532f', 0, 0, 0, 2); // coral tow hook
  }
  rb(c, 0, 0.67, -2.445, 0.56, 0.18, 0.03, 0.02, CHROME, 0, 0, 0, 2);
  rb(t, 0, 0.67, -2.455, 0.48, 0.12, 0.03, 0.015, PLATE, 0, 0, 0, 2);

  // ================================================================ rear end
  rb(t, 0, 0.67, 2.2, 2.08, 0.32, 0.42, 0.1, TRIM2, 0, 0, 0, 3);
  rb(c, 0, 0.76, 2.4, 1.3, 0.09, 0.06, 0.03, CHROME, 0, 0, 0, 2);
  rb(c, 0, 0.5, 2.26, 1.1, 0.12, 0.32, 0.04, CHROME, 0, 0.2, 0, 2);
  for (const sx of [-1, 1]) {
    rb(t, sx * 0.86, 1.02, 2.22, 0.26, 0.52, 0.08, 0.05, TRIM, 0, 0, 0, 2);
    rb(n, sx * 0.86, 1.07, 2.255, 0.16, 0.3, 0.06, 0.035, LIGHT_R, 0, 0, 0, 2);
    rb(n, sx * 0.86, 0.86, 2.255, 0.16, 0.09, 0.06, 0.025, LIGHT_A, 0, 0, 0, 2);
  }
  // rear plate + handle strip
  rb(c, -0.58, 0.68, 2.415, 0.5, 0.17, 0.03, 0.02, CHROME, 0, 0, 0, 2);
  rb(t, -0.58, 0.68, 2.425, 0.42, 0.12, 0.03, 0.015, PLATE, 0, 0, 0, 2);
  rb(t, 0, 1.02, 2.255, 0.7, 0.05, 0.05, 0.02, TRIM, 0, 0, 0, 2);
  // spare wheel carrier bracket
  cylZ(c, 0.2, 1.18, 2.29, 0.34, 0.14, CHROME, G_CYL_Z);
  // exhaust tailpipe
  cylZ(c, -0.62, 0.5, 2.36, 0.11, 0.34, CHROME, G_CYL_Z);
  cylZ(t, -0.62, 0.5, 2.51, 0.085, 0.06, '#0c0f10', G_CYL_Z);

  // ================================================================ greenhouse
  rb(g, 0, 1.51, 0.72, 1.8, 0.56, 2.34, 0.1, '#0c1c23', 0, 0, 0, 4);        // side / rear glass volume
  rb(g, 0, 1.51, -0.7, 1.68, 0.68, 0.07, 0.05, '#0c1c23', 0, 0.55, 0, 4);    // raked windshield
  // pillars + roof in cream (classic two-tone expedition finish)
  rb(p, 0, 1.86, 0.72, 1.9, 0.14, 2.62, 0.08, CREAM, 0, 0, 0, 4);            // roof
  for (const sx of [-1, 1]) {
    rb(p, sx * 0.865, 1.51, -0.7, 0.11, 0.72, 0.11, 0.045, CREAM, 0, 0.55, 0, 3); // A-pillar
    rb(p, sx * 0.905, 1.51, 0.42, 0.06, 0.58, 0.17, 0.03, CREAM, 0, 0, 0, 2);     // B-pillar
    rb(p, sx * 0.905, 1.51, 1.22, 0.06, 0.58, 0.18, 0.03, CREAM, 0, 0, 0, 2);     // C-pillar
    rb(p, sx * 0.895, 1.51, 1.86, 0.08, 0.58, 0.2, 0.035, CREAM, 0, 0, 0, 2);     // D-pillar
    rb(p, sx * 0.93, 1.8, -0.54, 0.09, 0.1, 0.2, 0.04, CREAM, 0, 0, 0, 2);        // roof corner
    rb(t, sx * 0.985, 0.9, 0.2, 0.025, 0.06, 3.1, 0.012, TRIM, 0, 0, 0, 2);       // side moulding
    for (const dz of [-0.12, 0.78, 1.62]) rb(t, sx * 0.982, 0.93, dz, 0.02, 0.52, 0.028, 0.01, '#3a2a20', 0, 0, 0, 2); // door seams
    rb(c, sx * 0.995, 1.12, 0.08, 0.045, 0.045, 0.2, 0.02, CHROME, 0, 0, 0, 2);  // front door handle
    rb(c, sx * 0.995, 1.12, 0.98, 0.045, 0.045, 0.2, 0.02, CHROME, 0, 0, 0, 2);  // rear door handle
    // wing mirrors
    rb(t, sx * 1.0, 1.31, -0.62, 0.14, 0.05, 0.06, 0.02, TRIM, 0, 0, 0, 2);
    rb(p, sx * 1.11, 1.34, -0.62, 0.2, 0.15, 0.12, 0.045, CREAM, 0, 0, 0, 3);
    rb(g, sx * 1.13, 1.34, -0.555, 0.14, 0.1, 0.02, 0.01, '#0c1c23', 0, 0, 0, 2);
  }
  rb(t, 0, 1.245, 0.72, 1.84, 0.05, 2.36, 0.02, TRIM, 0, 0, 0, 2);            // beltline weather strip
  rb(t, 0, 1.9, 2.06, 1.86, 0.06, 0.22, 0.03, TRIM, 0, 0, 0, 2);              // rear roof spoiler
  // wipers
  rb(t, -0.38, 1.3, -0.83, 0.5, 0.025, 0.035, 0.012, TRIM, 0, 0.55, 0.22, 2);
  rb(t, 0.38, 1.3, -0.83, 0.5, 0.025, 0.035, 0.012, TRIM, 0, 0.55, 0.22, 2);
  // fuel filler cap on the left rear quarter
  cylX(c, -1.0, 1.06, 1.5, 0.19, 0.035, CHROME, G_CYL_X);

  // interior silhouettes seen faintly through the privacy glass
  for (const sx of [-1, 1]) {
    rb(t, sx * 0.42, 1.56, 0.62, 0.3, 0.3, 0.18, 0.06, SEAT, 0, 0, 0, 2);
    rb(t, sx * 0.42, 1.5, 1.25, 0.3, 0.3, 0.18, 0.06, SEAT, 0, 0, 0, 2);
  }
  rb(t, -0.42, 1.4, -0.36, 0.06, 0.3, 0.06, 0.02, TRIM, 0, 0, 0, 2);
  t.add(G_STEER, worldM(-0.42, 1.46, -0.32, 0, 0.4, 0), TRIM);

  // ================================================================ expedition roof rack + cargo
  for (const sx of [-1, 1]) {
    rb(t, sx * 0.78, 1.96, 0.7, 0.06, 0.06, 2.34, 0.02, TRIM, 0, 0, 0, 2);          // roof rails
    rb(t, sx * 0.84, 2.07, 0.7, 0.045, 0.05, 2.5, 0.02, TRIM2, 0, 0, 0, 2);         // basket side rails
    for (const dz of [-0.5, 0.1, 0.7, 1.3, 1.9]) rb(t, sx * 0.84, 2.02, dz, 0.04, 0.12, 0.04, 0.015, TRIM, 0, 0, 0, 2);
  }
  for (const dz of [-0.52, 0.1, 0.7, 1.3, 1.92]) rb(t, 0, 2.02, dz, 1.72, 0.05, 0.05, 0.02, TRIM, 0, 0, 0, 2);
  rb(t, 0, 2.07, -0.52, 1.72, 0.05, 0.045, 0.02, TRIM2, 0, 0, 0, 2);
  rb(t, 0, 2.07, 1.92, 1.72, 0.05, 0.045, 0.02, TRIM2, 0, 0, 0, 2);
  // cargo: strapped crate, rolled tarp and a red jerry can
  rb(t, -0.34, 2.12, 0.92, 0.72, 0.27, 0.86, 0.035, TAN, 0, 0, 0, 3);
  for (const dz of [0.64, 1.2]) rb(t, -0.34, 2.125, dz, 0.76, 0.285, 0.055, 0.02, TRIM, 0, 0, 0, 2);
  cylX(t, 0.3, 2.14, 0.14, 0.26, 0.92, OLIVE, G_CYL_X);
  for (const dx of [0.02, 0.58]) cylX(t, dx, 2.14, 0.14, 0.275, 0.055, TRIM, G_CYL_X);
  rb(t, 0.52, 2.19, 1.58, 0.3, 0.36, 0.17, 0.045, REDCAN, 0, 0, 0, 3);
  cylY(c, 0.46, 2.39, 1.58, 0.07, 0.06, CHROME, G_CYL_Y);
  rb(t, 0.58, 2.385, 1.58, 0.14, 0.04, 0.06, 0.02, TRIM, 0, 0, 0, 2);
  // roof light bar with four round spot lamps
  rb(t, 0, 1.975, -0.6, 1.52, 0.06, 0.1, 0.025, TRIM, 0, 0, 0, 2);
  for (const lx of [-0.56, -0.19, 0.19, 0.56]) {
    cylZ(t, lx, 2.05, -0.63, 0.23, 0.16, TRIM, G_CYL_Z);
    cylZ(n, lx, 2.05, -0.715, 0.17, 0.035, LIGHT_W, G_CYL_Z);
    rb(t, lx, 1.99, -0.58, 0.06, 0.1, 0.06, 0.02, TRIM, 0, 0, 0, 2);
  }
  // whip antenna on the rear corner
  cylY(t, -0.82, 2.16, 1.8, 0.028, 0.56, TRIM, G_CYL_Y);

  return { paint: p.build(), trim: t.build(), chrome: c.build(), neon: n.build(), glass: g.build() };
}

export function createCar(glowTex, flameTex) {
  const S = shared();
  const root = new THREE.Group();
  root.name = 'expedition-4x4';

  // Everything that leans on its suspension lives in `body`; wheels stay planted on the ground.
  const body = new THREE.Group();
  root.add(body);

  const shell = buildBody();
  const addMesh = (geo, mat, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = false;
    body.add(m);
    return m;
  };
  addMesh(shell.paint, S.paintMat);
  addMesh(shell.trim, S.trimMat);
  addMesh(shell.chrome, S.chromeMat);
  addMesh(shell.neon, S.neonMat, false);
  addMesh(shell.glass, S.glassMat, false);

  // ---- wheels: front pivots steer, inner spins roll (rear wheels lock under the e-brake)
  const wheels = [];
  for (const [name, wx, wz] of [['FL', -TRACK_X, AXLE_F], ['FR', TRACK_X, AXLE_F], ['RL', -TRACK_X, AXLE_R], ['RR', TRACK_X, AXLE_R]]) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, WHEEL_R, wz);
    const spin = new THREE.Group();
    const wheel = new THREE.Mesh(S.wheelGeo, S.wheelMat);
    wheel.castShadow = true; wheel.receiveShadow = false;
    spin.add(wheel);
    pivot.add(spin);
    root.add(pivot);
    wheels.push({ name, pivot, spin, front: name[0] === 'F' });
  }

  // ---- spare wheel bolted to the tailgate
  const spare = new THREE.Mesh(S.wheelGeo, S.wheelMat);
  spare.castShadow = true;
  spare.scale.setScalar(0.94);
  spare.rotation.y = Math.PI / 2;
  spare.position.set(0.2, 1.18, 2.45);
  body.add(spare);

  // ---- boost afterburner + glow
  const flame = new THREE.Mesh(S.flameGeo, S.flameMat);
  flame.position.set(0, 0.5, 2.5);
  flame.visible = false;
  flame.frustumCulled = false;
  body.add(flame);
  const flameGlowMat = new THREE.SpriteMaterial({
    map: flameTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  flameGlowMat.color.setRGB(1.8, 1.1, 0.5);
  const flameGlow = new THREE.Sprite(flameGlowMat);
  flameGlow.position.set(0, 0.62, 3.3);
  flameGlow.scale.set(3.4, 2.8, 1);
  body.add(flameGlow);

  // ---- lamp glows (headlights, roof spots and brake-reactive tail lamps)
  const headGlows = [], tailGlows = [];
  const mkGlow = (x, y, z, color, sx, sy, opacity) => {
    const mat = new THREE.SpriteMaterial({
      map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z); sp.scale.set(sx, sy, 1);
    body.add(sp);
    return sp;
  };
  for (const sx of [-1, 1]) {
    headGlows.push(mkGlow(sx * 0.74, 1.05, -2.36, 0xfff0c8, 1.25, 1.0, 0.42));
    tailGlows.push(mkGlow(sx * 0.86, 1.05, 2.34, 0xff3a24, 0.95, 1.25, 0.36));
  }
  for (const lx of [-0.56, -0.19, 0.19, 0.56]) headGlows.push(mkGlow(lx, 2.05, -0.76, 0xfff0c8, 0.62, 0.62, 0.34));

  return {
    group: root, body, wheels, spare, flame, flameGlow, headGlows, tailGlows,
    vis: {
      init: false, px: 0, pz: 0, yaw: 0, pitch: 0, roll: 0, bodyRoll: 0, bodyPitch: 0,
      spinF: 0, spinR: 0, steer: 0, flame: 0, brake: 0, boost: 0,
    },
  };
}

const _e = new THREE.Euler(), _qYaw = new THREE.Quaternion(), _qTilt = new THREE.Quaternion();

function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Poses the 4x4 from the free-roam simulation: terrain-following chassis, suspension lean,
// steering wheels, rolling/locked tyres, brake lamps and the nitro afterburner.
export function updateCar(car, drive, time, dt) {
  const c = drive.car;
  const v = car.vis;
  const k = dt > 0 ? 1 - Math.exp(-dt * 12) : 1;

  // Snap after a spawn / recover teleport, otherwise smooth the visual heading a little.
  const jumped = !v.init || Math.hypot(c.x - v.px, c.z - v.pz) > 10;
  if (jumped) {
    v.yaw = c.yaw; v.px = c.x; v.pz = c.z;
    v.pitch = 0; v.roll = 0; v.bodyRoll = 0; v.bodyPitch = 0;
    v.steer = c.steerAngle;
  } else {
    v.yaw += angleDelta(c.yaw, v.yaw) * Math.min(1, dt * 22);
    v.px = c.x; v.pz = c.z;
  }

  // Terrain-following tilt from four wheel contact samples on the surface under the car.
  const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  const hF = surfaceHeight(c.x + fx * 1.62, c.z + fz * 1.62);
  const hB = surfaceHeight(c.x - fx * 1.62, c.z - fz * 1.62);
  const hR = surfaceHeight(c.x + rx * 0.93, c.z + rz * 0.93);
  const hL = surfaceHeight(c.x - rx * 0.93, c.z - rz * 0.93);
  const tPitch = clamp(Math.atan2(hF - hB, 3.24), -0.42, 0.42);
  const tRoll = clamp(Math.atan2(hR - hL, 1.86), -0.34, 0.34);
  v.pitch += (tPitch - v.pitch) * k;
  v.roll += (tRoll - v.roll) * k;

  // Body-only suspension lean: rolls to the outside of a slide, dives under braking, squats on throttle.
  const tBodyRoll = clamp(-c.lateral * (c.ebrakeActive ? 0.02 : 0.012), -0.095, 0.095);
  const tBodyPitch = (c.braking ? -0.05 : 0) + (c.throttleInput > 0.15 && c.speed > 1 ? 0.028 : 0) + (c.boostTimer > 0.05 ? 0.022 : 0);
  const kb = dt > 0 ? 1 - Math.exp(-dt * 7.5) : 1;
  v.bodyRoll += (tBodyRoll - v.bodyRoll) * kb;
  v.bodyPitch += (tBodyPitch - v.bodyPitch) * kb;

  // Chassis transform: yaw around world Y, then terrain pitch/roll.
  _e.set(v.pitch, v.yaw, v.roll, 'YXZ');
  car.group.quaternion.setFromEuler(_e);
  const bounce = c.bump * Math.sin(time * 42) * 0.045 + Math.sin(time * 17) * 0.006 * clamp(c.speedAbs / 20, 0, 1);
  car.group.position.set(c.x, c.y + bounce, c.z);
  car.body.rotation.set(v.bodyPitch, 0, v.bodyRoll, 'YXZ');

  // Wheels: fronts steer (right input = negative yaw), rears lock while the e-brake is pulled.
  v.steer += (c.steerAngle - v.steer) * (dt > 0 ? Math.min(1, dt * 16) : 1);
  const rollF = c.speed * dt / WHEEL_R;
  const rollR = (c.ebrakeActive ? 0 : c.speed * dt / WHEEL_R);
  v.spinF = (v.spinF + rollF) % (Math.PI * 2);
  v.spinR = (v.spinR + rollR) % (Math.PI * 2);
  for (const w of car.wheels) {
    w.pivot.rotation.y = w.front ? -v.steer : 0;
    w.spin.rotation.x = -(w.front ? v.spinF : v.spinR);
  }

  // Afterburner flames while boosting.
  const boosting = c.boostTimer > 0.02 && c.speed > 2;
  v.flame += ((boosting ? 1 : 0) - v.flame) * (dt > 0 ? Math.min(1, dt * 11) : 1);
  const fl = v.flame;
  car.flame.visible = fl > 0.03;
  if (car.flame.visible) {
    const flick = 0.84 + 0.16 * Math.sin(time * 48) + 0.06 * Math.sin(time * 83);
    car.flame.scale.set(0.85 + 0.15 * fl, 0.85 + 0.15 * fl, fl * 1.25 * flick);
  }
  car.flameGlow.material.opacity = 0.7 * fl;
  const gs = 0.8 + 0.3 * fl + 0.06 * Math.sin(time * 33);
  car.flameGlow.scale.set(3.4 * gs, 2.8 * gs, 1);

  // Brake lamps brighten when slowing; headlight glows breathe very slightly.
  v.brake += ((c.braking && c.speedAbs > 0.5 ? 1 : 0) - v.brake) * (dt > 0 ? Math.min(1, dt * 14) : 1);
  for (const s of car.tailGlows) s.material.opacity = 0.34 + 0.62 * v.brake;
  const hg = 0.42 + 0.03 * Math.sin(time * 7.3);
  for (let i = 0; i < 2; i++) car.headGlows[i].material.opacity = hg;

  v.init = true;
}
