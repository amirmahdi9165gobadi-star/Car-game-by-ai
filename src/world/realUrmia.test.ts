import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildUrmiaSidewalkRoutes,
  buildUrmiaTrafficRoutes,
  computeUrmiaValidationReport,
  findNearestUrmiaRoad,
  getUrmiaBuildingColliders,
  getUrmiaDefaultSpawn,
  getUrmiaFastTravelSpots,
  getUrmiaRoadHalfWidth,
  getUrmiaRoadSurfaceOffset,
  getUrmiaSidewalkWidth,
  getUrmiaWorldBounds,
  isPointInsidePolygon2D,
  setActiveUrmiaCityData,
  type UrmiaCityData,
} from './realUrmiaData';
import {
  createInitialWorldState,
  setUrmiaWorldBounds,
  stepCarPhysics,
  URMIA_WORLD_BOUNDS,
} from '../simulation/worldPhysics';
import {
  getUrmiaElevationASL,
  getUrmiaTerrainHeight,
  getUrmiaTerrainNormal,
  latLonToUrmiaLocal,
  setUrmiaDemData,
  urmiaLocalToLatLon,
  type UrmiaDemData,
} from './urmiaTerrain';
import { SpatialHashGrid } from '../engine/spatialGrid';
import {
  DEFAULT_URMIA_ORIGIN,
  geodesicBearingDeg,
  haversineDistanceMeters,
  latLonToLocalUtm38N,
  localUtm38NToLatLon,
  UTM_ZONE_38N_EPSG,
  utm38NToWgs84,
  wgs84ToUtm38N,
} from './geoProjection';

const dataPath = path.resolve(process.cwd(), 'public/data/urmia_city.json');
const urmiaData: UrmiaCityData = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const demPath = path.resolve(process.cwd(), 'public/data/urmia_dem.json');
const urmiaDem: UrmiaDemData = JSON.parse(fs.readFileSync(demPath, 'utf8'));

test('full real OSM Urmia dataset meets coverage, waterways, bridges, zero-overlap, and honesty invariants', () => {
  const report = computeUrmiaValidationReport(urmiaData);
  assert.equal(report.valid, true, 'Validation report should pass');
  assert.ok(report.roadCount >= 8000, `Expected >= 8000 real roads/alleys, got ${report.roadCount}`);
  assert.ok(report.namedStreetCount >= 1500, `Expected >= 1500 named streets, got ${report.namedStreetCount}`);
  assert.ok(report.buildingCount >= 1000, `Expected >= 1000 real buildings, got ${report.buildingCount}`);
  assert.ok(report.waterwayCount >= 40, `Expected >= 40 waterways (incl. Shahr Chay), got ${report.waterwayCount}`);
  assert.ok(report.bridgeCount >= 30, `Expected >= 30 real bridges (incl. Ghoyoun), got ${report.bridgeCount}`);
  assert.ok(report.crossingCount >= 20, `Expected >= 20 real zebra crossings, got ${report.crossingCount}`);
  assert.equal(
    report.buildingsInsideRoadCorridor,
    0,
    `No building centroid should sit inside a paved road corridor, got ${report.buildingsInsideRoadCorridor}`
  );
  assert.ok(report.landmarkCount >= 10, `Expected >= 10 iconic landmarks, got ${report.landmarkCount}`);

  const s = urmiaData.meta.stats;
  assert.equal(
    s.buildingsOsmHeight + s.buildingsOsmLevels + s.buildingsEstimatedHeight,
    s.buildings,
    'Height source breakdown must equal total buildings'
  );
});

test('default Urmia spawn and Ghoyoun Bridge fast-travel sit cleanly on real roads', () => {
  const sp = getUrmiaDefaultSpawn();
  const nearRoad = findNearestUrmiaRoad(urmiaData, sp.x, sp.z);
  assert.ok(nearRoad, 'Must find a real road near default spawn');
  assert.ok(nearRoad.distance < 12, `Spawn should be near real road, got ${nearRoad.distance.toFixed(2)}m`);

  for (const b of urmiaData.buildings) {
    assert.equal(
      isPointInsidePolygon2D(sp.x, sp.z, b.pts),
      false,
      `Spawn must not sit inside building ${b.id}`
    );
  }

  // O(1) spatial index finds Ghoyoun Bridge immediately (exact EPSG:32638 centerline)
  const bridgeHit = findNearestUrmiaRoad(urmiaData, -4107.8, 2557.7);
  assert.ok(bridgeHit, 'Must resolve Ghoyoun Bridge via spatial road index');
  assert.ok(bridgeHit.distance < 5, `Ghoyoun Bridge hit too far: ${bridgeHit.distance.toFixed(2)}m`);
  assert.equal(bridgeHit.road.bridge, true, 'Ghoyoun Bridge must carry real OSM bridge tag');
});

