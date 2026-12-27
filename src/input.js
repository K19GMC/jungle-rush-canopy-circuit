// Unified player input: keyboard, multi-touch buttons and standard gamepads.
const KEY_ACTION = {
  KeyW: 'throttle', ArrowUp: 'throttle',
  KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'drift',
  ShiftLeft: 'boost', ShiftRight: 'boost',
};
// Keys the page would otherwise scroll or click with.
const SWALLOW = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
]);

export class Input {
  constructor({ touchRoot = null, onPress = () => {}, onGesture = () => {} } = {}) {
    this.down = new Set();
    this.onPress = onPress;
    this.onGesture = onGesture;

    this.touchCount = { left: 0, right: 0, gas: 0, brake: 0, drift: 0, boost: 0 };
    this.pointers = new Map();

    this.pad = { steer: 0, gas: false, brake: false, drift: false, boost: false };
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
          if (this.pointers.has(e.pointerId)) return;
          this.pointers.set(e.pointerId, { action, btn });
          this.touchCount[action] = (this.touchCount[action] || 0) + 1;
          btn.classList.add('active');
        });
        const release = (e) => {
          const p = this.pointers.get(e.pointerId);
          if (!p) return;
          this.pointers.delete(e.pointerId);
          this.touchCount[p.action] = Math.max(0, (this.touchCount[p.action] || 1) - 1);
          if (this.touchCount[p.action] === 0) p.btn.classList.remove('active');
        };
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointercancel', release);
        btn.addEventListener('lostpointercapture', release);
        btn.addEventListener('contextmenu', (e) => e.preventDefault());
      });
    }
  }

  _keydown(e) {
    const code = e.code;
    const isAction = !!KEY_ACTION[code];
    if (isAction && SWALLOW.has(code)) e.preventDefault();
    this.onGesture();
    if (e.repeat) { if (isAction || code === 'Enter' || code === 'Space') return; return; }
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
    document.querySelectorAll('#touch .tbtn.active').forEach((b) => b.classList.remove('active'));
    this.pad.gas = this.pad.brake = this.pad.drift = this.pad.boost = false;
    this.pad.steer = 0;
  }

  pollGamepad() {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) { if (p && p.connected) { gp = p; break; } }
    this.padConnected = !!gp;
    const prev = this.padPrev;
    if (!gp) {
      this.pad.gas = this.pad.brake = this.pad.drift = this.pad.boost = false;
      this.pad.steer = 0;
      this.padPrev = [];
      return;
    }
    const pressed = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
    const ax = Math.abs(gp.axes[0] || 0) > 0.16 ? (gp.axes[0] || 0) : 0;
    this.pad.steer = Math.max(-1, Math.min(1, ax / 0.84));
    this.pad.gas = pressed(7) || pressed(0);
    this.pad.brake = pressed(6) || pressed(1);
    this.pad.drift = pressed(2) || pressed(4);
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

  read() {
    this.pollGamepad();
    const d = this.down;
    const gas = d.has('KeyW') || d.has('ArrowUp') || this._touch('gas') || this.pad.gas;
    const brake = d.has('KeyS') || d.has('ArrowDown') || this._touch('brake') || this.pad.brake;
    // Digital keys / touch first, then the analogue stick keeps its proportional range.
    let steer = 0;
    if (d.has('KeyA') || d.has('ArrowLeft') || this._touch('left')) steer -= 1;
    if (d.has('KeyD') || d.has('ArrowRight') || this._touch('right')) steer += 1;
    if (Math.abs(this.pad.steer) > 0.1) steer = Math.max(-1, Math.min(1, steer + this.pad.steer));
    steer = Math.max(-1, Math.min(1, steer));
    const drift = d.has('Space') || this._touch('drift') || this.pad.drift;
    const boost = d.has('ShiftLeft') || d.has('ShiftRight') || this._touch('boost') || this.pad.boost;
    return { throttle: (gas ? 1 : 0) - (brake ? 1 : 0), steer, drift, boost };
  }
}
