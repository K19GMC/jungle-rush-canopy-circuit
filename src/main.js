// Jungle Rush: Canopy Circuit — browser entry point: boot, game loop, cameras, events, UI wiring.
import * as THREE from 'three';
import { CFG, LIGHTING } from './config.js';
import { TRACK as T, pose, wrapS } from './track.js';
import { clamp } from './geo.js';
import { buildWorld } from './world.js';
import { createKart, updateKarts } from './karts.js';
import { Particles } from './effects.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { HUD, fmtTime } from './hud.js';
import { CameraRig } from './camera.js';
import { Race } from './game.js';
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
    if (loaderSub) loaderSub.textContent = 'This browser could not start WebGL, which the 3D circuit needs. Try a recent Chrome, Edge, Firefox or Safari with hardware acceleration enabled.';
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
  // The sun never moves, so the shadow atlas is refreshed every other frame (plenty for moving karts)
  // instead of being rendered twice per displayed frame.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  stage.appendChild(renderer.domElement);
  mark('renderer');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 2600);
  const hud = new HUD();
  const audio = new GameAudio();

  // ---------------------------------------------------------------- build the world
  if (loaderSub) loaderSub.textContent = 'Raising the jungle canopy…';
  await nextFrame();
  const world = buildWorld(scene, renderer, { quality });
  mark('world');

  if (loaderSub) loaderSub.textContent = 'Rolling eight karts onto the grid…';
  await nextFrame();
  const race = new Race(((Date.now() & 0x7fffffff) ^ 0x5f3759df) >>> 0 || 1);
  const glowTex = makeGlowTexture();
  const flameTex = makeFlameTexture();
  const karts = race.racers.map((r) => {
    const k = createKart(r, glowTex, flameTex);
    scene.add(k.group);
    return k;
  });
  // Mist patch also covers the kart materials created just above.
  installHeightMist(scene, quality === 'low' ? { strength: 0.36 } : undefined);
  const sparks = new Particles(scene, 900, THREE.AdditiveBlending);
  const dirt = new Particles(scene, 260, THREE.NormalBlending);
  const smoke = new Particles(scene, 320, THREE.NormalBlending);
  const cameraRig = new CameraRig(camera);
  mark('karts');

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
  let resultsShown = false;
  let resultsAt = 0;
  let inRaceUI = false;
  let greenTimer = 0;
  let goHideTimer = 0;
  let lastCdNum = -1;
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
      else if (race.state === 'idle' || resultsShown) primaryAction();
      else togglePause();
    } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space' || code === 'PadPrimary') primaryAction();
    else if (code === 'KeyR') { if (paused) restartFromPause(); }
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
    if (race.state !== 'idle') return;
    audio.click();
    startRace();
  });
  wireButton('againBtn', () => {
    if (!resultsShown || race.state !== 'finished') return;
    audio.click();
    startRace();
  });
  wireButton('resumeBtn', () => resume());
  wireButton('restartBtn', () => restartFromPause());
  wireButton('camBtn', () => cycleCamera());
  wireButton('muteBtn', () => toggleMute());
  hud.setCamLabel(cameraRig.label);
  hud.setMuteLabel(true);

  // ---------------------------------------------------------------- flow control
  function startRace() {
    audio.init();
    paused = false;
    resultsShown = false;
    inRaceUI = true;
    goHideTimer = 0;
    greenTimer = 0;
    lastCdNum = -1;
    emitAcc = 0;
    hud.hideTitle();
    hud.hideResults();
    hud.hidePause();
    hud.hideCountdown();
    hud.showHud();
    world.gate.setLamps(0, false);
    cameraRig.onRaceStart();
    race.startCountdown();
    syncTouch();
  }

  function primaryAction() {
    if (race.state === 'idle') {
      startRace();
      audio.click();
    } else if (resultsShown && race.state === 'finished' && performance.now() - resultsAt > 320) {
      startRace();
      audio.click();
    } else if (paused) {
      resume();
    }
  }

  function showPause() {
    if (paused) return;
    if (race.state !== 'countdown' && race.state !== 'racing') return;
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
    else {
      if (race.state === 'countdown' || race.state === 'racing') {
        showPause();
        audio.click();
      }
    }
  }
  function restartFromPause() {
    pageClick();
    paused = false;
    startRace();
  }
  function pageClick() { audio.click(); }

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
    const show = touchUI && inRaceUI && !paused && !resultsShown
      && (race.state === 'countdown' || race.state === 'racing');
    hud.setTouchVisible(show);
  }

  // Auto-pause when the tab is hidden mid-race so nobody comes back to a crashed kart.
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    if (document.hidden && !paused && !resultsShown && (race.state === 'countdown' || race.state === 'racing')) {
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
    const h = race.human();
    const racing = race.state === 'racing';
    const ts = racing ? Math.min(1.25, Math.max(0, (h.speed - 18) / (CFG.playerMaxSpeed - 18))) : 0;
    const tb = racing && h.boostTimer > 0.05 ? 1 : 0;
    const k = Math.min(1, dt * 5.5);
    fxSpeed += (ts - fxSpeed) * k;
    fxBoost += (tb - fxBoost) * k;
    post.render(scene, camera, {
      speed: fxSpeed, boost: fxBoost, time,
      before: world.water.usePlanar ? () => world.water.renderReflection(renderer, scene, camera) : null,
    });
  }

  // ---------------------------------------------------------------- particle effects
  const _EP = {};

  function emitBoost(r, source) {
    const human = r.isHuman;
    const n = human ? 30 : 7;
    pose(wrapS(r.d), r.lane, 1.2, _EP);
    const colors = source === 'pad' ? ['#ffd23f', '#4ce4e0', '#fff2b0']
      : source === 'ebrake' ? ['#c6f04a', '#4ce4e0', '#f7f1df']
        : source === 'nitro' ? ['#ffd23f', '#ff8a3c', '#fff2b0']
          : ['#ffb040', '#ff7a2a'];
    for (let i = 0; i < n; i++) {
      const side = (Math.random() - 0.5) * 3.4;
      const back = 4 + Math.random() * 15;
      sparks.spawn(
        _EP.x - _EP.fx * 3.1 + _EP.rx * side, _EP.y + (Math.random() - 0.2) * 1.3, _EP.z - _EP.fz * 3.1 + _EP.rz * side,
        -_EP.fx * back + _EP.rx * side * 1.4 + (Math.random() - 0.5) * 3,
        1.2 + Math.random() * 4.5,
        -_EP.fz * back + _EP.rz * side * 1.4 + (Math.random() - 0.5) * 3,
        0.3 + Math.random() * 0.42, 0.34 + Math.random() * 0.42, colors[i % colors.length],
        { gravity: -6, drag: 1.3, alpha: 0.95, grow: 0.3 }
      );
    }
  }

  function emitMud(r, human) {
    const n = human ? 22 : 5;
    pose(wrapS(r.d), r.lane, 0.5, _EP);
    const colors = ['#4a2e1b', '#5e3d25', '#3d2515', '#6e4b2c'];
    for (let i = 0; i < n; i++) {
      const side = (Math.random() - 0.5) * 4.4;
      dirt.spawn(
        _EP.x + _EP.rx * side, _EP.y + Math.random() * 0.5, _EP.z + _EP.rz * side,
        -_EP.fx * (3 + Math.random() * 7) + _EP.rx * side * 1.8 + (Math.random() - 0.5) * 3,
        3 + Math.random() * 7.5,
        -_EP.fz * (3 + Math.random() * 7) + _EP.rz * side * 1.8 + (Math.random() - 0.5) * 3,
        0.45 + Math.random() * 0.45, 0.45 + Math.random() * 0.45, colors[i % colors.length],
        { gravity: -26, drag: 0.35, alpha: 0.95, grow: 0.55 }
      );
    }
  }

  function emitIdol(idx, n = 20) {
    const [s, lane] = T.idols[idx];
    pose(s, lane, 2.2, _EP);
    const colors = ['#ffd23f', '#fff2a8', '#ffe66b', '#ffffff'];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 1.4;
      sparks.spawn(
        _EP.x + Math.cos(a) * r, _EP.y + (Math.random() - 0.4) * 1.4, _EP.z + Math.sin(a) * r,
        Math.cos(a) * (1 + Math.random() * 4), 1.5 + Math.random() * 4.5, Math.sin(a) * (1 + Math.random() * 4),
        0.5 + Math.random() * 0.5, 0.3 + Math.random() * 0.4, colors[i % colors.length],
        { gravity: -5, drag: 1.1, alpha: 1, grow: 0.15 }
      );
    }
  }

  function emitFinish(r, human) {
    const n = human ? 100 : 12;
    pose(wrapS(r.d), r.lane, 2.8, _EP);
    const colors = [r.color, '#ffd23f', '#c6f04a', '#4ce4e0', '#f7f1df', '#f06a55'];
    for (let i = 0; i < n; i++) {
      sparks.spawn(
        _EP.x + (Math.random() - 0.5) * 5, _EP.y + Math.random() * 3, _EP.z + (Math.random() - 0.5) * 5,
        -_EP.fx * (2 + Math.random() * 9) + (Math.random() - 0.5) * 16,
        5 + Math.random() * 12,
        -_EP.fz * (2 + Math.random() * 9) + (Math.random() - 0.5) * 16,
        1.1 + Math.random() * 0.9, 0.34 + Math.random() * 0.4, colors[i % colors.length],
        { gravity: -13, drag: 0.9, alpha: 1, grow: 0.1 }
      );
    }
  }

  function updateEffects(dt) {
    // Continuous trails from the player's kart while sliding on the e-brake, boosting or ploughing through mud.
    if (race.state === 'racing' && !paused) {
      emitAcc += dt;
      if (emitAcc >= 0.028) {
        emitAcc = 0;
        const h = race.human();
        pose(wrapS(h.d), h.lane, 1.15, _EP);
        const dir = h.ebrakeActive ? (h.ebrakeDir || 1) : 0;
        if (dir !== 0) {
          const hot = h.ebrakeCharge >= CFG.ebrakeThreshold;
          for (let k = 0; k < 2; k++) {
            const s = (k === 0 ? -1 : 1) * 2.0;
            // tyre smoke from both locked rear wheels
            smoke.spawn(
              _EP.x - _EP.fx * 1.9 + _EP.rx * s, _EP.y - 0.3, _EP.z - _EP.fz * 1.9 + _EP.rz * s,
              -_EP.fx * (2 + Math.random() * 3) + _EP.rx * s * 0.9 + (Math.random() - 0.5) * 1.6, 1.2 + Math.random() * 2.2,
              -_EP.fz * (2 + Math.random() * 3) + _EP.rz * s * 0.9 + (Math.random() - 0.5) * 1.6,
              0.5 + Math.random() * 0.45, 0.7 + Math.random() * 0.6, hot ? '#f2efe2' : '#c9c6ba',
              { gravity: 1.6, drag: 1.6, alpha: 0.5, grow: 0.9 }
            );
            // rim-light sparks kicked up on the loaded side
            if (k === (dir > 0 ? 0 : 1)) continue;
            sparks.spawn(
              _EP.x - _EP.fx * 1.6 + _EP.rx * s * dir, _EP.y - 0.42, _EP.z - _EP.fz * 1.6 + _EP.rz * s * dir,
              -_EP.fx * (3 + Math.random() * 3) + _EP.rx * s * 1.6, 1.5 + Math.random() * 2.5, -_EP.fz * (3 + Math.random() * 3) + _EP.rz * s * 1.6,
              0.24 + Math.random() * 0.2, 0.28 + Math.random() * 0.28, hot ? '#ffe27a' : '#ffb45a',
              { gravity: 2, drag: 1.5, alpha: 0.85, grow: 0.25 }
            );
          }
        }
        if (h.boostTimer > 0.05 && h.speed > 20) {
          const side = (Math.random() < 0.5 ? -1 : 1) * 0.48;
          sparks.spawn(
            _EP.x - _EP.fx * 3.5 + _EP.rx * side, _EP.y + 0.25, _EP.z - _EP.fz * 3.5 + _EP.rz * side,
            -_EP.fx * (7 + Math.random() * 8) + (Math.random() - 0.5) * 2, 0.5 + Math.random() * 2, -_EP.fz * (7 + Math.random() * 8) + (Math.random() - 0.5) * 2,
            0.2 + Math.random() * 0.22, 0.3 + Math.random() * 0.3, Math.random() < 0.5 ? '#ffb030' : '#ffd23f',
            { gravity: 0, drag: 1.2, alpha: 0.9, grow: 0.2 }
          );
        }
        if (h.slowTimer > 0 && h.speed > 12) {
          for (let k = 0; k < 2; k++) {
            const side = (Math.random() - 0.5) * 4.2;
            dirt.spawn(
              _EP.x - _EP.fx * 2.4 + _EP.rx * side, _EP.y - 0.5, _EP.z - _EP.fz * 2.4 + _EP.rz * side,
              -_EP.fx * (2 + Math.random() * 4) + _EP.rx * side * 1.5 + (Math.random() - 0.5) * 3, 2.5 + Math.random() * 4.5,
              -_EP.fz * (2 + Math.random() * 4) + _EP.rz * side * 1.5 + (Math.random() - 0.5) * 3,
              0.4 + Math.random() * 0.3, 0.4 + Math.random() * 0.4, Math.random() < 0.5 ? '#4a2e1b' : '#5e3d25',
              { gravity: -24, drag: 0.4, alpha: 0.9, grow: 0.5 }
            );
          }
        }
      }
    }
    sparks.update(dt);
    dirt.update(dt);
    smoke.update(dt);
  }

  // ---------------------------------------------------------------- race events → HUD, audio, effects
  function showResults() {
    if (resultsShown) return;
    resultsShown = true;
    resultsAt = performance.now();
    hud.setResultsNote(race.stateT);
    hud.showResults(race);
    syncTouch();
  }

  function handleRaceEvent(ev) {
    switch (ev.type) {
      case 'go': {
        audio.goBeep();
        world.gate.setLamps(0, true);
        greenTimer = 2.2;
        goHideTimer = 0.95;
        lastCdNum = 0;
        hud.showCountdown('GO!', { go: true, sub: 'GO GO GO!' });
        break;
      }
      case 'boost': {
        const r = race.racers[ev.racerId - 1];
        if (r) emitBoost(r, ev.source);
        if (ev.racerId === 1) {
          if (ev.source === 'pad') { audio.pad(); hud.toast('BOOST PAD!', 'cyan'); }
          else if (ev.source === 'ebrake') { audio.driftBoost(); hud.toast('E-BRAKE LAUNCH!', 'lime'); }
          else if (ev.source === 'nitro') { audio.nitro(); hud.toast('NITRO!', 'gold'); }
        }
        break;
      }
      case 'mud': {
        const r = race.racers[ev.racerId - 1];
        if (r) emitMud(r, ev.racerId === 1);
        if (ev.racerId === 1) { audio.mud(); hud.toast('MUD BOG!', 'coral'); }
        break;
      }
      case 'idol': {
        if (ev.active) break; // respawned: the idol simply reappears
        emitIdol(ev.idx, ev.racerId === 1 ? 18 : 8);
        if (ev.racerId === 1) {
          audio.idol();
          hud.toast('GOLDEN IDOL · +12% NITRO', 'gold');
        }
        break;
      }
      case 'lap': {
        if (ev.lap < CFG.laps) {
          audio.lap();
          const final = ev.lap === CFG.laps - 1;
          hud.lapFlash(final ? 'FINAL LAP!' : `LAP ${ev.lap + 1} / ${CFG.laps}`, final);
        }
        break;
      }
      case 'finish': {
        const r = race.racers[ev.racerId - 1];
        if (r) emitFinish(r, ev.racerId === 1);
        if (ev.racerId === 1) {
          audio.finish();
          hud.toast(`${fmtTime(r.finishTime, 2)} · FINISH!`, 'gold');
        }
        break;
      }
      case 'raceover': {
        showResults();
        break;
      }
      case 'autorestart': {
        startRace();
        break;
      }
      default:
        break; // 'countdown' and anything unknown
    }
  }

  // ---------------------------------------------------------------- resize-safe first pose
  updateKarts(karts, race, 0, 0.016);
  world.update(0, 0, race);
  cameraRig.update(0.016, 0, race);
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
      if (race.state === 'countdown' || race.state === 'racing') {
        race.input.throttle = inp.throttle;
        race.input.steer = inp.steer;
        race.input.ebrake = inp.ebrake;
        race.input.boost = inp.boost;
      }
      race.step(dt);

      // Events pushed during this step (autorestart may push new ones for the next frame).
      if (race.events.length) {
        const evs = race.events.splice(0, race.events.length);
        for (const ev of evs) handleRaceEvent(ev);
      }

      // Countdown numerals, GO fade-out and start-lamp lifecycle.
      if (race.state === 'countdown') {
        const v = race.countdownView();
        if (v.num !== lastCdNum) {
          lastCdNum = v.num;
          hud.showCountdown(v.num, { sub: 'GET READY' });
          audio.countBeep();
          world.gate.setLamps(v.lamps, false);
        }
        if (goHideTimer > 0) { goHideTimer = 0; hud.hideCountdown(); }
      } else if (race.state === 'racing') {
        if (goHideTimer > 0) { goHideTimer -= dt; if (goHideTimer <= 0) hud.hideCountdown(); }
        if (greenTimer > 0) { greenTimer -= dt; if (greenTimer <= 0) world.gate.setLamps(0, false); }
      }

      world.update(dt, time, race);
      updateKarts(karts, race, time, dt);
      updateEffects(dt);
      cameraRig.update(dt, time, race);

      if (inRaceUI) {
        hud.update(race);
        if (resultsShown && race.state === 'finished') hud.setResultsNote(race.stateT);
      }
      syncTouch();

      const h = race.human();
      audio.updateEngine(h.speed, race.state === 'racing', race.state === 'racing' && h.boostTimer > 0.05);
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
  window.__jungleRush = { race, world, karts, cameraRig, hud, input, audio, renderer, scene, camera, post, quality, startRace, timings, track: T, wrapS, get paused() { return paused; } };
}

boot().catch((err) => {
  console.error('[Jungle Rush] boot failed:', err);
  const sub = $('loaderSub');
  if (sub) sub.textContent = 'The circuit failed to start: ' + (err && err.message ? err.message : String(err));
});