test('Urmia building colliders produce tight valid AABBs within city bounds', () => {
  const boxes = getUrmiaBuildingColliders(urmiaData);
  assert.ok(boxes.length >= urmiaData.buildings.length, 'Every building must generate >= 1 collider');
  for (const b of boxes) {
    assert.ok(b.minX < b.maxX, `Invalid X bounds for ${b.id}`);
    assert.ok(b.minZ < b.maxZ, `Invalid Z bounds for ${b.id}`);
    assert.ok(b.maxY !== undefined && b.maxY > 0, `Collider ${b.id} must have positive height`);
  }
});

test('real Urmia traffic and sidewalk routes are populated across the expanded city', () => {
  const cars = buildUrmiaTrafficRoutes(urmiaData);
  const peds = buildUrmiaSidewalkRoutes(urmiaData);
  assert.ok(cars.length >= 16, `Expected >= 16 real arterial traffic routes, got ${cars.length}`);
  assert.ok(peds.length >= 8, `Expected >= 8 real sidewalk/park routes, got ${peds.length}`);
  for (const route of cars) {
    assert.ok(route.length >= 3, 'Each traffic route must have at least 3 real waypoints');
  }
});

test('fast travel spots include Mafi, Se Gonbad, Jameh Mosque, Velayat, Enghelab, Ghoyoun, Ellar Baghi, and Egg Park', () => {
  const spots = getUrmiaFastTravelSpots(urmiaData);
  const ids = new Set(spots.map((s) => s.id));
  for (const required of [
    'mafi_cross',
    'se_gonbad',
    'jameh_mosque',
    'velayat_sq',
    'enghelab_sq',
    'khayyam_sq',
    'emam_hossein_sq',
    'beheshti_sq',
    'ghoyoun_bridge',
    'daneshkadeh',
    'ellar_baghi',
    'egg_park',
    'molavi',
  ]) {
    assert.ok(ids.has(required), `Missing fast travel spot: ${required}`);
  }
});

test('worldPhysics in full urmia mode respects dynamic 8.5km x 7.4km bounds and drives cleanly', () => {
  setUrmiaWorldBounds(getUrmiaWorldBounds(urmiaData));
  assert.ok(URMIA_WORLD_BOUNDS.maxX - URMIA_WORLD_BOUNDS.minX > 8000, 'Full city X span must exceed 8km');
  assert.ok(URMIA_WORLD_BOUNDS.maxZ - URMIA_WORLD_BOUNDS.minZ > 7000, 'Full city Z span must exceed 7km');

  const world = createInitialWorldState('peugeot_405');
  world.mapMode = 'urmia';
  world.mode = 'car';

  const sp = getUrmiaDefaultSpawn();
  world.car.x = sp.x;
  world.car.z = sp.z;
  world.car.y = 0;
  world.car.yaw = sp.yaw;

  const grid = new SpatialHashGrid(28);
  grid.insertMany(getUrmiaBuildingColliders(urmiaData));

  for (let i = 0; i < 36; i++) {
    stepCarPhysics(
      world,
      { forward: true, backward: false, left: false, right: false, sprint: false, handbrake: false },
      1 / 60,
      grid
    );
  }
  const moved = Math.hypot(world.car.x - sp.x, world.car.z - sp.z);
  assert.ok(moved > 1.2, `Car should move forward on real Urmia asphalt, moved ${moved.toFixed(2)}m`);
  assert.ok(Math.abs(world.car.y) < 0.08, `Flat Urmia asphalt should keep car near y=0, got ${world.car.y}`);
  assert.ok(
    world.car.x >= URMIA_WORLD_BOUNDS.minX && world.car.x <= URMIA_WORLD_BOUNDS.maxX,
    'Car must stay within full real Urmia bounds'
  );
  assert.equal(world.car.waterDepth, 0, 'Asphalt roads must not have phantom water depth');
});

