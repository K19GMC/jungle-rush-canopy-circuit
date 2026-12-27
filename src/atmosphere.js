// Height-based volumetric mist layered on top of three's distance fog (FogExp2).
// Every lit material in the scene gets the same shader patch, so low-lying river mist and warm
// aerial haze separate foreground, mid-ground and the distant canopy without extra draw calls.
import * as THREE from 'three';
import { LIGHTING } from './config.js';

const MIST_COLOR = new THREE.Color(LIGHTING.mistColor);

export function addHeightMist(material, { height = 1.2, falloff = 0.2, strength = 0.46, reach = 0.0095 } = {}) {
  if (!material || material.userData.mist || !material.isMeshStandardMaterial) return material;
  material.userData.mist = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMistColor = { value: MIST_COLOR };
    shader.uniforms.uMistHeight = { value: height };
    shader.uniforms.uMistFalloff = { value: falloff };
    shader.uniforms.uMistStrength = { value: strength };
    shader.uniforms.uMistReach = { value: reach };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vMistY;')
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '#ifdef USE_INSTANCING',
        '  vec4 mistWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);',
        '#else',
        '  vec4 mistWorld = modelMatrix * vec4(transformed, 1.0);',
        '#endif',
        'vMistY = mistWorld.y;',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vMistY;\nuniform vec3 uMistColor;\nuniform float uMistHeight;\nuniform float uMistFalloff;\nuniform float uMistStrength;\nuniform float uMistReach;')
      .replace('#include <fog_fragment>', [
        '#include <fog_fragment>',
        '{',
        '  float mistLow = exp(-max(vMistY - uMistHeight, 0.0) * uMistFalloff);',
        '  float mistDist = 1.0 - exp(-vFogDepth * uMistReach);',
        '  float mistAmt = clamp(mistLow * uMistStrength * mistDist, 0.0, 0.62);',
        '  gl_FragColor.rgb = mix(gl_FragColor.rgb, uMistColor, mistAmt);',
        '}',
      ].join('\n'));
  };
  material.customProgramCacheKey = () => 'jungle-height-mist';
  material.needsUpdate = true;
  return material;
}

// Applies the mist patch to every standard/physical material in the graph (once per material).
export function installHeightMist(root, opts) {
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh && !o.isSprite && !o.isInstancedMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      addHeightMist(m, opts);
    }
  });
  return seen.size;
}
