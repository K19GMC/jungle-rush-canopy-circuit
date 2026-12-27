// Jungle Rush: Canopy Circuit - browser tuning. Mirrors src/RacingConfig.luau of the Roblox place.
export const CFG = {
  laps: 3,
  maxRacers: 8,
  driveHalf: 9.0,

  // Studs per second, same units as the track spline.
  playerMaxSpeed: 90,
  accel: 54,
  brake: 78,
  coastDecel: 17,
  laneSpeed: 15.0,
  boostMultiplier: 1.34,
  boostDuration: 1.7,
  padBoostDuration: 1.55,
  boostCost: 35,
  idolBoost: 12,
  // Emergency brake: hold at speed to lock the rear wheels. Steering bites harder, speed is
  // scrubbed, and a slide held for ebrakeThreshold seconds fires a slingshot launch on release.
  ebrakeBoostDuration: 1.0,
  ebrakeThreshold: 0.35,
  ebrakeMaxCharge: 2.0,
  ebrakeMinSpeed: 22,        // below this the e-brake is just a normal stop
  ebrakeLaunchMinSpeed: 30,  // no slingshot if you have nearly stopped
  ebrakeDecel: 26,           // extra studs/s² lost while the rear wheels are locked
  ebrakeSteer: 1.6,          // steering bite multiplier while sliding
  ebrakeMeterRate: 8,        // nitro meter % banked per second of sliding
  ebrakeMaxSpeedScale: 0.96,
  speedDisplay: 1.6, // HUD km/h per stud/s

  countdownDuration: 3.6,
  waitDuration: 1.8,
  resultsDuration: 10,
  raceLimit: 180,
  idolRespawn: 9,

  // Racer seats 1..8: seat 1 is always the human. Hex colours match the Roblox karts.
  colors: ['#36D37C', '#FFB030', '#FF604E', '#4292FF', '#BE68FF', '#22D3D6', '#FF69A4', '#B8E042'],
  rosterNames: ['Ranger', 'Mango', 'Ziggy', 'Tango', 'Biscuit', 'Pip', 'Kiwi', 'Sprout'],
  aiSkills: [89.2, 90.3, 88.8, 91.2, 87.8, 89.8, 88.2, 87.2],
  gridSlot: [5, 7, 3, 1, 2, 4, 6, 8],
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
