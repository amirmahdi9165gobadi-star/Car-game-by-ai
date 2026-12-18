# PROJECT TITAN — Open-World 3D Driving Game State & Architecture

## Overview
Project Titan transforms the courtyard Peugeot 405 driving experience into a modular **1400m × 1400m interconnected 3D open-world driving simulator**, preserving the original residential courtyard at `(0, 0)` while expanding seamlessly across 15 distinct regions, 9 drivable vehicles, 4-wheel terrain-adaptive suspension physics, Rapier3D dynamic props, living AI traffic and pedestrians, full career progression, and responsive desktop/mobile/gamepad controls.

---

## Completed Architecture & Modules

### Core Engine & Input (`src/engine/`)
- **`src/engine/GameEngine.ts`**: Decoupled Three.js engine managing `WebGLRenderer`, software WebGL fallback detection (`detectSoftwareWebGL` + `fenceSync` `afterDraw`), optional GPU `EffectComposer` / `UnrealBloomPass` / `OutputPass`, fixed `1/60s` physics accumulator (up to 4 substeps/frame), 7 camera modes (`chase`, `close`, `hood`, `cockpit`, `cinematic`, `orbit`, `free`) with trauma shake, speed FOV kick, and building raycast occlusion pull-in, instant camera snapping on fast travel/missions, multi-vehicle rig pool, gas/garage auto-service stations, and 20Hz diffed HUD snapshots.
- **`src/engine/inputManager.ts`**: Unified input pipeline merging Keyboard (`WASD`/Arrows, `F`, `C`, `E`, `G`, `L`, `T`, `H`, `M`, `Q`/`E`, `Space`, `Shift`, `P`/`Esc`), Pointer mouse/touch look + wheel zoom, Virtual Touch buttons + Analog Joystick, and HTML5 Gamepad API polling.
- **`src/engine/saveSystem.ts`**: Persistent `localStorage` progression saving credits, owned vehicles, per-vehicle customization & 5-part 3-level upgrades, discovered regions, best mission times, distance driven, achievements, and graphics/audio/gearbox settings.
- **`src/engine/spatialGrid.ts`**: `SpatialHashGrid` for O(1) broad-phase AABB collision queries against courtyard walls, city buildings, and world barriers.

### Open World, Terrain & Characters (`src/world/`)
- **`src/world/terrainMath.ts`**: Analytical multi-biome elevation (`getTerrainHeight`), terrain surface normals (`getTerrainNormal`), surface material detection (`asphalt`, `wet_asphalt`, `concrete`, `gravel`, `dirt`, `sand`, `grass`), surface friction/drag curves, 4 drivable stunt ramps (`WORLD_RAMPS`), 25 interconnected road segments (`WORLD_ROADS`), and all **15 named regions** (`WORLD_REGIONS`) with road-aligned fast-travel spawn coordinates & headings.
- **`src/world/buildOpenWorld.ts`**: Spatial-chunked (`200m × 200m`) 1440m × 1440m vertex-colored terrain, road network, streetlamps, traffic signals, coastal ocean/beach, port cranes & shipping containers, airport hangars/control tower/runway, racing circuit grandstand & curbs, forest/mountain pines & desert rocks, gas & repair stations (`WORLD_STATIONS`), and glowing mission checkpoint beacon.
- **`src/world/characterAvatar.ts`**: Articulated 3rd-person human pedestrian avatar with arm/leg walk & sprint gait animation and jump vertical offset.

### Vehicle Fleet & Visual Assets (`src/scene/`)
- **`src/scene/vehicleLoader.ts`**: Preloads 6 Draco-compressed GLB vehicles (`ferrari_458`, `porsche_911`, `lamborghini`, `suv_luxury`, `police_interceptor`, `sedan_sport`) + high-detail `peugeot_405` + sculpted `pickup_4x4` and `superbike_r`, with shared steering/wheel-spin/suspension compression/headlight/braking/reversing/police-siren/custom-paint hooks.
- **`src/scene/buildSculptedVehicles.ts`**: Custom `ExtrudeGeometry` bevel profiles, lofted curved hoods (`BufferGeometry`), `CatmullRomCurve3` `TubeGeometry` rollbars/bullbars/exhausts, and `LatheGeometry` multi-spoke wheels for `pickup_4x4` and `superbike_r`.
- **`src/scene/buildPeugeot405.ts`**: Detailed Peugeot 405 sedan with opening driver door, interior seats/dashboard, glass windows, and PBR trim.
- **`src/scene/buildCourtyard.ts`**: Classic residential courtyard `(0, 0)` with elevated tile/drain/ramp geometry (zero Z-fighting), sliding driveway gate, garden trees, and facade textures.
- **`src/scene/environmentEffects.ts`**: Dynamic sky shader + directional/hemisphere lighting across 4 time-of-day presets (`sunrise`, `day`, `sunset`, `night`), 5 weather modes (`clear`, `cloudy`, `rain`, `heavy_rain`, `fog`), pooled rain streaks, and pooled drift tire smoke / wet spray particles.
- **`src/scene/proceduralTextures.ts`**: Procedural canvas textures (courtyard tile, wood, stucco, contact shadow AO, dust particle).

