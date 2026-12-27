# Jungle Rush: Canopy Circuit — browser edition

A complete 3D kart racer that runs in the browser with no install and no build step. It is a faithful web port of the Roblox place *Jungle Rush: Canopy Circuit*: the same 966.7-stud closed spline, the same 8-kart grid, the same boost pads, mud bogs, golden idols, countdown, results flow and tuning — rendered with [three.js](https://threejs.org/) and played with a keyboard, touch screen or gamepad.

![Title screen](docs/title.jpg)

| Boost on the Canopy Bridge | Race results |
| --- | --- |
| ![Bridge](docs/bridge-boost.jpg) | ![Results](docs/results.jpg) |

<p align="center"><img src="docs/mobile-portrait.jpg" width="260" alt="Phone portrait layout" /></p>

## Play

**Play now:** <https://jungle-rush-canopy-circuit-play-free-3d-kart-h6zjd9vrup.openbot.site> — press **START RACE**.

The repository root is a zero-build static site. It is ready to import into Vercel as-is (see [Deploying](#deploying)); the play link above is a static mirror hosted on OpenBot Sites.

- **3 laps** around a 966.71-stud circuit: start straight → boost zone → tiki turn → mud bog → temple twist → Canopy Bridge (s = 584–696) over the waterfall river → river rapids → lagoon bend → final sprint.
- **8 karts**: you start in **P5** against 7 AI rivals with individual pace, line choice and nitro use.
- **6 boost pads**, **6 mud bogs** and **32 golden idols** that respawn 9 seconds after pickup.
- A race ends when you cross the line, or at the **180 s** limit (DNF). Results stay up for **10 s**, then the next race starts automatically. You can also hit **RACE AGAIN** at any time.

### Controls

| Action | Keyboard | Gamepad (standard mapping) | Touch |
| --- | --- | --- | --- |
| Accelerate | `W` / `↑` | `RT` or `A` | **GAS** |
| Brake / reverse | `S` / `↓` | `LT` or `B` | **BRAKE** |
| Steer | `A` `D` / `←` `→` | Left stick (analogue) | **◀ ▶** |
| Drift (hold, release for a boost) | `Space` | `X` or `LB` | **DRIFT** |
| Nitro (needs 35 % meter) | `Shift` | `RB` | **NITRO** |
| Cycle camera (CHASE / WIDE / CLOSE) | `C` | `Y` | **CAM** button |
| Pause / resume | `P` or `Esc` | `Start` | — |
| Start race / confirm / resume | `Enter` or `Space` | `A` or `Select` | on-screen buttons |
| Restart from pause | `R` | — | — |
| Mute | `M` | — | **SOUND** button |

On touch devices the on-screen pad appears automatically; the HUD reflows so the speed card and buttons stay clear of your thumbs in landscape and portrait.

### Driving tips

- Hold **drift** while steering at speed. After 0.35 s the pill changes to *RELEASE FOR BOOST!* — let go for a 1 s speed boost and a small nitro top-up.
- **Nitro** costs 35 % of the meter and gives a 1.7 s boost. Fill the meter with drifts and golden idols (+12 % each).
- Boost pads give a free 1.55 s boost; mud bogs slow you down, so steer around them.
- The Canopy Bridge is narrow and fast — a drift boost through the middle section is worth more than a perfect line.

## Rules and tuning

All gameplay constants live in [`src/config.js`](src/config.js) and mirror the Roblox `RacingConfig` module:

| Constant | Value |
| --- | --- |
| Track length / road half-width / drivable half-width | 966.71 studs / 12 / 9 |
| Laps / racers | 3 / 8 (human starts P5) |
| Top speed (human) | 90 studs/s (`× 1.6` shown as km/h) |
| AI top speed range | 87.2 – 91.2 studs/s |
| Accel / brake / coast | 54 / 78 / 17 studs/s² |
| Boost multiplier / duration | ×1.34 / 1.7 s |
| Pad boost / drift boost | 1.55 s / 1.0 s |
| Drift charge threshold / boost cost | 0.35 s / 35 % |
| Idol bonus / respawn | +12 % nitro / 9 s |
| Countdown / results / race limit | 3.6 s / 10 s / 180 s |

## Running locally

The game is plain static files using native ES modules, so any static file server works — there is nothing to install or compile.

```bash
# from the repository root
python3 -m http.server 8080
# open http://localhost:8080/
```

Opening `index.html` directly via `file://` will not work because browsers block ES module imports from the filesystem. No internet connection is needed once the files are served: three.js is vendored, the HUD uses system fonts and every texture, model and sound is generated in code.

### Deploying

The repository is a static site at its root and is ready for Vercel as-is ([`vercel.json`](vercel.json) adds caching headers and clean URLs):

```bash
vercel deploy --prod
```

or import the GitHub repository into Vercel with the **Other** framework preset, no build command and the root directory left at `.`.

The live mirror was produced from the same source with `esbuild src/main.js --bundle --format=esm --external=three --minify` and a copy of `index.html` pointing at the bundle (six static files in total); the Vercel target needs none of that and serves the ES modules directly.

## Project layout

```
index.html            DOM shell: HUD, touch pad, title, results, pause, loading screen
src/
  config.js           Tuning constants + colour palette (mirrors RacingConfig.luau)
  trackData.js        Exported spline samples and feature positions (generated)
  track.js            Track frame lookup: pose(s), wrapS, nearestTrack
  game.js             Race rules: physics, AI drivers, pads, mud, idols, laps, results
  world.js            Assembles sky, terrain, river, road, gate, bridge, landmarks, vegetation
  terrain.js road.js props.js landmarks.js vegetation.js   World builders (merged geometry)
  textures.js         Procedural canvas textures (checker, grass, wood, mud, glow, flame…)
  geo.js              Geometry merging and colour helpers
  karts.js            Kart models, wheels, boost flames, rival name tags
  effects.js          Pooled particle systems (sparks, dirt)
  audio.js            Synthesised WebAudio engine, SFX and music bed — no audio files
  camera.js           Title orbit, countdown hero shot, CHASE / WIDE / CLOSE chase modes
  input.js            Keyboard, multi-touch pointer capture, standard gamepad polling
  hud.js              Roster, minimap, live board, gauges, countdown, toasts, results
  main.js             Boot, state machine, event wiring, render loop
  style.css           HUD, overlays, touch layout and responsive rules
vendor/
  three.module.min.js three.js r170 (MIT)
  three.LICENSE.txt
tools/
  export_track.py     Re-exports src/trackData.js from the Roblox track build script
  sim_test.mjs        Headless rule, balance and track checks (Node, no dependencies)
docs/                 Screenshots used in this README
vercel.json           Static deploy config
```

### Rendering notes

- The whole world is merged into a handful of vertex-coloured meshes (`static`, `gold`, `neon`, `mud`), so a typical frame is ~200 draw calls and ~390 k triangles including 8 karts.
- Karts are built from merged vertex-colour geometry too; only wheels and boost flames are separate objects.
- The directional shadow map is refreshed on alternate frames (and on resize), which keeps the software-rendered test environment usable and real GPUs comfortably at refresh rate.
- The simulation runs on a fixed 1/60 s sub-step, so handling is identical at 30, 60 or 144 Hz.

## Testing

```bash
node tools/sim_test.mjs
```

runs the headless rule suite: spline sanity, countdown timing, boost pads, drift charge and release, nitro spend, mud slow-down, idol pickup and 9 s respawn, lap counting, finish placement, DNF at 180 s, and a balance check (throttle-only finishes P8; a pad/idol-aware driver finishes P1–P3; a drifting, nitro-tapping driver wins in ~25 s).

The browser build was verified end-to-end in headless Chromium with Playwright at desktop (960×600, 1440×900) and phone sizes (844×390, 390×844, 360×740, 375×667, 320×568): title → countdown → racing → finish → results → auto-restart, keyboard, multi-touch, and gamepad input, pause/resume, camera cycling, mute, DNF flow, and HUD/touch layout collisions.

## Credits

- Game design, Roblox original, track layout, tuning and web port: built for this project.
- 3D engine: [three.js](https://github.com/mrdoob/three.js) r170, MIT licence (see `vendor/three.LICENSE.txt`).
- All art, textures, audio and music are generated procedurally in the browser; there are no third-party assets, fonts or media files.

This is a fan-friendly standalone port of the Roblox place in this repository's sibling folder `games/jungle-rush-roblox/`; it is not affiliated with or endorsed by Roblox Corporation.
