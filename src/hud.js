// DOM HUD for free roam: trip stats, speed + nitro + e-brake card, minimap, places to find,
// zone flashes, toasts and overlays. There is no position, lap, countdown, standings or results.
import { CFG } from './config.js';
import { TRACK as T, pose } from './track.js';
import { PLACES } from './drive.js';

const TAU = Math.PI * 2;
// Bridge span in track-sample indices (same maths as road.js, kept DOM/three-free for Node tests).
const B0 = Math.round(T.bridgeStart / T.spacing);
const B1 = Math.round(T.bridgeEnd / T.spacing);
const pad2 = (n) => (n < 10 ? '0' + n : String(n));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const $ = (id) => document.getElementById(id);

// 0:07.3 (dec = 1) or 1:02.47 (dec = 2).
export function fmtTime(sec, dec = 1) {
  if (sec == null || !isFinite(sec) || sec < 0) return '--:--.' + '-'.repeat(dec);
  const scale = Math.pow(10, dec);
  const units = Math.round(sec * scale);
  const perMin = 60 * scale;
  const m = Math.floor(units / perMin);
  const rem = units - m * perMin;
  const s = Math.floor(rem / scale);
  const f = rem - s * scale;
  return `${m}:${pad2(s)}.${String(f).padStart(dec, '0')}`;
}

// Trip odometer: metres below a kilometre, two-decimal kilometres above it.
export function fmtDist(metres) {
  if (metres == null || !isFinite(metres) || metres < 0) return '0 m';
  if (metres < 1000) return `${Math.round(metres)} m`;
  return `${(metres / 1000).toFixed(2)} km`;
}

// Where each named place sits on the map (world x/z). Used for the "places to find" markers.
const BRIDGE_MID = pose(640, 0, 0, {});
const RIVER_MID = pose(786, 0, 0, {});
const PLACE_SPOTS = {
  'Base Camp': [50, 166],
  'Temple Ruins': [20, -68],
  'Waterfall': [-104, -166],
  'Canopy Bridge': [BRIDGE_MID.x, BRIDGE_MID.z],
  'Tiki Lagoon': [22, 38],
  'River Run': [RIVER_MID.x, RIVER_MID.z],
};

const SURFACE_LABEL = { road: 'PAVED ROAD', bridge: 'TIMBER BRIDGE', dirt: 'OFF-ROAD' };

export class HUD {
  constructor() {
    this.loading = $('loading');
    this.loaderSub = $('loaderSub');
    this.hud = $('hud');
    this.title = $('title');
    this.pause = $('pause');
    this.touchEl = $('touch');
    this.toasts = $('toasts');
    this.zoneFlashEl = $('zoneFlash');
    this.zoneFlashK = $('zoneFlashK');
    this.zoneFlashT = $('zoneFlashT');

    this.areaName = $('areaName');
    this.surfaceTag = $('surfaceTag');
    this.timeValue = $('timeValue');
    this.odoValue = $('odoValue');
    this.topValue = $('topValue');
    this.placesValue = $('placesValue');
    this.placesEl = $('places');
    this.speedValue = $('speedValue');
    this.gearValue = $('gearValue');
    this.speedCard = this.speedValue ? this.speedValue.closest('.speed-card') : null;
    this.nitroStatus = $('nitroStatus');
    this.nitroFill = $('nitroFill');
    this.nitroBottle = $('nitroBottle');
    this.ebrakePill = $('ebrakePill');
    this.camLabel = $('camLabel');
    this.muteLabel = $('muteLabel');
    this.minimap = $('minimap');
    this.mapCtx = this.minimap ? this.minimap.getContext('2d') : null;

    this.touch = false;
    this.onDiscover = null;
    this.discovered = new Set();
    this.placeRows = new Map();

    this._lastClock = '';
    this._lastOdo = '';
    this._lastTop = '';
    this._lastSpeed = -1;
    this._lastPct = -1;
    this._lastArea = '';
    this._lastSurface = '';
    this._lastGear = '';
    this._lastCount = -1;

    this._buildPlaces();
    this._buildMinimapBase();
    this._updatePlacesUI();
  }

