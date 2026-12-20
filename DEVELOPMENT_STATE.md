# PROJECT TITAN — Open-World 3D Driving Game State & Architecture

## Overview
Project Titan is a modular **1440m × 1440m interconnected 3D open-world driving simulator** built with React 19, Vite, Tailwind CSS v4, Three.js (`^0.187.0`), and `@dimforge/rapier3d-compat` (`^0.21.0`). It preserves the residential courtyard at `(0, 0)` while spanning **16 named regions** (including the Mafi neighborhood of Urmia and Shahar Chay riverfront), **36 drivable vehicles**, **48 `.glb` assets** (~46 MB total under `public/models/`), Pacejka-inspired 4-wheel suspension physics with ABS & Traction Control, dynamic Rapier3D props, tiered-LOD AI traffic and pedestrians, career progression, and full desktop/mobile/gamepad support.

- **Production Domain**: `https://car.t-site.ir` (`CNAME` + `.github/workflows/deploy.yml` intact and preserved).
- **Repository Status in Sandbox**: This workspace snapshot contains no `.git/` directory or remote write credentials; changes cannot be pushed directly from the container shell and must be synced to GitHub using the AI Studio GitHub action.

---

## Completed Architecture & Modules

### Core Engine & Settings (`src/engine/`, `src/types/`)
- **`src/types/game.ts`**: Defines all **36 vehicles** (`VEHICLE_ORDER` / `VEHICLE_SPECS`), **16 regions**, granular **`GraphicsQuality` (`low` / `medium` / `high` / `ultra` / `custom`)**, **`GraphicsSettings`** (11 individually tunable settings: shadow quality, texture/resolution scale, view distance, ambient occlusion, anti-aliasing*, reflection quality, post-processing, vegetation density, traffic density, NPC density, physics quality), `GRAPHICS_PRESET_CONFIGS`, and `PerfTelemetry`.
- **`src/engine/GameEngine.ts`**: Decoupled Three.js engine with software-WebGL fallback (`detectSoftwareWebGL` + `fenceSync` `afterDraw`), optional GPU `EffectComposer`/`UnrealBloomPass`/`OutputPass`, fixed `1/60s` physics accumulator scaled by `physicsQuality` (`balanced`: 3, `high`: 4, `ultra`: 5 max substeps), dynamic `applyGraphicsSettings(...)` (shadow map resizing, pixel ratio, fog/far clip, `environmentIntensity`, density hooks), 7 camera modes, rolling 2Hz FPS/frame-time/draw-call/chunk/heap telemetry (`showFps`, strictly OFF by default), and `scene.environment` disposal cleanup.
- **`src/engine/saveSystem.ts`**: Persistent `localStorage` save state with backward-compatible migration for `graphicsSettings`, `absEnabled` (default `true`), `tcEnabled` (default `true`), and `showFps` (default `false`).
- **`src/engine/inputManager.ts`** & **`src/engine/spatialGrid.ts`**: Unified keyboard/pointer/touch/gamepad input pipeline and `SpatialHashGrid` O(1) broad-phase AABB queries.

### Open World, Chunk Streaming & Memory Safety (`src/world/`)
- **`src/world/terrainMath.ts`**: Analytical multi-biome heightfield, surface normals, 7 surface material types with friction/drag curves, river/floodwater height (`getWaterSurfaceHeight`), stunt ramps, speed bumps, road network, and **16 named regions** including `mafi_urmia`.
- **`src/world/buildOpenWorld.ts`**: `200m × 200m` chunked 1440m × 1440m world with **velocity-predictive lookahead chunk streaming** (`1.6s` heading bias capped at `110m`), runtime **`vegetationDensity` scaling** on instanced broadleaf/pine meshes (preserving city-park/courtyard core trees), active/total chunk telemetry (`getStreamingStats()`), and **deduplicated `Set`-based `dispose()`** covering geometries, materials, and textures.

### Vehicle Physics, AI LOD & Audio (`src/simulation/`, `src/physics/`, `src/audio/`)
- **`src/simulation/worldPhysics.ts`**: Fixed-step 4-wheel terrain-following dynamics with Pacejka-inspired combined-slip friction circle, speed-sensitive steering with trail-brake/handbrake authority, **ABS** (threshold service-braking modulation with aerodynamic downforce factored into `peakTireAccelG`), **Traction Control (TC)** (wheelspin torque trim on wet/corner exits), unrestricted manual handbrake drift oversteer, rollover + recovery (`recoverFlippedVehicle`), collision damage + `repairVehicle`, floodwater wading/hydroplaning, and bidirectional Rapier3D prop impulses.
- **`src/simulation/livingWorldAI.ts`**: Pooled AI traffic (`18` vehicles across 4 loops including Mafi Urmia) and `18` articulated procedural pedestrians with **3-tier distance LOD** (near full kinematics/animations, mid throttled 2-tick terrain/grid/animation refresh, far hidden lightweight waypoint advance), runtime `setDensity(trafficDensity, npcDensity)`, `getStats()`, and **deduplicated leak-free `dispose()`** (no double-disposal of shared pedestrian or vehicleLoader template geometries).
- **`src/physics/rapierWorld.ts`** & **`src/physics/physicsDebug.ts`**: Rapier3D dynamic cones/barrels/crates and optional `F9` physics debug wireframe visualizer (strictly OFF by default).
- **`src/audio/carAudio.ts`**: Procedural Web Audio engine with **36 mutually distinct engine & horn audio recipes**.

