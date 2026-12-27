// Pass 4 post-processing: HDR scene target -> selective luminance bloom -> composite with radial
// speed blur, ACES filmic tone mapping, edge chromatic fringe, vignette and sRGB output.
// Pure three.js core (no addons) so the project stays zero-build and static-host friendly.
import * as THREE from 'three';
import { LIGHTING } from './config.js';

const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const BRIGHT_FRAG = [
  'uniform sampler2D tDiffuse; uniform float uThreshold; uniform float uKnee; uniform vec2 uTexel; varying vec2 vUv;',
  'vec3 tap(vec2 uv) {',
  '  vec3 c = texture2D(tDiffuse, uv).rgb;',
  '  float br = max(c.r, max(c.g, c.b));',
  '  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);',
  '  soft = soft * soft / (4.0 * uKnee + 0.0001);',
  '  float contrib = max(soft, br - uThreshold) / max(br, 0.0001);',
  '  return c * contrib;',
  '}',
  'void main(){',
  '  vec3 sum = tap(vUv + uTexel * vec2(-1.0, -1.0)) + tap(vUv + uTexel * vec2(1.0, -1.0))',
  '           + tap(vUv + uTexel * vec2(-1.0, 1.0)) + tap(vUv + uTexel * vec2(1.0, 1.0));',
  '  gl_FragColor = vec4(sum * 0.25, 1.0);',
  '}',
].join('\n');

const BLUR_FRAG = [
  'uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;',
  'void main(){',
  '  vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;',
  '  c += texture2D(tDiffuse, vUv + uDir * 1.384615).rgb * 0.316216;',
  '  c += texture2D(tDiffuse, vUv - uDir * 1.384615).rgb * 0.316216;',
  '  c += texture2D(tDiffuse, vUv + uDir * 3.230769).rgb * 0.070270;',
  '  c += texture2D(tDiffuse, vUv - uDir * 3.230769).rgb * 0.070270;',
  '  gl_FragColor = vec4(c, 1.0);',
  '}',
].join('\n');

const COMPOSITE_FRAG = [
  'uniform sampler2D tScene; uniform sampler2D tBloom;',
  'uniform vec2 uResolution; uniform float uBloom; uniform float uExposure; uniform float uSpeed; uniform float uBoost;',
  'uniform float uVignette; uniform float uTime; varying vec2 vUv;',
  'vec3 RRTAndODTFit(vec3 v) {',
  '  vec3 a = v * (v + 0.0245786) - 0.000090537;',
  '  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;',
  '  return a / b;',
  '}',
  'vec3 acesFilmic(vec3 color) {',
  '  const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));',
  '  const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));',
  '  color *= uExposure / 0.6;',
  '  color = ACESInputMat * color;',
  '  color = RRTAndODTFit(color);',
  '  color = ACESOutputMat * color;',
  '  return clamp(color, 0.0, 1.0);',
  '}',
  'vec3 linearToSRGB(vec3 c) {',
  '  vec3 lo = c * 12.92;',
  '  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;',
  '  return mix(lo, hi, step(vec3(0.0031308), c));',
  '}',
  'float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
  'void main(){',
  '  vec2 uv = vUv;',
  '  vec2 cdir = uv - 0.5;',
  '  float r2 = dot(cdir, cdir);',
  // radial speed blur: centre stays crisp, edges streak as speed and boost rise
  '  float amt = (uSpeed * 0.052 + uBoost * 0.085) * smoothstep(0.015, 0.34, r2);',
  '  vec3 col = vec3(0.0);',
  '  const int TAPS = 7;',
  '  float jitter = hash(uv * uResolution + fract(uTime) * 37.0);',
  '  for (int i = 0; i < TAPS; i++) {',
  '    float t = (float(i) + jitter) / float(TAPS) - 0.5;',
  '    col += texture2D(tScene, uv - cdir * amt * t * 2.0).rgb;',
  '  }',
  '  col /= float(TAPS);',
  // gentle chromatic fringe toward the corners at speed
  '  float ca = (uSpeed * 0.0030 + uBoost * 0.006) * r2;',
  '  if (ca > 0.00005) {',
  '    col.r = mix(col.r, texture2D(tScene, uv + cdir * ca).r, 0.7);',
  '    col.b = mix(col.b, texture2D(tScene, uv - cdir * ca).b, 0.7);',
  '  }',
  '  col += texture2D(tBloom, uv).rgb * uBloom;',
  '  col = acesFilmic(col);',
  // subtle split-tone: warm highlights, cool-green shadows (golden-hour film look)
  '  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));',
  '  col *= mix(vec3(0.96, 1.0, 1.04), vec3(1.04, 1.0, 0.94), smoothstep(0.12, 0.82, luma));',
  '  float vig = smoothstep(0.95, 0.32, r2 * 1.55);',
  '  col *= mix(1.0, vig, uVignette);',
  '  col = linearToSRGB(clamp(col, 0.0, 1.0));',
  '  gl_FragColor = vec4(col, 1.0);',
  '}',
].join('\n');

