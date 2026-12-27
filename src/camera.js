// Camera rig for free roam: a slow aerial orbit behind the title panel and three chase cameras
// that follow the single 4x4 from its free-roam position and heading (no track spline involved).
import * as THREE from 'three';
import { clamp } from './geo.js';
import { surfaceHeight } from './surface.js';

export const CAMERA_MODES = [
  { label: 'CHASE', back: 15.5, up: 6.2, ahead: 8.5, lookUp: 2.4, fov: 68 },
  { label: 'WIDE', back: 23.5, up: 10.8, ahead: 11.5, lookUp: 2.0, fov: 64 },
  { label: 'CLOSE', back: 11.0, up: 4.5, ahead: 8.0, lookUp: 2.6, fov: 72 },
];

const _fwd = new THREE.Vector3(), _right = new THREE.Vector3();

function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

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
    this.yaw = 0;
    this.primed = false;
    this.snapNext = true;
    this._lastX = 0;
    this._lastZ = 0;
  }

  get label() { return CAMERA_MODES[this.mode].label; }
  cycle() { this.mode = (this.mode + 1) % CAMERA_MODES.length; return this.label; }

  // Called when a drive begins: forget the title orbit and cut straight to the chase view.
  onStart() { this.boost = 0; this.snapNext = true; }

  // Called after the car is recovered or reset: cut instead of sweeping across the map.
  snap() { this.snapNext = true; }

  _apply() {
    const c = this.camera;
    c.position.copy(this.pos);
    c.up.set(0, 1, 0);
    c.lookAt(this.look);
    if (Math.abs(c.fov - this.fov) > 0.005) { c.fov = this.fov; c.updateProjectionMatrix(); }
  }

  update(dt, time, drive) {
    const car = drive.car;
    let kPos = 8, kLook = 11, kFov = 4.5;
    // Narrow / portrait screens see a slim horizontal slice of the world, so pull the camera
    // back and widen the lens to keep the 4x4 and the road ahead readable. The pull-back is
    // capped at 2x so the chase camera stays in front of the start gate on phones.
    const aspect = this.camera.aspect || 1.6;
    const narrow = clamp(1.15 / aspect, 1, 2.0);
    let cut = !this.primed;

    if (drive.state === 'idle') {
      // ---------- title: slow aerial orbit of the whole jungle map
      const a = time * 0.05 + 0.55;
      const R = 232 + Math.sin(time * 0.07) * 14;
      const H = (118 + Math.sin(time * 0.09 + 1.2) * 12) * (1 + 0.12 * (narrow - 1));
      const cx = -10, cz = 0;
      this.tPos.set(cx + Math.cos(a) * R, H, cz + Math.sin(a) * R);
      // Look to the left of the map centre so the landscape sits right of the title panel.
      _fwd.set(cx - this.tPos.x, 0, cz - this.tPos.z).normalize();
      _right.set(-_fwd.z, 0, _fwd.x);
      const frac = aspect > 1.15 ? 0.42 : 0.12;
      const shift = Math.tan(THREE.MathUtils.degToRad(25)) * Math.min(aspect, 2.0) * frac * R;
      this.tLook.set(cx, 8, cz).addScaledVector(_right, -shift);
      this.tFov = 50 + 8 * (narrow - 1);
      if (cut) {
        this.pos.copy(this.tPos); this.look.copy(this.tLook); this.fov = this.tFov; this.primed = true; cut = false;
      }
      kPos = kLook = kFov = 6;
      this.boost = 0;
      this.yaw = car.yaw;
    } else {
      // ---------- chase / wide / close from the 4x4's free heading
      const m = CAMERA_MODES[this.mode];
      const jumped = this.snapNext || !this.primed || Math.hypot(car.x - this._lastX, car.z - this._lastZ) > 10;
      this.snapNext = false;

      // Follow the nose, with a gentle bias toward the direction of travel so slides read well.
      const slip = car.speed > 4 ? clamp(-Math.atan2(car.lateral, car.speed), -0.7, 0.7) * 0.42 : 0;
      const targetYaw = car.yaw + slip;
      if (jumped) { this.yaw = targetYaw; cut = true; }
      else this.yaw += angleDelta(targetYaw, this.yaw) * (1 - Math.exp(-4.6 * dt));

      const back = m.back * (1 + 0.42 * (narrow - 1));
      const high = m.up * (1 + 0.26 * (narrow - 1));
      const ahead = m.ahead * (1 + 0.2 * (narrow - 1));
      const lookUp = m.lookUp * (1 + 0.3 * (narrow - 1));

      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const boosting = drive.state === 'driving' && car.boostTimer > 0.05;
      this.boost += ((boosting ? 1 : 0) - this.boost) * (1 - Math.exp(-6 * dt));
      const pull = 1 + 0.11 * this.boost + 0.05 * clamp((car.speedAbs - 30) / 26, 0, 1);
      const camBack = back * pull;

      const tx = car.x - fx * camBack, tz = car.z - fz * camBack;
      // Keep the lens above the terrain on hills, banks and off-road excursions.
      const ground = surfaceHeight(tx, tz) + 1.7;
      this.tPos.set(tx, Math.max(car.y + high, ground), tz);
      this.tLook.set(car.x + fx * ahead, car.y + lookUp, car.z + fz * ahead);

      const speedTerm = clamp((car.speedAbs - 26) / 28, 0, 1) * 6;
      this.tFov = Math.min(102, m.fov + 11 * (narrow - 1) + speedTerm + this.boost * 4.5);
      kPos = 7.5; kLook = 10.5; kFov = 4.2;
    }

    this._lastX = car.x; this._lastZ = car.z;
    const aP = cut ? 1 : 1 - Math.exp(-kPos * dt);
    const aL = cut ? 1 : 1 - Math.exp(-kLook * dt);
    const aF = cut ? 1 : 1 - Math.exp(-kFov * dt);
    this.pos.lerp(this.tPos, aP);
    this.look.lerp(this.tLook, aL);
    this.fov += (this.tFov - this.fov) * aF;
    this.primed = true;

    this._apply();
  }
}
