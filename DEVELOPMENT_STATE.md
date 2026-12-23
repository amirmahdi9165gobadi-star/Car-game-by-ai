# Development State — Project Titan (URMIA REALITY ENGINE X)

## Current Active Architecture
- **Default World Mode**: `urmia` (`worldMapMode: 'urmia'`), with live instant toggle to `titan` (`1400×1400m` sandbox courtyard/mountain/coast map) inside `WorldMapModal` (`[M]`).
- **True Projected Coordinate System (`EPSG:32638` · WGS84 / UTM Zone 38N)**:
  - `/src/world/geoProjection.ts`: Pure-TS, zero-dependency Transverse Mercator projection shared identically across ingestion scripts, Three.js rendering, vehicle physics, GIS Inspector, and `node:test`.
  - Origin: `37.5450° N, 45.0805° E` (`1 world unit = 1.000 true meter`). Eliminated `~13m E-W / 8m N-S` equirectangular drift (Ghoyoun Bridge snapped to exact UTM 38N centerline `(-4107.8, 2557.7)`, `0.00m` error).
- **Configurable Real Geographic Data Pipeline**:
  - `/scripts/urmia-config.json`: Centralized `crs: "EPSG:32638"`, `originLat/originLon`, inner city `bbox`, outer Zagros `outerBbox`, OSM tile grid (`7×6`), `z14` inner (`121×107`) / `z12` outer (`61×53`) DEM settings, verified **Copernicus DEM GLO-30 COG** offline reference URL (`HTTP 200 OK`), and imagery providers.
  - `/scripts/fetch-urmia-osm.mjs`: Fetches/processes real vector data from official **OpenStreetMap API v0.6** (`ODbL 1.0`, `© OpenStreetMap contributors`), cached under `scripts/data/tiles/` (`42` tiles). Finer curve preservation (`dedupePolyline 0.3m`, `simplifyPolyline 0.10m`) + explicit road `widthSource` and `dataTier` provenance.
  - `/scripts/fetch-urmia-dem.mjs`: Decodes **AWS Open Data / Mapzen Terrarium Elevation Tiles** (`z14` inner — `25` tiles, `z12` outer — `12` tiles) cached under `scripts/data/dem_tiles/`.

## Data Provenance Tiers (Zero Misrepresentation)
- **Tier A — Verified Real Geographic Data**: Exact OSM road centerlines, roundabouts, bridges, waterways, parks, landuse, signals, crossings, POIs, `9` `osm_width` roads, `23` `osm_height` buildings, and `z14`/`z12` real DEM terrain elevation.
- **Tier B — Real Geometry with Estimated/Derived Attributes**: `214` `osm_lanes` road widths, `10,709` `class_estimate` road widths, `79` `osm_levels` building heights, and `1,141` `estimated` building heights.
- **Tier C — Estimated / Reconstructed Procedural Infill**: Street-aligned Iranian urban block infill buildings placed outside verified OSM footprints and road corridors.
- **Tier D — Decorative Game Assets**: Custom Urmia monuments, streetlights, generic parked/traffic vehicles, trees, street furniture, and HUD icons.

## Exact Verified Dataset Stats
### OSM Vector City (`public/data/urmia_city.json` — `3.29 MB`, `EPSG:32638`)
- **Metric Span**: **`8,486 m × 7,428 m` (`~63 km²`)** at 1:1 true scale (`minX: -6051.5`, `maxX: 2434`, `minZ: -3325.3`, `maxZ: 4102.5`)
- **Roads & Alleys**: **`10,932`** total (**`1,444.93 km`** total real centerline length; `2,148` named streets, `465` narrow alleys, `431` `*_link` ramps, `1,560` one-way, `104` roundabouts, `73` bridges incl. **پل قویون**, `4,979` cul-de-sacs)
- **Road `widthSource` Provenance**: **`9`** `osm_width`, **`214`** `osm_lanes`, **`10,709`** `class_estimate` (`9 + 214 + 10,709 = 10,932`)
- **Buildings**: **`1,243`** real extruded footprints (`0` corridor overlaps): **`23`** `osm_height`, **`79`** `osm_levels`, **`1,141`** `estimated`
- **Waterways & Civic**: **`71`** waterways (incl. **رودخانه شهرچای**), **`5`** water polygons (incl. **دریاچه مصنوعی ائللر باغی**), **`263`** parks, **`25`** landuses, **`36`** parkings, **`96`** signals, **`38`** zebra crossings, **`46`** bus stops, **`256`** POIs, **`12`** landmarks