test('real Urmia DEM elevation, unit normals, lat/lon roundtrip, and western Zagros relief', () => {
  assert.ok(urmiaDem.meta.originElevM > 1300 && urmiaDem.meta.originElevM < 1380, 'Origin ASL must match real Urmia (~1337m)');
  const innerRelief = urmiaDem.inner.maxElevM - urmiaDem.inner.minElevM;
  assert.ok(innerRelief > 200, `Expected > 200m real city relief, got ${innerRelief.toFixed(1)}m`);
  assert.ok(urmiaDem.outer.maxElevM > 1800, `Expected real outer Zagros peaks > 1800m, got ${urmiaDem.outer.maxElevM}`);

  // Western foothills (near Egg Park) are substantially higher than eastern Ellar Baghi basin
  const westAsl = getUrmiaElevationASL(-4100, 1200, urmiaDem);
  const eastAsl = getUrmiaElevationASL(1450, 980, urmiaDem);
  assert.ok(westAsl > eastAsl + 40, `West foothills (${westAsl.toFixed(1)}m) must sit well above east basin (${eastAsl.toFixed(1)}m)`);

  // Unit surface normal check across city
  for (const [tx, tz] of [[0, 0], [-2500, 500], [-4100, 1200], [1450, 980], [-8500, 0]]) {
    const n = getUrmiaTerrainNormal(tx, tz, urmiaDem);
    const len = Math.hypot(n.nx, n.ny, n.nz);
    assert.ok(Math.abs(len - 1) < 1e-4, `Normal at (${tx},${tz}) must be unit length, got ${len}`);
    assert.ok(n.ny > 0.5, `Normal at (${tx},${tz}) must face upward, got ny=${n.ny}`);
  }

  // Metric ENU <-> WGS84 lat/lon roundtrip accuracy < 0.5m
  const sampleLat = 37.5491;
  const sampleLon = 45.0682;
  const local = latLonToUrmiaLocal(sampleLat, sampleLon, urmiaDem);
  const back = urmiaLocalToLatLon(local.x, local.z, urmiaDem);
  const errLatM = Math.abs(back.lat - sampleLat) * urmiaDem.meta.metersPerDegLat;
  const errLonM = Math.abs(back.lon - sampleLon) * urmiaDem.meta.metersPerDegLon;
  assert.ok(Math.hypot(errLatM, errLonM) < 0.5, `Projection roundtrip error too large: ${Math.hypot(errLatM, errLonM)}m`);
});

test('terrain-aware worldPhysics follows real DEM slopes and applies Newtonian slope gravity', () => {
  setUrmiaDemData(urmiaDem);
  try {
    // Pick a known sloped western Urmia foothill point where terrain climbs westward (-X)
    const sx = -4200;
    const sz = 1100;
    const baseY = getUrmiaTerrainHeight(sx, sz, urmiaDem);
    const emptyGrid = new SpatialHashGrid(40);

    const runTrial = (yaw: number) => {
      const w = createInitialWorldState('peugeot_405');
      w.mapMode = 'urmia';
      w.mode = 'car';
      w.car.x = sx;
      w.car.z = sz;
      w.car.y = baseY;
      w.car.yaw = yaw;
      for (let i = 0; i < 120; i++) {
        stepCarPhysics(
          w,
          { forward: true, backward: false, left: false, right: false, sprint: false, handbrake: false },
          1 / 60,
          emptyGrid
        );
      }
      return w;
    };

    const uphill = runTrial(-Math.PI / 2); // facing -X (west, uphill toward Zagros)
    const downhill = runTrial(Math.PI / 2); // facing +X (east, downhill toward plain)

    assert.ok(
      Math.abs(uphill.car.y - getUrmiaTerrainHeight(uphill.car.x, uphill.car.z, urmiaDem)) < 0.65,
      'Uphill car must stay grounded on real DEM terrain'
    );
    assert.ok(
      uphill.car.y > downhill.car.y + 0.5,
      `Uphill car y (${uphill.car.y.toFixed(2)}) should climb higher than downhill (${downhill.car.y.toFixed(2)})`
    );
    assert.ok(
      downhill.car.speed > uphill.car.speed + 0.5,
      `Downhill speed (${downhill.car.speed.toFixed(2)} m/s) should exceed uphill (${uphill.car.speed.toFixed(2)} m/s) due to slope gravity`
    );
  } finally {
    setUrmiaDemData(null);
  }
});

