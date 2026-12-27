// Jungle Rush: Open Road — browser entry point: boot, free-roam loop, cameras, effects, UI wiring.
// One realistic 4x4, one open jungle map, no rivals, no laps, no timers.
import * as THREE from 'three';
import { CFG, LIGHTING } from './config.js';
import { TRACK as T } from './track.js';
import { clamp } from './geo.js';
import { buildWorld } from './world.js';
import { createCar, updateCar } from './car.js';
import { Drive } from './drive.js';
import { Particles } from './effects.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { CameraRig } from './camera.js';
import { makeFlameTexture, makeGlowTexture } from './textures.js';
import { installHeightMist } from './atmosphere.js';
import { PostFX } from './post.js';

const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

// Quality tier: ?quality=high|low|off overrides; phones / small screens / low-memory devices get 'low'.
function detectQuality() {
  try {
    const q = new URLSearchParams(location.search).get('quality');
    if (q === 'high' || q === 'low' || q === 'off') return q;
  } catch (err) { /* ignore */ }
  const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const small = Math.min(window.innerWidth, window.innerHeight) < 600
    || (screen && Math.min(screen.width, screen.height) < 600);
  const mem = navigator.deviceMemory || 8;
  const cores = navigator.hardwareConcurrency || 8;
  return (coarse || small || mem <= 4 || cores <= 4) ? 'low' : 'high';
}