### Real DEM Elevation (`public/data/urmia_dem.json` — `105.8 KB`, `EPSG:32638`)
- **Source**: AWS Open Data / Mapzen Terrarium Elevation Tiles (`z14` inner, `z12` outer) · verified offline reference: Copernicus DEM GLO-30 COG (`HTTP 200 OK`)
- **Origin**: **`1,337.1m` ASL** (`y = 0` local)
- **Inner City Grid (`121×107`, `~70.7m` step — 2.25× denser)**: **`1,309.8m` – `1,585.7m` ASL** (`275.9m` real relief)
- **Outer Zagros Grid (`25,190 × 20,841 m`, `61×53`, `~419.8m` step)**: **`1,274.2m` – `2,221.7m` ASL** (`947.5m` real relief)

## Rendering, Physics, Imagery & GIS Inspector Systems
- **Exact Terrain Alignment (`/src/world/urmiaTerrain.ts`)**: Exact Three.js `PlaneGeometry` diagonal triangulation (`0.000m` vertical mismatch between physics, roads, buildings, and rendered inner DEM); interior overlap triangles dropped from outer Zagros mesh.
- **GIS Inspector & 1:1 Measurement Tool (`/src/components/GisInspectorPanel.tsx`)**: Strictly OFF by default; toggled via **`[F10]`** or **`"بازرس GIS [F10]"`** in `WorldMapModal`. Positioned cleanly below the Minimap on desktop (`sm:top-[232px]`).
  - Live WGS84 `(lat, lon)`, UTM 38N `(E, N)`, local world `(x, y, z)`, elevation ASL & slope %, `320m` chunk key, and nearest OSM road provenance (`kind`, `width`, `widthSource`, flags).
  - Toggleable 3D vector overlay in `buildRealUrmiaCity.ts` (`±650m` blue road centerlines, emerald verified / amber estimated OSM building footprints, cyan `320m` chunk borders).
  - Live Distance Measurement Tool pinning **`نقطه A`** / **`نقطه B`** with visible pinned coordinates, comparing **World 2D**, **UTM 38N**, **WGS84 Haversine**, **`Δ Elev / 3D`**, and **Scale Error**.
- **World Map Modal Transparency (`/src/components/WorldMapModal.tsx`)**: Updated transparency panel with `EPSG:32638`, `1,444.93 km` total centerline length, exact `widthSource` counts, `z14 ~70.7m` DEM stats, Copernicus DEM GLO-30 note, optional satellite imagery drape (`EOX Sentinel-2 CC BY 4.0` / `Esri World Imagery`), and `"بازرس GIS [F10]"` trigger.
- **Instant Fast-Travel Telemetry Sync (`/src/engine/GameEngine.ts`)**: `teleportTo()` updates `minimapTelemetryRef.current` synchronously so the Minimap and GIS Inspector never lag even 1 frame behind fast-travel.

## Verification (Reality Engine X)
- **Unit Tests**: **`47/47` passing** (`npx --yes tsx --test src/simulation/worldPhysics.test.ts src/world/realUrmia.test.ts`), including UTM 38N roundtrip (`< 0.01m`), local UTM vs Haversine geodesic distance (`< 0.5%`), geodesic bearing, `widthSource` exact sum, `totalRoadLengthKm > 1400`, zero degenerate polygons, `z14` `< 80m` step, and Ghoyoun Bridge exact `0.00m` hit.
- **Typecheck & Build**: `tsc --noEmit` (`lint_applet`) and `compile_applet` succeeded with zero errors.
- **Headless Chromium Verification (`1440×900` + `390×844` mobile)**:
  - **`0` console errors, `0` warnings**, mobile `overflow: false` (`390/390`).
  - Visually verified updated title screen, `WorldMapModal` header/map/controls, `GisInspectorPanel` below Minimap with 3D vector overlay, live **Mafi (`224.2, 310.0`) → Enghelab Sq (`-1392.2, 103.4`)** measurement (**World 2D: `1629.55 m`**, **UTM 38N: `1629.55 m`**, **Haversine: `1626.47 m`**, **Scale Error: `3.083 m` (`0.189%`)**), nearest road provenance (`میدان انقلاب · primary · 7.5m (osm_lanes)`), and `z14` Egg Park West (`1397m` ASL).

## Deployment Note
- No `.git/` directory exists in this container; use the AI Studio GitHub sync button to push updated code and regenerated `public/data/urmia_city.json` + `public/data/urmia_dem.json` to the connected repository powering `https://car.t-site.ir`. The live website has **not** been updated automatically from inside this container.