### UI & Showroom (`src/components/`, `src/App.tsx`)
- **`src/components/SettingsModal.tsx`**: Granular graphics presets (`سبک`, `متوسط`, `بالا`, `اولترا`, `سفارشی`), expandable 11-control custom graphics panel, LTR sliders inside RTL layout, ABS/TC toggles, manual/auto gearbox toggle, camera selector, optional FPS/memory overlay toggle, optional `F9` physics debug toggle, and achievements tracker. Zero `backdrop-blur` over WebGL.
- **`src/App.tsx`**: Persian RTL HUD, compact optional top-center `fps-hud` (OFF by default, never collides with Settings modal or minimap), active `ABS`/`TC` badges in the car speedometer cluster, Garage Showroom (`GarageModal`), World Map (`WorldMapModal`), Missions (`MissionsModal`), and dedicated multi-touch `CarDrivingController`.

---

## Asset Inventory & License / Integration Audit (`public/models/` — 46 MB, 48 `.glb` files)

### Integrated Hero & Classic Vehicles (`public/models/*.glb`)
| File | Size | Status |
|---|---|---|
| `charger_patrol.glb` | 5.3 MB | Integrated (large file — optimization candidate) |
| `grand_cherokee.glb` | 4.2 MB | Integrated (large file — optimization candidate) |
| `jeep_gladiator.glb` | 3.9 MB | Integrated (large file — optimization candidate) |
| `ferrari.glb` | 2.2 MB | Integrated |
| `charger_2012.glb` | 2.0 MB | Integrated (large file — optimization candidate) |
| `ducati_v4r.glb` | 846 KB | Integrated |
| `lamborghini_light.glb` | 42 KB | Integrated |
| `rally-chassis.glb` + `rally-wheel.glb` | 4.8 KB + 4.8 KB | Integrated |

### Integrated Fleet GLBs (`public/models/fleet/` — 27 files, 7.9 MB)
- Includes 22 Polyfork-style fleet models (`ambulance_rescue`, `boxy_sedan`, `camper_van`, `city_saloon`, `compact_hatch`, `convertible_roadster`, `delivery_box`, `family_crossover`, `family_wagon`, `gt3_track`, `hot_hatch`, `muscle_classic`, `patrol_cruiser`, `ranger_pickup`, `scout_offroader`, `small_hatchback`, `stretch_limo`, `suburban_pickup`, `touring_moto`, `town_luxury`, `transit_bus`, `wedge_supercar`) and 5 Kenney vehicles (`kenney_firetruck`, `kenney_formula`, `kenney_hatch_sport`, `kenney_suv`, `kenney_van`).
- **Fixed Texture Bug**: Replaced the earlier 1.4 KB placeholder PNG in `public/models/fleet/Textures/colormap.png` with the authentic 13 KB `public/models/traffic/Textures/colormap.png`.

### Integrated Traffic GLBs (`public/models/traffic/` — 5 files, 877 KB)
- `police.glb`, `sedan.glb`, `sedan-sports.glb`, `suv-luxury.glb`, `taxi.glb` + `Textures/colormap.png` (13 KB).

### Staged Character GLBs (`public/models/characters/` — 7 files, 5.5 MB — **NOT YET INTEGRATED**)
- `commuter.glb` (731 KB), `customer.glb` (763 KB), `hoodie_youth.glb` (691 KB), `mechanic.glb` (975 KB), `officer.glb` (760 KB), `salaryman.glb` (768 KB), `shopkeeper.glb` (908 KB).
- Header inspection confirmed all 7 include skeletal skins (6–9) and animations (`Idle`, `Walk`, `Run`). Currently, `livingWorldAI.ts` still renders articulated procedural capsule pedestrians.

### License Verification Note
- Existing hero GLBs and Polyfork/Kenney assets reside in the repository without bundled per-file `LICENSE.txt` receipts in `public/models/`. Confirm redistribution terms before commercial distribution. No fake or unverified external asset downloads were performed.

---

## Verification, Tests & Real Benchmark Results

### Automated Checks
- **Unit Tests (`npx --yes tsx --test src/simulation/worldPhysics.test.ts`)**: **36 / 36 passing** (includes new ABS modulation, handbrake-drift independence, TC wet corner exit, and monotonic `GRAPHICS_PRESET_CONFIGS` checks).
- **Type Check (`tsc --noEmit`)**: **0 errors**.
- **Production Build (`npm run build`)**: **Succeeded**.

### Real Headless Browser Benchmark (Chromium + SwiftShader CPU WebGL)
> **Important**: All FPS numbers below come from **headless SwiftShader software rendering** (CPU), NOT a hardware GPU. Real desktop/mobile GPUs render significantly faster.

