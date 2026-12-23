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
  type WorldMapMode,
} from '../types/game';
import {
  OPEN_WORLD_BOUNDS,
  getRegionAt,
  getSurfaceFriction,
  getSurfaceType,
  getTerrainHeight,
  getTerrainNormal,
  getWaterSurfaceHeight,
} from '../world/terrainMath';
import { getUrmiaTerrainHeight, getUrmiaTerrainNormal } from '../world/urmiaTerrain';
import { getUrmiaRoadSurfaceOffset } from '../world/realUrmiaData';

export type PlayMode = 'foot' | 'car';
export type CarCameraMode = CameraMode;

export interface Vec2 {
  x: number;
  z: number;
}

export type AABBCollider = SpatialAABB;

export interface TrafficCollider {
  id?: number;
  x: number;
  z: number;
  yaw?: number;
  radius: number;
  halfWidth?: number;
  halfLength?: number;
  massKg?: number;
  vx?: number;
  vz?: number;
  onImpact?: (
    impulseVx: number,
    impulseVz: number,
    yawSpinImpulse: number
  ) => void;
}

export interface PedestrianCollider {
  x: number;
  z: number;
  radius: number;
  onImpact?: (impulseVx: number, impulseVz: number, severity: number) => void;
}

export interface DynamicPropCollider {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  massKg: number;
  vx?: number;
  vz?: number;
  onImpact?: (impulseVx: number, impulseVz: number, liftVy: number) => void;
}

export interface VehicleDamageParts {
  headlightLBroken: boolean;
  headlightRBroken: boolean;
  frontBumperDent: number; // 0..1
  rearBumperDent: number; // 0..1
  hoodDent: number; // 0..1
  chassisSkew: number; // -1..1 alignment drift pull
}

export interface PhysicsDebugTelemetry {
  wheelContacts: [boolean, boolean, boolean, boolean];
  wheelGroundY: [number, number, number, number];
  tireGripLong: number;
  tireGripLat: number;
  slipAngleRad: number;
  combinedSlipUtil: number;
  surfaceGripVal: number;
  lastCollisionEvent: string | null;
  absActive?: boolean;
  tcActive?: boolean;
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
  yawRate: number; // Angular yaw velocity rad/s
  pitch: number; // Chassis terrain pitch (radians)
  roll: number; // Chassis terrain roll / bike lean (radians)
  rolloverAngle: number; // Dynamic tip/rollover angle around longitudinal axis (-PI..PI)
  rolloverVel: number;
  isFlipped: boolean;
  flipTimerSec: number;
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
  suspHeave: number; // Sprung chassis vertical displacement (m)
  suspHeaveVel: number;
  suspPitchVel: number;
  suspRollVel: number;
  waterDepth: number; // Depth of river/sea/floodwater under vehicle (m)
  throttle: number;
  longAccel: number;
  turboBoost: number;
  frontLoadFactor: number;
  shiftDipTimer: number;
  fuel: number; // 0..100
  health: number; // 0..100
  damageParts: VehicleDamageParts;
  telemetry: PhysicsDebugTelemetry;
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
  absEnabled?: boolean;
  tcEnabled?: boolean;
  mapMode?: WorldMapMode;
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
  recoverFlip?: boolean;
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

export const CITY_WORLD_BOUNDS = OPEN_WORLD_BOUNDS;
export let URMIA_WORLD_BOUNDS = {
  minX: -6028,
  maxX: 2409,
  minZ: -3312,
  maxZ: 4088,
};

export function setUrmiaWorldBounds(bounds: {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}): void {
  URMIA_WORLD_BOUNDS = { ...bounds };
}

function isUrmiaMode(world?: { mapMode?: WorldMapMode }): boolean {
  return world?.mapMode === 'urmia';
}

function getWorldGroundHeight(world: WorldState, x: number, z: number): number {
  return isUrmiaMode(world)
    ? getUrmiaTerrainHeight(x, z) + getUrmiaRoadSurfaceOffset(x, z)
    : getTerrainHeight(x, z);
}

function getWorldGroundNormal(world: WorldState, x: number, z: number) {
  return isUrmiaMode(world) ? getUrmiaTerrainNormal(x, z) : getTerrainNormal(x, z);
}

function getWorldSurface(world: WorldState, x: number, z: number): SurfaceType {
  if (isUrmiaMode(world)) {
    return world.weather === 'rain' || world.weather === 'heavy_rain' ? 'wet_asphalt' : 'asphalt';
  }
  return getSurfaceType(x, z, world.weather);
}

function getWorldWaterY(world: WorldState, x: number, z: number): number | null {
  return isUrmiaMode(world) ? null : getWaterSurfaceHeight(x, z, world.weather);
}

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

export const STATIC_COLLIDERS: AABBCollider[] = [
  { id: 'planter-bed', minX: 2.35, maxX: 5.5, minZ: -7.5, maxZ: -4.2 },
  { id: 'courtyard-tree-trunk', minX: 4.18, maxX: 4.82, minZ: -6.72, maxZ: -6.08 },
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

export function createEmptyDamageParts(): VehicleDamageParts {
  return {
    headlightLBroken: false,
    headlightRBroken: false,
    frontBumperDent: 0,
    rearBumperDent: 0,
    hoodDent: 0,
    chassisSkew: 0,
  };
}

export function repairVehicle(car: CarState): void {
  car.health = 100;
  car.damageParts = createEmptyDamageParts();
  car.isFlipped = false;
  car.rolloverAngle = 0;
  car.rolloverVel = 0;
  car.flipTimerSec = 0;
  car.telemetry.lastCollisionEvent = null;
}

export function recoverFlippedVehicle(car: CarState): void {
  const groundY = getTerrainHeight(car.x, car.z);
  car.y = Math.max(car.y, groundY + 0.15);
  car.vy = 0;
  car.vx *= 0.2;
  car.vz *= 0.2;
  car.speed *= 0.2;
  car.rolloverAngle = 0;
  car.rolloverVel = 0;
  car.isFlipped = false;
  car.flipTimerSec = 0;
  car.grounded = true;
}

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
    yawRate: 0,
    pitch: 0,
    roll: 0,
    rolloverAngle: 0,
    rolloverVel: 0,
    isFlipped: false,
    flipTimerSec: 0,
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
    suspHeave: 0,
    suspHeaveVel: 0,
    suspPitchVel: 0,
    suspRollVel: 0,
    waterDepth: 0,
    throttle: 0,
    longAccel: 0,
    turboBoost: 0,
    frontLoadFactor: 0.5,
    shiftDipTimer: 0,
    fuel: 100,
    health: 100,
    damageParts: createEmptyDamageParts(),
    telemetry: {
      wheelContacts: [true, true, true, true],
      wheelGroundY: [y, y, y, y],
      tireGripLong: 1.0,
      tireGripLat: 1.0,
      slipAngleRad: 0,
      combinedSlipUtil: 0,
      surfaceGripVal: 1.05,
      lastCollisionEvent: null,
      absActive: false,
      tcActive: false,
    },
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
  { instanceId: 'parked-peugeot-mafi', vehicleId: 'peugeot_405', x: 222, z: -131, yaw: -Math.PI / 2 },
  { instanceId: 'parked-pickup-industrial', vehicleId: 'pickup_4x4', x: -235, z: 165, yaw: 0.4 },
  { instanceId: 'parked-suv-hills', vehicleId: 'executive_suv', x: -245, z: -228, yaw: 1.2 },
  { instanceId: 'parked-rally-circuit', vehicleId: 'rally_gt', x: 360, z: -210, yaw: 0 },
  { instanceId: 'parked-police-downtown', vehicleId: 'police_interceptor', x: -12, z: -132, yaw: Math.PI },
  { instanceId: 'parked-taxi-airport', vehicleId: 'city_taxi', x: 90, z: 398, yaw: Math.PI / 2 },
  { instanceId: 'parked-bike-coast', vehicleId: 'superbike_r', x: -508, z: -40, yaw: 0 },
  { instanceId: 'parked-gt3-circuit', vehicleId: 'gt3_track', x: 356, z: -228, yaw: 0 },
  { instanceId: 'parked-muscle-mafi', vehicleId: 'muscle_classic', x: 185, z: -182, yaw: Math.PI / 2 },
  { instanceId: 'parked-ambulance-downtown', vehicleId: 'ambulance_rescue', x: 48, z: -146, yaw: Math.PI },
  { instanceId: 'parked-ranger-mountain', vehicleId: 'ranger_pickup', x: 136, z: -375, yaw: 0 },
  { instanceId: 'parked-roadster-coast', vehicleId: 'convertible_roadster', x: -504, z: -10, yaw: Math.PI },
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
    absEnabled: true,
    tcEnabled: true,
  };
}