  // ------------------------------------------------------------------ places to find
  _buildPlaces() {
    if (!this.placesEl) return;
    this.placesEl.textContent = '';
    for (const name of PLACES) {
      const row = document.createElement('div');
      row.className = 'place-row';
      const dot = document.createElement('i'); dot.className = 'p-dot';
      const label = document.createElement('span'); label.className = 'p-name'; label.textContent = name;
      const tag = document.createElement('span'); tag.className = 'p-tag'; tag.textContent = 'TO FIND';
      row.append(dot, label, tag);
      this.placesEl.appendChild(row);
      this.placeRows.set(name, { row, tag });
    }
  }

  _updatePlacesUI() {
    const n = this.discovered.size;
    if (n !== this._lastCount) {
      this._lastCount = n;
      if (this.placesValue) this.placesValue.textContent = `${n} / ${PLACES.length}`;
    }
    for (const [name, { row, tag }] of this.placeRows) {
      const found = this.discovered.has(name);
      row.classList.toggle('found', found);
      const txt = found ? 'FOUND' : 'TO FIND';
      if (tag.textContent !== txt) tag.textContent = txt;
    }
  }

  // Fresh drive: forget discovered places and cached readouts.
  resetDrive() {
    this.discovered.clear();
    this._lastClock = ''; this._lastOdo = ''; this._lastTop = ''; this._lastSpeed = -1;
    this._lastPct = -1; this._lastArea = ''; this._lastSurface = ''; this._lastGear = ''; this._lastCount = -1;
    this._updatePlacesUI();
    if (this.zoneFlashEl) this.zoneFlashEl.classList.remove('show');
  }

  // `silent` skips the discovery jingle only; the place is still marked found and flashed.
  discover(name, { silent = false } = {}) {
    if (this.discovered.has(name)) return false;
    this.discovered.add(name);
    this._updatePlacesUI();
    this.zoneFlash('PLACE DISCOVERED', name, 'gold');
    if (!silent && typeof this.onDiscover === 'function') this.onDiscover(name);
    return true;
  }