async function boot() {
  const loaderSub = $('loaderSub');
  const stage = $('stage');
  const timings = {};
  const mark = (name) => { timings[name] = Math.round(performance.now()); };
  mark('boot');

  // Give the loading card one painted frame before the heavy world build starts.
  await nextFrame();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
  } catch (err) {
    if (loaderSub) loaderSub.textContent = 'This browser could not start WebGL, which the 3D jungle needs. Try a recent Chrome, Edge, Firefox or Safari with hardware acceleration enabled.';
    return;
  }
  const quality = detectQuality();
  const dprCap = quality === 'low' ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LIGHTING.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // The sun never moves, so the shadow atlas is refreshed every other frame (plenty for one 4x4)
  // instead of being rendered twice per displayed frame.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  stage.appendChild(renderer.domElement);
  mark('renderer');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 2600);
  const hud = new HUD();
  const audio = new GameAudio();
  hud.onDiscover = () => audio.discover();

  // ---------------------------------------------------------------- build the world
  if (loaderSub) loaderSub.textContent = 'Raising the jungle canopy…';
  await nextFrame();
  const world = buildWorld(scene, renderer, { quality });
  mark('world');

  // ---------------------------------------------------------------- the one and only 4x4
  if (loaderSub) loaderSub.textContent = 'Rolling the expedition 4x4 out of base camp…';
  await nextFrame();
  const drive = new Drive({ colliders: world.colliders });
  const glowTex = makeGlowTexture();
  const flameTex = makeFlameTexture();
  const car = createCar(glowTex, flameTex);
  scene.add(car.group);
  // Mist patch also covers the 4x4's clear-coat paint, glass and rubber created just above.
  installHeightMist(scene, quality === 'low' ? { strength: 0.36 } : undefined);
  const sparks = new Particles(scene, 900, THREE.AdditiveBlending);
  const dust = new Particles(scene, 360, THREE.NormalBlending);
  const smoke = new Particles(scene, 380, THREE.NormalBlending);
  const cameraRig = new CameraRig(camera);
  mark('car');

  // ---------------------------------------------------------------- post-processing + planar water reflection
  if (world.water.usePlanar) renderer.clippingPlanes = [world.water.clipPlane];
  const post = new PostFX(renderer, { quality });
  post.setSize(window.innerWidth, window.innerHeight, renderer.getPixelRatio());
  world.water.setSize(window.innerWidth, window.innerHeight);
  mark('post');

  // ---------------------------------------------------------------- state
  let time = 0;
  let last = performance.now();
  let paused = false;
  let drivingUI = false;
  let emitAcc = 0;
  let muted = false;

  // Touch buttons are shown for coarse pointers, or on smaller touch-capable screens.
  let touchUI = false;
  try {
    touchUI = window.matchMedia('(pointer: coarse)').matches
      || (window.matchMedia('(hover: none)').matches && navigator.maxTouchPoints > 0)
      || (navigator.maxTouchPoints > 0 && window.innerWidth < 1100);
  } catch (err) { touchUI = false; }
  hud.setTouch(touchUI);

  // ---------------------------------------------------------------- input + buttons
  const input = new Input({
    touchRoot: $('touch'),
    onPress: (code) => handlePress(code),
    onGesture: () => audio.init(),
  });

  function handlePress(code) {
    if (code === 'KeyC' || code === 'PadCamera') cycleCamera();
    else if (code === 'KeyM') toggleMute();
    else if (code === 'KeyP' || code === 'Escape') togglePause();
    else if (code === 'PadPause') {
      if (paused) resume();
      else if (drive.state === 'idle') primaryAction();
      else togglePause();
    } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'PadPrimary') primaryAction();
    else if (code === 'Space') { if (drive.state === 'idle' || paused) primaryAction(); }
    else if (code === 'KeyR') {
      if (paused) restartDrive();
      else recoverCar();
    }
  }

  function wireButton(id, fn) {
    const el = $(id);
    if (!el) return;
    el.addEventListener('click', (e) => {
      audio.init();
      e.currentTarget.blur();
      fn();
    });
  }
  wireButton('startBtn', () => {
    if (drive.state !== 'idle') return;
    audio.click();
    startDrive();
  });
  wireButton('resumeBtn', () => resume());
  wireButton('recoverPauseBtn', () => recoverCar(true));
  wireButton('restartBtn', () => restartDrive());
  wireButton('recoverBtn', () => recoverCar());
  wireButton('camBtn', () => cycleCamera());
  wireButton('muteBtn', () => toggleMute());
  hud.setCamLabel(cameraRig.label);
  hud.setMuteLabel(true);

  // ---------------------------------------------------------------- flow control
  function startDrive() {
    audio.init();
    paused = false;
    drivingUI = true;
    emitAcc = 0;
    hud.resetDrive();
    hud.hideTitle();
    hud.hidePause();
    hud.showHud();
    cameraRig.onStart();
    drive.start();
    syncTouch();
  }

  function primaryAction() {
    if (drive.state === 'idle') {
      audio.click();
      startDrive();
    } else if (paused) {
      resume();
    }
  }

  function showPause() {
    if (paused || drive.state !== 'driving') return;
    paused = true;
    hud.showPause();
    syncTouch();
  }
  function resume() {
    if (!paused) return;
    paused = false;
    hud.hidePause();
    last = performance.now();
    audio.click();
    syncTouch();
  }
  function togglePause() {
    if (paused) resume();
    else if (drive.state === 'driving') { showPause(); audio.click(); }
  }
  function restartDrive() {
    audio.click();
    startDrive();
  }

  // Put the 4x4 back on the nearest road, facing along it. Works mid-drive or from the pause card.
  function recoverCar(fromPause = false) {
    if (drive.state !== 'driving') return;
    if (fromPause) { paused = false; hud.hidePause(); last = performance.now(); }
    else if (paused) return;
    drive.recover();
    cameraRig.snap();
    audio.recover();
    hud.zoneFlash('BACK ON THE ROAD', drive.car.area, 'lime');
    syncTouch();
  }

  function cycleCamera() {
    cameraRig.cycle();
    hud.setCamLabel(cameraRig.label);
    audio.click();
  }
  function toggleMute() {
    muted = !muted;
    audio.setMuted(muted);
    hud.setMuteLabel(!muted);
    if (!muted) audio.click();
  }

  function syncTouch() {
    const show = touchUI && drivingUI && !paused && drive.state === 'driving';
    hud.setTouchVisible(show);
  }

  // Auto-pause when the tab is hidden mid-drive so nobody comes back to a crashed 4x4.
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    if (document.hidden && !paused && drive.state === 'driving') {
      paused = true;
      hud.showPause();
      syncTouch();
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    post.setSize(w, h, renderer.getPixelRatio());
    world.water.setSize(w, h);
    renderer.shadowMap.needsUpdate = true;
  });

  // Smoothed speed / boost factors drive the radial speed blur and edge fringe.
  let fxSpeed = 0, fxBoost = 0;
  function renderFrame(dt = 0.016) {
    const c = drive.car;
    const live = drive.state === 'driving' && !paused;
    const topRef = CFG.maxSpeed * CFG.boostMultiplier;
    const ts = live ? clamp((c.speedAbs - 14) / (topRef - 14), 0, 1) : 0;
    const tb = live && c.boostTimer > 0.05 ? 1 : 0;
    const k = Math.min(1, dt * 5.5);
    fxSpeed += (ts - fxSpeed) * k;
    fxBoost += (tb - fxBoost) * k;
    post.render(scene, camera, {
      speed: fxSpeed, boost: fxBoost, time,
      before: world.water.usePlanar ? () => world.water.renderReflection(renderer, scene, camera) : null,
    });
  }

  // ---------------------------------------------------------------- particle effects
  // Car-local offset -> world position. Local +X = right, +Y = up, +Z = behind the 4x4.
  function carPoint(c, lx, ly, lz) {
    const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
    return { x: c.x + cs * lx + sn * lz, y: c.y + ly, z: c.z - sn * lx + cs * lz };
  }

  function emitBoost(c, source) {
    const colors = source === 'pad' ? ['#ffd23f', '#4ce4e0', '#fff2b0']
      : source === 'ebrake' ? ['#c6f04a', '#4ce4e0', '#f7f1df']
        : ['#ffd23f', '#ff8a3c', '#fff2b0'];
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
    for (let i = 0; i < 28; i++) {
      const side = i % 2 === 0 ? -0.62 : 0.62;
      const p = carPoint(c, side + (Math.random() - 0.5) * 0.22, 0.56, 2.58);
      const back = 6 + Math.random() * 15;
      sparks.spawn(
        p.x, p.y, p.z,
        -fx * back + rx * side * 0.9 + (Math.random() - 0.5) * 2.6,
        1.0 + Math.random() * 4.2,
        -fz * back + rz * side * 0.9 + (Math.random() - 0.5) * 2.6,
        0.3 + Math.random() * 0.42, 0.32 + Math.random() * 0.42, colors[i % colors.length],
        { gravity: -6, drag: 1.3, alpha: 0.95, grow: 0.3 }
      );
    }
  }

  function emitBump(c, impact) {
    const n = Math.min(22, Math.round(6 + impact * 0.5));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const p = carPoint(c, (Math.random() - 0.5) * 2.3, 0.3 + Math.random() * 0.6, (Math.random() - 0.5) * 4.4);
      dust.spawn(
        p.x, p.y, p.z,
        Math.cos(a) * (1.5 + Math.random() * 3.6), 1.1 + Math.random() * 3.2, Math.sin(a) * (1.5 + Math.random() * 3.6),
        0.45 + Math.random() * 0.4, 0.55 + Math.random() * 0.55, i % 3 === 0 ? '#d8b77a' : '#b9a27a',
        { gravity: -5, drag: 1.6, alpha: 0.62, grow: 0.9 }
      );
    }
    if (impact > 9) {
      for (let i = 0; i < 8; i++) {
        const p = carPoint(c, (Math.random() - 0.5) * 2.1, 0.55 + Math.random() * 0.5, -2.3 + Math.random() * 4.6);
        sparks.spawn(
          p.x, p.y, p.z, (Math.random() - 0.5) * 9, 2 + Math.random() * 4.5, (Math.random() - 0.5) * 9,
          0.25 + Math.random() * 0.25, 0.28 + Math.random() * 0.12, '#ffd23f',
          { gravity: -12, drag: 1.0, alpha: 0.9, grow: 0.2 }
        );
      }
    }
  }

  function updateEffects(dt) {
    if (drive.state === 'driving' && !paused) {
      emitAcc += dt;
      if (emitAcc >= 0.028) {
        emitAcc = 0;
        const c = drive.car;
        const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
        const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
        const sp = c.speedAbs;

        // Locked rear tyres: smoke from both rear wheels plus rim sparks on the loaded side.
        if (c.ebrakeActive) {
          const hot = c.ebrakeCharge >= CFG.ebrakeThreshold;
          const dir = c.ebrakeDir || 1;
          for (let k = 0; k < 2; k++) {
            const side = (k === 0 ? -1 : 1) * 0.93;
            const p = carPoint(c, side, 0.14, 1.67);
            smoke.spawn(
              p.x + (Math.random() - 0.5) * 0.4, p.y, p.z + (Math.random() - 0.5) * 0.4,
              -fx * (2 + Math.random() * 3) + (Math.random() - 0.5) * 1.8, 1.2 + Math.random() * 2.2,
              -fz * (2 + Math.random() * 3) + (Math.random() - 0.5) * 1.8,
              0.55 + Math.random() * 0.5, 0.85 + Math.random() * 0.7, hot ? '#f2efe2' : '#c9c6ba',
              { gravity: 1.6, drag: 1.5, alpha: 0.42, grow: 0.9 }
            );
            if (k === (dir > 0 ? 1 : 0) || sp < 10) continue;
            sparks.spawn(
              p.x, p.y, p.z,
              -fx * (3 + Math.random() * 3) + rx * side * dir * 2.2, 1.5 + Math.random() * 2.6,
              -fz * (3 + Math.random() * 3) + rz * side * dir * 2.2,
              0.24 + Math.random() * 0.2, 0.28 + Math.random() * 0.28, hot ? '#ffe27a' : '#ffb45a',
              { gravity: 2, drag: 1.5, alpha: 0.85, grow: 0.25 }
            );
          }
        }

        // Afterburner sparks while the nitro bottle, turbo strip or e-brake slingshot is firing.
        if (c.boostTimer > 0.05 && sp > 12) {
          const side = (Math.random() < 0.5 ? -1 : 1) * 0.62;
          const p = carPoint(c, side, 0.56, 2.72);
          sparks.spawn(
            p.x, p.y, p.z,
            -fx * (7 + Math.random() * 8) + (Math.random() - 0.5) * 2, 0.5 + Math.random() * 2,
            -fz * (7 + Math.random() * 8) + (Math.random() - 0.5) * 2,
            0.2 + Math.random() * 0.22, 0.3 + Math.random() * 0.3, Math.random() < 0.5 ? '#ffb030' : '#ffd23f',
            { gravity: 0, drag: 1.2, alpha: 0.9, grow: 0.2 }
          );
        }

        // Dust kicked up by the rear tyres when roaming off the paved road.
        if (c.offRoad > 0.3 && sp > 5) {
          const rate = c.offRoad * Math.min(1, sp / 22);
          for (let k = 0; k < 2; k++) {
            if (Math.random() > rate) continue;
            const side = (k === 0 ? -1 : 1) * 0.93;
            const p = carPoint(c, side, 0.16, 1.67);
            dust.spawn(
              p.x, p.y, p.z,
              -fx * (1.5 + Math.random() * 3) + (Math.random() - 0.5) * 2.4, 1.2 + Math.random() * 2.4,
              -fz * (1.5 + Math.random() * 3) + (Math.random() - 0.5) * 2.4,
              0.55 + Math.random() * 0.45, 0.6 + Math.random() * 0.6, Math.random() < 0.5 ? '#d8b77a' : '#bfa678',
              { gravity: -2.5, drag: 1.4, alpha: 0.36, grow: 0.9 }
            );
          }
        }
      }
    }
    sparks.update(dt);
    dust.update(dt);
    smoke.update(dt);
  }

  // ---------------------------------------------------------------- drive events → HUD, audio, effects
  function handleEvent(ev) {
    switch (ev.type) {
      case 'go': {
        // Engine catches; the HUD's first update immediately flashes "Place discovered · Base Camp".
        audio.goBeep();
        break;
      }
      case 'boost': {
        emitBoost(drive.car, ev.source);
        if (ev.source === 'pad') { audio.pad(); hud.toast('TURBO STRIP!', 'cyan'); }
        else if (ev.source === 'ebrake') { audio.driftBoost(); hud.toast('E-BRAKE LAUNCH!', 'lime'); }
        else { audio.nitro(); hud.toast('NITRO!', 'gold'); }
        break;
      }
      case 'bump': {
        emitBump(drive.car, ev.impact);
        audio.bump(ev.impact, !!ev.edge);
        break;
      }
      case 'recover': {
        cameraRig.snap();
        break;
      }
      default:
        break; // 'zone' changes show up in the area card; HUD flashes newly found places itself
    }
  }

  // ---------------------------------------------------------------- resize-safe first pose
  updateCar(car, drive, 0, 0.016);
  world.update(0, 0);
  cameraRig.update(0.016, 0, drive);
  renderFrame(0.016);
  mark('firstRender');

  // ---------------------------------------------------------------- main loop
  let frameNo = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    // Up to 0.1 s per frame keeps slow machines near real-time; the sim sub-steps at 1/60 s internally.
    const rawDt = Math.min(0.1, Math.max(0.0001, (now - last) / 1000));
    last = now;
    frameNo++;

    // Always poll so gamepad edges (camera / pause / start) work in every mode.
    const inp = input.read();

    if (!paused) {
      const dt = rawDt;
      time += dt;
      if (drive.state === 'driving') {
        drive.input.throttle = inp.throttle;
        drive.input.steer = inp.steer;
        drive.input.ebrake = inp.ebrake;
        drive.input.boost = inp.boost;
      }
      drive.step(dt);

      // Events pushed during this step (recover/start may push new ones for the next frame).
      if (drive.events.length) {
        const evs = drive.events.splice(0, drive.events.length);
        for (const ev of evs) handleEvent(ev);
      }

      world.update(dt, time);
      updateCar(car, drive, time, dt);
      updateEffects(dt);
      cameraRig.update(dt, time, drive);

      if (drivingUI) hud.update(drive);
      syncTouch();

      const c = drive.car;
      audio.updateEngine(c.speedAbs, drive.state === 'driving', drive.state === 'driving' && c.boostTimer > 0.05);
    } else {
      audio.updateEngine(0, false, false);
    }

    if (!paused && (frameNo & 1)) renderer.shadowMap.needsUpdate = true;
    renderFrame(rawDt);
  }

  // First frame, then lift the loading card.
  await nextFrame();
  last = performance.now();
  requestAnimationFrame(frame);
  await nextFrame();
  mark('firstFrame');
  hud.hideLoading();

  // Handy for debugging and automated smoke tests (not used by gameplay).
  window.__jungleRush = {
    drive, world, car, cameraRig, hud, input, audio, renderer, scene, camera, post, quality,
    startDrive, restartDrive, recoverCar, timings, track: T,
    get paused() { return paused; },
  };
}

boot().catch((err) => {
  console.error('[Jungle Rush] boot failed:', err);
  const sub = $('loaderSub');
  if (sub) sub.textContent = 'The jungle road failed to start: ' + (err && err.message ? err.message : String(err));
});
