// Jungle Rush: Open Road — free-roam driving tuning. One realistic 4x4, no laps, no rivals.
export const CFG = {
  // Longitudinal handling. One world unit is treated as one metre for the HUD (3.6 km/h per unit/s).
  maxSpeed: 46,              // ~166 km/h on tarmac
  reverseSpeed: 16,
  accel: 25,
  brake: 60,
  coastDecel: 5.0,
  offRoadSpeed: 0.78,
  offRoadAccel: 0.84,
  offRoadLatAccel: 0.74,
  latAccel: 18.5,            // sideways grip limit in normal driving, units/s²
  wheelbase: 3.25,
  maxSteer: 0.62,            // steering lock at low speed, radians
  highSpeedSteer: 0.16,
  steerRate: 5.2,
  steerReturn: 7.5,
  gripRoad: 9.0,             // how quickly sideways slide is scrubbed off
  gripOffRoad: 6.4,
  speedDisplay: 3.6,         // km/h per unit/s

  // Nitro and turbo strips.
  boostMultiplier: 1.3,
  boostDuration: 1.7,
  padBoostDuration: 1.6,
  boostCost: 35,
  nitroRegen: 2.2,           // slow passive refill so the bottle is always worth using
  padMeterBonus: 18,

  // Emergency brake: lock the rear wheels, slide, then release for a slingshot.
  ebrakeBoostDuration: 1.0,
  ebrakeThreshold: 0.3,
  ebrakeMaxCharge: 2.0,
  ebrakeMinSpeed: 8,
  ebrakeLaunchMinSpeed: 12,
  ebrakeDecel: 13,
  ebrakeGrip: 1.25,
  ebrakeYaw: 1.45,
  ebrakeMeterRate: 12,
  ebrakeMaxSpeedScale: 0.96,

  // Collision and roaming bounds (inside WORLD, with a soft outer buffer).
  carRadius: 1.75,
  // Just past the start gate: far enough that the pulled-back portrait chase camera starts in
  // front of the gate arch, but still well short of the first turbo strip at s = 96.
  spawnS: 26,
  bounds: { x0: -282, x1: 262, z0: -272, z1: 252 },
};

// Golden-hour lighting rig shared by the sky, environment map, water and height fog.
export const LIGHTING = {
  sunDir: [0.62, 0.30, 0.42], // low sun ahead-right of the start straight (~17 degrees elevation)
  sunColor: 0xffb26a,
  sunIntensity: 3.3,
  hemiSky: 0x9ec6ff,
  hemiGround: 0x3b4a24,
  hemiIntensity: 0.85,
  fillColor: 0x86b4ff,
  fillIntensity: 0.38,
  fogColor: 0xedb887,
  fogDensity: 0.00155,
  mistColor: 0xffd6a8,
  exposure: 1.0,
};

// Palette shared with the app, poster and Roblox place.
export const PAL = {
  ink: '#06150F',
  ink2: '#0B251C',
  ink3: '#123528',
  line: '#235242',
  cream: '#F7F1DF',
  muted: '#9DB8AA',
  lime: '#C6F04A',
  cyan: '#4CE4E0',
  gold: '#FFD23F',
  goldDeep: '#E8A521',
  coral: '#F06A55',
  orange: '#F28B30',
  water: '#2AA9C2',
  waterLight: '#7FE4EE',
  stone: '#C39A62',
  stoneLight: '#D7B47C',
  wood: '#8F5E3A',
  woodLight: '#A87249',
  woodDark: '#694327',
  cream2: '#F7F1DF',
  red: '#E54B42',
  leafDark: '#1B5A36',
  leafMid: '#2B7A43',
  leafLight: '#45A153',
  grass: '#2F6B3D',
  sand: '#D8B77A',
  mud: '#4A2E1B',
  mudLight: '#5E3D25',
  rock: '#7A8172',
};
