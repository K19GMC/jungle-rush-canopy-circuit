// Assembles the whole Canopy Circuit world from the terrain, road, prop, landmark and vegetation builders.
import * as THREE from 'three';
import { PAL } from './config.js';
import { GeoBuilder } from './geo.js';
import { buildSky, buildTerrain, buildWater, heightAt, WATER_Y } from './terrain.js';
import { buildRoad, buildGate, buildBridge } from './road.js';
import { buildSigns, buildPads, buildMuds, buildIdols, buildWaterfall } from './props.js';
import { buildTemple, buildTiki, buildCamp } from './landmarks.js';
import { buildVegetation } from './vegetation.js';
import { getSurfaceLibrary, dress, buildEnvironmentMap } from './materials.js';
import { installHeightMist } from './atmosphere.js';

export { heightAt, WATER_Y };

export function buildWorld(scene, renderer, { quality = 'high' } = {}) {
  // Pass 1 + 4: procedural PBR texture sets and a PMREM environment map for image-based reflections.
  const lib = getSurfaceLibrary(renderer);
  const envMap = buildEnvironmentMap(renderer);
  scene.environment = envMap;
  scene.environmentIntensity = 0.9;

  // Pass 2: golden-hour sky, low sun, soft shadows, fill light, terrain and water
  const sky = buildSky(scene, renderer);
  const terrain = buildTerrain(scene, lib);
  const water = buildWater(scene, { lib, envMap, quality });

  // Materials shared by the merged static meshes (detail albedo + normal + roughness/AO maps)
  const stdMat = dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0.04, envMapIntensity: 0.8 }), lib.detail, { normalScale: 0.9, aoIntensity: 0.9 });
  const goldMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.3, metalness: 0.95, clearcoat: 0.3, clearcoatRoughness: 0.14, envMapIntensity: 1.1,
    emissive: new THREE.Color(0x4a2c00), emissiveIntensity: 0.12,
  });
  dress(goldMat, lib.detail, { detail: false, normalScale: 0.45, aoIntensity: 0.7, roughness: 0.26 });
  // HDR multiplier so neon, embers and lamps exceed 1.0 and feed the selective bloom pass.
  const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  neonMat.color.setRGB(1.9, 1.9, 1.9);
  const mudMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.16, metalness: 0.0, clearcoat: 0.85, clearcoatRoughness: 0.08, envMapIntensity: 1.15,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  const mats = { stdMat, goldMat, neonMat, mudMat };

  // One builder per material; every helper contributes its primitives here.
  const B = { std: new GeoBuilder(), gold: new GeoBuilder(), neon: new GeoBuilder(), mud: new GeoBuilder() };

  // Road, curbs, start grid, gate, bridge, signs, pads and mud
  buildRoad(scene, B, mats, lib);
  const gate = buildGate(scene, mats, lib);
  buildBridge(scene, B, mats, lib);
  buildSigns(scene, B, mats);
  const pads = buildPads(scene);
  buildMuds(B);

  // Pickups and waterfall
  const idols = buildIdols(scene);
  const waterfall = buildWaterfall(scene, B);

  // Landmarks
  buildTemple(B);
  buildTiki(B);
  const camp = buildCamp(scene, B);

  // Trees, bushes, boulders and extra palms
  const vegetation = buildVegetation(scene, B);

  // Freeze each builder into a single mesh (four draw calls for most of the set)
  const stdMesh = B.std.mesh(mats.stdMat, { cast: true, receive: true });
  stdMesh.name = 'static-color';
  const goldMesh = B.gold.mesh(mats.goldMat, { cast: true, receive: true });
  goldMesh.name = 'static-gold';
  const neonMesh = B.neon.mesh(mats.neonMat, { cast: false, receive: false });
  neonMesh.name = 'static-neon';
  const mudMesh = B.mud.mesh(mats.mudMat, { cast: false, receive: true });
  mudMesh.name = 'static-mud';
  scene.add(stdMesh, goldMesh, neonMesh, mudMesh);

  // Pass 4 (atmosphere): layer height-based mist over distance fog on every lit material.
  installHeightMist(scene, quality === 'low' ? { strength: 0.36 } : undefined);

  function update(dt, time, race) {
    sky.update(dt, time);
    water.update(time);
    pads.update(time);
    waterfall.update(dt, time);

    // Idols spin and bob while they are on the course; collected ones hide until they respawn.
    const state = race ? race.idols : null;
    for (let i = 0; i < idols.length; i++) {
      const idol = idols[i];
      const on = !state || state[i].active;
      idol.group.visible = on;
      if (on) {
        idol.group.rotation.y = time * 2.1 + idol.phase;
        idol.group.position.y = idol.baseY + Math.sin(time * 2.4 + idol.phase) * 0.26;
        idol.mesh.rotation.z = Math.sin(time * 1.7 + idol.phase) * 0.1;
      }
    }
  }

  return {
    sky, terrain, water, gate, pads, idols, waterfall, camp, vegetation, mats, lib, envMap, quality, update,
    meshes: { stdMesh, goldMesh, neonMesh, mudMesh },
    stats: {
      trees: vegetation.treeCount, bushes: vegetation.bushCount, rocks: vegetation.rockCount, palms: vegetation.palmCount,
      triangles: renderer ? renderer.info.render.triangles : 0,
    },
  };
}
