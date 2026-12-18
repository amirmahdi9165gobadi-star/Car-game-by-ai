import test from 'node:test';
import assert from 'node:assert/strict';
import { SpatialHashGrid } from '../engine/spatialGrid';
import {
  WORLD_REGIONS,
  getRegionAt,
  getSurfaceFriction,
  getSurfaceType,
  getTerrainHeight,
} from '../world/terrainMath';
import {
  MISSION_CATALOG,
  createMissionState,
  getActiveWaypoint,
  stepMissionState,
} from './missions';
import {
  CITY_WORLD_BOUNDS,
  COURTYARD_BOUNDS,
  canEnterCar,
  createInitialWorldState,
  enterCar,
  exitCar,
  stepCarPhysics,
  stepPlayerMovement,
  toggleCarEntry,
  type InputState,
} from './worldPhysics';

const NO_INPUT: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  sprint: false,
  handbrake: false,
};

test('player spawns on open courtyard tile facing the car without colliding', () => {
  const world = createInitialWorldState();
  assert.equal(world.mode, 'foot');
  assert.ok(world.player.x > COURTYARD_BOUNDS.minX && world.player.x < COURTYARD_BOUNDS.maxX);
  assert.ok(world.player.z > COURTYARD_BOUNDS.minZ && world.player.z < COURTYARD_BOUNDS.maxZ);
  const startX = world.player.x;
  const startZ = world.player.z;
  stepPlayerMovement(world, NO_INPUT, 0.016);
  assert.equal(world.player.x, startX);
  assert.equal(world.player.z, startZ);
});

test('player cannot enter car when far away, can enter when near driver door', () => {
  const world = createInitialWorldState();
  world.player.x = 4.5;
  world.player.z = 4.5;
  assert.equal(canEnterCar(world.player, world.car, world.selectedVehicle), false);
  assert.equal(toggleCarEntry(world), 'too_far');
  assert.equal(world.mode, 'foot');

  world.player.x = world.car.x + 1.4;
  world.player.z = world.car.z + 0.1;
  assert.equal(canEnterCar(world.player, world.car, world.selectedVehicle), true);
  assert.equal(enterCar(world), true);
  assert.equal(world.mode, 'car');
});

test('car accelerates, steers, spins wheels, and stays bounded when gate is closed', () => {
  const world = createInitialWorldState();
  world.player.x = world.car.x + 1.4;
  world.player.z = world.car.z;
  enterCar(world);

  const driveInput: InputState = { ...NO_INPUT, forward: true, left: true };
  for (let i = 0; i < 40; i++) {
    stepCarPhysics(world, driveInput, 0.016);
  }

  assert.ok(world.car.speed > 2.0, `car should accelerate forward (got ${world.car.speed})`);
  assert.ok(world.car.steerAngle > 0.2, 'steering wheel should turn left');
  assert.ok(world.car.wheelSpin > 1.0, 'wheels should rotate');
  assert.ok(world.car.yaw > 0.05, 'car should turn along steering arc');

  for (let i = 0; i < 30; i++) {
    stepCarPhysics(world, driveInput, 0.016);
  }
  assert.ok(world.car.z <= COURTYARD_BOUNDS.maxZ, 'car stays inside courtyard');
});

test('opening the courtyard gate lets the car reverse out into the city boulevard', () => {
  const world = createInitialWorldState();
  world.player.x = world.car.x + 1.4;
  world.player.z = world.car.z;
  enterCar(world);

  world.car.x = 0;
  world.car.z = -3.0;
  world.car.yaw = 0;

  const revInput: InputState = { ...NO_INPUT, backward: true };
  for (let i = 0; i < 160; i++) {
    stepCarPhysics(world, revInput, 0.016);
  }
  assert.ok(world.car.z >= COURTYARD_BOUNDS.gateZ - 1.5, 'closed gate blocks exit');

  world.gateTargetOpen = true;
  for (let i = 0; i < 240; i++) {
    stepCarPhysics(world, revInput, 0.016);
  }
  assert.ok(world.gateOpen > 0.9, 'gate should be open');
  assert.ok(world.car.z < COURTYARD_BOUNDS.gateZ - 2.0, 'car can exit into the city when gate is open');
  assert.ok(world.car.z > CITY_WORLD_BOUNDS.minZ, 'car stays inside open world bounds');
});

