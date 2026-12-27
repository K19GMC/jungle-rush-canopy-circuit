// Fully synthesised WebAudio: 4x4 engine, boost rumble and every sound effect. No audio files.
export class GameAudio {
  constructor() {
    this.ctx = null; this.ready = false; this.muted = false;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let ctx;
    try { ctx = new AC(); } catch (e) { return; }
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.95; this.sfx.connect(this.master);

    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // Engine: a low V6-style drone (saw + square + triangle) through a low-pass that opens with revs.
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    const lp = this.engLP = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340; lp.Q.value = 1.4;
    const o1 = this.osc1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 42;
    const o2 = this.osc2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 63;
    const g2 = this.osc2Gain = ctx.createGain(); g2.gain.value = 0.28;
    const o3 = this.osc3 = ctx.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 84;
    const g3 = this.osc3Gain = ctx.createGain(); g3.gain.value = 0.36;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); o3.connect(g3); g3.connect(lp);
    lp.connect(this.engGain); this.engGain.connect(this.master);
    o1.start(); o2.start(); o3.start();

    // Boost rumble: looped noise through a sweeping band-pass.
    const ns = this.boostNoise = ctx.createBufferSource(); ns.buffer = buf; ns.loop = true;
    const nf = this.boostFilter = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = 0.7;
    const ng = this.boostGain = ctx.createGain(); ng.gain.value = 0;
    ns.connect(nf); nf.connect(ng); ng.connect(this.master); ns.start();
    this.ready = true;
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ctx.currentTime, 0.03);
  }

  // `speed` is world units per second (top speed is ~46, ~60 on boost).
  updateEngine(speed, active, boosting) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const f = Math.min(1, Math.max(0, speed / 62));
    const base = 40 + f * 100 + (boosting ? 22 : 0);
    this.osc1.frequency.setTargetAtTime(base, t, 0.07);
    this.osc2.frequency.setTargetAtTime(base * 1.5, t, 0.07);
    this.osc3.frequency.setTargetAtTime(base * 2.0, t, 0.07);
    this.engLP.frequency.setTargetAtTime(300 + f * 860 + (boosting ? 480 : 0), t, 0.09);
    this.engGain.gain.setTargetAtTime(active ? 0.055 + f * 0.075 + (boosting ? 0.035 : 0) : 0, t, 0.09);
    this.boostGain.gain.setTargetAtTime(active && boosting ? 0.09 : 0, t, 0.1);
    this.boostFilter.frequency.setTargetAtTime(700 + f * 1400, t, 0.1);
  }

  tone(freq, dur, { type = 'sine', gain = 0.2, when = 0, slide = 0 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(Math.max(20, freq), t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfx);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noise(dur, { freq = 1000, q = 1, gain = 0.25, when = 0, type = 'bandpass', slide = 0 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (slide) f.frequency.exponentialRampToValueAtTime(slide, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx);
    s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.05);
  }

  click() { this.tone(720, 0.06, { type: 'square', gain: 0.07 }); }

  // Engine catch when the drive begins.
  goBeep() {
    this.tone(180, 0.5, { type: 'sawtooth', gain: 0.12, slide: 420 });
    this.tone(660, 0.45, { type: 'square', gain: 0.12, when: 0.04 });
    this.tone(990, 0.55, { type: 'triangle', gain: 0.11, when: 0.08 });
    this.noise(0.5, { freq: 480, slide: 2600, gain: 0.1 });
  }
  pad() {
    this.noise(0.38, { freq: 650, slide: 2800, gain: 0.2, q: 0.8 });
    [659, 880, 1319].forEach((f, i) => this.tone(f, 0.14, { type: 'triangle', gain: 0.13, when: i * 0.055 }));
  }
  nitro() {
    this.noise(0.55, { freq: 380, slide: 2300, gain: 0.26, q: 0.7 });
    this.tone(150, 0.5, { type: 'sawtooth', gain: 0.12, slide: 430 });
  }
  driftBoost() {
    this.tone(520, 0.24, { type: 'triangle', gain: 0.17, slide: 1150 });
    this.noise(0.22, { freq: 1600, gain: 0.12 });
  }
  // Bump against a tree, rock, bank or the edge of the map.
  bump(impact = 8, soft = false) {
    const k = Math.min(1, Math.max(0.25, impact / 22));
    this.noise(soft ? 0.24 : 0.2, { type: 'lowpass', freq: soft ? 360 : 520, gain: 0.26 * k });
    this.tone(soft ? 70 : 96, 0.2, { type: 'sine', gain: 0.2 * k, slide: 42 });
  }
  // A newly discovered place: three rising marimba-ish notes.
  discover() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', gain: 0.14, when: i * 0.085 }));
    this.tone(1568, 0.45, { type: 'sine', gain: 0.06, when: 0.3 });
  }
  recover() {
    this.tone(520, 0.14, { type: 'triangle', gain: 0.12 });
    this.tone(780, 0.2, { type: 'triangle', gain: 0.12, when: 0.1 });
  }
}