test('UTM Zone 38N (EPSG:32638) projection roundtrip, Haversine agreement, and geodesic bearing', () => {
  const samples = [
    { name: 'origin', lat: 37.545, lon: 45.0805 },
    { name: 'west_egg_park', lat: 37.534, lon: 45.034 },
    { name: 'north_shahr_chay', lat: 37.575, lon: 45.055 },
    { name: 'south_east_ellar', lat: 37.515, lon: 45.105 },
  ];

  for (const s of samples) {
    const utm = wgs84ToUtm38N(s.lat, s.lon);
    assert.equal(utm.epsg, UTM_ZONE_38N_EPSG);
    const back = utm38NToWgs84(utm.easting, utm.northing);
    const roundtripErrM = haversineDistanceMeters(s.lat, s.lon, back.lat, back.lon);
    assert.ok(
      roundtripErrM < 0.01,
      `UTM 38N roundtrip error at ${s.name} too large: ${roundtripErrM.toFixed(6)}m`
    );

    const local = latLonToLocalUtm38N(s.lat, s.lon, DEFAULT_URMIA_ORIGIN);
    const backLocal = localUtm38NToLatLon(local.x, local.z, DEFAULT_URMIA_ORIGIN);
    const localErrM = haversineDistanceMeters(s.lat, s.lon, backLocal.lat, backLocal.lon);
    assert.ok(
      localErrM < 0.01,
      `Local UTM 38N roundtrip error at ${s.name} too large: ${localErrM.toFixed(6)}m`
    );
  }

  // Verify local world distance matches WGS84 Haversine geodesic distance (< 0.5%) across ~8.5 km span
  const a = samples[1];
  const b = samples[3];
  const pA = latLonToLocalUtm38N(a.lat, a.lon, DEFAULT_URMIA_ORIGIN);
  const pB = latLonToLocalUtm38N(b.lat, b.lon, DEFAULT_URMIA_ORIGIN);
  const worldDist = Math.hypot(pB.x - pA.x, pB.z - pA.z);
  const haversine = haversineDistanceMeters(a.lat, a.lon, b.lat, b.lon);
  const relErr = Math.abs(worldDist - haversine) / haversine;
  assert.ok(
    relErr < 0.005,
    `World distance (${worldDist.toFixed(2)}m) vs Haversine (${haversine.toFixed(2)}m) drift ${(relErr * 100).toFixed(3)}% >= 0.5%`
  );

  // Bearing from west (Egg Park) to east (Ellar Baghi) should be ESE (~100-120 deg)
  const bearing = geodesicBearingDeg(a.lat, a.lon, b.lat, b.lon);
  assert.ok(bearing > 90 && bearing < 130, `Expected ESE bearing (90..130), got ${bearing.toFixed(1)}°`);
});

test('urmia_city.json carries EPSG:32638 metadata, road width provenance sums, and valid polygons', () => {
  assert.equal(urmiaData.meta.crs, UTM_ZONE_38N_EPSG, 'City dataset must use EPSG:32638');
  assert.ok(
    Number.isFinite(urmiaData.meta.originUtmEasting) && Number.isFinite(urmiaData.meta.originUtmNorthing),
    'City dataset must store UTM 38N origin Easting/Northing'
  );

  const s = urmiaData.meta.stats;
  assert.equal(
    (s.roadsWidthOsm ?? 0) + (s.roadsWidthLanes ?? 0) + (s.roadsWidthEstimated ?? 0),
    s.roads,
    'Road widthSource provenance counts must sum exactly to total roads'
  );
  assert.ok(
    (s.totalRoadLengthKm ?? 0) > 1400,
    `Expected > 1400 km total real road centerline length, got ${s.totalRoadLengthKm}`
  );

  // Ensure every building polygon has >= 3 distinct finite vertices and positive area
  for (const b of urmiaData.buildings) {
    assert.ok(b.pts.length >= 3, `Building ${b.id} must have >= 3 vertices`);
    let twiceArea = 0;
    for (let i = 0; i < b.pts.length; i++) {
      const [x1, z1] = b.pts[i];
      const [x2, z2] = b.pts[(i + 1) % b.pts.length];
      assert.ok(Number.isFinite(x1) && Number.isFinite(z1), `Non-finite vertex in ${b.id}`);
      twiceArea += x1 * z2 - x2 * z1;
    }
    assert.ok(Math.abs(twiceArea) > 1.0, `Degenerate zero-area polygon for ${b.id}`);
  }
});

test('urmia_dem.json uses EPSG:32638 and upgraded z14 inner resolution (< 80m step)', () => {
  assert.equal(urmiaDem.meta.crs, UTM_ZONE_38N_EPSG, 'DEM dataset must use EPSG:32638');
  assert.ok(
    urmiaDem.inner.stepXMeters < 80 && urmiaDem.inner.stepZMeters < 80,
    `Expected inner z14 step < 80m, got ${urmiaDem.inner.stepXMeters}m x ${urmiaDem.inner.stepZMeters}m`
  );
  assert.ok(
    urmiaDem.inner.maxElevM - urmiaDem.inner.minElevM > 250,
    'Inner DEM must capture > 250m real Urmia relief'
  );
  assert.ok(urmiaDem.outer.maxElevM > 1800, 'Outer Zagros DEM must exceed 1800m ASL');
});

