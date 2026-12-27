// Assembles the open-road jungle: terrain, scenic road, bridge, landmarks, turbo strips and forest.
import * as THREE from 'three';
import { pose } from './track.js';
import { GeoBuilder } from './geo.js';
import { buildSky, buildTerrain, buildWater, heightAt, WATER_Y } from './terrain.js';
import { buildRoad, buildGate, buildBridge } from './road.js';
import { buildSigns, buildPads, buildWaterfall } from './props.js';
import { buildTemple, buildTiki, buildCamp } from './landmarks.js';
import { buildVegetation } from './vegetation.js';
import { getSurfaceLibrary, dress, buildEnvironmentMap } from './materials.js';
import { installHeightMist } from './atmosphere.js';

export { heightAt, WATER_Y };

export function buildWorld(scene, renderer, { quality = 'high' } = {}) {
  // Procedural PBR texture sets and a PMREM environment map for image-based reflections.
  const lib = getSurfaceLibrary(renderer);
  const envMap = buildEnvironmentMap(renderer);
  scene.environment = envMap;
  scene.environmentIntensity = 0.9;

  // Warm evening sky, low sun, soft shadows, fill light, terrain and water.
  const sky = buildSky(scene, renderer);
  const terrain = buildTerrain(scene, lib);
  const water = buildWater(scene, { lib, envMap, quality });

  // Materials shared by the merged static meshes (detail albedo + normal + roughness/AO maps).
  const stdMat = dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0.04, envMapIntensity: 0.8 }), lib.detail, { normalScale: 0.9, aoIntensity: 0.9 });
  const goldMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.3, metalness: 0.95, clearcoat: 0.3, clearcoatRoughness: 0.14, envMapIntensity: 1.1,
    emissive: new THREE.Color(0x4a2c00), emissiveIntensity: 0.12,
  });
  dress(goldMat, lib.detail, { detail: false, normalScale: 0.45, aoIntensity: 0.7, roughness: 0.26 });
  const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  neonMat.color.setRGB(1.9, 1.9, 1.9);
  const mats = { stdMat, goldMat, neonMat };

  // One builder per material; every helper contributes its primitives here.
  const B = { std: new GeoBuilder(), gold: new GeoBuilder(), neon: new GeoBuilder() };

  // Road, kerbs, bridge, signposts and optional turbo strips.
  buildRoad(scene, B, mats, lib);
  const gate = buildGate(scene, mats, lib);
  buildBridge(scene, B, mats, lib);
  const signPosts = buildSigns(scene, B, mats);
  const pads = buildPads(scene);

  // Landmarks and waterfall.
  const waterfall = buildWaterfall(scene, B);
  buildTemple(B);
  buildTiki(B);
  const camp = buildCamp(scene, B);

  // Trees, bushes, boulders and extra palms.
  const vegetation = buildVegetation(scene, B);

  // Freeze each builder into a single mesh.
  const stdMesh = B.std.mesh(mats.stdMat, { cast: true, receive: true });
  stdMesh.name = 'static-color';
  const goldMesh = B.gold.mesh(mats.goldMat, { cast: true, receive: true });
  goldMesh.name = 'static-gold';
  const neonMesh = B.neon.mesh(mats.neonMat, { cast: false, receive: false });
  neonMesh.name = 'static-neon';
  scene.add(stdMesh, goldMesh, neonMesh);

  // Height mist over distance fog on every lit material.
  installHeightMist(scene, quality === 'low' ? { strength: 0.36 } : undefined);

  // ---------------------------------------------------------------- simple 2D collision shapes for the car
  // Everything sits in world x/z; the drive simulation resolves the car's circle against these.
  const circles = [];
  // Landmark obstacles: gate pillars, signposts, tree trunks, palms and boulders.
  for (const side of [-1, 1]) {
    const gp = pose(0, side * 15.1, 0, {});
    circles.push({ x: gp.x, z: gp.z, r: 1.75, kind: 'gate' });
    const bp = pose(577.5, side * 13.7, 0, {});
    circles.push({ x: bp.x, z: bp.z, r: 1.2, kind: 'bridge' });
  }
  for (const p of signPosts) circles.push({ ...p, kind: 'sign' });
  for (const c of vegetation.colliders) circles.push(c);
  const boxes = [
    // Stepped temple ruin: 33-unit base, generously padded for the car body.
    { x0: 1.0, z0: -87.0, x1: 39.0, z1: -49.0, kind: 'temple' },
    // Raised market deck at Base Camp.
    { x0: 9.0, z0: 149.5, x1: 91.0, z1: 180.5, kind: 'camp' },
  ];
  const colliders = { circles, boxes };

  function update(dt, time) {
    sky.update(dt, time);
    water.update(time);
    pads.update(time);
    waterfall.update(dt, time);
  }

  return {
    sky, terrain, water, gate, pads, waterfall, camp, vegetation, mats, lib, envMap, quality, colliders, update,
    meshes: { stdMesh, goldMesh, neonMesh },
    stats: {
      trees: vegetation.treeCount, bushes: vegetation.bushCount, rocks: vegetation.rockCount, palms: vegetation.palmCount,
      colliders: circles.length + boxes.length,
      triangles: renderer ? renderer.info.render.triangles : 0,
    },
  };
}