export class PostFX {
  constructor(renderer, { quality = 'high' } = {}) {
    this.renderer = renderer;
    this.quality = quality;
    this.high = quality === 'high';
    this.enabled = PostFX.supportsHDR(renderer) && quality !== 'off';
    this.stats = { calls: 0, triangles: 0 };

    this.rtScene = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false,
      samples: this.high ? 4 : 0, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
    });
    this.rtBlurA = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
    });
    this.rtBlurB = this.rtBlurA.clone();

    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(tri, null);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const mk = (frag, uniforms) => new THREE.ShaderMaterial({
      vertexShader: FS_VERT, fragmentShader: frag, uniforms,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.brightMat = mk(BRIGHT_FRAG, {
      tDiffuse: { value: null }, uThreshold: { value: 1.12 }, uKnee: { value: 0.5 }, uTexel: { value: new THREE.Vector2() },
    });
    this.blurMat = mk(BLUR_FRAG, { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.compMat = mk(COMPOSITE_FRAG, {
      tScene: { value: null }, tBloom: { value: null }, uResolution: { value: new THREE.Vector2(1, 1) },
      uBloom: { value: this.high ? 0.62 : 0.55 }, uExposure: { value: LIGHTING.exposure },
      uSpeed: { value: 0 }, uBoost: { value: 0 }, uVignette: { value: this.high ? 0.42 : 0.3 }, uTime: { value: 0 },
    });
    this.width = 2; this.height = 2;
  }

  static supportsHDR(renderer) {
    try {
      return !!(renderer && renderer.extensions && (
        renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
      ));
    } catch (err) { return false; }
  }

  setSize(width, height, dpr = 1) {
    this.width = Math.max(2, Math.floor(width * dpr));
    this.height = Math.max(2, Math.floor(height * dpr));
    this.rtScene.setSize(this.width, this.height);
    const bw = Math.max(2, Math.floor(this.width / 2));
    const bh = Math.max(2, Math.floor(this.height / 2));
    this.rtBlurA.setSize(bw, bh);
    this.rtBlurB.setSize(bw, bh);
    this.brightMat.uniforms.uTexel.value.set(1 / this.width, 1 / this.height);
    this.compMat.uniforms.uResolution.value.set(this.width, this.height);
  }

  _pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  // Renders one frame. `before` runs before the scene pass (used for the planar water reflection).
  render(scene, camera, { speed = 0, boost = 0, time = 0, before = null } = {}) {
    const r = this.renderer;
    if (!this.enabled) {
      if (before) before();
      r.setRenderTarget(null);
      r.render(scene, camera);
      return;
    }
    if (before) before();

    // 1. Scene -> linear HDR target (materials render un-tonemapped into render targets).
    r.setRenderTarget(this.rtScene);
    r.render(scene, camera);
    this.stats.calls = r.info.render.calls;
    this.stats.triangles = r.info.render.triangles;

    // 2. Selective bright pass (luminance above 1.0 only) at half resolution.
    const bu = this.brightMat.uniforms;
    bu.tDiffuse.value = this.rtScene.texture;
    this._pass(this.brightMat, this.rtBlurA);

    // 3. Separable Gaussian bloom ping-pong.
    const blur = this.blurMat.uniforms;
    const bw = this.rtBlurA.width, bh = this.rtBlurA.height;
    const iterations = this.high ? 2 : 1;
    for (let i = 0; i < iterations; i++) {
      const spread = 1 + i * 1.25;
      blur.tDiffuse.value = this.rtBlurA.texture;
      blur.uDir.value.set(spread / bw, 0);
      this._pass(this.blurMat, this.rtBlurB);
      blur.tDiffuse.value = this.rtBlurB.texture;
      blur.uDir.value.set(0, spread / bh);
      this._pass(this.blurMat, this.rtBlurA);
    }

    // 4. Composite: bloom + radial speed blur + ACES + grade + vignette + sRGB.
    const cu = this.compMat.uniforms;
    cu.tScene.value = this.rtScene.texture;
    cu.tBloom.value = this.rtBlurA.texture;
    cu.uSpeed.value = Math.min(1.3, Math.max(0, speed));
    cu.uBoost.value = Math.min(1, Math.max(0, boost));
    cu.uTime.value = time;
    this._pass(this.compMat, null);
  }

  dispose() {
    this.rtScene.dispose(); this.rtBlurA.dispose(); this.rtBlurB.dispose();
    this.brightMat.dispose(); this.blurMat.dispose(); this.compMat.dispose();
  }
}