### Physics, Simulation & Audio (`src/simulation/`, `src/physics/`, `src/audio/`)
- **`src/simulation/worldPhysics.ts`**: Fixed-step 4-wheel terrain-following vehicle dynamics (surface grip, suspension pitch/roll + individual wheel compression, 6-speed automatic & manual transmission, nitro/drift, fuel & hull health, ramp launch airtime, multi-vehicle proximity entry, and glancing wall collision impulse).
- **`src/simulation/livingWorldAI.ts`**: Pooled GPU instanced/group AI traffic (`Sedan`, `Sports`, `SUV`, `Truck`) orbiting road loops with traffic intersection braking, plus walking sidewalk pedestrians.
- **`src/simulation/missions.ts`**: 5 structured activities (`free_roam`, `highway_race`, `airport_sprint`, `mountain_time_trial`, `port_delivery`) with checkpoint progression, timers, and credit rewards.
- **`src/physics/rapierWorld.ts`**: `@dimforge/rapier3d-compat` rigid-body simulation for dynamic traffic cones, barrels, and crates scattered across the airport, port, circuit, and highway.
- **`src/audio/carAudio.ts`**: Procedural Web Audio synthesizer with 4 distinct engine profiles (`supercar_v8`, `sport_i4`, `suv_v6`, `superbike_i4`), tire screech, wind rush, crash impact, gear shift/click, footsteps, door thud, horn, and checkpoint chime.

### React UI & HUD (`src/components/`, `src/App.tsx`)
- **`src/components/CourtyardCanvas.tsx`**: Lightweight React wrapper mounting `GameEngine` once via `useRef`.
- **`src/components/Minimap.tsx`**: Live top-down radar showing roads, buildings, stations, parked vehicles, AI traffic, GPS & checkpoint pins, and click-to-open World Map.
- **`src/components/WorldMapModal.tsx`**: Interactive `[M]` 1400×1400m World Map with click-to-place GPS waypoints and 15-region Fast Travel (`سفر سریع`).
- **`src/components/GarageModal.tsx`**: 9-vehicle dealership & customization studio (Fleet buy/select, Metallic/Matte/Chrome/Satin paint & rim finishes, and 5-part 3-level Engine/Turbo/Brakes/Tires/Suspension upgrades).
- **`src/components/MissionsModal.tsx`**, **`src/components/SettingsModal.tsx`**, **`src/components/VirtualJoystick.tsx`**, and **`src/App.tsx`**: RTL Persian HUD, mobile touch joystick + bottom action dock, graphics presets (`low`/`medium`/`high`/`ultra`), manual/auto gearbox toggle, and achievements tracker.

---

## Verification & Test Summary
- **Unit Tests (`npx --yes tsx --test src/simulation/worldPhysics.test.ts`)**: **16 / 16 passing** (spawning, proximity entry, acceleration/steering/gate containment, open-gate highway exit, fast-exit lockout, analog joystick axes, vehicle tier performance gap, wall/traffic impulse resolution, mission progression, 15-region elevation/coordinate mapping, surface friction curves, parked vehicle switching, manual 6-speed shifting, stunt ramp airtime, spatial hash O(1) queries, mission catalog validity).
- **Build & Type Check**: `npm run build` (`compile_applet`) and `tsc --noEmit` (`lint_applet`) both pass with 0 errors.
- **Browser Verification (`playwright-cli` Round 1 & Round 2)**:
  - Verified 0 console errors and 0 failed network requests across title screen, courtyard foot mode, garage purchase/upgrade, Airport runway fast travel + driving (`pickup_4x4`), cockpit camera, sunset/cloudy mission run, and responsive mobile `390x844` layout with zero HUD overlap.

---

## Known Limitations & Next Expansion Hooks
1. **Interior Cab Meshes on Custom Extruded Vehicles**: `pickup_4x4` uses a solid extruded outer hull, so its cockpit camera (`driverSeatOffset`) sits inside backface-culled geometry looking forward rather than a sculpted multi-piece hollow cab with dashboard gauges (GLB vehicles and `peugeot_405` already render interiors cleanly). Replacing `pickup_4x4` with a split chassis + separate A/B/C pillars and dashboard console is the cleanest next polish item.
2. **Traffic Path Graph**: Current `LivingWorldAIManager` uses closed perimeter/boulevard loops; upgrading to a multi-intersection graph with lane-changing and player honk reactions would add further San Andreas-style liveliness.
3. **Garage 3D Turntable Enhancements**: Adding live stat comparison bars against the currently active vehicle and wheel rim geometry swaps in `GarageModal` can plug directly into `VehicleCustomization` and `VEHICLE_SPECS`.
