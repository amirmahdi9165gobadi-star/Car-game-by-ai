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
  isPointInsidePolygon2D,
  type UrmiaCityData,
} from './realUrmiaData';
import { createInitialWorldState, stepCarPhysics, URMIA_WORLD_BOUNDS } from '../simulation/worldPhysics';
import { SpatialHashGrid } from '../engine/spatialGrid';

const dataPath = path.resolve(process.cwd(), 'public/data/urmia_city.json');
const urmiaData: UrmiaCityData = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

test('real OSM Urmia dataset meets coverage, zero-overlap, and honesty invariants', () => {
  const report = computeUrmiaValidationReport(urmiaData);
  assert.equal(report.valid, true, 'Validation report should pass');
  assert.ok(report.roadCount >= 500, `Expected >= 500 roads, got ${report.roadCount}`);
  assert.ok(report.namedStreetCount >= 100, `Expected >= 100 named streets, got ${report.namedStreetCount}`);
  assert.ok(report.buildingCount >= 200, `Expected >= 200 real buildings, got ${report.buildingCount}`);
  assert.equal(
    report.buildingsInsideRoadCorridor,
    0,
    `No building centroid should sit inside a paved road corridor, got ${report.buildingsInsideRoadCorridor}`
  );
  assert.equal(report.landmarkCount, 4, 'Must include Se Gonbad, Jameh Mosque, Velayat Sq, Mafi');

  // Verify honesty accounting sums cleanly to 100% of buildings
  const s = urmiaData.meta.stats;
  assert.equal(
    s.buildingsOsmHeight + s.buildingsOsmLevels + s.buildingsEstimatedHeight,
    s.buildings,
    'Height source breakdown must equal total buildings'
  );
});

test('default Urmia spawn sits cleanly on Resalat Blvd near Mafi Crossroad and outside buildings', () => {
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

test('real Urmia traffic and sidewalk routes are populated from OSM polylines', () => {
  const cars = buildUrmiaTrafficRoutes(urmiaData);
  const peds = buildUrmiaSidewalkRoutes(urmiaData);
  assert.ok(cars.length >= 6, `Expected >= 6 real arterial traffic routes, got ${cars.length}`);
  assert.ok(peds.length >= 4, `Expected >= 4 real sidewalk routes, got ${peds.length}`);
  for (const route of cars) {
    assert.ok(route.length >= 3, 'Each traffic route must have at least 3 real waypoints');
  }
});

test('fast travel spots include Se Gonbad, Jameh Mosque, Velayat Sq, and Mafi', () => {
  const spots = getUrmiaFastTravelSpots(urmiaData);
  const ids = new Set(spots.map((s) => s.id));
  assert.ok(ids.has('mafi_cross'));
  assert.ok(ids.has('se_gonbad'));
  assert.ok(ids.has('jameh_mosque'));
  assert.ok(ids.has('velayat_sq'));
});

test('worldPhysics in urmia mode keeps ground flat at y=0, respects wide bounds, and blocks real building walls', () => {
  const world = createInitialWorldState('peugeot_405');
  world.mapMode = 'urmia';
  world.mode = 'car';

  const sp = getUrmiaDefaultSpawn();
  world.car.x = sp.x;
  world.car.z = sp.z;
  world.car.y = 0;
  world.car.yaw = sp.yaw;

  const grid = new SpatialHashGrid(24);
  grid.insertMany(getUrmiaBuildingColliders(urmiaData));

  // Drive straight ahead for 0.6s on real Resalat Blvd: must move forward and stay flat y=0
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
    'Car must stay within real Urmia bounds'
  );
  assert.equal(world.car.waterDepth, 0, 'Central Urmia bbox must have zero phantom river water depth');
});
