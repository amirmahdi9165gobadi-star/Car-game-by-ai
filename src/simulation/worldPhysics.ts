import { getUpgradedVehicleStats } from '../engine/saveSystem';
import { SpatialHashGrid, type SpatialAABB } from '../engine/spatialGrid';
import {
  DEFAULT_UPGRADES,
  VEHICLE_SPECS,
  type CameraMode,
  type RegionId,
  type SurfaceType,
  type TransmissionMode,
  type VehicleId,
  type VehicleUpgrades,
  type WeatherMode,
} from '../types/game';
import {
  OPEN_WORLD_BOUNDS,
  getRegionAt,
  getSurfaceFriction,
  getSurfaceType,
  getTerrainHeight,
  getTerrainNormal,
} from '../world/terrainMath';

export type PlayMode = 'foot' | 'car';
export type CarCameraMode = CameraMode;

export interface Vec2 {
  x: number;
  z: number;
}

export type AABBCollider = SpatialAABB;

export interface TrafficCollider {
  x: number;
  z: number;
  yaw?: number;
  radius: number;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
  yaw: number;
  pitch: number;
  walkDistance: number;
  bobPhase: number;
  isSprinting: boolean;
  inWater: boolean;
}

export interface CarState {
  instanceId: string;
  vehicleId: VehicleId;
  x: number;
  y: number;
  z: number;
  vy: number;
  vx: number; // World X velocity m/s
  vz: number; // World Z velocity m/s
  yaw: number; // Radians, 0 = nose pointing +Z
  pitch: number; // Chassis terrain pitch (radians)
  roll: number; // Chassis terrain roll / bike lean (radians)
  speed: number; // Signed forward speed along heading m/s
  lateralSpeed: number; // Lateral slide velocity m/s
  driftSlip: number; // 0..1 normalized tire slip intensity (audio/particles)
  steerAngle: number;
  wheelSpin: number;
  wheelCompress: [number, number, number, number]; // FL, FR, RL, RR
  grounded: boolean;
  airtimeSec: number;
  doorOpen: number;
  doorTargetOpen: boolean;
  headlightsOn: boolean;
  sirenOn: boolean;
  braking: boolean;
  reversing: boolean;
  rpmNorm: number; // 0..1
  gear: number; // -1 = R, 0 = N, 1..6 = forward gears
  pitchSpring: number;
  rollSpring: number;
  fuel: number; // 0..100
  health: number; // 0..100
  surface: SurfaceType;
  regionId: RegionId;
}

export interface WorldState {
  selectedVehicle: VehicleId;
  activeVehicleIndex: number;
  vehicles: CarState[];
  mode: PlayMode;
  carCameraMode: CarCameraMode;
  transmission: TransmissionMode;
  weather: WeatherMode;
  gateOpen: number;
  gateTargetOpen: boolean;
  player: PlayerState;
  car: CarState; // Always points to vehicles[activeVehicleIndex]
  lastCrashIntensity: number; // 0..1 impulse event consumed by audio/camera trauma
  lastAirtimeSec: number;
  distanceAccumM: number;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  handbrake: boolean;
  jump?: boolean;
  shiftUp?: boolean;
  shiftDown?: boolean;
  analogX?: number;
  analogZ?: number;
}

export const COURTYARD_BOUNDS = {
  minX: -5.5,
  maxX: 5.5,
  minZ: -7.5,
  maxZ: 7.5,
  gateMinX: -1.9,
  gateMaxX: 1.9,
  gateZ: -7.5,
};

// Backwards-compatible alias for unit tests referencing outer bounds
export const CITY_WORLD_BOUNDS = OPEN_WORLD_BOUNDS;

export function getCarDimensions(vehicleId: VehicleId) {
  const spec = VEHICLE_SPECS[vehicleId];
  return {
    halfWidth: spec.halfWidth,
    halfLength: spec.halfLength,
    wheelbase: spec.wheelbase,
    wheelRadius: spec.wheelRadius,
    driverDoorLocalX: spec.halfWidth + 0.35,
    driverDoorLocalZ: spec.driverSeatOffset.z,
    driverSeatLocalX: spec.driverSeatOffset.x,
    driverSeatLocalZ: spec.driverSeatOffset.z,
  };
}

