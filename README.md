# Jungle Rush: Canopy Circuit — browser edition

A complete 3D kart racer that runs in the browser with no install and no build step. It is a faithful web port of the Roblox place *Jungle Rush: Canopy Circuit*: the same 966.7-stud closed spline, the same 8-kart grid, the same boost pads, mud bogs, golden idols, countdown, results flow and tuning — rendered with [three.js](https://threejs.org/) through a golden-hour realism pipeline (procedural PBR textures, image-based reflections, height mist, selective HDR bloom and ACES tone mapping) and played with a keyboard, the touch **joy-con + G/B pedals** or a gamepad.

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
| Gas pedal | `G` (or `W` / `↑`) | `RT` (or `A`) | **G** pedal |
| Brake pedal / reverse | `B` (or `S` / `↓`) | `LT` (or `B`) | **B** pedal |
| Steer | `A` `D` / `←` `→` | Left stick (analogue) | **Joy-con** (drag the stick) |
| Emergency brake (hold, release for a slingshot) | `Space` or `E` | `X` or `LB` | **E-BRAKE** button |
| Nitro bottle (needs 35 % meter) | `Shift` or `N` | `RB` | **Nitro bottle** button |
| Cycle camera (CHASE / WIDE / CLOSE) | `C` | `Y` | **CAM** button |
| Pause / resume | `P` or `Esc` | `Start` | — |
| Start race / confirm / resume | `Enter` or `Space` | `A` or `Select` | on-screen buttons |
| Restart from pause | `R` | — | — |
| Mute | `M` | — | **SOUND** button |

On touch devices the on-screen controls appear automatically: an analogue **joy-con** on the left for steering, and on the right a **nitro bottle** button, an **emergency-brake** button and the **B / G pedals** (the letter keys double as their keyboard shortcuts). The joy-con has a radial dead zone and springs back to centre on release; the HUD reflows so the speed card and buttons stay clear of your thumbs in landscape and portrait.

### Driving tips

- Hold the **emergency brake** while steering at speed (above 22 studs/s). The rear wheels lock, steering bites 1.6× harder and the speed card shows *HOLDING · n%*. After 0.35 s it switches to *LAUNCH READY!* — release while still moving to fire a 1.0 s slingshot boost (`E-BRAKE LAUNCH!`) and bank a little nitro.
- **Nitro** costs 35 % of the meter and gives a 1.7 s boost. Pop the bottle with `Shift`/`N` or the bottle button once the meter is at least 35 % full. Fill it with e-brake slides and golden idols (+12 % each).
- Boost pads give a free 1.55 s boost; mud bogs slow you down, so steer around them.
- The Canopy Bridge is narrow and fast — an e-brake slingshot out of the bend before it is worth more than a perfect line.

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
| Pad boost / nitro cost | 1.55 s / 35 % |
| E-brake: min speed / launch min speed | 22 / 30 studs/s |
| E-brake: charge threshold / launch boost | 0.35 s / 1.0 s |
| E-brake: extra decel / steer bite / meter rate | 26 studs/s² / ×1.6 / +8 %/s |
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
  config.js           Tuning constants, lighting rig (LIGHTING) + colour palette
  trackData.js        Exported spline samples and feature positions (generated)
  track.js            Track frame lookup: pose(s), wrapS, nearestTrack
  game.js             Race rules: physics, AI drivers, pads, mud, idols, laps, results
  world.js            Assembles sky, terrain, river, road, gate, bridge, landmarks, vegetation
  terrain.js road.js props.js landmarks.js vegetation.js   World builders (merged geometry)
  textures.js         Procedural canvas textures (checker, grass, wood, mud, glow, flame…)
  materials.js        Tileable FBM → PBR detail/normal/roughness/AO DataTextures + PMREM sky IBL
  atmosphere.js       Height-based mist patch layered over FogExp2 on every lit material
  post.js             HDR render target → selective luminance bloom → composite (ACES, sRGB, speed blur, vignette)
  geo.js              Geometry merging, colour helpers and smooth rounded-box hero-kart geometry
  karts.js            Clear-coat hero karts, smooth wheels, HDR lights, boost flames, rival name tags
  effects.js          Pooled particle systems (sparks, dirt)
  audio.js            Synthesised WebAudio engine, SFX and music bed — no audio files
  camera.js           Title orbit, countdown hero shot, CHASE / WIDE / CLOSE chase modes
  input.js            Keyboard, joy-con + G/B pedal / e-brake / nitro pointer capture, gamepad polling
  hud.js              Roster, minimap, live board, gauges, countdown, toasts, results
  main.js             Boot, state machine, event wiring, render loop
  style.css           HUD, overlays, touch layout and responsive rules
assets/
  nitro-bottle.svg    Nitro bottle artwork shared by the HUD and the touch button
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

The 3D realism pass is implemented incrementally in four layers, all inside three.js core (no addons, no external textures, still zero-build):

1. **Materials** — `src/materials.js` synthesises tileable FBM textures in-page (256 px `DataTexture` sets: albedo detail, tangent-space normal, roughness + cavity AO). Stone pavers carry wet, low-roughness rain puddles; the bridge deck gets stretched timber grain; terrain and props get ground/detail maps. Hero karts use smooth beveled boxes with analytic normals split into clear-coat car paint (`MeshPhysicalMaterial`, clearcoat 1.0), metallic gold, matte trim and HDR emissive lights. A PMREM-baked procedural golden-hour sky supplies image-based reflections (`scene.environment`).
2. **Lighting** — `src/terrain.js` builds a low golden-hour sun (~17° elevation, warm `0xffb26a`, intensity 3.3) with a 2048 px soft PCF shadow map (1024 px on low tier), a cool hemisphere + fill light, a procedural sky dome with sun disc, cloud FBM and dusk gradient, plus drifting cloud sprites.
3. **Reflections & atmosphere** — `FogExp2` warm distance haze, a height-mist shader patch (`src/atmosphere.js`) on every lit material, and a custom water shader with analytic wave normals, fresnel, sun glitter and — on the high tier — a half-resolution planar reflection pass of the mirrored camera.
4. **Post-processing** — `src/post.js` renders into a half-float HDR target (4× MSAA on high tier), extracts luminance above 1.12, blurs it in a separable Gaussian ping-pong chain, and composites with selective bloom, radial speed blur + edge chromatic fringe scaled by speed/boost, ACES filmic tone mapping, warm/cool split-tone, vignette and sRGB output.

**Quality tiers.** `detectQuality()` picks `low` on coarse-pointer / small / low-memory devices (no MSAA, single bloom iteration, 1024 px shadows, no planar water reflection, DPR capped at 1.5) and `high` on desktops (4× MSAA, two bloom iterations, planar water reflection, DPR capped at 2). Force a tier with `?quality=high`, `?quality=low` or `?quality=off` (turns the post stack off and falls back to direct rendering). If half-float colour buffers are unavailable, post-processing disables itself automatically.

- The world merges into a handful of vertex-coloured meshes (`static`, `gold`, `neon`, `mud`), so a typical frame is ~180–220 draw calls and ~455 k triangles including 8 karts.
- The directional shadow map is refreshed on alternate frames (and on resize), which keeps the software-rendered test environment usable and real GPUs comfortably at refresh rate.
- The simulation runs on a fixed 1/60 s sub-step, so handling is identical at 30, 60 or 144 Hz.

## Testing

```bash
node tools/sim_test.mjs
```

runs the headless rule suite: spline sanity, countdown timing, boost pads, emergency-brake charge and slingshot release, nitro spend, mud slow-down, idol pickup and 9 s respawn, lap counting, finish placement, DNF at 180 s, and a balance check (throttle-only finishes P8; a pad/idol-aware driver finishes P1–P3; an e-brake- and nitro-using driver wins in ~26 s). 38 checks pass.

The browser build was verified end-to-end in headless Chromium with Playwright at desktop (960×600, 1280×720, high and low tiers) and phone sizes (844×390, 390×844, 360×740, 375×667, 320×568): title → countdown → racing → finish → results → auto-restart, keyboard (`G`/`B`/`A`/`D`/`Space`/`N` plus fallbacks), touch joy-con drag + G/B pedals + nitro bottle + e-brake multi-touch, gamepad input, pause/resume, camera cycling, mute, DNF flow, and HUD/touch layout collisions. Current totals: 28/28 desktop flow, 20/20 mobile/touch, 17/17 gamepad & keyboard.

## Credits

- Game design, Roblox original, track layout, tuning and web port: built for this project.
- 3D engine: [three.js](https://github.com/mrdoob/three.js) r170, MIT licence (see `vendor/three.LICENSE.txt`).
- All art, textures, audio and music are generated procedurally in the browser; there are no third-party assets, fonts or media files.

This is a fan-friendly standalone port of the Roblox place in this repository's sibling folder `games/jungle-rush-roblox/`; it is not affiliated with or endorsed by Roblox Corporation.
