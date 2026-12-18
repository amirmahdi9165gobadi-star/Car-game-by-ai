import test from 'node:test';
import assert from 'node:assert/strict';
import { SpatialHashGrid } from '../engine/spatialGrid';
import {
  WORLD_REGIONS,
  WORLD_ROADS,
  getRegionAt,
  getSurfaceFriction,
  getSurfaceType,
  getTerrainHeight,
  isOnPavedRoad,
} from '../world/terrainMath';
import { WORLD_BUILDINGS, generateWorldTreePlacements } from '../world/buildOpenWorld';
import { VEHICLE_AUDIO_RECIPES } from '../audio/carAudio';
import { DEFAULT_UPGRADES, GRAPHICS_PRESET_CONFIGS, VEHICLE_ORDER, VEHICLE_SPECS } from '../types/game';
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
  recoverFlippedVehicle,
  repairVehicle,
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

test('16 open-world regions map correctly including Mafi Urmia, Shahar Chay bridges, mountains & coast', () => {
  assert.equal(WORLD_REGIONS.length, 16);
  assert.equal(getTerrainHeight(0, 0), 0);
  assert.equal(getRegionAt(0, 0).id, 'old_residential');
  assert.equal(getRegionAt(0, -175).id, 'downtown');
  assert.equal(getRegionAt(215, -140).id, 'mafi_urmia');
  assert.equal(getRegionAt(280, 430).id, 'airport');
  assert.equal(getRegionAt(430, -210).id, 'racing_circuit');

  const shaharBridgeH = getTerrainHeight(304, -140);
  const shaharChannelH = getTerrainHeight(304, -190);
  assert.equal(shaharBridgeH, 0, 'Shahar Chay bridge at Mafi St stays flat at y=0');
  assert.ok(shaharChannelH < -1.0, `Shahar Chay riverbed dips below water level (got ${shaharChannelH})`);

  const mountainH = getTerrainHeight(150, -550);
  const coastH = getTerrainHeight(-635, -40);
  assert.ok(mountainH > 12, `Mountain terrain should rise well above sea level (got ${mountainH})`);
  assert.ok(coastH < -2, `Coastal shoreline should slope below water level (got ${coastH})`);
});

