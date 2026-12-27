// Unified player input: keyboard, the touch joy-con + G/B pedals, and standard gamepads.
const KEY_ACTION = {
  KeyG: 'throttle', KeyW: 'throttle', ArrowUp: 'throttle',
  KeyB: 'brake', KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyE: 'ebrake', Space: 'ebrake',
  KeyN: 'boost', ShiftLeft: 'boost', ShiftRight: 'boost',
};
// Keys the page would otherwise scroll or click with.
const SWALLOW = new Set([
  'KeyG', 'KeyW', 'KeyB', 'KeyS', 'KeyA', 'KeyD', 'KeyE', 'KeyN', 'Space',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

const JOY_TRAVEL_RATIO = 0.29; // stick cap travel as a fraction of the joy-con base diameter
const JOY_DEAD = 0.14;   // radial dead zone before steering starts

export class Input {
  constructor({ touchRoot = null, onPress = () => {}, onGesture = () => {} } = {}) {
    this.down = new Set();
    this.onPress = onPress;
    this.onGesture = onGesture;

    // Digital touch buttons held right now (nitro bottle, e-brake, B and G pedals).
    this.touchCount = { gas: 0, brake: 0, ebrake: 0, boost: 0 };
    this.pointers = new Map();
    // Analogue joy-con state: steer is the dead-zoned output, x/y the raw stick offset (-1..1).
    this.joy = { pointerId: null, steer: 0, x: 0, y: 0, travel: 38, el: null, knob: null };

    this.pad = { steer: 0, gas: false, brake: false, ebrake: false, boost: false };
    this.padPrev = [];
    this.padConnected = false;

    window.addEventListener('keydown', (e) => this._keydown(e));
    window.addEventListener('keyup', (e) => this._keyup(e));
    window.addEventListener('blur', () => this._clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this._clear(); });

    if (touchRoot) {
      touchRoot.querySelectorAll('[data-action]').forEach((btn) => {
        const action = btn.dataset.action;
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          try { btn.setPointerCapture(e.pointerId); } catch (err) { /* not fatal */ }
          this.onGesture();
          const existing = this.pointers.get(e.pointerId);
          if (existing) {
            if (existing.btn !== btn) { existing.btn.classList.remove('active'); this._dec(existing.action); }
            else return;
          }
          this.pointers.set(e.pointerId, { action, btn });
          this.touchCount[action] = (this.touchCount[action] || 0) + 1;
          btn.classList.add('active');
        });
        const release = (e) => {
          const p = this.pointers.get(e.pointerId);
          if (!p) return;
          this.pointers.delete(e.pointerId);
          this._dec(p.action);
          if (this.touchCount[p.action] === 0) p.btn.classList.remove('active');
        };
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointercancel', release);
        btn.addEventListener('lostpointercapture', release);
        btn.addEventListener('contextmenu', (e) => e.preventDefault());
      });
      const joy = touchRoot.querySelector('[data-joystick]');
      if (joy) this._bindJoystick(joy);
    }
  }

  _dec(action) {
    this.touchCount[action] = Math.max(0, (this.touchCount[action] || 1) - 1);
  }

  // ---------------------------------------------------------------- joy-con stick
  _bindJoystick(el) {
    this.joy.el = el;
    this.joy.knob = el.querySelector('.joycon-stick');
    const track = (e) => {
      const base = el.querySelector('.joycon-base') || el;
      const r = base.getBoundingClientRect();
      const travel = Math.max(24, r.width * JOY_TRAVEL_RATIO);
      this.joy.travel = travel;
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > travel) { dx *= travel / len; dy *= travel / len; }
      this.joy.x = dx / travel;
      this.joy.y = dy / travel;
      const raw = this.joy.x;
      const a = Math.abs(raw);
      const steer = a < JOY_DEAD ? 0 : Math.sign(raw) * (a - JOY_DEAD) / (1 - JOY_DEAD);
      this.joy.steer = Math.max(-1, Math.min(1, steer));
      this._paintJoystick();
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onGesture();
      if (this.joy.pointerId !== null) return;
      this.joy.pointerId = e.pointerId;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* not fatal */ }
      el.classList.add('active');
      track(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joy.pointerId) return;
      e.preventDefault();
      track(e);
    });
    const end = (e) => {
      if (e.pointerId !== this.joy.pointerId) return;
      this.joy.pointerId = null;
      this.joy.steer = 0; this.joy.x = 0; this.joy.y = 0;
      el.classList.remove('active');
      this._paintJoystick();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _paintJoystick() {
    const k = this.joy.knob;
    if (k) k.style.transform = `translate(${(this.joy.x * this.joy.travel).toFixed(1)}px, ${(this.joy.y * this.joy.travel).toFixed(1)}px)`;
  }

  // ---------------------------------------------------------------- keyboard
  _keydown(e) {
    const code = e.code;
    const isAction = !!KEY_ACTION[code];
    if (isAction && SWALLOW.has(code)) e.preventDefault();
    this.onGesture();
    if (e.repeat) return;
    if (isAction) this.down.add(code);
    if (code === 'KeyC' || code === 'KeyM' || code === 'KeyP' || code === 'Escape' || code === 'KeyR'
      || code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      this.onPress(code);
    }
  }

  _keyup(e) {
    this.down.delete(e.code);
  }

  _touch(action) {
    return (this.touchCount[action] || 0) > 0;
  }

  _clear() {
    this.down.clear();
    this.pointers.clear();
    for (const k of Object.keys(this.touchCount)) this.touchCount[k] = 0;
    this.joy.pointerId = null;
    this.joy.steer = 0; this.joy.x = 0; this.joy.y = 0;
    this._paintJoystick();
    if (this.joy.el) this.joy.el.classList.remove('active');
    document.querySelectorAll('#touch .tbtn.active').forEach((b) => b.classList.remove('active'));
    this.pad.gas = this.pad.brake = this.pad.ebrake = this.pad.boost = false;
    this.pad.steer = 0;
  }

  // ---------------------------------------------------------------- gamepad
  pollGamepad() {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) { if (p && p.connected) { gp = p; break; } }
    this.padConnected = !!gp;
    const prev = this.padPrev;
    if (!gp) {
      this.pad.gas = this.pad.brake = this.pad.ebrake = this.pad.boost = false;
      this.pad.steer = 0;
      this.padPrev = [];
      return;
    }
    const pressed = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
    const ax = Math.abs(gp.axes[0] || 0) > 0.16 ? (gp.axes[0] || 0) : 0;
    this.pad.steer = Math.max(-1, Math.min(1, ax / 0.84));
    this.pad.gas = pressed(7) || pressed(0);
    this.pad.brake = pressed(6) || pressed(1);
    this.pad.ebrake = pressed(2) || pressed(4);
    this.pad.boost = pressed(5);

    const edge = (i) => pressed(i) && !prev[i];
    if (edge(3)) this.onPress('PadCamera');
    if (edge(9)) this.onPress('PadPause');
    if (edge(0)) this.onPress('PadPrimary');
    if (edge(8)) this.onPress('PadPrimary');
    const now = [];
    for (let i = 0; i < gp.buttons.length; i++) now[i] = pressed(i);
    this.padPrev = now;
  }

  // ---------------------------------------------------------------- merged snapshot
  read() {
    this.pollGamepad();
    const d = this.down;
    const gas = d.has('KeyG') || d.has('KeyW') || d.has('ArrowUp') || this._touch('gas') || this.pad.gas;
    const brake = d.has('KeyB') || d.has('KeyS') || d.has('ArrowDown') || this._touch('brake') || this.pad.brake;
    // Digital keys first, then the analogue joy-con / gamepad stick keeps its proportional range.
    let steer = 0;
    if (d.has('KeyA') || d.has('ArrowLeft')) steer -= 1;
    if (d.has('KeyD') || d.has('ArrowRight')) steer += 1;
    if (Math.abs(this.joy.steer) > 0.001) steer += this.joy.steer;
    if (Math.abs(this.pad.steer) > 0.1) steer += this.pad.steer;
    steer = Math.max(-1, Math.min(1, steer));
    const ebrake = d.has('KeyE') || d.has('Space') || this._touch('ebrake') || this.pad.ebrake;
    const boost = d.has('KeyN') || d.has('ShiftLeft') || d.has('ShiftRight') || this._touch('boost') || this.pad.boost;
    return { throttle: (gas ? 1 : 0) - (brake ? 1 : 0), steer, ebrake, boost };
  }
}
