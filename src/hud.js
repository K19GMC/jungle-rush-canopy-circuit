// DOM HUD: gauges, minimap, standings board, countdown, toasts, results and overlays.
import { CFG } from './config.js';
import { TRACK as T, pose, wrapS } from './track.js';
import { B0, B1 } from './road.js';

const TAU = Math.PI * 2;
const pad2 = (n) => (n < 10 ? '0' + n : String(n));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const $ = (id) => document.getElementById(id);

// 0:07.3 (dec = 1) or 1:02.47 (dec = 2); placeholder when there is no time yet.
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

const ORDINAL = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH', '8TH'];

export class HUD {
  constructor() {
    this.loading = $('loading');
    this.loaderSub = $('loaderSub');
    this.hud = $('hud');
    this.title = $('title');
    this.results = $('results');
    this.pause = $('pause');
    this.touchEl = $('touch');
    this.toasts = $('toasts');
    this.cd = $('countdown');
    this.cdSub = $('cdSub');
    this.cdNum = $('cdNum');
    this.lapFlashEl = $('lapFlash');

    this.posValue = $('posValue');
    this.lapValue = $('lapValue');
    this.timeValue = $('timeValue');
    this.bestValue = $('bestValue');
    this.idolValue = $('idolValue');
    this.boardEl = $('board');
    this.speedValue = $('speedValue');
    this.speedCard = this.speedValue.closest('.speed-card');
    this.nitroStatus = $('nitroStatus');
    this.nitroFill = $('nitroFill');
    this.nitroBottle = $('nitroBottle');
    this.ebrakePill = $('ebrakePill');
    this.camLabel = $('camLabel');
    this.muteLabel = $('muteLabel');
    this.minimap = $('minimap');
    this.mapCtx = this.minimap ? this.minimap.getContext('2d') : null;

    this.resPlace = $('resPlace');
    this.resBeat = $('resBeat');
    this.resTime = $('resTime');
    this.resBest = $('resBest');
    this.resIdols = $('resIdols');
    this.resTable = $('resTable');
    this.resNote = $('resNote');

    this.touch = false;
    this._boardSig = null;
    this._lastClock = '';
    this._lastBest = '';
    this._lastSpeed = -1;
    this._lastPos = -1;
    this._lastLap = -1;
    this._lastIdols = -1;
    this._lastPct = -1;

    this._buildRoster();
    this._buildMinimapBase();
    this.idolMap = T.idols.map(([s, lane]) => {
      const P = pose(s, lane, 0, {});
      return [this.mapX(P.x), this.mapY(P.z)];
    });
  }

  // ------------------------------------------------------------------ title roster
  _buildRoster() {
    const el = $('roster');
    if (!el) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < CFG.maxRacers; i++) {
      const chip = document.createElement('div');
      chip.className = 'roster-chip' + (i === 0 ? ' you' : '');
      const dot = document.createElement('i');
      dot.style.background = CFG.colors[i];
      chip.appendChild(dot);
      chip.appendChild(document.createTextNode(i === 0 ? 'YOU' : CFG.rosterNames[i]));
      frag.appendChild(chip);
    }
    el.appendChild(frag);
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

    // circuit helpers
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
    // subtle inner edge lines
    pathAll(); g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 1.5; g.stroke();
    // golden dashed racing line
    pathAll(); g.setLineDash([5, 8]); g.strokeStyle = 'rgba(255,210,63,0.42)'; g.lineWidth = 1.7; g.stroke(); g.setLineDash([]);

    // boost pads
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

    // start / finish line
    const a = pose(0, -T.halfWidth, 0, {}), b = pose(0, T.halfWidth, 0, {});
    g.lineCap = 'butt';
    g.strokeStyle = '#06150f'; g.lineWidth = 7.5;
    g.beginPath(); g.moveTo(X(a.x), Y(a.z)); g.lineTo(X(b.x), Y(b.z)); g.stroke();
    g.strokeStyle = '#f7f1df'; g.lineWidth = 3.4;
    g.beginPath(); g.moveTo(X(a.x), Y(a.z)); g.lineTo(X(b.x), Y(b.z)); g.stroke();
    g.lineCap = 'round';