// Static courtyard perimeter & yard obstacles (note: house-stairs is now walkable elevation!)
export const STATIC_COLLIDERS: AABBCollider[] = [
  { id: 'planter-bed', minX: 2.35, maxX: 5.5, minZ: -7.5, maxZ: -4.2 },
  { id: 'hose-basin', minX: -4.6, maxX: -2.8, minZ: 6.1, maxZ: 7.5 },
  { id: 'foam-sheet', minX: 5.0, maxX: 5.5, minZ: -2.2, maxZ: 0.4 },
  { id: 'courtyard-wall-east', minX: 5.47, maxX: 5.85, minZ: -7.6, maxZ: 7.8 },
  { id: 'courtyard-wall-west', minX: -5.85, maxX: -5.47, minZ: -7.6, maxZ: 7.8 },
  { id: 'courtyard-house', minX: -17.0, maxX: 17.0, minZ: 7.5, maxZ: 15.3 },
  { id: 'neighbor-west', minX: -16.5, maxX: -6.5, minZ: -7.7, maxZ: 8.5 },
  { id: 'neighbor-east', minX: 6.5, maxX: 16.5, minZ: -7.7, maxZ: 8.5 },
  { id: 'gate-wall-left', minX: 1.95, maxX: 6.0, minZ: -7.8, maxZ: -7.2 },
  { id: 'gate-wall-right', minX: -6.0, maxX: -1.95, minZ: -7.8, maxZ: -7.2 },
  {
    id: 'gate-doors',
    minX: -1.95,
    maxX: 1.95,
    minZ: -7.7,
    maxZ: -7.3,
    blocksGate: true,
  },
];

export function createCarState(
  instanceId: string,
  vehicleId: VehicleId,
  x: number,
  z: number,
  yaw = 0
): CarState {
  const y = getTerrainHeight(x, z);
  return {
    instanceId,
    vehicleId,
    x,
    y,
    z,
    vy: 0,
    vx: 0,
    vz: 0,
    yaw,
    pitch: 0,
    roll: 0,
    speed: 0,
    lateralSpeed: 0,
    driftSlip: 0,
    steerAngle: 0,
    wheelSpin: 0,
    wheelCompress: [0, 0, 0, 0],
    grounded: true,
    airtimeSec: 0,
    doorOpen: 0,
    doorTargetOpen: false,
    headlightsOn: false,
    sirenOn: false,
    braking: false,
    reversing: false,
    rpmNorm: 0.14,
    gear: 0,
    pitchSpring: 0,
    rollSpring: 0,
    fuel: 100,
    health: 100,
    surface: getSurfaceType(x, z),
    regionId: getRegionAt(x, z).id,
  };
}

export interface WorldVehicleSpawn {
  instanceId: string;
  vehicleId: VehicleId;
  x: number;
  z: number;
  yaw: number;
}

export const WORLD_PARKED_SPAWNS: WorldVehicleSpawn[] = [
  { instanceId: 'parked-sports-commercial', vehicleId: 'apex_sports', x: 16, z: -22, yaw: Math.PI / 2 },
  { instanceId: 'parked-pickup-industrial', vehicleId: 'pickup_4x4', x: -235, z: 165, yaw: 0.4 },
  { instanceId: 'parked-suv-hills', vehicleId: 'executive_suv', x: -245, z: -228, yaw: 1.2 },
  { instanceId: 'parked-rally-circuit', vehicleId: 'rally_gt', x: 360, z: -210, yaw: 0 },
  { instanceId: 'parked-police-downtown', vehicleId: 'police_interceptor', x: -12, z: -132, yaw: Math.PI },
  { instanceId: 'parked-taxi-airport', vehicleId: 'city_taxi', x: 90, z: 398, yaw: Math.PI / 2 },
  { instanceId: 'parked-bike-coast', vehicleId: 'superbike_r', x: -508, z: -40, yaw: 0 },
];

export function createInitialWorldState(selectedVehicle: VehicleId = 'ferrari_458'): WorldState {
  const homeCar = createCarState('player-home', selectedVehicle, 0.12, -0.35, 0);
  const parked = WORLD_PARKED_SPAWNS.map((s) =>
    createCarState(s.instanceId, s.vehicleId, s.x, s.z, s.yaw)
  );
  const vehicles = [homeCar, ...parked];

  return {
    selectedVehicle,
    activeVehicleIndex: 0,
    vehicles,
    mode: 'foot',
    carCameraMode: 'chase',
    transmission: 'auto',
    weather: 'clear',
    gateOpen: 0,
    gateTargetOpen: false,
    player: {
      x: 2.35,
      y: 0,
      z: 1.65,
      vy: 0,
      grounded: true,
      yaw: -2.28,
      pitch: -0.08,
      walkDistance: 0,
      bobPhase: 0,
      isSprinting: false,
      inWater: false,
    },
    car: homeCar,
    lastCrashIntensity: 0,
    lastAirtimeSec: 0,
    distanceAccumM: 0,
  };
}

export function getWalkableGroundHeight(x: number, z: number): number {
  const baseH = getTerrainHeight(x, z);
  // Courtyard front staircase steps up cleanly toward the balcony landing
  if (x >= 1.9 && x <= 5.4 && z >= 5.5 && z <= 7.45) {
    const t = Math.max(0, Math.min(1, (z - 5.5) / 1.8));
    return Math.max(baseH, t * 1.15);
  }
  return baseH;
}

export function getDriverDoorWorldPos(car: CarState, vehicleId?: VehicleId): Vec2 {
  const dims = getCarDimensions(vehicleId ?? car.vehicleId);
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  return {
    x: car.x + dims.driverDoorLocalX * cos + dims.driverDoorLocalZ * sin,
    z: car.z - dims.driverDoorLocalX * sin + dims.driverDoorLocalZ * cos,
  };
}