  // ------------------------------------------------------------------ minimap static layer
  _buildMinimapBase() {
    const W = 400, H = 400;
    const pts = T.pts, N = T.count;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < N; i++) {
      const x = pts[i * 3], z = pts[i * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
    const scale = Math.min((W - 56) / (maxX - minX), (H - 56) / (maxZ - minZ));
    this.mapScale = scale;
    this.mapX = (x) => W / 2 + (x - cx) * scale;
    this.mapY = (z) => H / 2 + (z - cz) * scale;

    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const X = this.mapX, Y = this.mapY;

    // jungle floor
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#123a2c'); bg.addColorStop(0.55, '#0b271d'); bg.addColorStop(1, '#071a14');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // soft leaf-light blobs so the map is not flat black
    const blobs = [[70, 86, 85, 'rgba(70,150,96,0.16)'], [318, 292, 104, 'rgba(54,128,86,0.14)'], [300, 96, 72, 'rgba(90,170,110,0.10)'], [96, 306, 80, 'rgba(50,122,80,0.13)']];
    for (const [bx, by, br, col] of blobs) { g.fillStyle = col; g.beginPath(); g.arc(bx, by, br, 0, TAU); g.fill(); }

    // water: river, lagoon, plunge pool
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = 'rgba(62,188,214,0.42)'; g.lineWidth = 15;
    g.beginPath();
    T.river.forEach(([rx, rz], i) => { if (i === 0) g.moveTo(X(rx), Y(rz)); else g.lineTo(X(rx), Y(rz)); });
    g.stroke();
    const fillEllipse = (wx, wz, rx, rz, fill, stroke) => {
      g.beginPath(); g.ellipse(X(wx), Y(wz), rx * scale, rz * scale, 0, 0, TAU);
      g.fillStyle = fill; g.fill();
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
    };
    fillEllipse(22, 38, 38.5, 30.5, 'rgba(62,188,214,0.42)', 'rgba(150,238,244,0.3)');
    fillEllipse(-104, -163, 18.5, 16, 'rgba(62,188,214,0.42)', 'rgba(150,238,244,0.3)');
    fillEllipse(22, 38, 14.5, 12.2, 'rgba(216,183,122,0.55)', null);

    // base camp deck below the start straight
    g.fillStyle = 'rgba(143,94,58,0.62)';
    g.strokeStyle = 'rgba(247,241,223,0.3)'; g.lineWidth = 1.5;
    const dx = X(11), dy = Y(151.7), dw = 78 * scale, dh = 27 * scale;
    g.beginPath(); g.roundRect ? g.roundRect(dx, dy, dw, dh, 5) : g.rect(dx, dy, dw, dh); g.fill(); g.stroke();
    g.fillStyle = '#f06a55';
    for (const sx of [43.5, 66.5]) { g.fillRect(X(sx) - 9, Y(169.2) - 6, 18, 12); }
    g.fillStyle = '#f7f1df';
    for (const sx of [43.5, 66.5]) { g.fillRect(X(sx) - 3, Y(169.2) - 6, 6, 12); }

    // road helpers
    const pathAll = () => {
      g.beginPath();
      for (let i = 0; i < N; i++) {
        const px = X(pts[i * 3]), py = Y(pts[i * 3 + 2]);
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
    };
    const pathRange = (i0, i1) => {
      g.beginPath();
      for (let i = i0; i <= i1; i++) {
        const k = i % N;
        const px = X(pts[k * 3]), py = Y(pts[k * 3 + 2]);
        if (i === i0) g.moveTo(px, py); else g.lineTo(px, py);
      }
    };
    const roadW = 2 * T.halfWidth * scale;

    // dark casing, stone road, wooden bridge
    pathAll(); g.strokeStyle = 'rgba(3,12,9,0.9)'; g.lineWidth = roadW + 5; g.stroke();
    pathAll(); g.strokeStyle = '#c7a069'; g.lineWidth = roadW; g.stroke();
    pathRange(B0, Math.min(N, B1 + 1)); g.strokeStyle = '#8f5e3a'; g.lineCap = 'butt'; g.lineWidth = roadW; g.stroke();
    g.lineCap = 'round';
    // subtle inner edge line
    pathAll(); g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 1.5; g.stroke();

    // turbo strips
    for (const [s, lane] of T.pads) {
      const P = pose(s, lane, 0, {});
      const px = X(P.x), py = Y(P.z);
      g.save(); g.translate(px, py); g.rotate(Math.atan2(P.fz, P.fx) + Math.PI / 4);
      g.fillStyle = '#4ce4e0'; g.strokeStyle = '#04130e'; g.lineWidth = 1.6;
      g.beginPath(); g.rect(-3.8, -3.8, 7.6, 7.6); g.fill(); g.stroke();
      g.restore();
    }

    // landmark glyphs: temple, tiki, waterfall
    g.save(); g.translate(X(20), Y(-68)); g.rotate(Math.PI / 4);
    g.fillStyle = '#ffd23f'; g.strokeStyle = '#06150f'; g.lineWidth = 2.4;
    g.beginPath(); g.rect(-6, -6, 12, 12); g.fill(); g.stroke();
    g.restore();
    g.fillStyle = '#f06a55'; g.strokeStyle = '#06150f'; g.lineWidth = 2;
    g.beginPath(); g.arc(X(22), Y(38), 4.6, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#bff6ff'; g.strokeStyle = '#0a3a4a'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(X(-104), Y(-177), 3.6, 0, TAU); g.fill(); g.stroke();

    this.mapBase = c;
  }

  // ------------------------------------------------------------------ minimap live layer
  _drawMinimap(drive) {
    const ctx = this.mapCtx;
    if (!ctx || !this.mapBase) return;
    const X = this.mapX, Y = this.mapY;
    ctx.clearRect(0, 0, 400, 400);
    ctx.drawImage(this.mapBase, 0, 0);

    // Places to find: dim ring until discovered, then a warm gold beacon.
    for (const name of PLACES) {
      const spot = PLACE_SPOTS[name];
      if (!spot) continue;
      const px = X(spot[0]), py = Y(spot[1]);
      if (this.discovered.has(name)) {
        ctx.fillStyle = 'rgba(255,210,63,0.26)';
        ctx.beginPath(); ctx.arc(px, py, 10.5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath(); ctx.arc(px, py, 4.4, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#06150f'; ctx.lineWidth = 1.6; ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(247,241,223,0.78)'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(px, py, 4.6, 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgba(6,21,15,0.85)';
        ctx.beginPath(); ctx.arc(px, py, 2.6, 0, TAU); ctx.fill();
      }
    }

    // The player's arrow, pointing along the 4x4's heading.
    const car = drive.car;
    const px = X(car.x), py = Y(car.z);
    const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
    const rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
    ctx.fillStyle = 'rgba(198,240,74,0.22)';
    ctx.beginPath(); ctx.arc(px, py, 17, 0, TAU); ctx.fill();
    const tipX = px + fx * 14, tipY = py + fz * 14;
    const blX = px - fx * 8 + rx * 7.6, blY = py - fz * 8 + rz * 7.6;
    const brX = px - fx * 8 - rx * 7.6, brY = py - fz * 8 - rz * 7.6;
    const path = () => { ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(blX, blY); ctx.lineTo(brX, brY); ctx.closePath(); };
    ctx.lineJoin = 'round';
    path(); ctx.strokeStyle = '#04130e'; ctx.lineWidth = 8; ctx.stroke();
    path(); ctx.fillStyle = '#c6f04a'; ctx.fill();
    path(); ctx.strokeStyle = '#fff7e0'; ctx.lineWidth = 2.2; ctx.stroke();
  }

  // ------------------------------------------------------------------ per-frame HUD refresh
  update(drive) {
    const c = drive.car;

    // Speed readout (always positive; the gear tag below says whether you are reversing).
    const kmh = Math.round(c.speedAbs * CFG.speedDisplay);
    if (kmh !== this._lastSpeed) { this._lastSpeed = kmh; this.speedValue.textContent = String(kmh); }

    // Gear tag: IDLE / DRIVE / REVERSE, or E-BRAKE while sliding.
    let gear = 'IDLE';
    if (c.ebrakeActive) gear = 'E-BRAKE';
    else if (c.reversing || (c.speed < -0.4 && c.throttleInput < -0.05)) gear = 'REVERSE';
    else if (c.speedAbs > 0.4 || c.throttleInput > 0.05) gear = 'DRIVE';
    if (gear !== this._lastGear) {
      this._lastGear = gear;
      if (this.gearValue) {
        this.gearValue.textContent = gear;
        this.gearValue.classList.toggle('rev', gear === 'REVERSE' || gear === 'E-BRAKE');
      }
    }

    // Where you are + what is under the tyres.
    if (c.area !== this._lastArea) { this._lastArea = c.area; this.areaName.textContent = c.area; }
    const surface = SURFACE_LABEL[c.surface] || 'PAVED ROAD';
    if (surface !== this._lastSurface) {
      this._lastSurface = surface;
      this.surfaceTag.textContent = surface;
      this.surfaceTag.classList.toggle('off', c.surface === 'dirt');
    }

    // Trip stats.
    const clock = fmtTime(c.driveTime, 1);
    if (clock !== this._lastClock) { this._lastClock = clock; this.timeValue.textContent = clock; }
    const odo = fmtDist(c.odometer);
    if (odo !== this._lastOdo) { this._lastOdo = odo; this.odoValue.textContent = odo; }
    const top = `${Math.round(c.topSpeed * CFG.speedDisplay)} km/h`;
    if (top !== this._lastTop) { this._lastTop = top; this.topValue.textContent = top; }

    // Place discovery: entering one of the six named zones marks it found and flashes a banner.
    // The spawn place (Base Camp) is already under the wheels at t=0, so its jingle stays quiet
    // and the drive-start sound plays on its own.
    if (PLACES.includes(c.area)) this.discover(c.area, { silent: c.driveTime < 0.5 });

    // Nitro bottle + bar + status line.
    const pct = Math.round(clamp(c.boostMeter, 0, 100));
    if (pct !== this._lastPct) {
      this._lastPct = pct;
      this.nitroFill.style.width = pct + '%';
      this.touchEl.style.setProperty('--nitro', pct + '%');
    }
    const boosting = c.boostTimer > 0.05;
    const ready = !boosting && c.boostMeter >= CFG.boostCost;
    const charged = pct >= CFG.boostCost;
    let status;
    if (boosting) status = 'BOOSTING!';
    else if (ready) status = this.touch ? 'TAP BOTTLE' : 'READY · SHIFT';
    else status = pct + '%';
    if (this.nitroStatus.textContent !== status) this.nitroStatus.textContent = status;
    this.speedCard.classList.toggle('ready', ready);
    this.speedCard.classList.toggle('boosting', boosting);
    this.speedCard.classList.toggle('charged', charged);
    this.speedCard.classList.toggle('offroad', c.offRoad > 0.55 && c.speedAbs > 4 && !boosting);
    const tn = this.touchEl.querySelector('.tnitro');
    if (tn) { tn.classList.toggle('ready', ready); tn.classList.toggle('boosting', boosting); }

    // Emergency-brake pill.
    let ebrakeText, charging = false, launchReady = false;
    if (c.ebrakeActive) {
      launchReady = c.ebrakeCharge >= CFG.ebrakeThreshold;
      charging = !launchReady;
      const cp = Math.min(100, Math.round((c.ebrakeCharge / CFG.ebrakeThreshold) * 100));
      // Touch cards are narrower, so the pill copy is shortened to fit without ellipsis.
      ebrakeText = launchReady
        ? (this.touch ? 'LAUNCH READY!' : 'RELEASE FOR LAUNCH!')
        : (this.touch ? `HOLDING · ${cp}%` : `E-BRAKE ${cp}% · KEEP HOLDING`);
    } else {
      ebrakeText = this.touch ? 'HOLD E-BRAKE' : 'SPACE · E-BRAKE';
    }
    if (this.ebrakePill.textContent !== ebrakeText) this.ebrakePill.textContent = ebrakeText;
    this.ebrakePill.classList.toggle('charging', charging);
    this.ebrakePill.classList.toggle('ready', launchReady);

    this._drawMinimap(drive);
  }

  // ------------------------------------------------------------------ overlays and modes
  setTouch(on) { this.touch = !!on; }
  setCamLabel(label) { this.camLabel.textContent = label; }
  setMuteLabel(on) { this.muteLabel.textContent = on ? 'ON' : 'OFF'; }

  hideLoading() {
    this.loading.classList.add('done');
    setTimeout(() => this.loading.classList.add('hidden'), 700);
  }
  fatal(message) {
    this.loading.classList.remove('done', 'hidden');
    this.loaderSub.textContent = message;
  }

  showHud() { this.hud.classList.remove('hidden'); }
  hideHud() { this.hud.classList.add('hidden'); }
  hideTitle() { this.title.classList.add('hidden'); }
  showPause() { this.pause.classList.remove('hidden'); }
  hidePause() { this.pause.classList.add('hidden'); }
  setTouchVisible(on) {
    this.touchEl.classList.toggle('hidden', !on);
    this.hud.classList.toggle('touch-on', !!on);
  }

  toast(text, cls = '') {
    while (this.toasts.children.length >= 3) this.toasts.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = 'toast' + (cls ? ' ' + cls : '');
    el.textContent = text;
    this.toasts.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1650);
  }

  // Big centre banner (place discovered, manual recovery, ...). Re-triggers the CSS animation.
  zoneFlash(kicker, title, cls = '') {
    const el = this.zoneFlashEl;
    if (!el) return;
    this.zoneFlashK.textContent = kicker;
    this.zoneFlashT.textContent = title;
    el.className = 'zone-flash';
    void el.offsetWidth;
    if (cls) el.classList.add(cls);
    el.classList.add('show');
  }
}