    this.mapBase = c;
  }

  // ------------------------------------------------------------------ minimap live layer
  _drawMinimap(race) {
    const ctx = this.mapCtx;
    if (!ctx || !this.mapBase) return;
    ctx.clearRect(0, 0, 400, 400);
    ctx.drawImage(this.mapBase, 0, 0);

    // glowing golden idols (only the ones still on the course)
    const idols = race.idols;
    for (let i = 0; i < this.idolMap.length; i++) {
      if (!idols[i].active) continue;
      const [ix, iy] = this.idolMap[i];
      ctx.fillStyle = 'rgba(255,210,63,0.28)';
      ctx.beginPath(); ctx.arc(ix, iy, 6.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath(); ctx.arc(ix, iy, 3.1, 0, TAU); ctx.fill();
    }

    const P = {};
    const order = race.order || race.racers;
    // rivals first, the player's arrow on top
    for (let pass = 0; pass < 2; pass++) {
      for (const r of order) {
        if ((pass === 1) !== !!r.isHuman) continue;
        pose(wrapS(r.d), r.lane, 0, P);
        const px = this.mapX(P.x), py = this.mapY(P.z);
        if (!r.isHuman) {
          ctx.beginPath(); ctx.arc(px, py, 6.2, 0, TAU);
          ctx.fillStyle = '#04130e'; ctx.fill();
          ctx.beginPath(); ctx.arc(px, py, 4.7, 0, TAU);
          ctx.fillStyle = r.color; ctx.fill();
        } else {
          const fx = P.fx, fz = P.fz, rx = P.rx, rz = P.rz;
          const tipX = px + fx * 13, tipY = py + fz * 13;
          const blX = px - fx * 7.5 + rx * 7.2, blY = py - fz * 7.5 + rz * 7.2;
          const brX = px - fx * 7.5 - rx * 7.2, brY = py - fz * 7.5 - rz * 7.2;
          const path = () => { ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(blX, blY); ctx.lineTo(brX, brY); ctx.closePath(); };
          ctx.lineJoin = 'round';
          path(); ctx.strokeStyle = '#04130e'; ctx.lineWidth = 7.5; ctx.stroke();
          path(); ctx.fillStyle = r.color; ctx.fill();
          path(); ctx.strokeStyle = '#fff7e0'; ctx.lineWidth = 2.4; ctx.stroke();
        }
      }
    }
  }

  // ------------------------------------------------------------------ standings board
  _updateBoard(race) {
    const order = race.order || race.racers;
    const lead = order[0];
    let sig = '';
    for (let i = 0; i < order.length; i++) {
      const r = order[i];
      sig += r.id + ':' + (i === 0 ? 'L' : (r.finished && !lead.finished ? 'F' : Math.round(lead.d - r.d))) + '|';
    }
    if (sig === this._boardSig) return;
    this._boardSig = sig;
    let html = '';
    for (let i = 0; i < order.length; i++) {
      const r = order[i];
      const gap = i === 0 ? 'LEAD' : '+' + Math.max(0, Math.round(lead.d - r.d)) + 'm';
      html += `<div class="board-row${r.isHuman ? ' me' : ''}"><span class="b-pos">${i + 1}</span>`
        + `<span class="b-dot" style="background:${r.color}"></span>`
        + `<span class="b-name">${r.isHuman ? 'YOU' : r.name}</span>`
        + `<span class="b-gap">${gap}</span></div>`;
    }
    this.boardEl.innerHTML = html;
  }

  // ------------------------------------------------------------------ per-frame HUD refresh
  update(race) {
    const h = race.human();
    const state = race.state;

    if (h.pos !== this._lastPos) { this._lastPos = h.pos; this.posValue.textContent = 'P' + h.pos; }
    const lap = race.lapOf(h);
    if (lap !== this._lastLap) { this._lastLap = lap; this.lapValue.textContent = `${lap} / ${CFG.laps}`; }
    const clock = fmtTime(state === 'racing' || state === 'finished' ? race.raceElapsed : 0, 1);
    if (clock !== this._lastClock) { this._lastClock = clock; this.timeValue.textContent = clock; }
    const best = fmtTime(h.bestLap, 1);
    if (best !== this._lastBest) { this._lastBest = best; this.bestValue.textContent = best; }
    if (h.score !== this._lastIdols) { this._lastIdols = h.score; this.idolValue.textContent = String(h.score); }

    const kmh = Math.round(h.speed * CFG.speedDisplay);
    if (kmh !== this._lastSpeed) { this._lastSpeed = kmh; this.speedValue.textContent = String(kmh); }

    // Nitro bottle + bar + status line
    const pct = Math.round(clamp(h.boostMeter, 0, 100));
    if (pct !== this._lastPct) {
      this._lastPct = pct;
      this.nitroFill.style.width = pct + '%';
      this.touchEl.style.setProperty('--nitro', pct + '%');
    }
    const finished = state === 'finished' || h.finished;
    const boosting = !finished && h.boostTimer > 0.25;
    const ready = !finished && !boosting && h.boostMeter >= CFG.boostCost;
    const charged = pct >= CFG.boostCost;
    const slowed = !finished && h.slowTimer > 0;
    let status;
    if (finished) status = h.dnf ? 'TIME UP' : 'FINISHED';
    else if (boosting) status = 'BOOSTING!';
    else if (ready) status = this.touch ? 'READY · TAP BOTTLE' : 'READY · SHIFT';
    else status = pct + '%';
    if (this.nitroStatus.textContent !== status) this.nitroStatus.textContent = status;
    this.speedCard.classList.toggle('ready', ready);
    this.speedCard.classList.toggle('boosting', boosting);
    this.speedCard.classList.toggle('charged', charged);
    this.speedCard.classList.toggle('slowed', slowed && !boosting);
    const tn = this.touchEl.querySelector('.tnitro');
    if (tn) { tn.classList.toggle('ready', ready); tn.classList.toggle('boosting', boosting); }

    // Emergency-brake pill
    let ebrakeText, charging = false, launchReady = false;
    if (finished) ebrakeText = h.dnf ? 'TIME UP' : 'RACE OVER';
    else if (h.ebrakeActive) {
      launchReady = h.ebrakeCharge >= CFG.ebrakeThreshold;
      charging = !launchReady;
      const cp = Math.min(100, Math.round((h.ebrakeCharge / CFG.ebrakeThreshold) * 100));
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

    this._updateBoard(race);
    this._drawMinimap(race);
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

  showCountdown(value, { go = false, sub = null } = {}) {
    this.cd.classList.remove('hidden');
    this.cdSub.textContent = sub !== null ? sub : (go ? 'GO GO GO!' : 'GET READY');
    this.cdNum.textContent = String(value);
    this.cdNum.classList.toggle('go', go);
    this.cdNum.classList.remove('pop');
    void this.cdNum.offsetWidth;
    this.cdNum.classList.add('pop');
  }
  hideCountdown() { this.cd.classList.add('hidden'); }

  toast(text, cls = '') {
    while (this.toasts.children.length >= 3) this.toasts.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = 'toast' + (cls ? ' ' + cls : '');
    el.textContent = text;
    this.toasts.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1650);
  }

  lapFlash(text, final = false) {
    const el = this.lapFlashEl;
    el.textContent = text;
    el.classList.remove('show', 'final');
    void el.offsetWidth;
    if (final) el.classList.add('final');
    el.classList.add('show');
  }

  _heroText(order, h) {
    const place = h.pos;
    if (h.dnf) return 'Time ran out on the jungle trail — stay on the gas and dodge the mud next time.';
    if (place === 1) {
      const second = order[1];
      if (second && second.finished && !second.dnf) {
        const margin = Math.max(0, second.finishTime - h.finishTime);
        return `Top of the jungle! ${second.name} crossed the line ${margin.toFixed(2)}s behind you.`;
      }
      return 'Top of the jungle! Nobody else made it home before you.';
    }
    const winner = order[0];
    if (place === 2) return `So close! ${winner ? winner.name : 'The leader'} held you off at the line — one more e-brake launch next time.`;
    if (place === 3) return `Podium finish! ${winner ? winner.name : 'The leader'} took the win, and the temple spirits approve of your bronze.`;
    const ahead = order[place - 2];
    if (place === 8) return 'Rough ride — dodge the mud, flick the e-brake for launch boosts and pop the nitro bottle when it is ready.';
    return `${ahead ? ahead.name : 'The pack'} stayed ahead this time — grab more idols and pop the nitro bottle to climb the order.`;
  }

  showResults(race) {
    const h = race.human();
    const order = race.order || race.racers;
    const place = h.pos;

    this.resPlace.textContent = h.dnf ? 'DID NOT FINISH' : `${ORDINAL[clamp(place, 1, 8) - 1]} PLACE`;
    this.resPlace.className = 'res-place' + (h.dnf ? ' dnf' : place > 3 ? ' poor' : '');
    this.resBeat.textContent = this._heroText(order, h);
    this.resTime.textContent = h.dnf ? 'DNF' : fmtTime(h.finishTime, 2);
    this.resBest.textContent = fmtTime(h.bestLap, 2);
    this.resIdols.textContent = String(h.score);

    const table = this.resTable;
    table.textContent = '';

    const head = document.createElement('div');
    head.className = 'rt-row head';
    [['#', 'rt-pos'], ['', 'rt-dot'], ['RACER', 'rt-name'], ['TIME', 'rt-time'], ['BEST LAP', 'rt-best']].forEach(([txt, cls]) => {
      const s = document.createElement('span');
      s.className = cls; s.textContent = txt;
      head.appendChild(s);
    });
    table.appendChild(head);

    for (let i = 0; i < order.length; i++) {
      const r = order[i];
      const row = document.createElement('div');
      row.className = 'rt-row' + (r.isHuman ? ' me' : '');
      const pos = document.createElement('span'); pos.className = 'rt-pos'; pos.textContent = String(i + 1);
      const dot = document.createElement('span'); dot.className = 'rt-dot'; dot.style.background = r.color;
      const name = document.createElement('span'); name.className = 'rt-name';
      name.textContent = r.isHuman ? 'YOU' : r.name;
      const hasTime = r.finished && !r.dnf;
      const time = document.createElement('span'); time.className = 'rt-time' + (hasTime ? '' : ' none');
      time.textContent = hasTime ? fmtTime(r.finishTime, 2) : '—';
      const best = document.createElement('span'); best.className = 'rt-best';
      best.textContent = r.bestLap != null ? fmtTime(r.bestLap, 2) : '—';
      row.append(pos, dot, name, time, best);
      table.appendChild(row);
    }

    this.resNote.textContent = `Next race starts automatically in ${Math.max(1, Math.ceil(race.stateT || CFG.resultsDuration))}s`;
    const card = this.results.querySelector('.results-card');
    if (card) card.scrollTop = 0;
    this.results.classList.remove('hidden');
  }

  hideResults() { this.results.classList.add('hidden'); }

  setResultsNote(secondsLeft) {
    const txt = `Next race starts automatically in ${Math.max(1, Math.ceil(secondsLeft))}s`;
    if (this.resNote.textContent !== txt) this.resNote.textContent = txt;
  }
}