export function getDriverSeatWorldPos(car: CarState, vehicleId?: VehicleId): Vec2 {
  const dims = getCarDimensions(vehicleId ?? car.vehicleId);
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  return {
    x: car.x + dims.driverSeatLocalX * cos + dims.driverSeatLocalZ * sin,
    z: car.z - dims.driverSeatLocalX * sin + dims.driverSeatLocalZ * cos,
  };
}

export function canEnterCar(player: PlayerState, car: CarState, vehicleId?: VehicleId): boolean {
  const doorPos = getDriverDoorWorldPos(car, vehicleId ?? car.vehicleId);
  const distToDoor = Math.hypot(player.x - doorPos.x, player.z - doorPos.z);
  const distToCar = Math.hypot(player.x - car.x, player.z - car.z);
  return (distToDoor <= 2.95 || distToCar <= 3.45) && Math.abs(player.y - car.y) < 2.2;
}

export function findNearestEnterableVehicle(world: WorldState): number {
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < world.vehicles.length; i++) {
    const v = world.vehicles[i];
    if (!canEnterCar(world.player, v, v.vehicleId)) continue;
    const d = Math.hypot(world.player.x - v.x, world.player.z - v.z);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function isNearGate(player: PlayerState, car: CarState, mode: PlayMode): boolean {
  const px = mode === 'car' ? car.x : player.x;
  const pz = mode === 'car' ? car.z : player.z;
  return Math.abs(px) < 3.8 && Math.abs(pz - COURTYARD_BOUNDS.gateZ) < 4.6;
}

function resolveCircleVsAABB(x: number, z: number, radius: number, box: AABBCollider): Vec2 {
  const closestX = Math.max(box.minX, Math.min(x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x, z };
  }

  const dist = Math.sqrt(distSq);
  if (dist > 1e-5) {
    const overlap = radius - dist;
    return {
      x: x + (dx / dist) * overlap,
      z: z + (dz / dist) * overlap,
    };
  }

  const leftPen = Math.abs(x - box.minX);
  const rightPen = Math.abs(box.maxX - x);
  const topPen = Math.abs(z - box.minZ);
  const bottomPen = Math.abs(box.maxZ - z);
  const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
  if (minPen === leftPen) return { x: box.minX - radius, z };
  if (minPen === rightPen) return { x: box.maxX + radius, z };
  if (minPen === topPen) return { x, z: box.minZ - radius };
  return { x, z: box.maxZ + radius };
}

function resolveCircleVsCircle(x: number, z: number, radius: number, cx: number, cz: number, cradius: number): Vec2 {
  const dx = x - cx;
  const dz = z - cz;
  const minDist = radius + cradius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return { x, z };
  const dist = Math.max(0.001, Math.sqrt(distSq));
  const push = minDist - dist;
  return { x: x + (dx / dist) * push, z: z + (dz / dist) * push };
}

function resolveCircleVsOrientedCar(x: number, z: number, radius: number, car: CarState): Vec2 {
  const dims = getCarDimensions(car.vehicleId);
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  const dx = x - car.x;
  const dz = z - car.z;
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;

  const res = resolveCircleVsAABB(localX, localZ, radius, {
    id: 'car-body',
    minX: -dims.halfWidth,
    maxX: dims.halfWidth,
    minZ: -dims.halfLength,
    maxZ: dims.halfLength,
  });

  if (res.x === localX && res.z === localZ) {
    return { x, z };
  }

  return {
    x: car.x + res.x * cos + res.z * sin,
    z: car.z - res.x * sin + res.z * cos,
  };
}

function clampToWorldBounds(x: number, z: number, radius: number, gateOpen: number): Vec2 {
  let nx = Math.max(OPEN_WORLD_BOUNDS.minX + radius, Math.min(OPEN_WORLD_BOUNDS.maxX - radius, x));
  let nz = Math.max(OPEN_WORLD_BOUNDS.minZ + radius, Math.min(OPEN_WORLD_BOUNDS.maxZ - radius, z));

  const insideCourtyardFootprint = Math.abs(nx) < 5.55 && nz > COURTYARD_BOUNDS.gateZ - 0.1 && nz < 7.65;
  if (insideCourtyardFootprint && gateOpen < 0.65) {
    nx = Math.max(COURTYARD_BOUNDS.minX + radius, Math.min(COURTYARD_BOUNDS.maxX - radius, nx));
    nz = Math.max(COURTYARD_BOUNDS.minZ + radius, Math.min(COURTYARD_BOUNDS.maxZ - radius, nz));
  }

  return { x: nx, z: nz };
}

const _nearbyCollidersScratch: SpatialAABB[] = [];

export function stepPlayerMovement(
  world: WorldState,
  input: InputState,
  dt: number,
  extraCollidersOrGrid: AABBCollider[] | SpatialHashGrid = []
): void {
  if (world.mode !== 'foot') return;

  const digitalZ = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const digitalX = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const moveZ = Math.max(-1, Math.min(1, digitalZ + (input.analogZ ?? 0)));
  const moveX = Math.max(-1, Math.min(1, digitalX + (input.analogX ?? 0)));

  const mag = Math.hypot(moveX, moveZ);
  world.player.isSprinting = mag > 0.1 && Boolean(input.sprint);

  if (mag > 0.05) {
    const clampedMag = Math.min(1, mag);
    const normX = moveX / mag;
    const normZ = moveZ / mag;
    const waterSlow = world.player.inWater ? 0.56 : 1.0;
    const baseSpeed = (input.sprint ? 6.8 : 3.9) * waterSlow;
    const speed = baseSpeed * clampedMag;

    const sin = Math.sin(world.player.yaw);
    const cos = Math.cos(world.player.yaw);

    const vx = (sin * normZ + cos * normX) * speed;
    const vz = (cos * normZ - sin * normX) * speed;

    world.player.x += vx * dt;
    world.player.z += vz * dt;
    world.player.walkDistance += speed * dt;
    world.player.bobPhase = world.player.walkDistance * 2.8;
  }

  // Jump & vertical terrain gravity
  const groundY = getWalkableGroundHeight(world.player.x, world.player.z);
  world.player.inWater = groundY < -0.5;
  const minFloorY = Math.max(-0.55, groundY);

  if (input.jump && world.player.grounded && !world.player.inWater) {
    world.player.vy = 5.4;
    world.player.grounded = false;
  }

  if (!world.player.grounded || world.player.y > minFloorY + 0.01) {
    world.player.vy -= 14.5 * dt;
    world.player.y += world.player.vy * dt;
    if (world.player.y <= minFloorY) {
      world.player.y = minFloorY;
      world.player.vy = 0;
      world.player.grounded = true;
    }
  } else {
    world.player.y = minFloorY;
    world.player.vy = 0;
    world.player.grounded = true;
  }

  const playerRadius = 0.34;

  for (const box of STATIC_COLLIDERS) {
    if (box.blocksGate && world.gateOpen > 0.65) continue;
    const resolved = resolveCircleVsAABB(world.player.x, world.player.z, playerRadius, box);
    world.player.x = resolved.x;
    world.player.z = resolved.z;
  }

  const nearby =
    extraCollidersOrGrid instanceof SpatialHashGrid
      ? extraCollidersOrGrid.queryRadius(world.player.x, world.player.z, 8, _nearbyCollidersScratch)
      : extraCollidersOrGrid;

  for (let i = 0; i < nearby.length; i++) {
    const resolved = resolveCircleVsAABB(world.player.x, world.player.z, playerRadius, nearby[i]);
    world.player.x = resolved.x;
    world.player.z = resolved.z;
  }

  for (let i = 0; i < world.vehicles.length; i++) {
    const v = world.vehicles[i];
    if (Math.hypot(world.player.x - v.x, world.player.z - v.z) > 6) continue;
    const carResolved = resolveCircleVsOrientedCar(world.player.x, world.player.z, playerRadius, v);
    world.player.x = carResolved.x;
    world.player.z = carResolved.z;
  }

  const bounded = clampToWorldBounds(world.player.x, world.player.z, playerRadius, world.gateOpen);
  world.player.x = bounded.x;
  world.player.z = bounded.z;
}

const GEAR_RATIOS = [0, 3.1, 2.05, 1.46, 1.12, 0.89, 0.74]; // N + Gears 1..6

export function stepCarPhysics(
  world: WorldState,
  input: InputState,
  dt: number,
  extraCollidersOrGrid: AABBCollider[] | SpatialHashGrid = [],
  trafficCars: TrafficCollider[] = [],
  upgrades: VehicleUpgrades = DEFAULT_UPGRADES
): void {
  const car = world.car;
  const spec = VEHICLE_SPECS[car.vehicleId];
  const tuned = getUpgradedVehicleStats(car.vehicleId, upgrades);

  world.lastCrashIntensity = 0;

  // Smoothly animate driver door & courtyard gate
  const targetDoor = car.doorTargetOpen ? 1 : 0;
  car.doorOpen += (targetDoor - car.doorOpen) * (1 - Math.exp(-7.5 * dt));

  const targetGate = world.gateTargetOpen ? 1 : 0;
  world.gateOpen += (targetGate - world.gateOpen) * (1 - Math.exp(-3.5 * dt));

  if (world.mode === 'car' && Math.abs(car.speed) > 1.2 && car.doorTargetOpen) {
    car.doorTargetOpen = false;
  }

  // Keep car velocity synced cleanly with scalar speed if mutated externally (tests/reset)
  const sinInit = Math.sin(car.yaw);
  const cosInit = Math.cos(car.yaw);
  if (Math.abs(car.vx) < 1e-4 && Math.abs(car.vz) < 1e-4 && Math.abs(car.speed) > 1e-3) {
    car.vx = sinInit * car.speed;
    car.vz = cosInit * car.speed;
  }

  const isDriving = world.mode === 'car';
  const rawZ = Math.max(-1, Math.min(1, (input.forward ? 1 : 0) - (input.backward ? 1 : 0) + (input.analogZ ?? 0)));
  const hasFuel = car.fuel > 0.2;
  const throttle = isDriving && hasFuel && rawZ > 0.08 ? rawZ : 0;
  const brakeInput = isDriving && rawZ < -0.08 ? -rawZ : 0;
  const rawSteer = Math.max(-1, Math.min(1, (input.left ? 1 : 0) - (input.right ? 1 : 0) + (input.analogX ?? 0)));
  const steerInput = isDriving ? rawSteer : 0;

  // Determine surface & friction under chassis center
  car.surface = getSurfaceType(car.x, car.z, world.weather);
  car.regionId = getRegionAt(car.x, car.z).id;
  const { grip: surfaceGrip, rollingDrag } = getSurfaceFriction(
    car.surface,
    tuned.offroadCapability
  );

  // Compute current forward & lateral velocity components in vehicle local frame
  let forwardVel = car.vx * sinInit + car.vz * cosInit;
  let lateralVel = car.vx * cosInit - car.vz * sinInit;
  const speedFrac = Math.min(1, Math.abs(forwardVel) / tuned.topSpeedMs);

  // Speed-sensitive steering limit so highway runs remain smooth
  const dynamicMaxSteer = spec.maxSteerRad * (1 - speedFrac * 0.56);
  const targetSteer = steerInput * dynamicMaxSteer;
  const steerRate = Math.abs(steerInput) > 0.05 ? 6.5 : 8.5;
  car.steerAngle += (targetSteer - car.steerAngle) * (1 - Math.exp(-steerRate * dt));

  // Gearbox logic (Automatic 6-speed or Manual)
  if (world.transmission === 'manual' && isDriving) {
    if (input.shiftUp) car.gear = Math.min(6, car.gear + 1);
    if (input.shiftDown) car.gear = Math.max(-1, car.gear - 1);
    if (car.gear === 0 && throttle > 0) car.gear = 1;
  } else {
    if (forwardVel < -0.25) car.gear = -1;
    else if (Math.abs(forwardVel) < 0.35 && throttle === 0) car.gear = 0;
    else {
      const f = Math.min(0.99, Math.max(0, forwardVel / tuned.topSpeedMs));
      car.gear = Math.min(6, Math.max(1, Math.floor(f * 6) + 1));
    }
  }

  // Torque curve from gear & speed
  let gearTorqueMult = 1.0;
  if (world.transmission === 'manual' && car.gear >= 1) {
    const gearMin = ((car.gear - 1) / 6) * tuned.topSpeedMs * 0.72;
    const gearMax = (car.gear / 6) * tuned.topSpeedMs * 1.06;
    if (forwardVel > gearMax) gearTorqueMult = 0.08;
    else if (forwardVel < gearMin * 0.6) gearTorqueMult = 0.65;
    else gearTorqueMult = 0.75 + (GEAR_RATIOS[car.gear] / 3.1) * 0.48;
  } else {
    gearTorqueMult = Math.max(0.24, 1.12 - speedFrac * 0.68);
  }

  let longAccel = 0;
  car.braking = false;

  if (car.grounded) {
    if (isDriving && input.handbrake) {
      car.braking = true;
      const hbDecel = tuned.brakeRate * 0.85 * surfaceGrip;
      longAccel = forwardVel > 0.2 ? -hbDecel : forwardVel < -0.2 ? hbDecel : 0;
    } else if (throttle > 0) {
      if (forwardVel < -0.3) {
        car.braking = true;
        longAccel = tuned.brakeRate * throttle * surfaceGrip;
      } else {
        const driveCap = car.gear === -1 ? -6.5 : tuned.engineForce * gearTorqueMult * Math.min(1.05, surfaceGrip + 0.12);
        longAccel = driveCap * throttle;
        car.fuel = Math.max(0, car.fuel - throttle * 0.032 * dt);
      }
    } else if (brakeInput > 0) {
      if (forwardVel > 0.35) {
        car.braking = true;
        longAccel = -tuned.brakeRate * brakeInput * surfaceGrip;
      } else {
        longAccel = -5.6 * brakeInput * Math.min(1.0, surfaceGrip + 0.1);
      }
    } else {
      // Natural engine braking + coasting
      const coastDecel = 1.85 + Math.abs(forwardVel) * 0.04;
      if (Math.abs(forwardVel) > 0.05) {
        longAccel = -Math.sign(forwardVel) * coastDecel;
      } else {
        forwardVel = 0;
      }
    }

    // Aerodynamic drag & surface rolling resistance (F = drag * v^2 / mass + rolling)
    const speedSq = forwardVel * Math.abs(forwardVel);
    const aeroDrag = (spec.dragCoeff * 1.15 * speedSq) / Math.max(200, spec.massKg);
    const rolling = rollingDrag * 22.0 * Math.sign(forwardVel);
    longAccel -= aeroDrag + (Math.abs(forwardVel) > 0.1 ? rolling : 0);

    forwardVel += longAccel * dt;
    forwardVel = Math.max(-9.5, Math.min(tuned.topSpeedMs, forwardVel));
  }

  // Lateral tire friction + Drift physics
  const handbrakeSlide = isDriving && input.handbrake;
  const effectiveGrip =
    tuned.gripFactor *
    surfaceGrip *
    (handbrakeSlide ? 0.24 : 1.0) *
    (spec.drivetrain === 'RWD' && throttle > 0.7 && Math.abs(car.steerAngle) > 0.22 ? 0.76 : 1.0);

  if (car.grounded && Math.abs(forwardVel) > 0.15) {
    // Ackermann yaw turn rate scaled by tire grip & drift oversteer boost
    const driftYawBoost = handbrakeSlide ? 1.42 : 1.0 + Math.min(0.32, Math.abs(lateralVel) * 0.035);
    const baseAngularVel = (forwardVel / spec.wheelbase) * Math.tan(car.steerAngle) * driftYawBoost;
    const gripAuthority = Math.min(1.0, effectiveGrip * 0.92);
    car.yaw += baseAngularVel * gripAuthority * dt;
  }

  // Convert local forward/lateral velocity back into world space while decaying lateral slip
  const sinNew = Math.sin(car.yaw);
  const cosNew = Math.cos(car.yaw);

  if (car.grounded) {
    // Re-project existing world velocity onto new car heading so inertia carries during drifts!
    const prevWorldVx = forwardVel * sinInit + lateralVel * cosInit;
    const prevWorldVz = forwardVel * cosInit - lateralVel * sinInit;
    const newFwd = prevWorldVx * sinNew + prevWorldVz * cosNew;
    const newLat = prevWorldVx * cosNew - prevWorldVz * sinNew;

    // Lateral tire scrub damps lateral velocity proportionally to effective grip
    const latScrub = Math.exp(-effectiveGrip * 7.8 * dt);
    lateralVel = newLat * latScrub;
    // Slight momentum conservation when not sliding excessively
    forwardVel = newFwd + (forwardVel - newFwd) * 0.35;
  }

  car.vx = forwardVel * sinNew + lateralVel * cosNew;
  car.vz = forwardVel * cosNew - lateralVel * sinNew;
  car.speed = forwardVel;
  car.lateralSpeed = lateralVel;
  car.reversing = car.speed < -0.18;

  const slipRatio = Math.abs(lateralVel) / Math.max(4.5, Math.abs(forwardVel) * 0.45 + 3.0);
  car.driftSlip = car.grounded && Math.abs(car.speed) > 3.5
    ? Math.min(1, Math.max(0, (slipRatio - 0.14) * 1.45 + (handbrakeSlide && Math.abs(car.speed) > 6 ? 0.45 : 0)))
    : 0;

  // Integrate world XZ motion & check collisions
  const prevX = car.x;
  const prevZ = car.z;
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  const axleOffset = Math.max(0.7, spec.halfLength * 0.52);
  const carRadius = spec.halfWidth + 0.08;

  const nearbyColliders =
    extraCollidersOrGrid instanceof SpatialHashGrid
      ? extraCollidersOrGrid.queryRadius(car.x, car.z, spec.halfLength + 6, _nearbyCollidersScratch)
      : extraCollidersOrGrid;

  const checkPoint = (cx: number, cz: number): Vec2 => {
    let rx = cx;
    let rz = cz;
    for (const box of STATIC_COLLIDERS) {
      if (box.blocksGate && world.gateOpen > 0.65) continue;
      const r = resolveCircleVsAABB(rx, rz, carRadius, box);
      rx = r.x;
      rz = r.z;
    }
    for (let i = 0; i < nearbyColliders.length; i++) {
      const box = nearbyColliders[i];
      if (box.maxY !== undefined && car.y > box.maxY + 0.2) continue;
      const r = resolveCircleVsAABB(rx, rz, carRadius, box);
      rx = r.x;
      rz = r.z;
    }
    for (let i = 0; i < trafficCars.length; i++) {
      const tc = trafficCars[i];
      const r = resolveCircleVsCircle(rx, rz, carRadius, tc.x, tc.z, tc.radius);
      rx = r.x;
      rz = r.z;
    }
    // Also collide gently with other parked player/world vehicles
    for (let i = 0; i < world.vehicles.length; i++) {
      if (i === world.activeVehicleIndex) continue;
      const other = world.vehicles[i];
      const otherR = VEHICLE_SPECS[other.vehicleId].halfWidth + 0.2;
      const r = resolveCircleVsCircle(rx, rz, carRadius, other.x, other.z, otherR);
      rx = r.x;
      rz = r.z;
    }
    return clampToWorldBounds(rx, rz, carRadius, world.gateOpen);
  };

  const frontX = car.x + sinNew * axleOffset;
  const frontZ = car.z + cosNew * axleOffset;
  const frontResolved = checkPoint(frontX, frontZ);
  car.x += frontResolved.x - frontX;
  car.z += frontResolved.z - frontZ;

  const rearX = car.x - sinNew * axleOffset;
  const rearZ = car.z - cosNew * axleOffset;
  const rearResolved = checkPoint(rearX, rearZ);
  car.x += rearResolved.x - rearX;
  car.z += rearResolved.z - rearZ;

  const pushX = (frontResolved.x - frontX) + (rearResolved.x - rearX);
  const pushZ = (frontResolved.z - frontZ) + (rearResolved.z - rearZ);
  const pushDist = Math.hypot(pushX, pushZ);

  const moved = Math.hypot(car.x - prevX, car.z - prevZ);
  world.distanceAccumM += moved;

  // Normal-projected collision impulse & damage response (allows smooth guardrail glancing)
  if (pushDist > 0.015) {
    const nx = pushX / pushDist;
    const nz = pushZ / pushDist;
    const vIntoWall = -(car.vx * nx + car.vz * nz);
    if (vIntoWall > 0) {
      if (vIntoWall > 4.5) {
        const trauma = Math.min(1, (vIntoWall - 3.5) / 28);
        world.lastCrashIntensity = Math.max(world.lastCrashIntensity, trauma);
        car.health = Math.max(15, car.health - trauma * 5.5);
      }
      car.vx += nx * vIntoWall * 1.12;
      car.vz += nz * vIntoWall * 1.12;
    }
    car.vx *= 0.92;
    car.vz *= 0.92;
    car.speed = car.vx * sinNew + car.vz * cosNew;
  }

  // 4-Wheel Elevation, Pitch, Roll & Airtime Physics
  const hw = spec.trackWidth * 0.45;
  const hl = spec.wheelbase * 0.48;
  const hFL = getTerrainHeight(car.x + cosNew * hw + sinNew * hl, car.z - sinNew * hw + cosNew * hl);
  const hFR = getTerrainHeight(car.x - cosNew * hw + sinNew * hl, car.z + sinNew * hw + cosNew * hl);
  const hRL = getTerrainHeight(car.x + cosNew * hw - sinNew * hl, car.z - sinNew * hw - cosNew * hl);
  const hRR = getTerrainHeight(car.x - cosNew * hw - sinNew * hl, car.z + sinNew * hw - cosNew * hl);
  const groundCenter = (hFL + hFR + hRL + hRR) * 0.25;

  // Gravity & launch off crests/ramps
  const prevGrounded = car.grounded;
  if (car.y > groundCenter + 0.14 || car.vy > 0.4) {
    car.grounded = false;
    car.airtimeSec += dt;
    car.vy -= 14.2 * dt;
    car.y += car.vy * dt;
    if (car.y <= groundCenter) {
      if (car.airtimeSec > 0.45) {
        world.lastAirtimeSec = Math.max(world.lastAirtimeSec, car.airtimeSec);
        world.lastCrashIntensity = Math.max(world.lastCrashIntensity, Math.min(0.85, car.airtimeSec * 0.5));
      }
      car.y = groundCenter;
      car.vy = 0;
      car.grounded = true;
      car.airtimeSec = 0;
      car.pitchSpring = 0.04;
    }
  } else {
    const climbRate = (groundCenter - car.y) / Math.max(dt, 0.008);
    // Allow launching smoothly if crest drops sharply below rising vertical momentum
    if (climbRate < -4.2 && Math.abs(car.speed) > 12) {
      car.grounded = false;
      car.vy = Math.max(-1.0, climbRate * 0.25);
    } else {
      car.y = groundCenter;
      car.vy = Math.max(0, Math.min(12, climbRate));
      car.grounded = true;
      car.airtimeSec = 0;
    }
  }
  void prevGrounded;

  // Compute wheel compression visuals (suspTravel)
  const wheelHeights = [hFL, hFR, hRL, hRR];
  for (let w = 0; w < 4; w++) {
    const diff = Math.max(-0.14, Math.min(0.14, wheelHeights[w] - car.y));
    car.wheelCompress[w] += (diff - car.wheelCompress[w]) * (1 - Math.exp(-16 * dt));
  }

  // Slope pitch & roll
  const terrainNormal = getTerrainNormal(car.x, car.z);
  const slopeFwd = terrainNormal.nx * sinNew + terrainNormal.nz * cosNew;
  const slopeLat = terrainNormal.nx * cosNew - terrainNormal.nz * sinNew;
  const targetSlopePitch = Math.atan2(slopeFwd, terrainNormal.ny) * 0.85;
  const targetSlopeRoll = Math.atan2(slopeLat, terrainNormal.ny) * 0.85;

  car.pitch += (targetSlopePitch - car.pitch) * (1 - Math.exp(-12 * dt));
  car.roll += (targetSlopeRoll - car.roll) * (1 - Math.exp(-12 * dt));

  if (Math.abs(car.speed) > 0.02) {
    car.wheelSpin += (car.speed / spec.wheelRadius) * dt;
  }

  // Multi-gear RPM calculation
  const gearMinFrac = Math.max(0, (Math.max(1, car.gear) - 1) / 6);
  const gearSpan = 1 / 6;
  const inGearNorm = Math.min(1, Math.max(0, (speedFrac - gearMinFrac * 0.78) / (gearSpan * 1.15)));
  const targetRpm = isDriving
    ? Math.min(1, (Math.abs(car.speed) < 0.8 ? 0.16 : 0.28 + inGearNorm * 0.62) + (throttle > 0 ? 0.14 : 0))
    : 0.08;
  car.rpmNorm += (targetRpm - car.rpmNorm) * (1 - Math.exp(-8.0 * dt));

  // Dynamic weight transfer pitch & lateral body roll (motorcycles lean INTO turn!)
  const targetSpringPitch = car.braking
    ? 0.032
    : throttle > 0 && speedFrac < 0.55
      ? -0.022
      : 0;

  const isBike = spec.category === 'motorcycle';
  const targetSpringRoll = isBike
    ? car.steerAngle * Math.min(1.2, Math.abs(car.speed) / 14) * 0.65
    : -car.steerAngle * (car.speed / Math.max(12, tuned.topSpeedMs * 0.48)) * 0.068;

  car.pitchSpring += (targetSpringPitch - car.pitchSpring) * (1 - Math.exp(-9.0 * dt));
  car.rollSpring += (targetSpringRoll - car.rollSpring) * (1 - Math.exp(-9.0 * dt));

  if (world.mode === 'car') {
    const seat = getDriverSeatWorldPos(car, car.vehicleId);
    world.player.x = seat.x;
    world.player.y = car.y;
    world.player.z = seat.z;
  }
}

export function enterCar(world: WorldState, targetIndex?: number): boolean {
  if (world.mode === 'car') return false;
  const idx =
    targetIndex !== undefined
      ? canEnterCar(world.player, world.vehicles[targetIndex], world.vehicles[targetIndex].vehicleId)
        ? targetIndex
        : -1
      : findNearestEnterableVehicle(world);
  if (idx < 0) return false;

  world.activeVehicleIndex = idx;
  world.car = world.vehicles[idx];
  world.selectedVehicle = world.car.vehicleId;
  world.mode = 'car';
  world.car.doorTargetOpen = false;
  const seat = getDriverSeatWorldPos(world.car, world.car.vehicleId);
  world.player.x = seat.x;
  world.player.y = world.car.y;
  world.player.z = seat.z;
  world.player.yaw = world.car.yaw;
  world.player.pitch = -0.06;
  return true;
}

export function exitCar(
  world: WorldState,
  extraCollidersOrGrid: AABBCollider[] | SpatialHashGrid = []
): boolean {
  if (world.mode !== 'car') return false;
  if (Math.abs(world.car.speed) > 4.2) return false;

  world.car.speed = 0;
  world.car.vx = 0;
  world.car.vz = 0;
  world.car.braking = false;
  world.car.reversing = false;
  world.car.driftSlip = 0;
  world.mode = 'foot';
  world.car.doorTargetOpen = true;

  const doorPos = getDriverDoorWorldPos(world.car, world.car.vehicleId);
  let ex = doorPos.x;
  let ez = doorPos.z;
  const playerRadius = 0.34;
  for (const box of STATIC_COLLIDERS) {
    if (box.blocksGate && world.gateOpen > 0.65) continue;
    const r = resolveCircleVsAABB(ex, ez, playerRadius, box);
    ex = r.x;
    ez = r.z;
  }
  const nearby =
    extraCollidersOrGrid instanceof SpatialHashGrid
      ? extraCollidersOrGrid.queryRadius(ex, ez, 8, _nearbyCollidersScratch)
      : extraCollidersOrGrid;
  for (let i = 0; i < nearby.length; i++) {
    const r = resolveCircleVsAABB(ex, ez, playerRadius, nearby[i]);
    ex = r.x;
    ez = r.z;
  }
  const bounded = clampToWorldBounds(ex, ez, playerRadius, world.gateOpen);
  world.player.x = bounded.x;
  world.player.z = bounded.z;
  world.player.y = getWalkableGroundHeight(bounded.x, bounded.z);
  world.player.vy = 0;
  world.player.grounded = true;
  world.player.yaw = world.car.yaw - Math.PI * 0.45;
  world.player.pitch = -0.05;
  return true;
}

export function toggleCarEntry(
  world: WorldState,
  extraCollidersOrGrid: AABBCollider[] | SpatialHashGrid = []
): 'entered' | 'exited' | 'too_far' | 'too_fast' {
  if (world.mode === 'foot') {
    return enterCar(world) ? 'entered' : 'too_far';
  }
  return exitCar(world, extraCollidersOrGrid) ? 'exited' : 'too_fast';
}
