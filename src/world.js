// Assembles the whole Canopy Circuit world from the terrain, road, prop, landmark and vegetation builders.
import * as THREE from 'three';
import { PAL } from './config.js';
import { GeoBuilder } from './geo.js';
import { buildSky, buildTerrain, buildWater, heightAt, WATER_Y } from './terrain.js';
import { buildRoad, buildGate, buildBridge } from './road.js';
import { buildSigns, buildPads, buildMuds, buildIdols, buildWaterfall } from './props.js';
import { buildTemple, buildTiki, buildCamp } from './landmarks.js';
import { buildVegetation } from './vegetation.js';

export { heightAt, WATER_Y };

export function buildWorld(scene, renderer) {
  // Sky, sun, clouds, terrain and water
  const sky = buildSky(scene, renderer);
  const terrain = buildTerrain(scene);
  const water = buildWater(scene);

  // Materials shared by the merged static meshes
  const mats = {
    stdMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.0 }),
    goldMat: new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.32, metalness: 0.55,
      emissive: new THREE.Color(0x4a3000), emissiveIntensity: 0.32,
    }),
    neonMat: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    mudMat: new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.3, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }),
  };

  // One builder per material; every helper contributes its primitives here.
  const B = { std: new GeoBuilder(), gold: new GeoBuilder(), neon: new GeoBuilder(), mud: new GeoBuilder() };

  // Road, curbs, start grid, gate, bridge, signs, pads and mud
  buildRoad(scene, B, mats);
  const gate = buildGate(scene, mats);
  buildBridge(scene, B, mats);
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

  function update(dt, time, race) {
    sky.update(dt);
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
    sky, terrain, water, gate, pads, idols, waterfall, camp, vegetation, mats, update,
    meshes: { stdMesh, goldMesh, neonMesh, mudMesh },
    stats: {
      trees: vegetation.treeCount, bushes: vegetation.bushCount, rocks: vegetation.rockCount, palms: vegetation.palmCount,
      triangles: renderer ? renderer.info.render.triangles : 0,
    },
  };
}
