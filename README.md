# Jungle Rush: Open Road — browser edition

A free-roam 3D jungle driving game that runs in the browser with no install and no build step. One realistic expedition 4x4, one open golden-hour jungle, and nowhere you have to be: no rivals, no laps, no countdown, no timer, no mud bogs and no idols to collect. The original 966.7 m scenic circuit is still there as the **Old Jungle Road**, now surrounded by a much larger roaming map (560 × 540 units of forest, clearings, temple grounds, riverbank and lagoon shore) that you can drive across freely. Rendered with [three.js](https://threejs.org/) through the same golden-hour realism pipeline (procedural PBR textures, image-based reflections, height mist, selective HDR bloom and ACES tone mapping) and played with a keyboard, the touch **joy-con + G/B pedals** or a gamepad.

![Title screen](docs/title.jpg)

| Boost across the Canopy Bridge | Off-road in the Deep Jungle |
| --- | --- |
| ![Bridge](docs/bridge-boost.jpg) | ![Deep Jungle](docs/deep-jungle.jpg) |

<p align="center"><img src="docs/mobile-portrait.jpg" width="260" alt="Phone portrait layout with joy-con, nitro bottle, e-brake and G/B pedals" /></p>

## Play

**Play now:** <https://jungle-rush-canopy-circuit-play-free-3d-kart-h6zjd9vrup.openbot.site> — press **START DRIVING**.

The repository root is a zero-build static site. It is ready to import into Vercel as-is (see [Deploying](#deploying)); the play link above is a static mirror hosted on OpenBot Sites.

- **One 4x4, one driver.** You start just past the gate at **Base Camp**. There is no race to win: the HUD only tracks your trip (drive time, distance, top speed, places found) and shows where you are and what is under the tyres.
- **Free driving.** Throttle, brake/reverse, speed-sensitive steering, lateral grip and slides all act on the car's own position and heading — the road is a suggestion, not a rail. Tarmac tops out at **166 km/h**; dirt and grass cap you at 78 % of that.
- **A big open map.** Leave the road anywhere and drive into the trees. Soft bounds keep you inside the valley; trees, rocks, palms, signs, gate pillars, bridge pylons, the temple and the camp are solid (you bump and slide off them, never clip through).
- **Six places to find:** Base Camp, Temple Ruins, Waterfall, Canopy Bridge, Tiki Lagoon and River Run. Entering one marks it found on the HUD and flashes its name. Two of them (Waterfall and Tiki Lagoon) are off the old road, so finding all six means leaving the tarmac.
- **Fun toys:** six turbo strips on the road (+18 % nitro, 1.6 s boost), a nitro bottle (35 % per 1.7 s boost), and the emergency brake — hold it while steering to slide and charge, release for a slingshot.
- **Water and rails are respected:** the river, lagoon and plunge pool are too deep to ford, and the Canopy Bridge rails keep you on the deck while you are on it. Both nudge you back with a bump.
- **Stuck?** `R` (or **BACK TO ROAD**) puts the 4x4 on the nearest road centreline facing along it and keeps your trip stats and nitro. **RESTART DRIVE** on the pause card starts a fresh trip from the gate.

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
| Start driving / confirm / resume | `Enter` or `Space` | `A` or `Select` | on-screen buttons |
| Back to nearest road | `R` | — | **BACK TO ROAD** button |
| Restart drive from pause | `R` (while paused) | — | **RESTART DRIVE** button |
| Mute | `M` | — | **SOUND** button |

On touch devices the on-screen controls appear automatically: an analogue **joy-con** on the left for steering, and on the right a **nitro bottle** button, an **emergency-brake** button and the **B / G pedals** (the letter keys double as their keyboard shortcuts). The joy-con has a radial dead zone and springs back to centre on release; the HUD reflows so the top cards, speed/nitro card and buttons stay clear of your thumbs in landscape and portrait. The tab auto-pauses when you switch away mid-drive.

### Driving tips

- **Nitro:** costs 35 % of the meter and gives a 1.7 s ×1.3 boost (about 215 km/h on tarmac). Pop the bottle with `Shift`/`N` or the bottle button once the meter is at least 35 % full and you are rolling (above 14 km/h). It refills slowly by itself (+2.2 %/s), faster when you slide.
- **Emergency brake:** hold `Space` / **E-BRAKE** while steering above 29 km/h. The rear wheels lock, the tail steps out and the speed card shows *HOLDING · n%*. After 0.3 s it changes to *LAUNCH READY!* — release while still moving faster than 43 km/h to fire a 1.0 s slingshot boost. Sliding also banks nitro (+12 %/s). A short tap is just a brake.
- **Turbo strips:** drive over a glowing strip on the road for a free 1.6 s boost and +18 % nitro. The strips sit at s = 96, 252, 396, 598 (bridge), 742 and 898.
- **Off-road:** dirt and grass lower your top speed to 129 km/h and cut acceleration and grip, but nothing stops you exploring — drive around the temple, along the riverbank or through the canopy behind the camp. Trees are solid, so weave.
- **The Canopy Bridge** is the fastest stretch; the WIDE camera shows the deck and rails well. On the bridge the rails hold you in; in the water off the deck, the bank pushes you back.

## Rules and tuning

All gameplay constants live in [`src/config.js`](src/config.js).

| Constant | Value |
| --- | --- |
| Tarmac top speed / reverse speed | 46 units/s (166 km/h) / 16 units/s (58 km/h) |
| Acceleration / brake / coast | 25 / 60 / 5 units/s² (acceleration tapers as speed rises) |
| Off-road speed / accel / grip factors | ×0.78 / ×0.84 / ×0.74 |
| Lateral grip limit / wheelbase | 18.5 units/s² / 3.25 units |
| Steering lock: low speed → high speed | 0.62 → 0.16 rad (blends between 20 and 141 km/h) |
| Nitro cost / duration / multiplier / regen | 35 % / 1.7 s / ×1.30 / +2.2 %/s |
| Turbo strip boost / meter bonus / cooldown | 1.6 s / +18 % / 1.6 s |
| E-brake: min speed / launch min speed / launch boost | 8 / 12 units/s / 1.0 s |
| E-brake: charge threshold / max charge / meter rate | 0.3 s / 2.0 s / +12 %/s |
| E-brake: extra decel / yaw bite / grip | 13 units/s² / ×1.45 / ×1.25 |
| Car collision radius | 1.75 units |
| Roaming bounds | x −282…262, z −272…252 (`WORLD` mesh x −290…270, z −280…260) |
| Spawn / starting nitro | s = 26 on the start straight, Base Camp / 60 % |
| Places to find / turbo strips | 6 / 6 |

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

The live mirror is produced from the same source as a single-file bundle (`esbuild src/main.js --bundle --format=esm --external=three --minify` into `deploy/src/jungle-rush.js`) plus a copy of `index.html` pointing at that bundle, `style.css`, `assets/nitro-bottle.svg`, `og.jpg` and `vendor/three.module.min.js` — six static files in total, published with OpenBot Sites. The `deploy/` folder is generated and git-ignored; the Vercel target needs none of that and serves the ES modules directly.

## Project layout

```
index.html            DOM shell: HUD, touch pad, title, pause, loading screen
src/
  config.js           Free-roam tuning constants, lighting rig (LIGHTING) + colour palette
  trackData.js        Exported spline samples and feature positions (generated)
  track.js            Track frame lookup for the old road: pose(s), wrapS, nearestTrack
  surface.js          Pure map maths: terrain height, water edge, road/bridge surface, WORLD bounds
  drive.js            Free-roam driving simulation: physics, slides, nitro, e-brake, collisions, places
  car.js              Procedural expedition 4x4: two-tone body, roof rack, spare wheel, lights, PBR materials
  world.js            Assembles sky, terrain, river, road, gate, bridge, landmarks, vegetation + colliders
  terrain.js road.js props.js landmarks.js vegetation.js   World builders (merged geometry, mist, water)
  textures.js         Procedural canvas textures (pavers, grass, wood, glow, flame, banners…)
  materials.js        Tileable FBM → PBR detail/normal/roughness/AO DataTextures + PMREM sky IBL
  atmosphere.js       Height-based mist patch layered over FogExp2 on every lit material
  geo.js              Geometry merging, colour helpers and smooth rounded-box geometry
  post.js             HDR render target → selective luminance bloom → composite (ACES, sRGB, speed blur, vignette)
  effects.js          Pooled particle systems (boost flames, dust, impact puffs)
  audio.js            Synthesised WebAudio 4x4 engine and SFX — no audio files
  camera.js           Title aerial orbit of the map + CHASE / WIDE / CLOSE follow cameras
  input.js            Keyboard, joy-con + G/B pedal / e-brake / nitro pointer capture, gamepad polling
  hud.js              Trip stats, area/surface card, minimap, places list, speed/nitro card, toasts, overlays
  main.js             Boot, flow control, event wiring, particle effects, render loop
  style.css           HUD, overlays, touch layout and responsive rules
assets/
  nitro-bottle.svg    Nitro bottle artwork shared by the HUD and the touch button
docs/                 Screenshots used in this README
vendor/
  three.module.min.js three.js r170 (MIT)
  three.LICENSE.txt
tools/
  export_track.py     Re-exports src/trackData.js from the Roblox track build script
  sim_test.mjs        Headless driving-rule, map and HUD-format checks (Node, no dependencies)
vercel.json           Static deploy config
```

### Rendering notes

The realism pass is implemented incrementally in four layers, all inside three.js core (no addons, no external textures, still zero-build):

1. **Materials** — `src/materials.js` synthesises tileable FBM textures in-page (256 px `DataTexture` sets: albedo detail, tangent-space normal, roughness + cavity AO). Stone pavers carry wet, low-roughness rain puddles; the bridge deck gets stretched timber grain; terrain and props get ground/detail maps; water gets its own wave-normal shader. The 4x4 in `src/car.js` is built from beveled boxes and cylinders with clear-coat copper/cream paint (`MeshPhysicalMaterial`), chrome, glass, matte trim, roof cargo, a spare wheel and HDR emissive lamps. A PMREM-baked procedural golden-hour sky supplies image-based reflections (`scene.environment`).
2. **Lighting** — `src/terrain.js` builds a low golden-hour sun (~17° elevation, warm `0xffb26a`, intensity 3.3) with a soft PCF shadow map (2048 px, 1024 px on the low tier), a cool hemisphere + fill light, and a procedural sky dome with sun disc, cloud FBM and dusk gradient. The directional shadow camera covers the widened roaming map.
3. **Reflections & atmosphere** — `FogExp2` warm distance haze, a height-mist shader patch (`src/atmosphere.js`) on every lit world and car material, and a custom water shader with analytic wave normals, fresnel, sun glitter and — on the high tier — a half-resolution planar reflection pass of the mirrored camera.
4. **Post-processing** — `src/post.js` renders into a half-float HDR target (4× MSAA on high tier), extracts luminance above 1.12, blurs it in a separable Gaussian ping-pong chain, and composites with selective bloom, radial speed blur + edge chromatic fringe scaled by speed/boost, ACES filmic tone mapping, warm/cool split-tone, vignette and sRGB output.

**Quality tiers.** `detectQuality()` picks `low` on coarse-pointer / small / low-memory devices (no MSAA, single bloom iteration, 1024 px shadows, no planar water reflection, DPR capped at 1.5) and `high` on desktops (4× MSAA, two bloom iterations, planar water reflection, DPR capped at 2). Force a tier with `?quality=high`, `?quality=low` or `?quality=off` (turns the post stack off and falls back to direct rendering). If half-float colour buffers are unavailable, post-processing disables itself automatically.

- The world merges into a handful of vertex-coloured meshes, so a scene pass on the low tier measured **67 draw calls and ~462 k triangles** (including the shadow pass) at the start line; the roaming map adds 760 trees, 500 bushes, 150 rocks and 28 palms (958 collision shapes in total) around the scenic road.
- The directional shadow map is refreshed on alternate frames (and on resize), which keeps the software-rendered test environment usable and real GPUs comfortably at refresh rate.
- The driving simulation runs on fixed 1/60 s sub-steps and the main loop clamps long frame gaps to 0.1 s, so handling is identical at 30, 60 or 144 Hz.

## Testing

```bash
node tools/sim_test.mjs
```

(Use any Node 18+ binary; on this machine Node is at `/var/lib/openbot/OpenBot/Shared/forma/node/bin/node`.) The headless suite needs no dependencies or DOM. It runs **77 checks**: spline/map sanity, idle and start behaviour, throttle to the 166 km/h tarmac cap, braking and reverse, speed-sensitive steering, off-road cap and dust, nitro bottle spend/timer/limit/hold/regen/refusal, e-brake slide charge and slingshot release, turbo strips, river-bank and bridge-rail limits, soft map bounds, tree and building collisions, recover/reset, area names, HUD time/distance formatting, and a 90 s autopilot cruise around the Old Jungle Road (zero bumps, zero off-road frames, 16 turbo-strip hits, places discovered, boost speed within the 215.6 km/h cap).

The browser build was verified end-to-end in headless Chromium (Playwright, software WebGL) at desktop 1280×720 and phone sizes 390×844, 844×390 and 820×1180: no console errors or failed requests; title → START DRIVING → driving; keyboard `G`/`B`/`A`/`D`/`Shift`/`Space`/`C`/`M`/`P`/`Esc`/`R`/`Enter`; multi-touch gas + joy-con drag + nitro bottle + e-brake at the same time through real touch events; HUD card/button layout at all three phone/tablet sizes; off-road → `R` recovery and Esc → `R` restart.

## Credits

- Game design, Roblox original, map layout, tuning and web port: built for this project.
- 3D engine: [three.js](https://github.com/mrdoob/three.js) r170, MIT licence (see `vendor/three.LICENSE.txt`).
- All art, textures, audio and music are generated procedurally in the browser; there are no third-party assets, fonts or media files.

This is a fan-friendly standalone edition inspired by the Roblox place in this repository's sibling folder `games/jungle-rush-roblox/`; it is not affiliated with or endorsed by Roblox Corporation.