- **Pre-edit startup baseline (1280×720, loading/early loop)**: `12.7 FPS` (`78.5 ms/frame`), `272.8 MB` JS heap, `0` console errors.
- **Post-edit active gameplay (1440×900, `high` preset, fully loaded courtyard)**:
  - `5.5 FPS` (`181.4 ms/frame` steady; shader-compile spike seen on preset switch `2764.9 ms`), **`110.6 MB` JS heap**, **`405` draw calls**, **`18/18` chunks** visible at `740m`, **`15` AI cars + `16` pedestrians** active.
  - **`0` console errors, `0` warnings** (authentic Kenney `colormap.png` loads cleanly).
  - **Defaults confirmed**: `fps-hud` OFF by default, `physics-debug-hud` OFF by default.
  - **Preset switching verified**: `low` → `ultra` → `high` + Custom panel toggle execute smoothly.
  - **Mobile `390×844` verified**: `scrollWidth === 390` (`overflowX: false`).

---

## Real-World Urmia City Reconstruction (OpenStreetMap `ODbL 1.0`)
- **Repeatable Pipeline**: `scripts/fetch-urmia-osm.mjs` (fetches 12 live tiles from `https://api.openstreetmap.org/api/0.6/map.json?bbox=...`, caches `scripts/data/urmia_osm_raw.json` 899.5 KB) → `public/data/urmia_city.json` (217.7 KB runtime 1:1 metric dataset, origin `37.5450°N, 45.0805°E`).
- **Coverage Bbox**: `lat [37.5390, 37.5535]`, `lon [45.0725, 45.0905]` (`1589m × 1609m`).
- **Exact Extracted Data Stats**:
  - **609 real roads** (`primary`: 28, `secondary`: 28, `tertiary`: 24, `residential`: 516, `service`: 12, `living_street`: 1), **166 unique named streets**, **108 one-way**, **5 roundabouts**, **331 cul-de-sacs**, **15 narrow alleys**, **8 traffic signals**.
  - **268 real building footprints** (`0` overlapping road corridors): `1` with OSM `height`, `1` with OSM `building:levels`, **`266` estimated heights (99.3% estimated)** based on footprint area and archetype.
  - **14 real parks** (incl. پارک نیایش, پارک گلستان, گل نرگس), **9 surface parking lots**, **15 POIs** (incl. چهارراه مافی, چهار راه باکری, دروازه مهاباد), **`0` waterways inside this central bbox** (Shahar Chay river lies outside the fetched central bbox).
- **Dedicated 3D Landmarks (`src/world/buildRealUrmiaCity.ts`)**:
  - **سه گنبد ارومیه** (`-362.65, 196.72`), **مسجد جامع ارومیه** (`-425.31, -658.83`), **میدان ولایت فقیه ارومیه** (`-385.40, -879.31`), and **چهارراه مافی** welcome gantry.
- **Mode Switch & Data Honesty**: Game defaults to **`ارومیه واقعی (OSM)`** (`worldMapMode: 'urmia'`), with live toggle back to **`تایتان (آزمایشی)`** inside `WorldMapModal` `[M]`. Attribution `© OpenStreetMap contributors (ODbL)` and height-source breakdown are displayed directly inside `WorldMapModal`.
- **Verified Fixes from Visual Inspection**:
  - Auto-fit Persian canvas text inside overhead signboards (zero clipping) with double-sided boards and curb placement clear of asphalt.
  - Filtered all streetlamp & traffic-signal poles against all intersecting OSM roads (zero poles on asphalt).
  - Positioned all landmark fast-travel spots on clear sightlines facing **سه گنبد**, **مسجد جامع**, **میدان ولایت فقیه**, and right-lane **بلوار رسالت** at **چهارراه مافی**.
  - Hid irrelevant courtyard gate button (`بستن حیاط`) while driving in Real Urmia mode.

---

## Known Bottlenecks & Next Development Phase
1. **Expand OSM Coverage West/South**: Fetch additional tiles to include **میدان انقلاب** (`45.0647°E`), **پارک تخم مرغی**, and **رودخانه شهرچای** (`37.496°N, 44.982°E`).
2. **Height Data Refinement**: Enrich the `266` estimated building heights with verified GIS/Overture building height datasets where available.
3. **Large Hero GLB Download Size (`46 MB` total)**: Compress `charger_patrol.glb` (5.3 MB), `grand_cherokee.glb` (4.2 MB), `jeep_gladiator.glb` (3.9 MB), and `charger_2012.glb` (2.0 MB) via Draco/Meshopt + KTX2/WebP.
4. **Rigged Character GLB Integration**: Swap procedural capsule pedestrians in `livingWorldAI.ts` to the 7 already-staged skeletal GLBs (`Idle`, `Walk`, `Run`).
5. **GitHub Deployment Sync**: This container has no `.git/` or GitHub token. Use the AI Studio **GitHub** sync button to commit/push these verified changes to `main`, which triggers `.github/workflows/deploy.yml` and publishes to `https://car.t-site.ir`.