test('exiting car fails while moving fast and succeeds when stopped', () => {
  const world = createInitialWorldState();
  world.player.x = world.car.x + 1.4;
  world.player.z = world.car.z;
  enterCar(world);

  world.car.speed = 6.0;
  assert.equal(exitCar(world), false);
  assert.equal(world.mode, 'car');

  world.car.speed = 0.5;
  assert.equal(exitCar(world), true);
  assert.equal(world.mode, 'foot');
  assert.equal(world.car.doorTargetOpen, true);
});

test('analog joystick axes drive both walking and car steering smoothly', () => {
  const world = createInitialWorldState();
  const startX = world.player.x;
  const startZ = world.player.z;
  const analogWalk: InputState = { ...NO_INPUT, analogZ: 0.8, analogX: -0.5 };
  for (let i = 0; i < 20; i++) {
    stepPlayerMovement(world, analogWalk, 0.016);
  }
  assert.ok(Math.hypot(world.player.x - startX, world.player.z - startZ) > 0.4);

  world.player.x = world.car.x + 1.4;
  world.player.z = world.car.z;
  enterCar(world);
  const analogDrive: InputState = { ...NO_INPUT, analogZ: 1.0, analogX: 0.7 };
  for (let i = 0; i < 40; i++) {
    stepCarPhysics(world, analogDrive, 0.016);
  }
  assert.ok(world.car.speed > 1.5);
  assert.ok(world.car.steerAngle > 0.2);
});

test('Ferrari 458 outperforms Peugeot 405 in acceleration and highway top speed', () => {
  const ferrariWorld = createInitialWorldState('ferrari_458');
  ferrariWorld.mode = 'car';
  ferrariWorld.gateOpen = 1;
  ferrariWorld.gateTargetOpen = true;
  ferrariWorld.car.x = 0;
  ferrariWorld.car.z = -16;
  ferrariWorld.car.yaw = Math.PI / 2;

  const peugeotWorld = createInitialWorldState('peugeot_405');
  peugeotWorld.mode = 'car';
  peugeotWorld.gateOpen = 1;
  peugeotWorld.gateTargetOpen = true;
  peugeotWorld.car.x = 0;
  peugeotWorld.car.z = -16;
  peugeotWorld.car.yaw = Math.PI / 2;

  const gas: InputState = { ...NO_INPUT, forward: true };
  for (let i = 0; i < 180; i++) {
    stepCarPhysics(ferrariWorld, gas, 0.016);
    stepCarPhysics(peugeotWorld, gas, 0.016);
  }

  assert.ok(
    ferrariWorld.car.speed > peugeotWorld.car.speed + 5,
    `Ferrari (${ferrariWorld.car.speed.toFixed(1)}) should be noticeably faster than Peugeot (${peugeotWorld.car.speed.toFixed(1)})`
  );
});

test('city building collider and AI traffic collision push car out safely', () => {
  const world = createInitialWorldState('ferrari_458');
  world.mode = 'car';
  world.car.x = -10;
  world.car.z = -50;
  world.car.yaw = -Math.PI / 2;
  const building = [{ id: 'test-bldg', minX: -28, maxX: -12, minZ: -61, maxZ: -39 }];
  const gas: InputState = { ...NO_INPUT, forward: true };
  for (let i = 0; i < 60; i++) {
    stepCarPhysics(world, gas, 0.016, building, [{ x: -16, z: -50, radius: 1.5 }]);
  }
  assert.ok(world.car.x >= -12.2, 'car must not penetrate city building collider');
});

test('highway race mission advances checkpoints and completes cleanly', () => {
  const mission = createMissionState('highway_race');
  assert.equal(mission.active, true);
  assert.equal(mission.currentIndex, 0);

  while (!mission.completed) {
    const wp = getActiveWaypoint(mission);
    assert.ok(wp, 'active waypoint should exist until completion');
    stepMissionState(mission, wp.x, wp.z, 1.5);
  }

  assert.equal(mission.completed, true);
  assert.equal(mission.active, false);
  assert.ok((mission.lastResultSec ?? 0) > 0);
});

test('15 open-world regions map correctly with elevated mountains and below-sea-level coast', () => {
  assert.equal(WORLD_REGIONS.length, 15);
  assert.equal(getTerrainHeight(0, 0), 0);
  assert.equal(getRegionAt(0, 0).id, 'old_residential');
  assert.equal(getRegionAt(0, -175).id, 'downtown');
  assert.equal(getRegionAt(280, 430).id, 'airport');
  assert.equal(getRegionAt(430, -210).id, 'racing_circuit');

  const mountainH = getTerrainHeight(150, -550);
  const coastH = getTerrainHeight(-635, -40);
  assert.ok(mountainH > 12, `Mountain terrain should rise well above sea level (got ${mountainH})`);
  assert.ok(coastH < -2, `Coastal shoreline should slope below water level (got ${coastH})`);
});