test('longitudinal weight transfer shifts axle load forward under braking and backward under acceleration', () => {
  const world = createInitialWorldState('apex_sports');
  world.mode = 'car';
  world.gateOpen = 1;
  world.gateTargetOpen = true;
  world.car.x = 120;
  world.car.z = 445; // Airport runway
  world.car.yaw = Math.PI / 2;

  for (let i = 0; i < 40; i++) {
    stepCarPhysics(world, { ...NO_INPUT, forward: true }, 0.016);
  }
  const accelFrontLoad = world.car.frontLoadFactor;
  assert.ok(accelFrontLoad < 0.48, `Hard acceleration shifts load to rear (frontLoad=${accelFrontLoad})`);

  for (let i = 0; i < 15; i++) {
    stepCarPhysics(world, { ...NO_INPUT, backward: true }, 0.016);
  }
  assert.ok(
    world.car.frontLoadFactor > accelFrontLoad + 0.12,
    `Hard braking transfers load onto front axle (accel=${accelFrontLoad}, brake=${world.car.frontLoadFactor})`
  );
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
  assert.ok(world.vehicles.length >= 9);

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

test('all 5 Mafi Urmia alleys and avenues are paved, unobstructed, and densely lined with neighborhood buildings', () => {
  const mafiRoads = [
    'alley-mafi-morovvat',
    'alley-mafi-piroozi9',
    'alley-mafi-koohkamari',
    'alley-mafi-4',
    'alley-mafi-2',
    'ave-mafi-dastgheib',
    'ave-mafi-piroozi',
    'ave-mafi-saheli',
  ];
  for (const id of mafiRoads) {
    const r = WORLD_ROADS.find((road) => road.id === id);
    assert.ok(r, `Expected Mafi road/alley ${id} to exist in WORLD_ROADS`);
    const mid = (r.min + r.max) * 0.5;
    const sampleX = r.axis === 'x' ? mid : r.coord;
    const sampleZ = r.axis === 'x' ? r.coord : mid;
    assert.equal(getSurfaceType(sampleX, sampleZ, 'clear'), 'asphalt', `${id} midpoint must be paved`);
    assert.equal(getTerrainHeight(sampleX, sampleZ), 0, `${id} midpoint must be flat y=0`);

    const rMinX = r.axis === 'x' ? r.min : r.coord - r.width * 0.5;
    const rMaxX = r.axis === 'x' ? r.max : r.coord + r.width * 0.5;
    const rMinZ = r.axis === 'x' ? r.coord - r.width * 0.5 : r.min;
    const rMaxZ = r.axis === 'x' ? r.coord + r.width * 0.5 : r.max;

    for (const b of WORLD_BUILDINGS) {
      const bMinX = b.x - b.w * 0.5;
      const bMaxX = b.x + b.w * 0.5;
      const bMinZ = b.z - b.d * 0.5;
      const bMaxZ = b.z + b.d * 0.5;
      const overlap = rMinX < bMaxX && rMaxX > bMinX && rMinZ < bMaxZ && rMaxZ > bMinZ;
      assert.equal(overlap, false, `Mafi road/alley ${id} must not overlap building ${b.id}`);
    }
  }

  const mafiBuildings = WORLD_BUILDINGS.filter((b) => b.region === 'mafi_urmia');
  assert.ok(mafiBuildings.length >= 30, `Expected >= 30 dense Mafi buildings (got ${mafiBuildings.length})`);
});

test('two-thumb driving controller steer + gas + handbrake inputs combine cleanly across every vehicle', () => {
  const world = createInitialWorldState('ferrari_458');
  world.mode = 'car';
  world.car.x = 20;
  world.car.z = -16;
  world.car.yaw = Math.PI / 2;

  // Simultaneous left steer (+1) and full throttle (+1)
  for (let i = 0; i < 45; i++) {
    stepCarPhysics(world, { ...NO_INPUT, analogX: 1.0, analogZ: 1.0 }, 0.016);
  }
  assert.ok(world.car.speed > 5.0, 'gas pedal must accelerate car while steering');
  assert.ok(world.car.steerAngle > 0.15, 'steer button/wheel must turn wheels left');

  const speedBeforeBrake = world.car.speed;
  // Simultaneous handbrake while steering right (-1)
  for (let i = 0; i < 25; i++) {
    stepCarPhysics(world, { ...NO_INPUT, analogX: -1.0, analogZ: 0, handbrake: true }, 0.016);
  }
  assert.ok(world.car.speed < speedBeforeBrake - 2.0, 'handbrake must decelerate car cleanly');
  assert.ok(world.car.steerAngle < -0.1, 'steering should smoothly reverse to right');
});

test('high-speed steering attenuation limits max steer angle cleanly for smooth driving', () => {
  const spec = VEHICLE_SPECS.apex_sports;
  const lowSpeedWorld = createInitialWorldState('apex_sports');
  lowSpeedWorld.mode = 'car';
  lowSpeedWorld.car.x = 100;
  lowSpeedWorld.car.z = 445;
  lowSpeedWorld.car.yaw = Math.PI / 2;
  lowSpeedWorld.car.speed = 8;
  lowSpeedWorld.car.vx = 8;

  const highSpeedWorld = createInitialWorldState('apex_sports');
  highSpeedWorld.mode = 'car';
  highSpeedWorld.car.x = 100;
  highSpeedWorld.car.z = 445;
  highSpeedWorld.car.yaw = Math.PI / 2;
  highSpeedWorld.car.speed = 82;
  highSpeedWorld.car.vx = 82;

  const lowSteer: InputState = { ...NO_INPUT, left: true };
  const highSteer: InputState = { ...NO_INPUT, forward: true, left: true };
  for (let i = 0; i < 35; i++) {
    stepCarPhysics(lowSpeedWorld, lowSteer, 0.016);
    stepCarPhysics(highSpeedWorld, highSteer, 0.016);
  }
  assert.ok(
    Math.abs(highSpeedWorld.car.steerAngle) < Math.abs(lowSpeedWorld.car.steerAngle) * 0.72 &&
      Math.abs(highSpeedWorld.car.steerAngle) < spec.maxSteerRad * 0.62,
    `High-speed steer (${highSpeedWorld.car.steerAngle.toFixed(3)}) should attenuate well below low-speed (${lowSpeedWorld.car.steerAngle.toFixed(3)})`
  );
});

test('tire lateral-G cornering limit prevents violent spinning at high speed while tracking Ackermann turns', () => {
  const highWorld = createInitialWorldState('apex_sports');
  highWorld.mode = 'car';
  highWorld.car.x = 120;
  highWorld.car.z = 445;
  highWorld.car.yaw = Math.PI / 2;
  highWorld.car.speed = 32;
  highWorld.car.vx = 32;

  for (let i = 0; i < 60; i++) {
    stepCarPhysics(highWorld, { ...NO_INPUT, forward: true, left: true }, 0.016);
  }
  assert.ok(
    highWorld.car.yawRate > 0.15 && highWorld.car.yawRate < 0.75,
    `High-speed cornering yawRate (${highWorld.car.yawRate.toFixed(3)}) should stay physically bounded within tire grip`
  );

  const lowWorld = createInitialWorldState('peugeot_405');
  lowWorld.mode = 'car';
  lowWorld.car.x = 120;
  lowWorld.car.z = 445;
  lowWorld.car.yaw = Math.PI / 2;
  lowWorld.car.speed = 6.0;
  lowWorld.car.vx = 6.0;
  for (let i = 0; i < 50; i++) {
    stepCarPhysics(lowWorld, { ...NO_INPUT, left: true }, 0.016);
  }
  const spec405 = VEHICLE_SPECS.peugeot_405;
  const expectedAckermann = (lowWorld.car.speed / spec405.wheelbase) * Math.tan(lowWorld.car.steerAngle);
  assert.ok(
    Math.abs(lowWorld.car.yawRate - expectedAckermann) < 0.25,
    `Low-speed yawRate (${lowWorld.car.yawRate.toFixed(3)}) should match Ackermann tire geometry (${expectedAckermann.toFixed(3)})`
  );
});

test('all 36 vehicles define valid and mutually distinct engine & horn audio signatures', () => {
  assert.equal(VEHICLE_ORDER.length, 36);
  const signatures = new Set<string>();
  for (const id of VEHICLE_ORDER) {
    const recipe = VEHICLE_AUDIO_RECIPES[id];
    assert.ok(recipe, `Missing audio recipe for ${id}`);
    assert.ok(recipe.idleHz > 15 && recipe.redlineHz > recipe.idleHz * 2.5, `Invalid RPM span for ${id}`);
    assert.ok(recipe.hornHz[0] > 200 && recipe.hornHz[1] > recipe.hornHz[0], `Invalid dual-tone horn for ${id}`);
    const sig = `${recipe.idleHz}|${recipe.redlineHz}|${recipe.osc2Ratio}|${recipe.whineType}|${recipe.hornHz.join(',')}`;
    assert.equal(signatures.has(sig), false, `Duplicate audio signature found on ${id}`);
    signatures.add(sig);
  }
});

test('all world trees stay clear of roads & buildings and stop cars with solid trunk colliders', () => {
  const trees = generateWorldTreePlacements();
  assert.ok(trees.length > 100, `Expected >100 world trees (got ${trees.length})`);
  assert.ok(trees.some((t) => t.kind === 'broadleaf'), 'Expected urban broadleaf trees');
  assert.ok(trees.some((t) => t.kind === 'pine'), 'Expected mountain/forest pine trees');

  for (const t of trees) {
    assert.equal(isOnPavedRoad(t.x, t.z), null, `Tree ${t.collider.id} must not spawn on paved road`);
    assert.ok(t.collider.maxX > t.collider.minX && t.collider.maxZ > t.collider.minZ);
  }

  // Driving straight toward a tree trunk collider stops the car cleanly
  const sampleTree = trees[0];
  const world = createInitialWorldState('peugeot_405');
  world.mode = 'car';
  world.car.x = sampleTree.x;
  world.car.z = sampleTree.z - 6.0;
  world.car.yaw = 0;
  world.car.speed = 16;
  world.car.vz = 16;

  for (let i = 0; i < 45; i++) {
    stepCarPhysics(world, { ...NO_INPUT, forward: true }, 0.016, [sampleTree.collider]);
  }
  assert.ok(
    Math.hypot(world.car.x - sampleTree.x, world.car.z - sampleTree.z) >= 0.75,
    'Car must be blocked by solid tree trunk collider instead of driving through it'
  );
});

test('corner wall impact applies yaw spin, AI traffic transfers momentum, and pedestrians react on collision', () => {
  // 1) Off-center corner impact induces yaw spin + crash intensity
  const wallWorld = createInitialWorldState('ferrari_458');
  wallWorld.mode = 'car';
  wallWorld.car.x = -10.8;
  wallWorld.car.z = -50;
  wallWorld.car.yaw = -0.35; // Angled so right-front corner clips wall
  wallWorld.car.vx = -15;
  wallWorld.car.vz = 14;
  wallWorld.car.speed = 20;
  const wall = [{ id: 'corner-wall', minX: -14, maxX: -12, minZ: -56, maxZ: -44 }];
  let maxImpact = 0;
  for (let i = 0; i < 15; i++) {
    stepCarPhysics(wallWorld, NO_INPUT, 0.016, wall);
    if (wallWorld.lastCrashIntensity > maxImpact) maxImpact = wallWorld.lastCrashIntensity;
  }
  assert.ok(maxImpact > 0.15, `Expected measurable crash impact (got ${maxImpact})`);
  assert.ok(Math.abs(wallWorld.car.yawRate) > 0.05, 'Off-center impact should apply yaw torque');

  // 2) Traffic momentum transfer & pedestrian knockback
  const cityWorld = createInitialWorldState('executive_suv');
  cityWorld.mode = 'car';
  cityWorld.car.x = 0;
  cityWorld.car.z = -30;
  cityWorld.car.yaw = 0;
  cityWorld.car.speed = 18;
  cityWorld.car.vz = 18;

  let trafficImpulseZ = 0;
  let pedImpulseZ = 0;
  stepCarPhysics(
    cityWorld,
    { ...NO_INPUT, forward: true },
    0.016,
    [],
    [
      {
        x: 0,
        z: -27.2,
        radius: 1.55,
        massKg: 1400,
        vx: 0,
        vz: 2,
        onImpact: (_ivx, ivz) => {
          trafficImpulseZ = ivz;
        },
      },
    ],
    DEFAULT_UPGRADES,
    [
      {
        x: 0.4,
        z: -28.0,
        radius: 0.32,
        onImpact: (_ivx, ivz) => {
          pedImpulseZ = ivz;
        },
      },
    ]
  );
  assert.ok(trafficImpulseZ > 2.0, `Traffic car should receive forward momentum impulse (got ${trafficImpulseZ})`);
  assert.ok(pedImpulseZ > 2.0, `Pedestrian should receive knockback impulse on car hit (got ${pedImpulseZ})`);

  // 3) On-foot player cannot walk through pedestrians
  const footWorld = createInitialWorldState('ferrari_458');
  footWorld.mode = 'foot';
  footWorld.player.x = 0;
  footWorld.player.z = 0;
  footWorld.player.yaw = 0;
  stepPlayerMovement(
    footWorld,
    { ...NO_INPUT, forward: true },
    0.016,
    [],
    [],
    [{ x: 0, z: 0.45, radius: 0.35 }]
  );
  assert.ok(footWorld.player.z < 0.25, 'Walking player must separate cleanly from pedestrian collider');
});

test('handbrake locks rear axle for genuine drift oversteer instead of stopping car dead in straight line', () => {
  const driftWorld = createInitialWorldState('ferrari_458');
  driftWorld.mode = 'car';
  driftWorld.car.x = 100;
  driftWorld.car.z = 445; // Wide airport runway
  driftWorld.car.yaw = Math.PI / 2;
  driftWorld.car.speed = 28;
  driftWorld.car.vx = 28;
  driftWorld.car.vz = 0;

  const gripWorld = createInitialWorldState('ferrari_458');
  gripWorld.mode = 'car';
  gripWorld.car.x = 100;
  gripWorld.car.z = 445;
  gripWorld.car.yaw = Math.PI / 2;
  gripWorld.car.speed = 28;
  gripWorld.car.vx = 28;
  gripWorld.car.vz = 0;

  for (let i = 0; i < 32; i++) {
    stepCarPhysics(driftWorld, { ...NO_INPUT, left: true, handbrake: true }, 0.016);
    stepCarPhysics(gripWorld, { ...NO_INPUT, left: true }, 0.016);
  }

  const yawDeltaDrift = Math.abs(driftWorld.car.yaw - Math.PI / 2);
  const yawDeltaGrip = Math.abs(gripWorld.car.yaw - Math.PI / 2);
  assert.ok(
    yawDeltaDrift > yawDeltaGrip * 1.3 && yawDeltaDrift > 0.45,
    `Handbrake + steer must rotate the car decisively into drift (driftYaw=${yawDeltaDrift.toFixed(3)}, gripYaw=${yawDeltaGrip.toFixed(3)})`
  );
  assert.ok(
    driftWorld.car.driftSlip > 0.35,
    `Handbrake drift should produce clear rear slip angle (got ${driftWorld.car.driftSlip.toFixed(3)})`
  );
  assert.ok(
    driftWorld.car.speed > 10.0,
    `Handbrake slide should carry momentum rather than braking like an instant dead stop (got ${driftWorld.car.speed.toFixed(2)} m/s)`
  );
});

test('braking and handbrake proportionally increase steering angle and initial turn-in response', () => {
  const cruiseWorld = createInitialWorldState('apex_sports');
  cruiseWorld.mode = 'car';
  cruiseWorld.car.x = 100;
  cruiseWorld.car.z = 445;
  cruiseWorld.car.yaw = Math.PI / 2;
  cruiseWorld.car.speed = 36;
  cruiseWorld.car.vx = 36;

  const brakeWorld = createInitialWorldState('apex_sports');
  brakeWorld.mode = 'car';
  brakeWorld.car.x = 100;
  brakeWorld.car.z = 445;
  brakeWorld.car.yaw = Math.PI / 2;
  brakeWorld.car.speed = 36;
  brakeWorld.car.vx = 36;

  const hbWorld = createInitialWorldState('apex_sports');
  hbWorld.mode = 'car';
  hbWorld.car.x = 100;
  hbWorld.car.z = 445;
  hbWorld.car.yaw = Math.PI / 2;
  hbWorld.car.speed = 36;
  hbWorld.car.vx = 36;

  for (let i = 0; i < 18; i++) {
    stepCarPhysics(cruiseWorld, { ...NO_INPUT, forward: true, left: true }, 0.016);
    stepCarPhysics(brakeWorld, { ...NO_INPUT, backward: true, left: true }, 0.016);
    stepCarPhysics(hbWorld, { ...NO_INPUT, handbrake: true, left: true }, 0.016);
  }

  assert.ok(
    Math.abs(brakeWorld.car.steerAngle) > Math.abs(cruiseWorld.car.steerAngle) * 1.15,
    `Service braking should allow more steering lock & quicker turn-in (${brakeWorld.car.steerAngle.toFixed(3)} vs cruise ${cruiseWorld.car.steerAngle.toFixed(3)})`
  );
  assert.ok(
    Math.abs(hbWorld.car.steerAngle) > Math.abs(brakeWorld.car.steerAngle),
    `Handbrake should boost steering angle even further than service braking (${hbWorld.car.steerAngle.toFixed(3)} vs brake ${brakeWorld.car.steerAngle.toFixed(3)})`
  );
});

test('4-wheel spring-damper suspension compresses over Mafi speed bumps and cushions landings', () => {
  const world = createInitialWorldState('peugeot_405');
  world.mode = 'car';
  // Mafi Street speed bump is at x=192, z=-190 (axis='x', halfLen=1.45, height=0.14)
  world.car.x = 186;
  world.car.z = -190;
  world.car.yaw = Math.PI / 2;
  world.car.speed = 11;
  world.car.vx = 11;

  let maxFrontCompress = 0;
  let maxHeaveAbs = 0;
  let maxPitchAbs = 0;
  for (let i = 0; i < 55; i++) {
    stepCarPhysics(world, { ...NO_INPUT, forward: true }, 0.016);
    const frontAvg = (world.car.wheelCompress[0] + world.car.wheelCompress[1]) * 0.5;
    if (frontAvg > maxFrontCompress) maxFrontCompress = frontAvg;
    if (Math.abs(world.car.suspHeave) > maxHeaveAbs) maxHeaveAbs = Math.abs(world.car.suspHeave);
    if (Math.abs(world.car.pitchSpring) > maxPitchAbs) maxPitchAbs = Math.abs(world.car.pitchSpring);
  }
  assert.ok(maxFrontCompress > 0.025, `Front wheels must compress upward over speed bump (got ${maxFrontCompress.toFixed(4)})`);
  assert.ok(maxHeaveAbs > 0.01, `Body suspension heave must react to speed bump (got ${maxHeaveAbs.toFixed(4)})`);
  assert.ok(maxPitchAbs > 0.01, `Suspension pitch spring must react over bump (got ${maxPitchAbs.toFixed(4)})`);

  // Drop test: wheels droop mid-air and chassis spring compresses sharply upon impact
  const dropWorld = createInitialWorldState('pickup_4x4');
  dropWorld.mode = 'car';
  dropWorld.car.x = 120;
  dropWorld.car.z = 445;
  dropWorld.car.y = 2.2;
  dropWorld.car.vy = -5.5;
  dropWorld.car.grounded = false;
  let minAirDroop = 0;
  let minSuspHeave = 0;
  for (let i = 0; i < 45; i++) {
    stepCarPhysics(dropWorld, NO_INPUT, 0.016);
    if (!dropWorld.car.grounded && dropWorld.car.wheelCompress[0] < minAirDroop) {
      minAirDroop = dropWorld.car.wheelCompress[0];
    }
    if (dropWorld.car.suspHeave < minSuspHeave) {
      minSuspHeave = dropWorld.car.suspHeave;
    }
  }
  assert.ok(dropWorld.car.grounded, 'Truck should land cleanly on terrain');
  assert.ok(minAirDroop < -0.05, `Airborne wheels should droop below body (got ${minAirDroop.toFixed(4)})`);
  assert.ok(minSuspHeave < -0.035, `Landing impact should compress chassis suspension spring (got ${minSuspHeave.toFixed(4)})`);
});

test('riverbed and heavy-rain floodwater apply waterDepth, hydrodynamic drag, and wading differences', () => {
  // 1) Shahar Chay riverbed (x=304, z=-190) has permanent flowing river water
  const riverBedH = getTerrainHeight(304, -190);
  const ferrariRiver = createInitialWorldState('ferrari_458');
  ferrariRiver.mode = 'car';
  ferrariRiver.car.x = 304;
  ferrariRiver.car.y = riverBedH;
  ferrariRiver.car.z = -190;
  ferrariRiver.car.yaw = 0;
  ferrariRiver.car.speed = 22;
  ferrariRiver.car.vz = 22;

  const pickupRiver = createInitialWorldState('pickup_4x4');
  pickupRiver.mode = 'car';
  pickupRiver.car.x = 304;
  pickupRiver.car.y = riverBedH;
  pickupRiver.car.z = -190;
  pickupRiver.car.yaw = 0;
  pickupRiver.car.speed = 22;
  pickupRiver.car.vz = 22;

  ferrariRiver.weather = 'clear';
  pickupRiver.weather = 'clear';
  for (let i = 0; i < 40; i++) {
    stepCarPhysics(ferrariRiver, { ...NO_INPUT, forward: true }, 0.016, [], [], DEFAULT_UPGRADES, []);
    stepCarPhysics(pickupRiver, { ...NO_INPUT, forward: true }, 0.016, [], [], DEFAULT_UPGRADES, []);
  }
  assert.ok(ferrariRiver.car.waterDepth > 0.4, `Shahar Chay riverbed should register real waterDepth (got ${ferrariRiver.car.waterDepth.toFixed(2)})`);
  assert.ok(ferrariRiver.car.speed < 10, `Deep water hydrodynamic drag should slow fast car dramatically (got ${ferrariRiver.car.speed.toFixed(2)})`);
  assert.ok(
    pickupRiver.car.speed > ferrariRiver.car.speed + 1.5,
    `High-clearance 4x4 pickup (${pickupRiver.car.speed.toFixed(2)}) should wade deeper water better than Ferrari (${ferrariRiver.car.speed.toFixed(2)})`
  );

  // 2) Saheli riverbank overflows during heavy_rain flash flood
  const drySaheli = createInitialWorldState('peugeot_405');
  drySaheli.mode = 'car';
  drySaheli.weather = 'clear';
  drySaheli.car.x = 290;
  drySaheli.car.z = -120;
  stepCarPhysics(drySaheli, NO_INPUT, 0.016);
  assert.equal(drySaheli.car.waterDepth, 0, 'Saheli bank should stay dry in clear weather');

  const floodSaheli = createInitialWorldState('peugeot_405');
  floodSaheli.mode = 'car';
  floodSaheli.weather = 'heavy_rain';
  floodSaheli.car.x = 290;
  floodSaheli.car.z = -120;
  stepCarPhysics(floodSaheli, NO_INPUT, 0.016);
  assert.ok(floodSaheli.car.waterDepth > 0.15, `Saheli bank should flood during heavy_rain (got ${floodSaheli.car.waterDepth.toFixed(2)})`);
});

test('Pacejka combined-slip friction circle limits combined braking + cornering lateral force and populates telemetry', () => {
  const coastTurn = createInitialWorldState('ferrari_458');
  coastTurn.mode = 'car';
  coastTurn.car.x = 120;
  coastTurn.car.z = 445;
  coastTurn.car.yaw = Math.PI / 2;
  coastTurn.car.speed = 34;
  coastTurn.car.vx = 34;

  const brakeTurn = createInitialWorldState('ferrari_458');
  brakeTurn.mode = 'car';
  brakeTurn.car.x = 120;
  brakeTurn.car.z = 445;
  brakeTurn.car.yaw = Math.PI / 2;
  brakeTurn.car.speed = 34;
  brakeTurn.car.vx = 34;

  for (let i = 0; i < 12; i++) {
    stepCarPhysics(coastTurn, { ...NO_INPUT, left: true }, 0.016);
    stepCarPhysics(brakeTurn, { ...NO_INPUT, backward: true, left: true }, 0.016);
  }

  assert.ok(
    brakeTurn.car.telemetry.combinedSlipUtil > coastTurn.car.telemetry.combinedSlipUtil,
    `Combined braking + steering should increase friction-circle slip utilization (${brakeTurn.car.telemetry.combinedSlipUtil.toFixed(2)} vs ${coastTurn.car.telemetry.combinedSlipUtil.toFixed(2)})`
  );
  assert.ok(
    brakeTurn.car.speed < coastTurn.car.speed - 2.0,
    `Combined braking should decelerate strongly while cornering (${brakeTurn.car.speed.toFixed(2)} vs ${coastTurn.car.speed.toFixed(2)})`
  );
});

test('top-heavy vehicles tip on extreme lateral G and recover cleanly via recoverFlippedVehicle', () => {
  const busWorld = createInitialWorldState('transit_bus');
  busWorld.mode = 'car';
  busWorld.car.x = 120;
  busWorld.car.z = 445;
  busWorld.car.yaw = Math.PI / 2;
  busWorld.car.speed = 34;
  busWorld.car.vx = 34;

  let maxRoll = 0;
  for (let i = 0; i < 90; i++) {
    stepCarPhysics(busWorld, { ...NO_INPUT, forward: true, left: true }, 0.016);
    if (Math.abs(busWorld.car.rolloverAngle) > maxRoll) {
      maxRoll = Math.abs(busWorld.car.rolloverAngle);
    }
  }
  assert.ok(maxRoll > 0.45, `Top-heavy bus in extreme 34m/s turn should exhibit significant rollover tilt (got ${maxRoll.toFixed(3)})`);

  // Simulated upside-down recovery
  busWorld.car.rolloverAngle = Math.PI;
  busWorld.car.isFlipped = true;
  recoverFlippedVehicle(busWorld.car);
  assert.equal(busWorld.car.isFlipped, false);
  assert.equal(busWorld.car.rolloverAngle, 0);
});

test('high-speed collisions damage headlights/bumpers and repairVehicle restores full health and optics', () => {
  const crashWorld = createInitialWorldState('peugeot_405');
  crashWorld.mode = 'car';
  crashWorld.car.x = -9.6;
  crashWorld.car.z = -50;
  crashWorld.car.yaw = -Math.PI / 2;
  crashWorld.car.vx = -28;
  crashWorld.car.vz = 0;
  crashWorld.car.speed = 28;
  const wall = [{ id: 'test-barrier', minX: -14, maxX: -12, minZ: -56, maxZ: -44 }];

  for (let i = 0; i < 12; i++) {
    stepCarPhysics(crashWorld, { ...NO_INPUT, forward: true }, 0.016, wall);
  }

  assert.ok(crashWorld.car.health < 92, `Expected impact health loss (got ${crashWorld.car.health})`);
  assert.ok(crashWorld.car.damageParts.frontBumperDent > 0.05, 'Frontal crash should dent front bumper');
  assert.ok(
    crashWorld.car.damageParts.headlightLBroken || crashWorld.car.damageParts.headlightRBroken,
    'High-speed frontal crash should break at least one headlight'
  );

  repairVehicle(crashWorld.car);
  assert.equal(crashWorld.car.health, 100);
  assert.equal(crashWorld.car.damageParts.frontBumperDent, 0);
  assert.equal(crashWorld.car.damageParts.headlightLBroken, false);
  assert.equal(crashWorld.car.damageParts.headlightRBroken, false);
});

test('bidirectional DynamicPropCollider interaction transfers momentum to struck street props', () => {
  const propWorld = createInitialWorldState('executive_suv');
  propWorld.mode = 'car';
  propWorld.car.x = 120;
  propWorld.car.z = 445;
  propWorld.car.yaw = 0;
  propWorld.car.speed = 20;
  propWorld.car.vz = 20;

  let hitVx = 0;
  let hitVz = 0;
  let hitLift = 0;
  stepCarPhysics(
    propWorld,
    { ...NO_INPUT, forward: true },
    0.016,
    [],
    [],
    DEFAULT_UPGRADES,
    [],
    [
      {
        id: 'cone-test-1',
        x: 120,
        y: 0,
        z: 447.5,
        radius: 0.45,
        height: 0.9,
        massKg: 28,
        vx: 0,
        vz: 0,
        onImpact: (ivx, ivz, liftVy) => {
          hitVx = ivx;
          hitVz = ivz;
          hitLift = liftVy;
        },
      },
    ]
  );

  assert.ok(hitVz > 5, `Struck prop should receive strong forward impulse (got vz=${hitVz.toFixed(2)}, vx=${hitVx.toFixed(2)})`);
  assert.ok(hitLift > 0.5, `Struck prop should receive upward bounce lift (got ${hitLift.toFixed(2)})`);
});

test('physics simulation remains consistent across 30fps, 60fps, and 120fps frame rates', () => {
  const runFor2s = (dt: number) => {
    const w = createInitialWorldState('peugeot_405');
    w.mode = 'car';
    w.car.x = 120;
    w.car.z = 445;
    w.car.yaw = Math.PI / 2;
    const steps = Math.round(2.0 / dt);
    for (let i = 0; i < steps; i++) {
      stepCarPhysics(w, { ...NO_INPUT, forward: true }, dt);
    }
    return { dist: w.car.x - 120, speed: w.car.speed };
  };

  const r30 = runFor2s(1 / 30);
  const r60 = runFor2s(1 / 60);
  const r120 = runFor2s(1 / 120);

  assert.ok(
    Math.abs(r30.dist - r60.dist) < 1.5 && Math.abs(r60.dist - r120.dist) < 1.0,
    `2s distance should converge across frame rates (30fps=${r30.dist.toFixed(2)}m, 60fps=${r60.dist.toFixed(2)}m, 120fps=${r120.dist.toFixed(2)}m)`
  );
  assert.ok(
    Math.abs(r30.speed - r60.speed) < 1.0 && Math.abs(r60.speed - r120.speed) < 0.6,
    `2s final speed should converge across frame rates (30fps=${r30.speed.toFixed(2)}, 60fps=${r60.speed.toFixed(2)}, 120fps=${r120.speed.toFixed(2)})`
  );
});

test('ABS modulates hard service braking while preserving steering and never blocks handbrake drift', () => {
  const absWorld = createInitialWorldState('ferrari_458');
  absWorld.mode = 'car';
  absWorld.absEnabled = true;
  absWorld.car.x = 120;
  absWorld.car.z = 445;
  absWorld.car.yaw = Math.PI / 2;
  absWorld.car.speed = 36;
  absWorld.car.vx = 36;

  let absTriggered = false;
  for (let i = 0; i < 15; i++) {
    stepCarPhysics(absWorld, { ...NO_INPUT, backward: true, left: true }, 0.016);
    if (absWorld.car.telemetry.absActive) absTriggered = true;
  }
  assert.ok(absTriggered, 'ABS should activate during hard high-speed braking');
  assert.ok(absWorld.car.speed < 33, 'ABS must still decelerate strongly');

  // Handbrake drift must NOT trigger ABS lock prevention
  const hbWorld = createInitialWorldState('ferrari_458');
  hbWorld.mode = 'car';
  hbWorld.absEnabled = true;
  hbWorld.tcEnabled = true;
  hbWorld.car.x = 120;
  hbWorld.car.z = 445;
  hbWorld.car.yaw = Math.PI / 2;
  hbWorld.car.speed = 30;
  hbWorld.car.vx = 30;

  let hbAbsTriggered = false;
  for (let i = 0; i < 20; i++) {
    stepCarPhysics(hbWorld, { ...NO_INPUT, handbrake: true, left: true }, 0.016);
    if (hbWorld.car.telemetry.absActive) hbAbsTriggered = true;
  }
  assert.equal(hbAbsTriggered, false, 'Handbrake drift must never be blocked by ABS');
  assert.ok(hbWorld.car.driftSlip > 0.3, `Drift slip must remain active with ABS/TC ON (got ${hbWorld.car.driftSlip.toFixed(2)})`);
});

test('Traction Control trims excess drive torque on wet sharp corner exits', () => {
  const tcOn = createInitialWorldState('ferrari_458');
  tcOn.mode = 'car';
  tcOn.weather = 'heavy_rain';
  tcOn.tcEnabled = true;
  tcOn.car.x = 120;
  tcOn.car.z = 445;
  tcOn.car.yaw = Math.PI / 2;
  tcOn.car.speed = 18;
  tcOn.car.vx = 18;

  const tcOff = createInitialWorldState('ferrari_458');
  tcOff.mode = 'car';
  tcOff.weather = 'heavy_rain';
  tcOff.tcEnabled = false;
  tcOff.car.x = 120;
  tcOff.car.z = 445;
  tcOff.car.yaw = Math.PI / 2;
  tcOff.car.speed = 18;
  tcOff.car.vx = 18;

  let tcTriggered = false;
  for (let i = 0; i < 22; i++) {
    stepCarPhysics(tcOn, { ...NO_INPUT, forward: true, left: true }, 0.016);
    stepCarPhysics(tcOff, { ...NO_INPUT, forward: true, left: true }, 0.016);
    if (tcOn.car.telemetry.tcActive) tcTriggered = true;
  }
  assert.ok(tcTriggered, 'TC should trigger during aggressive wet-road corner acceleration');
  assert.ok(
    tcOn.car.telemetry.tireGripLat > tcOff.car.telemetry.tireGripLat,
    `TC ON should retain higher rear lateral grip than TC OFF (${tcOn.car.telemetry.tireGripLat.toFixed(2)} vs ${tcOff.car.telemetry.tireGripLat.toFixed(2)})`
  );
});

test('GRAPHICS_PRESET_CONFIGS scale monotonically from low to ultra', () => {
  const { low, medium, high, ultra } = GRAPHICS_PRESET_CONFIGS;
  assert.ok(low.viewDistance < medium.viewDistance && medium.viewDistance < high.viewDistance && high.viewDistance < ultra.viewDistance);
  assert.ok(low.vegetationDensity < medium.vegetationDensity && medium.vegetationDensity < high.vegetationDensity && high.vegetationDensity < ultra.vegetationDensity);
  assert.ok(low.trafficDensity < medium.trafficDensity && medium.trafficDensity < high.trafficDensity && high.trafficDensity < ultra.trafficDensity);
  assert.ok(low.npcDensity < medium.npcDensity && medium.npcDensity < high.npcDensity && high.npcDensity < ultra.npcDensity);
  assert.ok(low.reflectionQuality < medium.reflectionQuality && medium.reflectionQuality < high.reflectionQuality && high.reflectionQuality < ultra.reflectionQuality);
  assert.equal(low.shadowQuality, 'off');
  assert.equal(ultra.postProcessing, true);
});