test('real Urmia road/bridge surface offset keeps cars and suspension above the road deck on steep hills', () => {
  setUrmiaDemData(urmiaDem);
  setActiveUrmiaCityData(urmiaData);
  setUrmiaWorldBounds(getUrmiaWorldBounds(urmiaData));

  // 1. Bridge deck (Ghoyoun Bridge) sits strictly above raw DEM
  const ghoyoun = getUrmiaFastTravelSpots(urmiaData).find((s) => s.id === 'ghoyoun_bridge')!;
  const bridgeOff = getUrmiaRoadSurfaceOffset(ghoyoun.x, ghoyoun.z, urmiaData);
  assert.ok(bridgeOff >= 0.24, `Expected Ghoyoun Bridge offset >= 0.24m, got ${bridgeOff.toFixed(3)}m`);

  // 2. Drive uphill toward the steep western foothills and verify wheels never sink below deck
  const world = createInitialWorldState('peugeot_405');
  world.mapMode = 'urmia';
  world.mode = 'car';
  world.car.x = -3200;
  world.car.z = 2100;
  world.car.yaw = -Math.PI * 0.5; // west (uphill)
  world.car.y = getUrmiaTerrainHeight(world.car.x, world.car.z) + getUrmiaRoadSurfaceOffset(world.car.x, world.car.z, urmiaData);
  world.car.vy = 0;
  world.car.grounded = true;
  world.car.suspHeave = 0;
  world.car.suspHeaveVel = 0;

  let minHeave = 0;
  for (let i = 0; i < 180; i++) {
    stepCarPhysics(
      world,
      { forward: true, backward: false, left: false, right: false, sprint: false, handbrake: false },
      1 / 60,
      []
    );
    const expectedGround =
      getUrmiaTerrainHeight(world.car.x, world.car.z) + getUrmiaRoadSurfaceOffset(world.car.x, world.car.z, urmiaData);
    assert.ok(
      world.car.y >= expectedGround - 0.12,
      `Car sank below road surface at step ${i}: car.y=${world.car.y.toFixed(3)}, deck=${expectedGround.toFixed(3)}`
    );
    if (world.car.suspHeave < minHeave) minHeave = world.car.suspHeave;
  }
  assert.ok(
    minHeave > -0.065,
    `Steady uphill slope slammed suspHeave down to ${minHeave.toFixed(3)}m (expected > -0.065m)`
  );
});

test('main streets expose wide sidewalks while bridges have zero sidewalk offset', () => {
  assert.ok(getUrmiaSidewalkWidth({ kind: 'primary', bridge: false }) >= 4.5);
  assert.ok(getUrmiaSidewalkWidth({ kind: 'trunk', bridge: false }) >= 4.5);
  assert.ok(getUrmiaSidewalkWidth({ kind: 'secondary', bridge: false }) >= 3.8);
  assert.ok(getUrmiaSidewalkWidth({ kind: 'tertiary', bridge: false }) >= 2.5);
  assert.ok(getUrmiaSidewalkWidth({ kind: 'residential', bridge: false }) >= 1.5);
  assert.equal(getUrmiaSidewalkWidth({ kind: 'primary', bridge: true }), 0);
  assert.equal(getUrmiaSidewalkWidth({ kind: 'service', bridge: false }), 0);

  // Verify surface offset stays active (0.048m, below alley/road asphalt) across the widened sidewalk strip on a primary avenue
  setActiveUrmiaCityData(urmiaData);
  let sampleOff: number | null = null;
  let sampleDist = 0;
  for (const r of urmiaData.roads) {
    if (r.kind !== 'primary' || r.bridge || r.roundabout || r.pts.length < 2) continue;
    const [ax, az] = r.pts[0];
    const [bx, bz] = r.pts[1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 30) continue;
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const nx = -(bz - az) / len;
    const nz = (bx - ax) / len;
    const halfW = getUrmiaRoadHalfWidth(r);
    const swW = getUrmiaSidewalkWidth(r);
    const dist = halfW + swW * 0.65;
    const px = mx + nx * dist;
    const pz = mz + nz * dist;
    const near = findNearestUrmiaRoad(urmiaData, px, pz, 25);
    if (near && near.road.id === r.id) {
      sampleDist = dist;
      sampleOff = getUrmiaRoadSurfaceOffset(px, pz, urmiaData);
      break;
    }
  }
  assert.ok(sampleOff !== null, 'Must find a clean non-intersection primary avenue sidewalk sample');
  assert.equal(
    sampleOff,
    0.048,
    `Expected exact sidewalk surface offset 0.048m at +${sampleDist.toFixed(2)}m from primary road center, got ${sampleOff?.toFixed(3)}m`
  );
});
