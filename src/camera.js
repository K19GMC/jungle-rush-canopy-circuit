// Camera rig: aerial title orbit, grid hero shot for the countdown and three chase cameras.
import * as THREE from 'three';
import { pose } from './track.js';
import { clamp } from './geo.js';

export const CAMERA_MODES = [
  { label: 'CHASE', back: 19, up: 7.8, ahead: 12, lookUp: 2.2, fov: 74 },
  { label: 'WIDE', back: 27, up: 12.2, ahead: 14, lookUp: 1.9, fov: 70 },
  { label: 'CLOSE', back: 13, up: 5.2, ahead: 12, lookUp: 2.8, fov: 78 },
];

const _P1 = {}, _P2 = {};
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _t = new THREE.Vector3();

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.fov = 58;
    this.tPos = new THREE.Vector3();
    this.tLook = new THREE.Vector3();
    this.tFov = 58;
    this.boost = 0;
    this.primed = false;
  }

  get label() { return CAMERA_MODES[this.mode].label; }
  cycle() { this.mode = (this.mode + 1) % CAMERA_MODES.length; return this.label; }
  onRaceStart() { this.boost = 0; }

  _apply() {
    const c = this.camera;
    c.position.copy(this.pos);
    c.up.set(0, 1, 0);
    c.lookAt(this.look);
    if (Math.abs(c.fov - this.fov) > 0.005) { c.fov = this.fov; c.updateProjectionMatrix(); }
  }

  update(dt, time, race) {
    const h = race.human();
    let kPos = 7, kLook = 8.5, kFov = 4.5;
    // Narrow / portrait screens see a slim horizontal slice of the world, so pull the camera
    // back and widen the lens to keep the kart and the pack readable.
    const aspect = this.camera.aspect || 1.6;
    const narrow = clamp(1.15 / aspect, 1, 2.5);

    if (race.state === 'idle') {
      // ---------- title: slow aerial orbit of the whole circuit
      const a = time * 0.05 + 0.55;
      const R = 232 + Math.sin(time * 0.07) * 14;
      const H = (118 + Math.sin(time * 0.09 + 1.2) * 12) * (1 + 0.12 * (narrow - 1));
      const cx = -10, cz = 0;
      this.tPos.set(cx + Math.cos(a) * R, H, cz + Math.sin(a) * R);
      // Look to the left of the circuit's centre so the track sits right of the title panel.
      _fwd.set(cx - this.tPos.x, 0, cz - this.tPos.z).normalize();
      _right.set(-_fwd.z, 0, _fwd.x);
      const frac = aspect > 1.15 ? 0.42 : 0.12;
      const shift = Math.tan(THREE.MathUtils.degToRad(25)) * Math.min(aspect, 2.0) * frac * R;
      this.tLook.set(cx, 8, cz).addScaledVector(_right, -shift);
      this.tFov = 50 + 8 * (narrow - 1);
      if (!this.primed) {
        this.pos.copy(this.tPos); this.look.copy(this.tLook); this.fov = this.tFov; this.primed = true;
      }
      kPos = kLook = kFov = 6;
    } else if (race.state === 'countdown') {
      // ---------- grid hero shot: sweeping behind the player, framing the start gate
      const d = h.d;
      const side = Math.sin(time * 0.75) * 2.6 + 3.0;
      const back = 15 * (1 + 0.45 * (narrow - 1));
      const high = 5.0 * (1 + 0.22 * (narrow - 1));
      const ahead = 12 * (1 + 0.25 * (narrow - 1));
      pose(d - back, h.lane * 0.5 + side, high, _P1);
      this.tPos.set(_P1.x, _P1.y, _P1.z);
      pose(d + ahead, h.lane * 0.3, 5.4, _P2);
      this.tLook.set(_P2.x, _P2.y, _P2.z);
      this.tFov = Math.min(98, 70 + 11 * (narrow - 1));
      kPos = 2.6; kLook = 2.8; kFov = 3.0;
      this.boost = 0;
    } else {
      // ---------- chase / wide / close
      const m = CAMERA_MODES[this.mode];
      const d = h.d;
      const back = m.back * (1 + 0.42 * (narrow - 1));
      const high = m.up * (1 + 0.26 * (narrow - 1));
      const ahead = m.ahead * (1 + 0.2 * (narrow - 1));
      const lookUp = m.lookUp * (1 + 0.3 * (narrow - 1));
      pose(d - back, h.lane * 0.55, high, _P1);
      this.tPos.set(_P1.x, _P1.y, _P1.z);
      pose(d + ahead, h.lane * 0.35, lookUp, _P2);
      this.tLook.set(_P2.x, _P2.y, _P2.z);

      const live = race.state === 'racing';
      const boosting = live && h.boostTimer > 0.05;
      this.boost += ((boosting ? 1 : 0) - this.boost) * (1 - Math.exp(-6 * dt));
      const speedTerm = live ? clamp((h.speed - 45) / 70, 0, 1) * 7 : 0;
      this.tFov = Math.min(100, m.fov + 11 * (narrow - 1) + speedTerm + this.boost * 4);
      kPos = 7.0; kLook = 9.0; kFov = 4.2;
    }

    const aP = this.primed ? 1 - Math.exp(-kPos * dt) : 1;
    const aL = this.primed ? 1 - Math.exp(-kLook * dt) : 1;
    const aF = this.primed ? 1 - Math.exp(-kFov * dt) : 1;
    this.pos.lerp(this.tPos, aP);
    this.look.lerp(this.tLook, aL);
    this.fov += (this.tFov - this.fov) * aF;
    this.primed = true;

    this._apply();
  }
}