export function getWalkableGroundHeight(x: number, z: number): number {
  const baseH = getTerrainHeight(x, z);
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

function clampToWorldBounds(
  x: number,
  z: number,
  radius: number,
  gateOpen: number,
  mapMode: WorldMapMode = 'titan'
): Vec2 {
  const bounds = mapMode === 'urmia' ? URMIA_WORLD_BOUNDS : OPEN_WORLD_BOUNDS;
  let nx = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, x));
  let nz = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, z));

  if (mapMode !== 'urmia') {
    const insideCourtyardFootprint = Math.abs(nx) < 5.55 && nz > COURTYARD_BOUNDS.gateZ - 0.1 && nz < 7.65;
    if (insideCourtyardFootprint && gateOpen < 0.65) {
      nx = Math.max(COURTYARD_BOUNDS.minX + radius, Math.min(COURTYARD_BOUNDS.maxX - radius, nx));
      nz = Math.max(COURTYARD_BOUNDS.minZ + radius, Math.min(COURTYARD_BOUNDS.maxZ - radius, nz));
    }
  }

  return { x: nx, z: nz };
}

const _nearbyCollidersScratch: SpatialAABB[] = [];

export function stepPlayerMovement(
  world: WorldState,
  input: InputState,
  dt: number,
  extraCollidersOrGrid: AABBCollider[] | SpatialHashGrid = [],
  trafficCars: TrafficCollider[] = [],
  pedestrians: PedestrianCollider[] = [],
  dynamicProps: DynamicPropCollider[] = []
): void {
  if (world.mode !== 'foot') return;

  const prevPx = world.player.x;
  const prevPz = world.player.z;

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
    const slopeNorm = getWorldGroundNormal(world, world.player.x, world.player.z);
    const slopeSlow = slopeNorm.ny < 0.78 ? 0.68 : 1.0;
    const baseSpeed = (input.sprint ? 6.6 : 3.8) * waterSlow * slopeSlow;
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

  const groundNormal = getWorldGroundNormal(world, world.player.x, world.player.z);
  if (groundNormal.ny < 0.56 && world.player.y > 4) {
    world.player.x += groundNormal.nx * 5.2 * dt;
    world.player.z += groundNormal.nz * 5.2 * dt;
  }

  const groundY = isUrmiaMode(world)
    ? getUrmiaTerrainHeight(world.player.x, world.player.z) + getUrmiaRoadSurfaceOffset(world.player.x, world.player.z)
    : getWalkableGroundHeight(world.player.x, world.player.z);
  world.player.inWater = groundY < -0.5;
  const minFloorY = Math.max(-0.55, groundY);

  if (input.jump && world.player.grounded && !world.player.inWater) {
    world.player.vy = 4.65;
    world.player.grounded = false;
  }

  if (!world.player.grounded || world.player.y > minFloorY + 0.01) {
    world.player.vy -= 9.81 * dt;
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

  const playerRadius = 0.36;

  if (!isUrmiaMode(world)) {
    for (const box of STATIC_COLLIDERS) {
      if (box.blocksGate && world.gateOpen > 0.65) continue;
      const resolved = resolveCircleVsAABB(world.player.x, world.player.z, playerRadius, box);
      world.player.x = resolved.x;
      world.player.z = resolved.z;
    }
  }

  const nearby =
    extraCollidersOrGrid instanceof SpatialHashGrid
      ? extraCollidersOrGrid.queryRadius(world.player.x, world.player.z, 8, _nearbyCollidersScratch)
      : extraCollidersOrGrid;

  for (let i = 0; i < nearby.length; i++) {
    const box = nearby[i];
    if (box.maxY !== undefined && world.player.y > box.maxY + 0.15) continue;
    const resolved = resolveCircleVsAABB(world.player.x, world.player.z, playerRadius, box);
    world.player.x = resolved.x;
    world.player.z = resolved.z;
  }

  for (let i = 0; i < world.vehicles.length; i++) {
    const v = world.vehicles[i];
    if (Math.hypot(world.player.x - v.x, world.player.z - v.z) > 6) continue;
    const carResolved = resolveCircleVsOrientedCar(world.player.x, world.player.z, playerRadius + 0.08, v);
    world.player.x = carResolved.x;
    world.player.z = carResolved.z;
  }

  for (let i = 0; i < trafficCars.length; i++) {
    const tc = trafficCars[i];
    if (Math.hypot(world.player.x - tc.x, world.player.z - tc.z) > 5.5) continue;
    const r = resolveCircleVsCircle(world.player.x, world.player.z, playerRadius, tc.x, tc.z, tc.radius);
    world.player.x = r.x;
    world.player.z = r.z;
  }

  for (let i = 0; i < dynamicProps.length; i++) {
    const prop = dynamicProps[i];
    if (Math.abs(world.player.y - prop.y) > 1.8) continue;
    if (Math.hypot(world.player.x - prop.x, world.player.z - prop.z) > playerRadius + prop.radius + 0.4) continue;
    const r = resolveCircleVsCircle(world.player.x, world.player.z, playerRadius, prop.x, prop.z, prop.radius);
    const dx = r.x - world.player.x;
    const dz = r.z - world.player.z;
    const pushDist = Math.hypot(dx, dz);
    if (pushDist > 0.001) {
      const share = prop.massKg / (75 + prop.massKg);
      world.player.x += dx * share;
      world.player.z += dz * share;
      if (prop.onImpact && Math.hypot(world.player.x - prevPx, world.player.z - prevPz) > 0.002) {
        const pvx = (world.player.x - prevPx) / Math.max(dt, 0.008);
        const pvz = (world.player.z - prevPz) / Math.max(dt, 0.008);
        prop.onImpact(pvx * (1 - share) * 1.15, pvz * (1 - share) * 1.15, 0.2);
      }
    }
  }

  for (let i = 0; i < pedestrians.length; i++) {
    const ped = pedestrians[i];
    const dist = Math.hypot(world.player.x - ped.x, world.player.z - ped.z);
    if (dist > playerRadius + ped.radius + 0.1) continue;
    const r = resolveCircleVsCircle(world.player.x, world.player.z, playerRadius, ped.x, ped.z, ped.radius);
    world.player.x = r.x;
    world.player.z = r.z;
    if (ped.onImpact && Math.hypot(world.player.x - prevPx, world.player.z - prevPz) > 0.01) {
      const pvx = (world.player.x - prevPx) / Math.max(dt, 0.008);
      const pvz = (world.player.z - prevPz) / Math.max(dt, 0.008);
      ped.onImpact(pvx * 0.45, pvz * 0.45, 0.18);
    }
  }

  const bounded = clampToWorldBounds(world.player.x, world.player.z, playerRadius, world.gateOpen, world.mapMode);
  world.player.x = bounded.x;
  world.player.z = bounded.z;
}

const GEAR_RATIOS = [0, 3.1, 2.05, 1.46, 1.12, 0.89, 0.74];

export function stepCarPhysics(
  world: WorldState,
  input: InputState,
  dt: number,
  extraCollidersOrGrid: AABBCollider[] | SpatialHashGrid = [],
  trafficCars: TrafficCollider[] = [],
  upgrades: VehicleUpgrades = DEFAULT_UPGRADES,
  pedestrians: PedestrianCollider[] = [],
  dynamicProps: DynamicPropCollider[] = []
): void {
  // Adaptive substepping preserves frame-rate invariance across 30/60/120fps
  if (dt > 0.0185) {
    const steps = Math.min(4, Math.ceil(dt / 0.0167));
    const subDt = dt / steps;
    let peakCrash = 0;
    let peakAir = 0;
    for (let s = 0; s < steps; s++) {
      stepCarPhysicsSingle(
        world,
        s === 0 ? input : { ...input, shiftUp: false, shiftDown: false, recoverFlip: false },
        subDt,
        extraCollidersOrGrid,
        trafficCars,
        upgrades,
        pedestrians,
        dynamicProps
      );
      if (world.lastCrashIntensity > peakCrash) peakCrash = world.lastCrashIntensity;
      if (world.lastAirtimeSec > peakAir) peakAir = world.lastAirtimeSec;
    }
    world.lastCrashIntensity = peakCrash;
    world.lastAirtimeSec = peakAir;
    return;
  }

  stepCarPhysicsSingle(
    world,
    input,
    dt,
    extraCollidersOrGrid,
    trafficCars,
    upgrades,
    pedestrians,
    dynamicProps
  );
}

function stepCarPhysicsSingle(
  world: WorldState,
  input: InputState,
  dt: number,
  extraCollidersOrGrid: AABBCollider[] | SpatialHashGrid,
  trafficCars: TrafficCollider[],
  upgrades: VehicleUpgrades,
  pedestrians: PedestrianCollider[],
  dynamicProps: DynamicPropCollider[]
): void {
  const car = world.car;
  const spec = VEHICLE_SPECS[car.vehicleId];
  const tuned = getUpgradedVehicleStats(car.vehicleId, upgrades);

  world.lastCrashIntensity = 0;

  const targetDoor = car.doorTargetOpen ? 1 : 0;
  car.doorOpen += (targetDoor - car.doorOpen) * (1 - Math.exp(-7.5 * dt));

  const targetGate = world.gateTargetOpen ? 1 : 0;
  world.gateOpen += (targetGate - world.gateOpen) * (1 - Math.exp(-3.5 * dt));

  if (world.mode === 'car' && Math.abs(car.speed) > 1.2 && car.doorTargetOpen) {
    car.doorTargetOpen = false;
  }

  // Manual or automatic flip recovery
  if (car.isFlipped) {
    car.flipTimerSec += dt;
    if (input.recoverFlip || (car.flipTimerSec > 2.6 && Math.hypot(car.vx, car.vz) < 1.2)) {
      recoverFlippedVehicle(car);
    }
  } else {
    car.flipTimerSec = 0;
  }

  const sinInit = Math.sin(car.yaw);
  const cosInit = Math.cos(car.yaw);
  if (Math.abs(car.vx) < 1e-4 && Math.abs(car.vz) < 1e-4 && Math.abs(car.speed) > 1e-3) {
    car.vx = sinInit * car.speed;
    car.vz = cosInit * car.speed;
  }

  // Mechanical health degradation multipliers
  const engineDamageMult = car.health < 75 ? 0.56 + 0.44 * (car.health / 75) : 1.0;
  const brakeDamageMult = car.health < 65 ? 0.65 + 0.35 * (car.health / 65) : 1.0;

  const isDriving = world.mode === 'car' && !car.isFlipped;
  const rawZ = Math.max(-1, Math.min(1, (input.forward ? 1 : 0) - (input.backward ? 1 : 0) + (input.analogZ ?? 0)));
  const hasFuel = car.fuel > 0.2;
  const throttle = isDriving && hasFuel && rawZ > 0.08 ? rawZ : 0;
  const brakeInput = isDriving && rawZ < -0.08 ? -rawZ : 0;
  const rawSteer = Math.max(-1, Math.min(1, (input.left ? 1 : 0) - (input.right ? 1 : 0) + (input.analogX ?? 0)));
  const alignmentPull = Math.abs(car.damageParts.chassisSkew) > 0.04 ? car.damageParts.chassisSkew * 0.042 : 0;
  const steerInput = isDriving ? Math.max(-1, Math.min(1, rawSteer + alignmentPull)) : 0;
  car.throttle = throttle;

  car.surface = getWorldSurface(world, car.x, car.z);
  car.regionId = getRegionAt(car.x, car.z).id;
  const { grip: surfaceGrip, rollingDrag } = getSurfaceFriction(
    car.surface,
    tuned.offroadCapability
  );
  car.telemetry.surfaceGripVal = surfaceGrip;

  const prevCenterGroundH = getWorldGroundHeight(world, car.x, car.z);
  const waterSurfaceY = getWorldWaterY(world, car.x, car.z);
  car.waterDepth = waterSurfaceY !== null ? Math.max(0, waterSurfaceY - prevCenterGroundH) : 0;
  const wadeClearance = spec.wheelRadius + spec.suspensionRest * 0.85;
  const waterSubmerged = Math.min(2.0, car.waterDepth / Math.max(0.32, wadeClearance));

  let forwardVel = car.vx * sinInit + car.vz * cosInit;
  let lateralVel = car.vx * cosInit - car.vz * sinInit;
  const absFwdPre = Math.abs(forwardVel);
  const speedFrac = Math.min(1, absFwdPre / tuned.topSpeedMs);

  const speedHydroplane =
    car.waterDepth > 0.04
      ? Math.min(0.42, Math.max(0, absFwdPre - 9.0) * 0.025 * Math.min(1, car.waterDepth / 0.16))
      : 0;
  const waterGripMult =
    car.waterDepth > 0.03 ? Math.max(0.28, 1.0 - waterSubmerged * 0.42 - speedHydroplane) : 1.0;
  const floodEngineMult =
    car.waterDepth > wadeClearance
      ? Math.max(0.18, 1.0 - (car.waterDepth - wadeClearance) * 1.15)
      : 1.0;

  const longTransfer = Math.max(-0.24, Math.min(0.24, car.longAccel * 0.015));
  car.frontLoadFactor = Math.max(0.28, Math.min(0.74, 0.5 - longTransfer));
  const rearLoadFactor = 1 - car.frontLoadFactor;
  const aeroDownforce =
    1 + speedFrac * speedFrac * (spec.category === 'sports' || spec.category === 'racing' || spec.category === 'supercar' ? 0.36 : 0.14);

  // Speed-sensitive steering with trail-brake and handbrake authority
  const handbrakeActive = isDriving && input.handbrake;
  const highSpeedRatio = Math.min(
    1,
    Math.max(0, absFwdPre - 5.0) / Math.max(12, tuned.topSpeedMs - 5.0)
  );
  const steerSpeedAtten = 1 - Math.pow(highSpeedRatio, 0.92) * 0.68;
  const brakeSteerBoost = isDriving ? brakeInput * 0.38 + (handbrakeActive ? 0.56 : 0) : 0;
  const effectiveSteerMult = Math.min(
    1.06,
    steerSpeedAtten + brakeSteerBoost * (1 - steerSpeedAtten * 0.58)
  );
  const dynamicMaxSteer = spec.maxSteerRad * effectiveSteerMult;
  const targetSteer = steerInput * dynamicMaxSteer;
  const isCounterSteerIntent =
    Math.abs(lateralVel) > 1.5 &&
    Math.sign(steerInput) === Math.sign(lateralVel) &&
    Math.abs(steerInput) > 0.05;
  const activeSteerRate =
    handbrakeActive || brakeInput > 0.25 || isCounterSteerIntent
      ? Math.min(12.0, 8.6 + (handbrakeActive ? 2.4 : brakeInput * 1.8))
      : Math.max(4.8, 7.2 - speedFrac * 1.8);
  const steerRate =
    Math.abs(steerInput) > 0.04 ? activeSteerRate : Math.min(11.0, 7.4 + speedFrac * 3.0);
  car.steerAngle += (targetSteer - car.steerAngle) * (1 - Math.exp(-steerRate * dt));

  const prevGear = car.gear;
  if (car.shiftDipTimer > 0) car.shiftDipTimer = Math.max(0, car.shiftDipTimer - dt);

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
  if (car.gear > prevGear && prevGear >= 1 && car.gear >= 2 && throttle > 0.25) {
    car.shiftDipTimer = 0.075;
  }

  const hasTurbo = spec.engineProfile === 'rally_turbo' || spec.engineProfile === 'v8_exotic';
  const targetBoost =
    hasTurbo && throttle > 0.35 && car.rpmNorm > 0.32
      ? throttle * Math.min(1, car.rpmNorm * 1.15)
      : 0;
  car.turboBoost +=
    (targetBoost - car.turboBoost) * (1 - Math.exp(-(targetBoost > car.turboBoost ? 3.2 : 6.8) * dt));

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
  const shiftPowerMult = car.shiftDipTimer > 0 ? 0.52 : 1.0 + car.turboBoost * 0.09;
  const drivetrainTractionBias =
    spec.drivetrain === 'AWD'
      ? 1.06
      : spec.drivetrain === 'RWD'
        ? 0.92 + rearLoadFactor * 0.24
        : 0.92 + car.frontLoadFactor * 0.18;

  let longAccel = 0;
  car.braking = false;
  car.telemetry.absActive = false;
  car.telemetry.tcActive = false;
  const absOn = world.absEnabled !== false;
  const tcOn = world.tcEnabled !== false;
  const peakTireAccelG = Math.max(
    5.5,
    tuned.gripFactor * surfaceGrip * waterGripMult * aeroDownforce * 9.81
  );

  if (car.isFlipped && car.grounded) {
    // Inverted roof scrape bleed
    const scrapeDecel = 9.5 + absFwdPre * 0.18;
    if (absFwdPre > 0.25) longAccel = -Math.sign(forwardVel) * scrapeDecel;
    else forwardVel = 0;
    car.longAccel = longAccel;
    forwardVel += longAccel * dt;
    lateralVel *= Math.exp(-6.0 * dt);
  } else if (car.grounded) {
    if (handbrakeActive) {
      // Handbrake intentionally locks rear tires for drift initiation (never blocked by ABS/TC)
      car.braking = true;
      const hbRate = absFwdPre > 2.2 ? (throttle > 0.25 ? 0.22 : 0.38) : 0.78;
      const hbDecel = tuned.brakeRate * brakeDamageMult * hbRate * surfaceGrip * waterGripMult;
      if (absFwdPre > 0.18) {
        longAccel = -Math.sign(forwardVel) * hbDecel;
      } else {
        forwardVel = 0;
      }
    } else if (throttle > 0) {
      if (forwardVel < -0.3) {
        car.braking = true;
        longAccel = tuned.brakeRate * brakeDamageMult * throttle * surfaceGrip * waterGripMult;
      } else {
        const driveCap =
          car.gear === -1
            ? -6.5 * floodEngineMult * engineDamageMult
            : tuned.engineForce *
              engineDamageMult *
              gearTorqueMult *
              shiftPowerMult *
              drivetrainTractionBias *
              floodEngineMult *
              Math.min(1.08, surfaceGrip * waterGripMult + 0.12);
        let appliedLong = driveCap * throttle;
        // Traction Control (TC): trims excess wheelspin torque on low-grip surfaces or aggressive steering
        if (tcOn && car.gear !== -1 && absFwdPre > 1.5) {
          const latLoadRatio = Math.min(1, Math.abs(lateralVel) / Math.max(2.5, absFwdPre * 0.45));
          const steerFactor = Math.abs(car.steerAngle) / Math.max(0.1, spec.maxSteerRad);
          const tcGripBudget = peakTireAccelG * (0.98 - steerFactor * 0.22 - latLoadRatio * 0.18);
          if (appliedLong > tcGripBudget) {
            appliedLong = tcGripBudget + (appliedLong - tcGripBudget) * 0.15;
            car.telemetry.tcActive = true;
          }
        }
        longAccel = appliedLong;
        car.fuel = Math.max(0, car.fuel - throttle * 0.032 * dt);
      }
    } else if (brakeInput > 0) {
      if (forwardVel > 0.35) {
        car.braking = true;
        let rawBrake =
          tuned.brakeRate *
          brakeDamageMult *
          brakeInput *
          surfaceGrip *
          waterGripMult *
          (0.92 + aeroDownforce * 0.08);
        // Anti-Lock Braking System (ABS): pulses peak demand to keep wheels near optimal slip & retain steering
        if (absOn && absFwdPre > 2.2 && rawBrake > peakTireAccelG * 0.94) {
          const pulse = 0.92 + 0.08 * Math.sin(car.wheelSpin * 2.4 + absFwdPre * 1.3);
          rawBrake = peakTireAccelG * (0.98 + 0.07 * pulse);
          car.telemetry.absActive = true;
        }
        longAccel = -rawBrake;
      } else {
        longAccel =
          -5.6 * brakeInput * floodEngineMult * engineDamageMult * Math.min(1.0, surfaceGrip * waterGripMult + 0.1);
      }
    } else {
      const coastDecel = 1.85 + absFwdPre * 0.04;
      if (absFwdPre > 0.05) {
        longAccel = -Math.sign(forwardVel) * coastDecel;
      } else {
        forwardVel = 0;
      }
    }

    const speedSq = forwardVel * absFwdPre;
    const aeroDrag = (spec.dragCoeff * 1.15 * speedSq) / Math.max(200, spec.massKg);
    const rolling = rollingDrag * 22.0 * Math.sign(forwardVel);
    const massHydroFactor = 1250 / Math.max(220, spec.massKg);
    const waterDragLong =
      car.waterDepth > 0.03
        ? Math.sign(forwardVel) *
          (1.6 * waterSubmerged * absFwdPre + 0.28 * waterSubmerged * absFwdPre * absFwdPre) *
          massHydroFactor
        : 0;
    // Newtonian slope gravity along vehicle forward axis (uphill resists, downhill accelerates)
    const gNorm = getWorldGroundNormal(world, car.x, car.z);
    const slopeAccel = 9.81 * (sinInit * gNorm.nx + cosInit * gNorm.nz);
    longAccel += slopeAccel - (aeroDrag + (absFwdPre > 0.1 ? rolling : 0) + waterDragLong);
    car.longAccel = longAccel;

    const topCap = tuned.topSpeedMs * (0.72 + 0.28 * engineDamageMult);
    forwardVel += longAccel * dt;
    forwardVel = Math.max(-9.5, Math.min(topCap, forwardVel));
  } else {
    car.longAccel *= Math.exp(-3.0 * dt);
    if (waterSurfaceY !== null && car.y < waterSurfaceY + 0.15 && absFwdPre > 0.2) {
      const splashSubmerged = Math.min(2.0, Math.max(0.25, (waterSurfaceY + 0.15 - car.y) / Math.max(0.32, wadeClearance)));
      const massHydroFactor = 1250 / Math.max(220, spec.massKg);
      const splashDrag =
        Math.sign(forwardVel) *
        (1.4 * splashSubmerged * absFwdPre + 0.24 * splashSubmerged * absFwdPre * absFwdPre) *
        massHydroFactor;
      forwardVel -= splashDrag * dt;
    }
  }

  // Pacejka-inspired Combined Longitudinal + Lateral Slip Circle
  const absFwd = Math.abs(forwardVel);
  const slipAngleRad = Math.atan2(Math.abs(lateralVel), Math.max(2.6, absFwd));
  const pacejkaFalloff = 1 / (1 + Math.pow(Math.max(0, slipAngleRad - 0.17) * 2.1, 2));
  const maxTireCapG = Math.max(5.5, tuned.gripFactor * surfaceGrip * waterGripMult * 9.81);
  const longDemandNorm = Math.min(1.15, Math.abs(car.longAccel) / maxTireCapG);
  const latDemandNorm = Math.min(1.15, slipAngleRad / 0.34);
  const combinedSlipUtil = Math.hypot(longDemandNorm, latDemandNorm);
  const combinedFrictionScale = combinedSlipUtil > 1.0 ? 1 / Math.pow(combinedSlipUtil, 0.38) : 1.0;

  const rwdPowerOversteer =
    spec.drivetrain === 'RWD' && throttle > 0.65 && Math.abs(car.steerAngle) > 0.16 && !tcOn
      ? 0.72
      : spec.drivetrain === 'RWD' && throttle > 0.65 && Math.abs(car.steerAngle) > 0.16
        ? 0.88
        : 1.0;

  const baseGrip = tuned.gripFactor * surfaceGrip * waterGripMult * aeroDownforce * combinedFrictionScale;
  const frontTrailBonus = 1 + brakeInput * (0.42 + 0.18 * spec.driftFactor) + (car.telemetry.absActive ? 0.16 : 0);
  const frontGrip =
    baseGrip *
    (0.68 + 0.64 * car.frontLoadFactor) *
    frontTrailBonus *
    (0.62 + 0.38 * pacejkaFalloff);

  const rearBrakeUnload = 1 - brakeInput * 0.26;
  const rearHandbrakeLock = handbrakeActive ? 0.14 : 1.0;
  const rearGrip =
    baseGrip *
    (0.68 + 0.64 * rearLoadFactor) *
    rearBrakeUnload *
    rearHandbrakeLock *
    rwdPowerOversteer *
    (0.5 + 0.5 * pacejkaFalloff);

  car.telemetry.tireGripLong = frontGrip;
  car.telemetry.tireGripLat = rearGrip;
  car.telemetry.slipAngleRad = slipAngleRad;
  car.telemetry.combinedSlipUtil = combinedSlipUtil;

  if (car.grounded && !car.isFlipped && absFwd > 0.12) {
    const ackermannYaw = (forwardVel / spec.wheelbase) * Math.tan(car.steerAngle);
    const categoryLatG =
      spec.category === 'supercar' || spec.category === 'racing' || spec.category === 'motorcycle'
        ? 1.24
        : spec.category === 'sports'
          ? 1.12
          : spec.massKg >= 3200
            ? 0.94
            : 1.02;
    const maxLatAccelFront = Math.max(5.2, frontGrip * 9.81 * categoryLatG);
    const maxTireYaw = maxLatAccelFront / Math.max(2.6, absFwd);

    const brakeTurnBonus = 1.0 + brakeInput * (0.38 + 0.22 * spec.driftFactor);
    const hbOversteerRatio = handbrakeActive ? Math.min(2.35, 1.65 + spec.driftFactor * 0.55) : 1.0;
    const turnInMult = handbrakeActive
      ? hbOversteerRatio
      : Math.min(1.48, brakeTurnBonus * (0.94 + Math.max(0, car.frontLoadFactor - 0.48) * 0.65));
    const yawCapMult = handbrakeActive ? hbOversteerRatio : Math.min(1.38, brakeTurnBonus);

    const gripBoundedYaw =
      Math.sign(ackermannYaw) *
      Math.min(Math.abs(ackermannYaw) * turnInMult, maxTireYaw * yawCapMult);
    const yawResponse = handbrakeActive
      ? Math.min(16, 10.5 + frontGrip * 3.8)
      : Math.min(15, 8.2 + frontGrip * 4.2 + brakeInput * 2.5);
    car.yawRate += (gripBoundedYaw - car.yawRate) * (1 - Math.exp(-yawResponse * dt));
    car.yaw += car.yawRate * dt;
  } else {
    car.yawRate *= Math.exp(-7.0 * dt);
  }

  const sinNew = Math.sin(car.yaw);
  const cosNew = Math.cos(car.yaw);

  if (car.grounded && !car.isFlipped) {
    const prevWorldVx = forwardVel * sinInit + lateralVel * cosInit;
    const prevWorldVz = forwardVel * cosInit - lateralVel * sinInit;
    const newFwd = prevWorldVx * sinNew + prevWorldVz * cosNew;
    const newLat = prevWorldVx * cosNew - prevWorldVz * sinNew;

    const isCounterSteering =
      Math.abs(newLat) > 1.6 &&
      Math.sign(car.steerAngle) === Math.sign(newLat) &&
      Math.abs(car.steerAngle) > 0.05;
    const counterSteerSave = isCounterSteering ? 1.28 : 1.0;
    const effectiveLatGrip = handbrakeActive
      ? rearGrip * 1.15
      : frontGrip * 0.42 + rearGrip * 0.58;

    const latScrub = Math.exp(-effectiveLatGrip * 8.6 * counterSteerSave * dt);
    const waterLatDrag = car.waterDepth > 0.03 ? Math.exp(-waterSubmerged * 2.4 * dt) : 1.0;
    lateralVel = newLat * latScrub * waterLatDrag;
    forwardVel = newFwd + (forwardVel - newFwd) * (handbrakeActive ? 0.25 : 0.35);
  }

  car.vx = forwardVel * sinNew + lateralVel * cosNew;
  car.vz = forwardVel * cosNew - lateralVel * sinNew;
  car.speed = forwardVel;
  car.lateralSpeed = lateralVel;
  car.reversing = car.speed < -0.18;

  const slipRatio = Math.abs(lateralVel) / Math.max(4.0, Math.abs(forwardVel) * 0.45 + 2.8);
  car.driftSlip =
    car.grounded && !car.isFlipped && Math.abs(car.speed) > 3.0
      ? Math.min(
          1,
          Math.max(
            0,
            (slipRatio - 0.12) * 1.55 +
              (handbrakeActive && Math.abs(car.speed) > 4.0 && Math.abs(car.steerAngle) > 0.05
                ? 0.5
                : 0)
          )
        )
      : 0;

  const prevX = car.x;
  const prevZ = car.z;
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  const nearbyColliders =
    extraCollidersOrGrid instanceof SpatialHashGrid
      ? extraCollidersOrGrid.queryRadius(car.x, car.z, spec.halfLength + 7, _nearbyCollidersScratch)
      : extraCollidersOrGrid;

  const hullPoints: { lx: number; lz: number; r: number }[] = [
    { lx: 0, lz: spec.halfLength * 0.62, r: spec.halfWidth * 0.78 },
    { lx: 0, lz: -spec.halfLength * 0.62, r: spec.halfWidth * 0.78 },
    { lx: spec.halfWidth * 0.56, lz: spec.halfLength * 0.74, r: spec.halfWidth * 0.44 },
    { lx: -spec.halfWidth * 0.56, lz: spec.halfLength * 0.74, r: spec.halfWidth * 0.44 },
    { lx: spec.halfWidth * 0.56, lz: -spec.halfLength * 0.74, r: spec.halfWidth * 0.44 },
    { lx: -spec.halfWidth * 0.56, lz: -spec.halfLength * 0.74, r: spec.halfWidth * 0.44 },
  ];

  const triggeredTrafficIds = new Set<number>();
  const triggeredPeds = new Set<number>();
  const triggeredProps = new Set<number>();

  let totalPushX = 0;
  let totalPushZ = 0;
  let totalTorque = 0;
  let hitCount = 0;
  let hitTrafficMassRatio = 1.0;
  let hitTargetDesc: string | null = null;

  for (let p = 0; p < hullPoints.length; p++) {
    const hp = hullPoints[p];
    const worldPtX = car.x + hp.lx * cosNew + hp.lz * sinNew;
    const worldPtZ = car.z - hp.lx * sinNew + hp.lz * cosNew;
    let rx = worldPtX;
    let rz = worldPtZ;

    if (!isUrmiaMode(world)) {
      for (const box of STATIC_COLLIDERS) {
        if (box.blocksGate && world.gateOpen > 0.65) continue;
        const r = resolveCircleVsAABB(rx, rz, hp.r, box);
        if (r.x !== rx || r.z !== rz) hitTargetDesc = box.id ?? 'static-wall';
        rx = r.x;
        rz = r.z;
      }
    }
    for (let i = 0; i < nearbyColliders.length; i++) {
      const box = nearbyColliders[i];
      if (box.maxY !== undefined && car.y > box.maxY + 0.2) continue;
      const r = resolveCircleVsAABB(rx, rz, hp.r, box);
      if (r.x !== rx || r.z !== rz) hitTargetDesc = box.id ?? 'world-prop';
      rx = r.x;
      rz = r.z;
    }

    // Active AI Traffic collisions
    for (let i = 0; i < trafficCars.length; i++) {
      const tc = trafficCars[i];
      const tcR = tc.radius;
      const r = resolveCircleVsCircle(rx, rz, hp.r, tc.x, tc.z, tcR);
      const dxT = r.x - rx;
      const dzT = r.z - rz;
      const distT = Math.hypot(dxT, dzT);
      if (distT > 0.002) {
        const tcMass = tc.massKg ?? 1450;
        const totalMass = spec.massKg + tcMass;
        const playerShare = tcMass / totalMass;
        const trafficShare = spec.massKg / totalMass;
        hitTrafficMassRatio = Math.min(hitTrafficMassRatio, playerShare);
        hitTargetDesc = `traffic-${tc.id ?? i}`;

        rx += dxT * playerShare;
        rz += dzT * playerShare;
        if (tc.onImpact && !triggeredTrafficIds.has(i)) {
          triggeredTrafficIds.add(i);
          const nx = -dxT / distT;
          const nz = -dzT / distT;
          const relVx = car.vx - (tc.vx ?? 0);
          const relVz = car.vz - (tc.vz ?? 0);
          const closingSpeed = Math.max(2.0, relVx * nx + relVz * nz);
          const impulse = closingSpeed * 1.25 * trafficShare;
          const leverX = worldPtX - car.x;
          const leverZ = worldPtZ - car.z;
          const spinImp = (leverX * nz - leverZ * nx) * closingSpeed * 0.22;
          tc.onImpact(nx * impulse, nz * impulse, spinImp);
        }
      }
    }

    // Bidirectional Dynamic Prop collisions (Rapier cones / crates / barrels / barriers)
    for (let i = 0; i < dynamicProps.length; i++) {
      const prop = dynamicProps[i];
      if (car.y > prop.y + prop.height + 0.35 || car.y + 1.4 < prop.y) continue;
      const d = Math.hypot(rx - prop.x, rz - prop.z);
      if (d < hp.r + prop.radius) {
        const totalMass = spec.massKg + prop.massKg;
        const playerShare = prop.massKg / totalMass;
        const propShare = spec.massKg / totalMass;
        hitTrafficMassRatio = Math.min(hitTrafficMassRatio, Math.max(0.03, playerShare));

        const awayX = d > 0.005 ? (prop.x - rx) / d : sinNew;
        const awayZ = d > 0.005 ? (prop.z - rz) / d : cosNew;
        const pen = hp.r + prop.radius - d;
        rx -= awayX * pen * playerShare;
        rz -= awayZ * pen * playerShare;
        hitTargetDesc = `prop-${prop.id}`;

        if (prop.onImpact && !triggeredProps.has(i)) {
          triggeredProps.add(i);
          const speedMag = Math.hypot(car.vx, car.vz);
          const impactSpeed = Math.max(1.5, speedMag);
          const impulseScale = impactSpeed * 1.15 * propShare;
          prop.onImpact(
            awayX * impulseScale + car.vx * 0.65 * propShare,
            awayZ * impulseScale + car.vz * 0.65 * propShare,
            Math.min(4.5, impactSpeed * 0.22 * propShare)
          );
          if (speedMag > 4.0 && prop.massKg >= 12) {
            world.lastCrashIntensity = Math.max(
              world.lastCrashIntensity,
              Math.min(0.35, (speedMag / 35) * (prop.massKg / 35))
            );
          }
        }
      }
    }

    // Parked vehicles collisions
    for (let i = 0; i < world.vehicles.length; i++) {
      if (i === world.activeVehicleIndex) continue;
      const other = world.vehicles[i];
      const otherR = VEHICLE_SPECS[other.vehicleId].halfWidth + 0.18;
      const r = resolveCircleVsCircle(rx, rz, hp.r, other.x, other.z, otherR);
      const dxO = r.x - rx;
      const dzO = r.z - rz;
      if (Math.hypot(dxO, dzO) > 0.002) {
        const otherMass = VEHICLE_SPECS[other.vehicleId].massKg;
        const share = otherMass / (spec.massKg + otherMass);
        hitTargetDesc = `parked-${other.vehicleId}`;
        rx += dxO * share;
        rz += dzO * share;
        other.vx -= dxO * (1 - share) * 8.0;
        other.vz -= dzO * (1 - share) * 8.0;
      }
    }

    // Pedestrians collisions
    for (let i = 0; i < pedestrians.length; i++) {
      const ped = pedestrians[i];
      const d = Math.hypot(rx - ped.x, rz - ped.z);
      if (d < hp.r + ped.radius) {
        if (ped.onImpact && !triggeredPeds.has(i)) {
          triggeredPeds.add(i);
          const speedMag = Math.hypot(car.vx, car.vz);
          const awayX = d > 0.01 ? (ped.x - rx) / d : sinNew;
          const awayZ = d > 0.01 ? (ped.z - rz) / d : cosNew;
          const pushSpeed = Math.max(2.6, speedMag * 0.72);
          ped.onImpact(
            car.vx * 0.55 + awayX * pushSpeed * 0.65,
            car.vz * 0.55 + awayZ * pushSpeed * 0.65,
            Math.min(1, speedMag / 16)
          );
          if (speedMag > 4.0) {
            world.lastCrashIntensity = Math.max(world.lastCrashIntensity, Math.min(0.45, speedMag / 35));
            hitTargetDesc = 'pedestrian';
          }
        }
      }
    }

    const boundedPt = clampToWorldBounds(rx, rz, hp.r, world.gateOpen, world.mapMode);
    rx = boundedPt.x;
    rz = boundedPt.z;

    const ptPushX = rx - worldPtX;
    const ptPushZ = rz - worldPtZ;
    const ptPushDist = Math.hypot(ptPushX, ptPushZ);
    if (ptPushDist > 0.001) {
      const worldOffX = worldPtX - car.x;
      const worldOffZ = worldPtZ - car.z;
      car.x += ptPushX;
      car.z += ptPushZ;
      totalPushX += ptPushX;
      totalPushZ += ptPushZ;
      totalTorque += worldOffZ * ptPushX - worldOffX * ptPushZ;
      hitCount++;
    }
  }

  const pushDist = Math.hypot(totalPushX, totalPushZ);
  const moved = Math.hypot(car.x - prevX, car.z - prevZ);
  world.distanceAccumM += moved;

  // Normal-projected collision impulse, structural deformation & rollover impulse
  if (pushDist > 0.012 && hitCount > 0) {
    const nx = totalPushX / pushDist;
    const nz = totalPushZ / pushDist;
    const vIntoWall = -(car.vx * nx + car.vz * nz);
    if (vIntoWall > 0) {
      const restitution = 0.24;
      const impactScale = (1 + restitution) * Math.max(0.12, hitTrafficMassRatio);
      car.vx += nx * vIntoWall * impactScale;
      car.vz += nz * vIntoWall * impactScale;

      const tx = -nz;
      const tz = nx;
      const vTang = car.vx * tx + car.vz * tz;
      const scrub = Math.min(1, vIntoWall * 0.045 + 0.05) * Math.max(0.2, hitTrafficMassRatio);
      car.vx -= tx * vTang * scrub;
      car.vz -= tz * vTang * scrub;

      const localNx = nx * cosNew - nz * sinNew;
      const localNz = nx * sinNew + nz * cosNew;
      const cornerSpin = Math.max(-2.6, Math.min(2.6, totalTorque * vIntoWall * 0.26));
      car.yawRate += cornerSpin;
      car.yaw += cornerSpin * dt * 1.4;

      if (vIntoWall > 3.2 && hitTrafficMassRatio > 0.08) {
        const trauma = Math.min(1, (vIntoWall - 2.6) / 24);
        world.lastCrashIntensity = Math.max(world.lastCrashIntensity, trauma);
        car.health = Math.max(15, car.health - trauma * 9.5);
        car.pitchSpring = Math.max(-0.08, Math.min(0.08, car.pitchSpring + localNz * trauma * 0.075));
        car.rollSpring = Math.max(-0.1, Math.min(0.1, car.rollSpring - localNx * trauma * 0.095));
        car.telemetry.lastCollisionEvent = `${hitTargetDesc ?? 'impact'} @ ${vIntoWall.toFixed(1)}m/s`;

        // Directional structural damage accumulation
        if (localNz < -0.25) {
          // Wall normal pushes -Z (car drove nose-first +Z into wall)
          car.damageParts.frontBumperDent = Math.min(1, car.damageParts.frontBumperDent + trauma * 0.52);
          car.damageParts.hoodDent = Math.min(1, car.damageParts.hoodDent + trauma * 0.38);
          if (trauma > 0.28) {
            if (localNx >= -0.15) car.damageParts.headlightLBroken = true;
            if (localNx <= 0.15) car.damageParts.headlightRBroken = true;
          }
        } else if (localNz > 0.25) {
          car.damageParts.rearBumperDent = Math.min(1, car.damageParts.rearBumperDent + trauma * 0.55);
        }
        if (Math.abs(localNx) > 0.45 && trauma > 0.25) {
          car.damageParts.chassisSkew = Math.max(
            -1,
            Math.min(1, car.damageParts.chassisSkew - Math.sign(localNx) * trauma * 0.35)
          );
          if (trauma > 0.55) {
            car.rolloverVel += -Math.sign(localNx) * trauma * 3.6;
          }
        }
      }
    } else {
      car.vx *= 0.94;
      car.vz *= 0.94;
    }
    car.speed = car.vx * sinNew + car.vz * cosNew;
  }

  // 4-Wheel Elevation, Spring-Damper Suspension, Water Buoyancy & Terrain-Matched Pitch/Roll
  const hw = spec.trackWidth * 0.46;
  const hl = spec.wheelbase * 0.46;
  const hFL = getWorldGroundHeight(world, car.x + cosNew * hw + sinNew * hl, car.z - sinNew * hw + cosNew * hl);
  const hFR = getWorldGroundHeight(world, car.x - cosNew * hw + sinNew * hl, car.z + sinNew * hw + cosNew * hl);
  const hRL = getWorldGroundHeight(world, car.x + cosNew * hw - sinNew * hl, car.z - sinNew * hw - cosNew * hl);
  const hRR = getWorldGroundHeight(world, car.x - cosNew * hw - sinNew * hl, car.z + sinNew * hw - cosNew * hl);
  const groundCenter = (hFL + hFR + hRL + hRR) * 0.25;

  const newWaterY = getWorldWaterY(world, car.x, car.z);
  car.waterDepth = newWaterY !== null ? Math.max(0, newWaterY - groundCenter) : 0;
  const postWaterSubmerged = Math.min(2.0, car.waterDepth / Math.max(0.32, wadeClearance));

  const prevGrounded = car.grounded;
  const prevCarY = car.y;
  const effectiveGravity =
    car.waterDepth > 0.08
      ? Math.max(1.2, 9.81 - Math.min(7.8, postWaterSubmerged * 4.8))
      : 9.81;

  if (!car.grounded || car.y > groundCenter + 0.12) {
    car.grounded = false;
    car.airtimeSec += dt;
    car.vy -= effectiveGravity * dt;
    if (car.waterDepth > 0.08) {
      car.vy *= Math.exp(-postWaterSubmerged * 3.4 * dt);
    }
    car.y += car.vy * dt;
    if (car.y <= groundCenter) {
      const landingVel = Math.abs(car.vy);
      if (car.airtimeSec > 0.45) {
        world.lastAirtimeSec = Math.max(world.lastAirtimeSec, car.airtimeSec);
        world.lastCrashIntensity = Math.max(
          world.lastCrashIntensity,
          Math.min(0.85, car.airtimeSec * 0.45)
        );
      }
      if (landingVel > 8.5) {
        const dropTrauma = Math.min(0.7, (landingVel - 8.5) / 14);
        car.health = Math.max(15, car.health - dropTrauma * 5.0);
        const sideSlope = (hFL + hRL) * 0.5 - (hFR + hRR) * 0.5;
        if (Math.abs(sideSlope) > 0.22) {
          car.rolloverVel += Math.sign(sideSlope) * dropTrauma * 3.2;
        }
      }
      car.y = groundCenter;
      car.vy = 0;
      car.grounded = true;
      car.airtimeSec = 0;
      car.suspHeaveVel -= Math.min(4.5, landingVel * 0.72);
      car.suspPitchVel += Math.min(2.2, landingVel * 0.28);
    }
  } else {
    const climbRate = (groundCenter - prevCarY) / Math.max(dt, 0.008);
    const crestDrop = groundCenter < prevCarY + Math.max(0, car.vy) * dt - 0.075;
    if ((crestDrop && car.vy > 1.8) || climbRate < -4.2) {
      car.grounded = false;
      car.vy = Math.max(-0.5, car.vy);
      car.y += car.vy * dt;
    } else {
      car.y = groundCenter;
      car.vy = Math.max(0, Math.min(12, climbRate));
      car.grounded = true;
      car.airtimeSec = 0;
    }
  }

  // Real 4-Wheel Spring-Damper Vertical Suspension
  // Remove steady-slope elevation gain/loss so climbing real hills NEVER slams suspHeave below the road!
  const groundDelta = car.grounded && prevGrounded ? car.y - prevCarY : 0;
  const expectedSlopeDelta = car.grounded && prevGrounded ? Math.sin(-car.pitch) * car.speed * dt : 0;
  const bumpDelta = groundDelta - expectedSlopeDelta;
  if (Math.abs(bumpDelta) > 0.0004) {
    car.suspHeave -= Math.max(-0.10, Math.min(0.10, bumpDelta * 0.72));
  }

  const stiffK = spec.suspensionStiffness * (1 + upgrades.suspensionLevel * 0.14) * 2.45;
  const zeta = 0.50 + (spec.category === 'supercar' || spec.category === 'racing' ? 0.14 : 0);
  const dampC = 2 * zeta * Math.sqrt(stiffK);
  const maxHeaveDown = -Math.min(0.14, spec.suspensionRest * 0.45);
  const maxHeaveUp = Math.min(0.16, spec.suspensionRest * 0.55);

  const isBike = spec.category === 'motorcycle';
  const targetPitchEq = Math.max(-0.065, Math.min(0.075, -car.longAccel * 0.0034));
  const centripLatAccel = car.yawRate * car.speed;
  const targetRollEq = isBike
    ? -car.steerAngle * Math.min(1.25, Math.abs(car.speed) / 13) * 0.68
    : Math.max(-0.095, Math.min(0.095, centripLatAccel * 0.0082));

  const floodRipple =
    car.waterDepth > 0.08 && Math.abs(car.speed) > 2.5
      ? Math.sin(world.distanceAccumM * 2.4) * Math.min(0.035, postWaterSubmerged * 0.025)
      : 0;

  const subDt = dt * 0.5;
  for (let s = 0; s < 2; s++) {
    const heaveAccel = -stiffK * (car.suspHeave - floodRipple) - dampC * car.suspHeaveVel;
    car.suspHeaveVel += heaveAccel * subDt;
    car.suspHeave += car.suspHeaveVel * subDt;
    if (car.suspHeave < maxHeaveDown) {
      car.suspHeave = maxHeaveDown;
      if (car.suspHeaveVel < 0) car.suspHeaveVel *= -0.15;
    } else if (car.suspHeave > maxHeaveUp) {
      car.suspHeave = maxHeaveUp;
      if (car.suspHeaveVel > 0) car.suspHeaveVel *= -0.15;
    }

    const pitchStiff = stiffK * 1.15;
    const pitchDamp = 2 * 0.56 * Math.sqrt(pitchStiff);
    const pitchAccel = -pitchStiff * (car.pitchSpring - targetPitchEq) - pitchDamp * car.suspPitchVel;
    car.suspPitchVel += pitchAccel * subDt;
    car.pitchSpring += car.suspPitchVel * subDt;

    const rollStiff = stiffK * (isBike ? 1.45 : 1.1);
    const rollDamp = 2 * (isBike ? 0.68 : 0.54) * Math.sqrt(rollStiff);
    const rollAccel = -rollStiff * (car.rollSpring - targetRollEq) - rollDamp * car.suspRollVel;
    car.suspRollVel += rollAccel * subDt;
    car.rollSpring += car.suspRollVel * subDt;
  }

  // Rollover / Top-Heavy Tipping Simulation (Static Stability Factor balance)
  const isHeavyTall =
    spec.massKg >= 3200 ||
    spec.id === 'ambulance_rescue' ||
    spec.id === 'delivery_box' ||
    spec.id === 'kenney_firetruck' ||
    spec.id === 'kenney_van';
  const isHighCg = spec.category === 'suv' || spec.category === 'offroad' || spec.category === 'service';
  const tipThresholdG = isBike ? 99 : isHeavyTall ? 5.6 : isHighCg ? 11.4 : 99;
  const effectiveLatGForRoll = handbrakeActive ? Math.abs(centripLatAccel) * 0.55 : Math.abs(centripLatAccel);
  const excessLatG = Math.max(0, effectiveLatGForRoll - tipThresholdG);
  const bumpRollTrip =
    Math.abs(((hFL + hRL) - (hFR + hRR)) * 0.5) > 0.28 && Math.abs(car.speed) > 10 ? 2.4 : 0;

  if (!isBike) {
    if ((excessLatG > 0.15 || bumpRollTrip > 0) && car.grounded && !car.isFlipped) {
      const speedRollScale = Math.min(1.5, Math.max(0.3, (Math.abs(car.speed) - 10) / 16));
      car.rolloverVel +=
        Math.sign(centripLatAccel || 1) * (excessLatG * 3.1 * speedRollScale + bumpRollTrip) * dt;
    }
    const rolloverAbs = Math.abs(car.rolloverAngle);
    const tipPastThreshold = isHeavyTall ? 0.62 : 0.88;
    if (rolloverAbs > tipPastThreshold) {
      // Past tipping center-of-gravity angle -> falls onto side/roof (±PI)
      const targetInv = Math.sign(car.rolloverAngle || 1) * Math.PI;
      car.rolloverVel += (targetInv - car.rolloverAngle) * 14.0 * dt - car.rolloverVel * 4.2 * dt;
      if (rolloverAbs > 2.2) {
        if (!car.isFlipped) {
          car.isFlipped = true;
          car.health = Math.max(15, car.health - 6);
          world.lastCrashIntensity = Math.max(world.lastCrashIntensity, 0.45);
          car.telemetry.lastCollisionEvent = 'vehicle-rollover';
        }
      }
    } else {
      // Gravity stabilizing torque diminishes as vehicle approaches tipping threshold
      const stabilityDecay = Math.max(0.22, 1 - rolloverAbs / tipPastThreshold);
      const uprightK = (isHeavyTall ? 5.2 : 12.5) * stabilityDecay;
      car.rolloverVel += (-uprightK * car.rolloverAngle - 4.2 * car.rolloverVel) * dt;
      car.isFlipped = false;
    }
    car.rolloverAngle = Math.max(-Math.PI, Math.min(Math.PI, car.rolloverAngle + car.rolloverVel * dt));
    if (Math.abs(car.rolloverAngle) < 0.002 && Math.abs(car.rolloverVel) < 0.01) {
      car.rolloverAngle = 0;
      car.rolloverVel = 0;
    }
  }

  // Per-wheel ground contact tracking
  const wheelHeights: [number, number, number, number] = [hFL, hFR, hRL, hRR];
  car.telemetry.wheelGroundY = wheelHeights;
  const droopDist = -Math.min(0.14, spec.suspensionRest * 0.35);
  for (let w = 0; w < 4; w++) {
    const contact = car.grounded && !car.isFlipped && wheelHeights[w] >= car.y - 0.16;
    car.telemetry.wheelContacts[w] = contact;
    const targetOffset = car.grounded
      ? Math.max(-0.22, Math.min(0.22, wheelHeights[w] - car.y))
      : droopDist;
    car.wheelCompress[w] += (targetOffset - car.wheelCompress[w]) * (1 - Math.exp(-36 * dt));
  }

  const frontAvgH = (hFL + hFR) * 0.5;
  const rearAvgH = (hRL + hRR) * 0.5;
  const leftAvgH = (hFL + hRL) * 0.5;
  const rightAvgH = (hFR + hRR) * 0.5;
  const targetSlopePitch = -Math.atan2(frontAvgH - rearAvgH, Math.max(1.0, spec.wheelbase)) * 0.96;
  const targetSlopeRoll = Math.atan2(leftAvgH - rightAvgH, Math.max(0.3, spec.trackWidth)) * 0.96;

  car.pitch += (targetSlopePitch - car.pitch) * (1 - Math.exp(-16 * dt));
  car.roll += (targetSlopeRoll - car.roll) * (1 - Math.exp(-16 * dt));

  if (Math.abs(car.speed) > 0.02) {
    car.wheelSpin += (car.speed / spec.wheelRadius) * dt;
  }

  const gearMinFrac = Math.max(0, (Math.max(1, car.gear) - 1) / 6);
  const gearSpan = 1 / 6;
  const inGearNorm = Math.min(1, Math.max(0, (speedFrac - gearMinFrac * 0.78) / (gearSpan * 1.15)));
  const targetRpm = isDriving
    ? Math.min(
        1,
        (Math.abs(car.speed) < 0.8 ? 0.16 : 0.28 + inGearNorm * 0.62) + (throttle > 0 ? 0.14 : 0)
      )
    : 0.08;
  car.rpmNorm += (targetRpm - car.rpmNorm) * (1 - Math.exp(-8.0 * dt));

  if (world.mode === 'car') {
    const seat = getDriverSeatWorldPos(car, car.vehicleId);
    world.player.x = seat.x;
    world.player.y = car.y + car.suspHeave;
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
  if (!isUrmiaMode(world)) {
    for (const box of STATIC_COLLIDERS) {
      if (box.blocksGate && world.gateOpen > 0.65) continue;
      const r = resolveCircleVsAABB(ex, ez, playerRadius, box);
      ex = r.x;
      ez = r.z;
    }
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
  const bounded = clampToWorldBounds(ex, ez, playerRadius, world.gateOpen, world.mapMode);
  world.player.x = bounded.x;
  world.player.z = bounded.z;
  world.player.y = isUrmiaMode(world)
    ? getUrmiaTerrainHeight(bounded.x, bounded.z) + getUrmiaRoadSurfaceOffset(bounded.x, bounded.z)
    : getWalkableGroundHeight(bounded.x, bounded.z);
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
