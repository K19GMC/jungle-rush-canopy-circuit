// Instanced jungle dressing: low-poly canopy trees, bushes, boulders and a few palms.
import * as THREE from 'three';
import { nearestTrack, mulberry32 } from './track.js';
import { waterEdge, heightAt, WORLD } from './terrain.js';
import { palmTree } from './landmarks.js';

export function buildVegetation(scene, B) {
  const rng = mulberry32(90210);
  const { X0, X1, Z0, Z1 } = WORLD;
  const near = {};
  const colliders = [];

  function clearOfLandmarks(x, z, r) {
    if (x < X0 + 5 || x > X1 - 5 || z < Z0 + 5 || z > Z1 - 5) return false;
    // Keep a generous open corridor beside the road so free-roam shortcuts stay fun and the camera stays clear.
    const nt = nearestTrack(x, z, near);
    const onBridge = nt.s > 570 && nt.s < 710;
    if (nt.dist < (onBridge ? 34.5 : 29.5)) return false;
    if (Math.hypot(x - 20, z + 68) < 31 + r * 0.4) return false;
    if (x > 4 && x < 96 && z > 144 && z < 186) return false;
    if (Math.abs(x + 104) < 27 && z < -148 && z > -196) return false;
    return true;
  }

  // ---------------------------------------------------------------- canopy trees
  const trees = [];
  function treeOk(x, z, r, gap = 0.84) {
    if (waterEdge(x, z) < 3.0 + r * 0.25) return false;
    if (!clearOfLandmarks(x, z, r)) return false;
    for (const t of trees) {
      const dx = t.x - x, dz = t.z - z, m = (t.r + r) * gap;
      if (dx * dx + dz * dz < m * m) return false;
    }
    return true;
  }
  for (let tries = 0; tries < 22000 && trees.length < 760; tries++) {
    const x = X0 + 8 + rng() * (X1 - X0 - 16);
    const z = Z0 + 8 + rng() * (Z1 - Z0 - 16);
    const r = 4.0 + rng() * 3.3;
    if (treeOk(x, z, r)) {
      trees.push({ x, z, r, h: 7.5 + r * 1.05 + rng() * 2.6, tone: rng(), tone2: rng(), spin: rng() * 6.28 });
      colliders.push({ x, z, r: 0.92 + r * 0.085, kind: 'tree' });
    }
  }

  const trunkGeo = new THREE.CylinderGeometry(0.34, 0.62, 1, 6);
  const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.0, flatShading: true });
  const canopyMat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.0, flatShading: true });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const canopy = new THREE.InstancedMesh(canopyGeo, canopyMat, trees.length * 2);
  trunks.castShadow = true; trunks.receiveShadow = false;
  canopy.castShadow = true; canopy.receiveShadow = true;
  const trunkCols = ['#6b4a2c', '#5b3b25', '#7a5434', '#61412a'].map(c => new THREE.Color(c));
  const canopyCols = ['#1f6a3c', '#2a7c45', '#358f4a', '#46a352', '#58b257', '#2e8546'].map(c => new THREE.Color(c));
  const topCols = ['#2f8a48', '#3fa054', '#55b45a', '#6fc25a'].map(c => new THREE.Color(c));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const eul = new THREE.Euler();
  trees.forEach((t, i) => {
    const gy = heightAt(t.x, t.z);
    const thick = 0.78 + t.r * 0.115;
    eul.set(0, t.spin, 0); q.setFromEuler(eul);
    m.compose(p.set(t.x, gy + t.h * 0.5 - 0.3, t.z), q, s.set(thick, t.h + 0.4, thick));
    trunks.setMatrixAt(i, m);
    trunks.setColorAt(i, trunkCols[Math.floor(t.tone * trunkCols.length) % trunkCols.length]);
    // main canopy blob
    eul.set(t.spin * 0.35, t.spin, t.spin * 0.2); q.setFromEuler(eul);
    m.compose(p.set(t.x, gy + t.h + t.r * 0.16, t.z), q, s.set(t.r, t.r * 0.82, t.r));
    canopy.setMatrixAt(i * 2, m);
    canopy.setColorAt(i * 2, canopyCols[Math.floor(t.tone * canopyCols.length) % canopyCols.length]);
    // smaller crown on top
    eul.set(t.spin * 0.6, t.spin * 2.1, 0.3); q.setFromEuler(eul);
    const off = t.r * 0.26;
    m.compose(p.set(t.x + Math.cos(t.spin * 3.1) * off, gy + t.h + t.r * 0.92, t.z + Math.sin(t.spin * 3.1) * off), q, s.set(t.r * 0.64, t.r * 0.58, t.r * 0.64));
    canopy.setMatrixAt(i * 2 + 1, m);
    canopy.setColorAt(i * 2 + 1, topCols[Math.floor(t.tone2 * topCols.length) % topCols.length]);
  });
  trunks.instanceMatrix.needsUpdate = true; canopy.instanceMatrix.needsUpdate = true;
  if (trunks.instanceColor) trunks.instanceColor.needsUpdate = true;
  if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
  scene.add(trunks, canopy);

  // ---------------------------------------------------------------- bushes
  const bushes = [];
  for (let tries = 0; tries < 6500 && bushes.length < 500; tries++) {
    const x = X0 + 10 + rng() * (X1 - X0 - 20), z = Z0 + 10 + rng() * (Z1 - Z0 - 20);
    const r = 1.1 + rng() * 1.8;
    if (waterEdge(x, z) < 2.2) continue;
    const d = nearestTrack(x, z, near).dist;
    if (d < 17.5) continue;
    if (Math.hypot(x - 20, z + 68) < 27) continue;
    if (x > 4 && x < 96 && z > 144 && z < 186) continue;
    if (Math.abs(x + 104) < 25 && z < -148 && z > -196) continue;
    bushes.push({ x, z, r, tone: rng(), rot: rng() * 6.28 });
  }
  const bushMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.0, flatShading: true });
  const bushMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), bushMat, bushes.length);
  bushMesh.castShadow = false; bushMesh.receiveShadow = true;
  const bushCols = ['#2a7c45', '#358f4a', '#46a352', '#5ab55a', '#6fc25a', '#237040'].map(c => new THREE.Color(c));
  bushes.forEach((b, i) => {
    const gy = heightAt(b.x, b.z);
    eul.set(0.2, b.rot, 0.15); q.setFromEuler(eul);
    m.compose(p.set(b.x, gy + b.r * 0.32, b.z), q, s.set(b.r, b.r * 0.72, b.r));
    bushMesh.setMatrixAt(i, m);
    bushMesh.setColorAt(i, bushCols[Math.floor(b.tone * bushCols.length) % bushCols.length]);
  });
  bushMesh.instanceMatrix.needsUpdate = true;
  if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
  scene.add(bushMesh);

  // ---------------------------------------------------------------- boulders
  const rocks = [];
  for (let tries = 0; tries < 5200 && rocks.length < 150; tries++) {
    const x = X0 + 10 + rng() * (X1 - X0 - 20), z = Z0 + 10 + rng() * (Z1 - Z0 - 20);
    const r = 0.9 + rng() * 1.6;
    const e = waterEdge(x, z);
    const d = nearestTrack(x, z, near).dist;
    const shore = e > 1.2 && e < 9 && d > 20;
    const wild = e > 12 && d > 18.5 && d < 30;
    if (!shore && !wild) continue;
    if (Math.hypot(x - 20, z + 68) < 27) continue;
    if (x > 4 && x < 96 && z > 144 && z < 186) continue;
    if (Math.abs(x + 104) < 26 && z < -148 && z > -196) continue;
    rocks.push({ x, z, r, tone: rng(), rot: rng() * 6.28, tilt: rng() * 0.6 });
    colliders.push({ x, z, r: r * 0.72, kind: 'rock' });
  }
  const rockMat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.0, flatShading: true });
  const rockMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rockMat, rocks.length);
  rockMesh.castShadow = true; rockMesh.receiveShadow = true;
  const rockCols = ['#7a8172', '#6b7367', '#8a8f80', '#5f685e'].map(c => new THREE.Color(c));
  rocks.forEach((rk, i) => {
    const gy = heightAt(rk.x, rk.z);
    eul.set(rk.tilt, rk.rot, rk.tilt * 0.5); q.setFromEuler(eul);
    m.compose(p.set(rk.x, gy + rk.r * 0.22, rk.z), q, s.set(rk.r, rk.r * 0.78, rk.r * 0.9));
    rockMesh.setMatrixAt(i, m);
    rockMesh.setColorAt(i, rockCols[Math.floor(rk.tone * rockCols.length) % rockCols.length]);
  });
  rockMesh.instanceMatrix.needsUpdate = true;
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
  scene.add(rockMesh);

  // ---------------------------------------------------------------- palms (merged into the static builder)
  let palms = 0;
  for (let tries = 0; tries < 2200 && palms < 36; tries++) {
    const x = X0 + 20 + rng() * (X1 - X0 - 40), z = Z0 + 20 + rng() * (Z1 - Z0 - 40);
    const e = waterEdge(x, z);
    const d = nearestTrack(x, z, near).dist;
    const nearWater = e > 2.5 && e < 13 && d > 23;
    const nearCamp = x > 2 && x < 100 && z > 140 && z < 190 && d > 23 && !(x > 9 && x < 91 && z > 150 && z < 180);
    if (!nearWater && !nearCamp) continue;
    if (Math.hypot(x - 20, z + 68) < 31) continue;
    if (Math.abs(x + 104) < 28 && z < -148) continue;
    if (trees.some(t => Math.hypot(t.x - x, t.z - z) < t.r + 2.2)) continue;
    const h = 7.5 + rng() * 3.6;
    palmTree(B.std, x, heightAt(x, z) - 0.1, z, h, 0.14 + rng() * 0.12, 0.9 + rng() * 0.3, rng() * 6.28);
    colliders.push({ x, z, r: 0.78, kind: 'palm' });
    palms++;
  }

  return { treeCount: trees.length, bushCount: bushes.length, rockCount: rocks.length, palmCount: palms, colliders };
}