test('surface friction adapts between asphalt, wet asphalt, and desert sand with offroad capability', () => {
  assert.equal(getSurfaceType(0, -16, 'clear'), 'asphalt');
  assert.equal(getSurfaceType(0, -16, 'rain'), 'wet_asphalt');
  assert.equal(getSurfaceType(440, 200, 'clear'), 'sand');

  const dryAsphalt = getSurfaceFriction('asphalt', 0.22);
  const wetAsphalt = getSurfaceFriction('wet_asphalt', 0.22);
  const supercarSand = getSurfaceFriction('sand', 0.22);
  const pickupSand = getSurfaceFriction('sand', 0.96);

  assert.ok(dryAsphalt.grip > wetAsphalt.grip);
  assert.ok(pickupSand.grip > supercarSand.grip);
  assert.ok(pickupSand.rollingDrag < supercarSand.rollingDrag);
});

test('player can walk up to and enter any parked world vehicle', () => {
  const world = createInitialWorldState('ferrari_458');
  assert.ok(world.vehicles.length >= 8);

  const parkedIdx = world.vehicles.findIndex((v) => v.vehicleId === 'pickup_4x4');
  assert.ok(parkedIdx > 0, 'pickup_4x4 should exist in world parked spawns');
  const pickup = world.vehicles[parkedIdx];

  world.player.x = pickup.x + 1.2;
  world.player.y = pickup.y;
  world.player.z = pickup.z;
  assert.equal(enterCar(world), true);
  assert.equal(world.mode, 'car');
  assert.equal(world.activeVehicleIndex, parkedIdx);
  assert.equal(world.selectedVehicle, 'pickup_4x4');
});

test('manual 6-speed gearbox responds to shiftUp and shiftDown inputs', () => {
  const world = createInitialWorldState('ferrari_458');
  world.mode = 'car';
  world.transmission = 'manual';
  world.car.x = 120;
  world.car.z = 445; // Airport runway

  stepCarPhysics(world, { ...NO_INPUT, shiftUp: true }, 0.016);
  assert.equal(world.car.gear, 1);

  stepCarPhysics(world, { ...NO_INPUT, shiftUp: true }, 0.016);
  assert.equal(world.car.gear, 2);

  stepCarPhysics(world, { ...NO_INPUT, shiftDown: true }, 0.016);
  assert.equal(world.car.gear, 1);
});

test('stunt ramp elevates vehicle and launches cleanly into airtime', () => {
  const world = createInitialWorldState('ferrari_458');
  world.mode = 'car';
  world.car.x = 240;
  world.car.z = 445;
  world.car.yaw = Math.PI / 2; // Heading +X onto airport ramp (x:260, z:445, len:16)
  world.car.speed = 46;
  world.car.vx = 46;

  let maxH = 0;
  let sawAir = false;
  for (let i = 0; i < 90; i++) {
    stepCarPhysics(world, { ...NO_INPUT, forward: true }, 0.016);
    if (world.car.y > maxH) maxH = world.car.y;
    if (!world.car.grounded) sawAir = true;
  }
  assert.ok(maxH > 2.0, `Car should climb airport stunt ramp (maxH=${maxH.toFixed(2)})`);
  assert.equal(sawAir, true, 'Car should launch airborne off stunt ramp');
});

test('SpatialHashGrid returns accurate nearby AABB colliders in O(1) lookup', () => {
  const grid = new SpatialHashGrid(32);
  grid.insertMany([
    { id: 'near', minX: 10, maxX: 15, minZ: 10, maxZ: 15 },
    { id: 'far', minX: 250, maxX: 260, minZ: 250, maxZ: 260 },
  ]);
  const res = grid.queryRadius(12, 12, 10);
  assert.equal(res.length, 1);
  assert.equal(res[0].id, 'near');
});

test('all 5 mission catalog definitions have valid waypoints and rewards', () => {
  assert.equal(MISSION_CATALOG.length, 5);
  for (const def of MISSION_CATALOG) {
    assert.ok(def.waypoints.length >= 4);
    assert.ok(def.rewardCredits >= 900);
  }
});
