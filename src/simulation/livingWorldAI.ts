import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SpatialAABB, SpatialHashGrid } from '../engine/spatialGrid';
import { createVehicleContactAOMesh, type VehicleAOVariant } from '../scene/ambientOcclusion';
import type { LoadedVehicleAssets } from '../scene/vehicleLoader';
import { GRAPHICS_PRESET_CONFIGS, type GraphicsQuality } from '../types/game';
import { getTerrainHeight } from '../world/terrainMath';
import type { PedestrianCollider, TrafficCollider } from './worldPhysics';

export interface TrafficCarState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  radius: number;
  massKg: number;
  mesh: THREE.Group;
  wheels: THREE.Object3D[];
  loopIndex: number;
  waypointIndex: number;
  cruiseSpeed: number;
  currentSpeed: number;
  wheelSpin: number;
  knockVx: number;
  knockVz: number;
  knockYawVel: number;
  stunnedTimer: number;
  impactPitch: number;
  impactRoll: number;
}

interface PedestrianState {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  walkPhase: number;
  loopIndex: number;
  wpIndex: number;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  headPivot: THREE.Group;
  knockVx: number;
  knockVz: number;
  knockedTimer: number;
  fallPitch: number;
  fallRoll: number;
  pauseTimer: number;
}

// Multi-district traffic loops (right-hand lanes!)
const INNER_BOULEVARD_LOOP: [number, number][] = [
  [54.5, -19.5],
  [-54.5, -19.5],
  [-61.5, -24.0],
  [-61.5, -68.5],
  [-54.5, -75.5],
  [54.5, -75.5],
  [61.5, -68.5],
  [61.5, -24.0],
];

const DOWNTOWN_AVENUE_LOOP: [number, number][] = [
  [110, -244],
  [-110, -244],
  [-118, -236],
  [-118, -144],
  [-110, -136],
  [110, -136],
  [118, -144],
  [118, -236],
];

const GRAND_HIGHWAY_LOOP: [number, number][] = [
  [314, 214],
  [-512, 214],
  [-525, 200],
  [-525, -352],
  [-512, -366],
  [314, -366],
  [326, -352],
  [326, 200],
];

// Urmia Mafi Neighborhood Loop (Resalat Blvd -> Saheli St -> Mafi St -> Dastgheib Blvd)
const MAFI_URMIA_LOOP: [number, number][] = [
  [179, -236],
  [284, -236],
  [284, -148],
  [239, -144],
  [179, -144],
  [179, -76],
  [284, -76],
  [284, -133],
  [231, -136],
  [171, -136],
  [171, -236],
];

const LOOPS = [INNER_BOULEVARD_LOOP, DOWNTOWN_AVENUE_LOOP, GRAND_HIGHWAY_LOOP, MAFI_URMIA_LOOP];

const SIDEWALK_LOOPS: [number, number][][] = [
  // Central City Park Plaza walkers (inside clear walkways)
  [
    [24, -27],
    [38, -27],
    [38, -39],
    [24, -39],
  ],
  // Commercial Blvd sidewalk strollers
  [
    [-46, -24.5],
    [46, -24.5],
    [46, -64],
    [-46, -64],
  ],
  // Courtyard / Residential street walkers
  [
    [-44, -9.5],
    [-11, -9.5],
    [-11, 5.5],
    [-44, 5.5],
  ],
  // Boosetan Niayesh & Mafi St Walkers
  [
    [253, -95],
    [271, -95],
    [271, -118],
    [253, -118],
  ],
  // Downtown Promenade Walkers
  [
    [-55, -130],
    [55, -130],
    [55, -148],
    [-55, -148],
  ],
];

const _pedScratch: SpatialAABB[] = [];

function resolvePointOutOfGrid(
  x: number,
  z: number,
  radius: number,
  grid?: SpatialHashGrid
): { x: number; z: number } {
  if (!grid) return { x, z };
  const near = grid.queryRadius(x, z, radius + 3.0, _pedScratch);
  let rx = x;
  let rz = z;
  for (let i = 0; i < near.length; i++) {
    const b = near[i];
    const cx = Math.max(b.minX, Math.min(rx, b.maxX));
    const cz = Math.max(b.minZ, Math.min(rz, b.maxZ));
    const dx = rx - cx;
    const dz = rz - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq >= radius * radius) continue;
    const d = Math.sqrt(dSq);
    if (d > 1e-4) {
      const push = radius - d;
      rx += (dx / d) * push;
      rz += (dz / d) * push;
    } else {
      rx += radius;
    }
  }
  return { x: rx, z: rz };
}

export class LivingWorldAIManager {
  public readonly root = new THREE.Group();
  private cars: TrafficCarState[] = [];
  private pedestrians: PedestrianState[] = [];
  private activeCarLimit = 18;
  private activePedLimit = 18;
  private lodTick = 0;
  private carLoops: [number, number][][] = LOOPS;
  private pedLoops: [number, number][][] = SIDEWALK_LOOPS;
  private flatGround = false;
  private groundHeightFn: ((x: number, z: number) => number) | null = null;

  private sampleGround(x: number, z: number): number {
    if (this.groundHeightFn) return this.groundHeightFn(x, z);
    return this.flatGround ? 0 : getTerrainHeight(x, z);
  }

  constructor(assets: LoadedVehicleAssets, isSoftwareGl: boolean) {
    this.root.name = 'living-world-ai';

    const spawnConfigs: { templateIdx: number; loopIdx: number; wpIdx: number; speed: number; mass: number; targetLen?: number }[] = [
      { templateIdx: 2, loopIdx: 0, wpIdx: 0, speed: 9.5, mass: 1580 }, // Inner Taxi
      { templateIdx: 0, loopIdx: 0, wpIdx: 2, speed: 10.2, mass: 1320 }, // Inner Saloon
      { templateIdx: 2, loopIdx: 3, wpIdx: 3, speed: 10.4, mass: 1580 }, // Mafi Taxi (Mafi St)
      { templateIdx: 0, loopIdx: 3, wpIdx: 8, speed: 11.2, mass: 1320 }, // Mafi Saloon (Saheli -> Mafi)
      { templateIdx: 3, loopIdx: 0, wpIdx: 4, speed: 11.4, mass: 1750 }, // Inner Police
      { templateIdx: 4, loopIdx: 0, wpIdx: 6, speed: 9.2, mass: 1950 }, // Inner Crossover SUV
      { templateIdx: 4, loopIdx: 3, wpIdx: 0, speed: 10.0, mass: 1950 }, // Mafi Crossover
      { templateIdx: 1, loopIdx: 1, wpIdx: 0, speed: 13.5, mass: 1420 }, // Downtown Sports Sedan
      { templateIdx: 6, loopIdx: 1, wpIdx: 2, speed: 10.0, mass: 8800, targetLen: 7.4 }, // Downtown City Transit Bus
      { templateIdx: 3, loopIdx: 3, wpIdx: 6, speed: 11.8, mass: 1750 }, // Mafi Police Patrol
      { templateIdx: 5, loopIdx: 1, wpIdx: 4, speed: 12.6, mass: 2950, targetLen: 5.3 }, // Downtown Ambulance
      { templateIdx: 7, loopIdx: 1, wpIdx: 6, speed: 10.8, mass: 4600, targetLen: 6.2 }, // Downtown Box Delivery Truck
      { templateIdx: 1, loopIdx: 2, wpIdx: 0, speed: 21.0, mass: 1420 }, // Grand Highway Sports
      { templateIdx: 7, loopIdx: 2, wpIdx: 1, speed: 16.5, mass: 4600, targetLen: 6.2 }, // Highway Freight Truck
      { templateIdx: 4, loopIdx: 2, wpIdx: 2, speed: 17.5, mass: 1950 },
      { templateIdx: 6, loopIdx: 2, wpIdx: 4, speed: 15.2, mass: 8800, targetLen: 7.4 }, // Highway Transit Coach
      { templateIdx: 3, loopIdx: 2, wpIdx: 5, speed: 22.0, mass: 1750 }, // Highway Police
      { templateIdx: 5, loopIdx: 2, wpIdx: 7, speed: 18.0, mass: 2950, targetLen: 5.3 }, // Highway Ambulance
    ];

    for (const cfg of spawnConfigs) {
      const tpl = assets.trafficTemplates[cfg.templateIdx % assets.trafficTemplates.length];
      if (!tpl) continue;

      const wrapper = new THREE.Group();
      const clone = tpl.scene.clone(true);
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone);
      const nativeLen = Math.max(0.5, box.max.z - box.min.z);
      const scale = (cfg.targetLen ?? 4.45) / nativeLen;
      clone.scale.setScalar(scale);
      clone.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(clone);
      clone.position.y -= scaledBox.min.y;

      const wheels: THREE.Object3D[] = [];
      clone.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.castShadow = !isSoftwareGl;
          c.receiveShadow = true;
        }
        if (/^wheel-/i.test(c.name)) wheels.push(c);
      });

      wrapper.add(clone);

      // Fitted under-car ambient occlusion (rounded chassis cavity + 4 dark tire contact patches)
      const scaledW = Math.max(1.5, scaledBox.max.x - scaledBox.min.x);
      const scaledL = Math.max(3.2, scaledBox.max.z - scaledBox.min.z);
      const aoVariant: VehicleAOVariant =
        tpl.kind === 'bus' ? 'bus' : tpl.kind === 'suv' || tpl.kind === 'ambulance' || tpl.kind === 'delivery' ? 'suv' : 'car';
      const carAo = createVehicleContactAOMesh(scaledW * 1.38, scaledL * 1.24, {
        variant: aoVariant,
        opacity: 0.84,
        yOffset: 0.025,
        zOffset: (scaledBox.max.z + scaledBox.min.z) * 0.5,
      });
      wrapper.add(carAo);

      const loop = LOOPS[cfg.loopIdx];
      const [sx, sz] = loop[cfg.wpIdx % loop.length];
      const [nx, nz] = loop[(cfg.wpIdx + 1) % loop.length];
      const yaw = Math.atan2(nx - sx, nz - sz);
      const sy = getTerrainHeight(sx, sz);

      wrapper.position.set(sx, sy, sz);
      wrapper.rotation.y = yaw;
      this.root.add(wrapper);

      const radius = cfg.targetLen && cfg.targetLen > 5.8 ? 2.15 : 1.55;
      this.cars.push({
        x: sx,
        y: sy,
        z: sz,
        vx: Math.sin(yaw) * cfg.speed,
        vz: Math.cos(yaw) * cfg.speed,
        yaw,
        radius,
        massKg: cfg.mass,
        mesh: wrapper,
        wheels,
        loopIndex: cfg.loopIdx,
        waypointIndex: (cfg.wpIdx + 1) % loop.length,
        cruiseSpeed: cfg.speed,
        currentSpeed: cfg.speed,
        wheelSpin: 0,
        knockVx: 0,
        knockVz: 0,
        knockYawVel: 0,
        stunnedTimer: 0,
        impactPitch: 0,
        impactRoll: 0,
      });
    }

    // Build Articulated Realistic Human Pedestrians (shared geometries, per-person wardrobe & hip/shoulder joints)
    const jacketPalette = [0x2b4c7e, 0x7c2d12, 0x1e4620, 0x4b5563, 0x3b2f4a, 0x9a3412, 0x334155, 0x57534e];
    const pantPalette = [0x1e293b, 0x292524, 0x172554, 0x374151];
    const hairPalette = [0x1a1512, 0x362419, 0x4a3728, 0x27272a];
    const skinPalette = [0xdba983, 0xc99672, 0xe4b896];

    const torsoGeo = new THREE.CapsuleGeometry(0.165, 0.34, 5, 10);
    const shirtFrontGeo = new THREE.CylinderGeometry(0.1, 0.11, 0.32, 8);
    const beltGeo = new THREE.CylinderGeometry(0.155, 0.155, 0.055, 10);
    const neckGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.09, 8);
    const headGeo = new THREE.SphereGeometry(0.118, 12, 10);
    const hairGeo = new THREE.SphereGeometry(0.126, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const eyeGeo = new THREE.BoxGeometry(0.022, 0.016, 0.02);
    const armSleeveGeo = new THREE.CapsuleGeometry(0.048, 0.32, 4, 8);
    const handGeo = new THREE.SphereGeometry(0.044, 7, 7);
    const legGeo = new THREE.CapsuleGeometry(0.064, 0.50, 4, 8);
    const shoeGeo = new THREE.CapsuleGeometry(0.052, 0.11, 4, 7);
    const shadowGeo = new THREE.CircleGeometry(0.36, 12);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05080c,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const pedVertMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.04,
    });
    const colorTmp = new THREE.Color();
    const prepPart = (
      src: THREE.BufferGeometry,
      hex: number,
      px = 0,
      py = 0,
      pz = 0,
      sx = 1,
      sy = 1,
      sz = 1,
      rx = 0
    ): THREE.BufferGeometry => {
      const g = src.index ? src.toNonIndexed() : src.clone();
      if (rx !== 0) g.rotateX(rx);
      if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
      if (px !== 0 || py !== 0 || pz !== 0) g.translate(px, py, pz);
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      const count = g.getAttribute('position').count;
      colorTmp.setHex(hex);
      const colors = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) {
        colors[k * 3] = colorTmp.r;
        colors[k * 3 + 1] = colorTmp.g;
        colors[k * 3 + 2] = colorTmp.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      // Strip UVs if inconsistent across primitives before merge
      if (g.getAttribute('uv')) g.deleteAttribute('uv');
      return g;
    };

    for (let i = 0; i < 18; i++) {
      const loopIdx = i % SIDEWALK_LOOPS.length;
      const loop = SIDEWALK_LOOPS[loopIdx];
      const wpIdx = i % loop.length;
      const [px, pz] = loop[wpIdx];
      const [nx, nz] = loop[(wpIdx + 1) % loop.length];
      const yaw = Math.atan2(nx - px, nz - pz);

      const g = new THREE.Group();
      const bodyGroup = new THREE.Group();
      g.add(bodyGroup);

      const jacketHex = jacketPalette[i % jacketPalette.length];
      const skinHex = skinPalette[i % skinPalette.length];
      const hairHex = hairPalette[i % hairPalette.length];
      const pantHex = pantPalette[i % pantPalette.length];

      // Merged rigid torso + undershirt + belt + neck (1 draw call instead of 4!)
      const torsoParts = [
        prepPart(torsoGeo, jacketHex, 0, 1.1, 0, 1.08, 1.0, 0.7),
        prepPart(shirtFrontGeo, 0xe2e8f0, 0, 1.12, 0.075),
        prepPart(beltGeo, 0x18181b, 0, 0.87, 0, 1.05, 1.0, 0.74),
        prepPart(neckGeo, skinHex, 0, 1.39, 0),
      ];
      const torsoMerged = mergeGeometries(torsoParts, false)!;
      torsoParts.forEach((p) => p.dispose());
      const torsoMesh = new THREE.Mesh(torsoMerged, pedVertMat);
      torsoMesh.castShadow = !isSoftwareGl;
      bodyGroup.add(torsoMesh);

      // Merged articulated head + hair + eyes under headPivot (1 draw call instead of 4!)
      const headPivot = new THREE.Group();
      headPivot.position.set(0, 1.51, 0);
      bodyGroup.add(headPivot);

      const headParts = [
        prepPart(headGeo, skinHex),
        prepPart(hairGeo, hairHex, 0, 0.018, -0.014, 1, 1, 1, -0.22),
        prepPart(eyeGeo, 0x111827, -0.04, 0.015, 0.105),
        prepPart(eyeGeo, 0x111827, 0.04, 0.015, 0.105),
      ];
      const headMerged = mergeGeometries(headParts, false)!;
      headParts.forEach((p) => p.dispose());
      const headMesh = new THREE.Mesh(headMerged, pedVertMat);
      headMesh.castShadow = !isSoftwareGl;
      headPivot.add(headMesh);

      // Shoulder-pivoted merged Arm + Hand (1 draw call per arm instead of 2!)
      const makeArm = (side: -1 | 1) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.225, 1.30, 0);
        const parts = [
          prepPart(armSleeveGeo, jacketHex, 0, -0.19, 0),
          prepPart(handGeo, skinHex, 0, -0.41, 0),
        ];
        const merged = mergeGeometries(parts, false)!;
        parts.forEach((p) => p.dispose());
        const mesh = new THREE.Mesh(merged, pedVertMat);
        mesh.castShadow = !isSoftwareGl;
        pivot.add(mesh);
        bodyGroup.add(pivot);
        return pivot;
      };
      const armL = makeArm(1);
      const armR = makeArm(-1);

      // Hip-pivoted merged Leg + Shoe (1 draw call per leg instead of 2!)
      const makeLeg = (side: -1 | 1) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.095, 0.81, 0);
        const parts = [
          prepPart(legGeo, pantHex, 0, -0.34, 0),
          prepPart(shoeGeo, 0x27272a, 0, -0.74, 0.045, 1, 1, 1, Math.PI / 2),
        ];
        const merged = mergeGeometries(parts, false)!;
        parts.forEach((p) => p.dispose());
        const mesh = new THREE.Mesh(merged, pedVertMat);
        mesh.castShadow = !isSoftwareGl;
        pivot.add(mesh);
        bodyGroup.add(pivot);
        return pivot;
      };
      const legL = makeLeg(1);
      const legR = makeLeg(-1);

      // Ground contact shadow
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.025;
      g.add(shadow);

      const spawnX = px + ((i % 3) - 1) * 0.65;
      const spawnZ = pz + (((i >> 1) % 3) - 1) * 0.45;
      g.position.set(spawnX, getTerrainHeight(spawnX, spawnZ), spawnZ);
      g.rotation.y = yaw;
      this.root.add(g);

      this.pedestrians.push({
        x: spawnX,
        z: spawnZ,
        yaw,
        speed: 1.25 + (i % 4) * 0.16,
        walkPhase: i * 1.1,
        loopIndex: loopIdx,
        wpIndex: (wpIdx + 1) % loop.length,
        root: g,
        bodyGroup,
        armL,
        armR,
        legL,
        legR,
        headPivot,
        knockVx: 0,
        knockVz: 0,
        knockedTimer: 0,
        fallPitch: 0,
        fallRoll: 0,
        pauseTimer: 0,
      });
    }
  }

  public setQuality(quality: GraphicsQuality): void {
    const cfg =
      quality === 'custom' ? GRAPHICS_PRESET_CONFIGS.high : GRAPHICS_PRESET_CONFIGS[quality];
    this.setDensity(cfg.trafficDensity, cfg.npcDensity);
  }

  public setDensity(trafficDensity: number, npcDensity: number): void {
    const tClamped = Math.max(0.25, Math.min(1.0, trafficDensity));
    const pClamped = Math.max(0.25, Math.min(1.0, npcDensity));
    this.activeCarLimit = Math.max(4, Math.min(this.cars.length, Math.round(this.cars.length * tClamped)));
    this.activePedLimit = Math.max(4, Math.min(this.pedestrians.length, Math.round(this.pedestrians.length * pClamped)));
    this.cars.forEach((c, idx) => {
      if (idx >= this.activeCarLimit) c.mesh.visible = false;
    });
    this.pedestrians.forEach((p, idx) => {
      if (idx >= this.activePedLimit) p.root.visible = false;
    });
  }

  public setRoutes(
    carLoops: [number, number][][],
    pedLoops: [number, number][][],
    flatGround: boolean,
    groundHeightFn?: (x: number, z: number) => number
  ): void {
    this.carLoops = carLoops.length > 0 ? carLoops : LOOPS;
    this.pedLoops = pedLoops.length > 0 ? pedLoops : SIDEWALK_LOOPS;
    this.flatGround = flatGround;
    this.groundHeightFn = groundHeightFn ?? null;

    this.cars.forEach((c, idx) => {
      const loopIdx = idx % this.carLoops.length;
      const loop = this.carLoops[loopIdx];
      const wpIdx = idx % Math.max(1, loop.length);
      const nextIdx = (wpIdx + 1) % loop.length;
      const [sx, sz] = loop[wpIdx];
      const [nx, nz] = loop[nextIdx];
      c.loopIndex = loopIdx;
      c.waypointIndex = nextIdx;
      c.x = sx;
      c.z = sz;
      c.y = this.sampleGround(sx, sz);
      c.yaw = Math.atan2(nx - sx, nz - sz);
      c.currentSpeed = c.cruiseSpeed * 0.7;
      c.stunnedTimer = 0;
      c.knockVx = 0;
      c.knockVz = 0;
      c.mesh.position.set(c.x, c.y, c.z);
      c.mesh.rotation.set(0, c.yaw, 0);
    });

    this.pedestrians.forEach((p, idx) => {
      const loopIdx = idx % this.pedLoops.length;
      const loop = this.pedLoops[loopIdx];
      const wpIdx = idx % Math.max(1, loop.length);
      const [sx, sz] = loop[wpIdx];
      p.loopIndex = loopIdx;
      p.wpIndex = (wpIdx + 1) % loop.length;
      p.x = sx;
      p.z = sz;
      p.knockedTimer = 0;
      p.knockVx = 0;
      p.knockVz = 0;
      p.root.position.set(sx, this.sampleGround(sx, sz), sz);
    });
  }

  public resetDefaultRoutes(): void {
    this.setRoutes(LOOPS, SIDEWALK_LOOPS, false);
  }

  public getStats(): { activeTraffic: number; activePeds: number } {
    return {
      activeTraffic: Math.min(this.activeCarLimit, this.cars.length),
      activePeds: Math.min(this.activePedLimit, this.pedestrians.length),
    };
  }

  public step(
    dt: number,
    playerX: number,
    playerZ: number,
    playerSpeed = 0,
    colliderGrid?: SpatialHashGrid
  ): void {
    this.lodTick = (this.lodTick + 1) & 1023;
    // 1. Update AI Traffic Vehicles (3-tier Distance LOD + real collision impulse recovery!)
    for (let i = 0; i < this.activeCarLimit && i < this.cars.length; i++) {
      const car = this.cars[i];
      const loop = this.carLoops[car.loopIndex % this.carLoops.length];
      const target = loop[car.waypointIndex % loop.length];

      if (car.stunnedTimer > 0) {
        car.stunnedTimer = Math.max(0, car.stunnedTimer - dt);
        car.yaw += car.knockYawVel * dt;
        car.knockYawVel *= Math.exp(-5.0 * dt);
        car.x += car.knockVx * dt;
        car.z += car.knockVz * dt;
        car.knockVx *= Math.exp(-4.0 * dt);
        car.knockVz *= Math.exp(-4.0 * dt);
        car.currentSpeed *= Math.exp(-6.0 * dt);
        const resolved = resolvePointOutOfGrid(car.x, car.z, car.radius, colliderGrid);
        car.x = resolved.x;
        car.z = resolved.z;
      } else {
        const dx = target[0] - car.x;
        const dz = target[1] - car.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 5.0) {
          car.waypointIndex = (car.waypointIndex + 1) % loop.length;
        }

        const desiredYaw = Math.atan2(dx, dz);
        let yawDiff = desiredYaw - car.yaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        car.yaw += yawDiff * Math.min(1, dt * 4.2);

        const fwdX = Math.sin(car.yaw);
        const fwdZ = Math.cos(car.yaw);

        let blocked = false;
        const pDx = playerX - car.x;
        const pDz = playerZ - car.z;
        const pAhead = pDx * fwdX + pDz * fwdZ;
        const pLat = Math.abs(pDx * fwdZ - pDz * fwdX);
        if (pAhead > 0 && pAhead < 10.5 && pLat < 2.8) blocked = true;

        if (!blocked) {
          for (let j = 0; j < this.activeCarLimit && j < this.cars.length; j++) {
            if (i === j) continue;
            const other = this.cars[j];
            const oDx = other.x - car.x;
            const oDz = other.z - car.z;
            const oAhead = oDx * fwdX + oDz * fwdZ;
            const oLat = Math.abs(oDx * fwdZ - oDz * fwdX);
            if (oAhead > 0 && oAhead < 9.5 && oLat < 2.4) {
              blocked = true;
              break;
            }
          }
        }

        const targetSpeed = blocked ? 0 : car.cruiseSpeed;
        const accelRate = blocked ? 14.0 : 4.5;
        car.currentSpeed += (targetSpeed - car.currentSpeed) * Math.min(1, dt * accelRate);

        car.x += fwdX * car.currentSpeed * dt;
        car.z += fwdZ * car.currentSpeed * dt;
      }

      const fwdX = Math.sin(car.yaw);
      const fwdZ = Math.cos(car.yaw);
      car.vx = fwdX * car.currentSpeed + car.knockVx;
      car.vz = fwdZ * car.currentSpeed + car.knockVz;

      car.impactPitch *= Math.exp(-8.0 * dt);
      car.impactRoll *= Math.exp(-8.0 * dt);

      let distSq = (car.x - playerX) * (car.x - playerX) + (car.z - playerZ) * (car.z - playerZ);
      // In full-city mode, recycle far-away cars onto local streets around the player so every district stays lively!
      if (this.flatGround && distSq > 440 * 440 && (this.lodTick + i) % 12 === 0 && this.carLoops.length > 0) {
        let bestLoop = car.loopIndex;
        let bestWp = 0;
        let bestD = Infinity;
        for (let li = 0; li < this.carLoops.length; li++) {
          const lp = this.carLoops[li];
          for (let wi = 0; wi < lp.length; wi += Math.max(1, Math.floor(lp.length / 4))) {
            const d = Math.hypot(lp[wi][0] - playerX, lp[wi][1] - playerZ);
            if (d >= 48 && d < bestD) {
              bestD = d;
              bestLoop = li;
              bestWp = wi;
            }
          }
        }
        const chosen = this.carLoops[bestLoop];
        const nextWp = (bestWp + 1) % chosen.length;
        const [sx, sz] = chosen[bestWp];
        const [nx, nz] = chosen[nextWp];
        // Slight offset per car so recycled vehicles don't stack on identical spot
        const yaw = Math.atan2(nx - sx, nz - sz);
        const stagger = ((i % 5) - 2) * 14;
        car.loopIndex = bestLoop;
        car.waypointIndex = nextWp;
        car.x = sx + Math.sin(yaw) * stagger;
        car.z = sz + Math.cos(yaw) * stagger;
        car.y = this.sampleGround(car.x, car.z);
        car.yaw = yaw;
        car.currentSpeed = car.cruiseSpeed * 0.75;
        car.stunnedTimer = 0;
        car.knockVx = 0;
        car.knockVz = 0;
        distSq = (car.x - playerX) * (car.x - playerX) + (car.z - playerZ) * (car.z - playerZ);
      }
      const isVisible = distSq < 260 * 260;
      car.mesh.visible = isVisible;
      if (isVisible) {
        const isNear = distSq < 65 * 65;
        if (isNear || ((this.lodTick + i) & 1) === 0) {
          car.y = this.sampleGround(car.x, car.z);
        }
        car.wheelSpin += (car.currentSpeed / 0.34) * dt;
        car.mesh.position.set(car.x, car.y, car.z);
        car.mesh.rotation.set(car.impactPitch, car.yaw, car.impactRoll);
        if (isNear) {
          for (const w of car.wheels) w.rotation.x = car.wheelSpin;
        }
      } else {
        car.y = this.sampleGround(car.x, car.z);
      }
    }

    // 2. Update Articulated Pedestrians (walk, dodge, avoid trees/buildings, stumble on impact!)
    for (let i = 0; i < this.activePedLimit && i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      let distPlayer = Math.hypot(playerX - p.x, playerZ - p.z);
      if (this.flatGround && distPlayer > 280 && (this.lodTick + i) % 16 === 0 && this.pedLoops.length > 0) {
        let bestLoop = p.loopIndex;
        let bestWp = 0;
        let bestD = Infinity;
        for (let li = 0; li < this.pedLoops.length; li++) {
          const lp = this.pedLoops[li];
          for (let wi = 0; wi < lp.length; wi += Math.max(1, Math.floor(lp.length / 4))) {
            const d = Math.hypot(lp[wi][0] - playerX, lp[wi][1] - playerZ);
            if (d >= 18 && d < bestD) {
              bestD = d;
              bestLoop = li;
              bestWp = wi;
            }
          }
        }
        const chosen = this.pedLoops[bestLoop];
        p.loopIndex = bestLoop;
        p.wpIndex = (bestWp + 1) % chosen.length;
        const jitter = ((i % 5) - 2) * 3.5;
        p.x = chosen[bestWp][0] + jitter;
        p.z = chosen[bestWp][1] - jitter * 0.6;
        p.knockedTimer = 0;
        p.root.position.set(p.x, 0, p.z);
        distPlayer = Math.hypot(playerX - p.x, playerZ - p.z);
      }

      if (p.knockedTimer > 0) {
        p.knockedTimer = Math.max(0, p.knockedTimer - dt);
        p.x += p.knockVx * dt;
        p.z += p.knockVz * dt;
        p.knockVx *= Math.exp(-5.6 * dt);
        p.knockVz *= Math.exp(-5.6 * dt);
        const stumblePhase = (1 - Math.min(1, p.knockedTimer / 1.1)) * Math.PI;
        p.fallPitch = Math.sin(stumblePhase) * 0.85;
        p.fallRoll = Math.sin(stumblePhase * 1.3) * 0.32;
        p.walkPhase += dt * 9.0;
      } else {
        p.fallPitch *= Math.exp(-8.0 * dt);
        p.fallRoll *= Math.exp(-8.0 * dt);

        const fleeing = distPlayer < 9.5 && Math.abs(playerSpeed) > 5.0;
        if (fleeing) {
          const awayYaw = Math.atan2(p.x - playerX, p.z - playerZ);
          p.yaw = awayYaw;
          const fleeSpeed = 4.4;
          p.x += Math.sin(p.yaw) * fleeSpeed * dt;
          p.z += Math.cos(p.yaw) * fleeSpeed * dt;
          p.walkPhase += fleeSpeed * dt * 3.4;
        } else if (p.pauseTimer > 0) {
          p.pauseTimer = Math.max(0, p.pauseTimer - dt);
        } else {
          const loop = this.pedLoops[p.loopIndex % this.pedLoops.length];
          const target = loop[p.wpIndex % loop.length];
          const dx = target[0] - p.x;
          const dz = target[1] - p.z;
          if (Math.hypot(dx, dz) < 1.2) {
            p.wpIndex = (p.wpIndex + 1) % loop.length;
            if ((i + p.wpIndex) % 3 === 0) p.pauseTimer = 0.7;
          }
          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - p.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          p.yaw += diff * Math.min(1, dt * 5.2);
          p.x += Math.sin(p.yaw) * p.speed * dt;
          p.z += Math.cos(p.yaw) * p.speed * dt;
          p.walkPhase += p.speed * dt * 3.2;
        }
      }

      // Keep pedestrians cleanly outside tree trunks & building walls (near/mid LOD only)
      if (distPlayer < 95 && (distPlayer < 45 || ((this.lodTick + i) & 1) === 0)) {
        const res = resolvePointOutOfGrid(p.x, p.z, 0.32, colliderGrid);
        p.x = res.x;
        p.z = res.z;
      }

      const pedVisible = distPlayer < 155;
      p.root.visible = pedVisible;
      if (pedVisible) {
        const isNear = distPlayer < 55;
        if (isNear || ((this.lodTick + i) & 1) === 0) {
          const py = this.sampleGround(p.x, p.z);
          p.root.position.set(p.x, py, p.z);
        } else {
          p.root.position.x = p.x;
          p.root.position.z = p.z;
        }
        p.root.rotation.y = p.yaw;

        if (isNear || ((this.lodTick + i) & 1) === 0) {
          const isKnocked = p.knockedTimer > 0;
          const isPaused = !isKnocked && p.pauseTimer > 0;
          const amp = isKnocked ? 0.95 : isPaused ? 0.04 : distPlayer < 9.5 && Math.abs(playerSpeed) > 5.0 ? 0.85 : 0.52;
          const swing = Math.sin(p.walkPhase) * amp;

          p.legL.rotation.x = swing;
          p.legR.rotation.x = -swing;
          p.armL.rotation.x = isKnocked ? -1.4 : -swing * 0.78;
          p.armR.rotation.x = isKnocked ? -1.1 : swing * 0.78;
          p.bodyGroup.position.y = isPaused || isKnocked ? 0 : Math.abs(Math.sin(p.walkPhase)) * 0.036;
          p.bodyGroup.rotation.x = p.fallPitch;
          p.bodyGroup.rotation.z = p.fallRoll;
          p.headPivot.rotation.y = isPaused ? Math.sin(p.pauseTimer * 3.5) * 0.35 : 0;
        }
      }
    }
  }

  public getActiveTraffic(): TrafficCollider[] {
    const res: TrafficCollider[] = [];
    for (let i = 0; i < this.activeCarLimit && i < this.cars.length; i++) {
      const c = this.cars[i];
      res.push({
        id: i,
        x: c.x,
        z: c.z,
        yaw: c.yaw,
        radius: c.radius,
        massKg: c.massKg,
        vx: c.vx,
        vz: c.vz,
        onImpact: (ivx, ivz, spinImp) => {
          c.knockVx += ivx;
          c.knockVz += ivz;
          c.knockYawVel = Math.max(-4.5, Math.min(4.5, c.knockYawVel + spinImp));
          c.stunnedTimer = Math.max(c.stunnedTimer, 1.45);
          c.impactPitch = Math.max(-0.08, Math.min(0.08, (ivz * Math.cos(c.yaw) + ivx * Math.sin(c.yaw)) * 0.008));
          c.impactRoll = Math.max(-0.1, Math.min(0.1, (ivx * Math.cos(c.yaw) - ivz * Math.sin(c.yaw)) * 0.01));
        },
      });
    }
    return res;
  }

  public getActivePedestrians(): PedestrianCollider[] {
    const res: PedestrianCollider[] = [];
    for (let i = 0; i < this.activePedLimit && i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      res.push({
        x: p.x,
        z: p.z,
        radius: 0.32,
        onImpact: (ivx, ivz, severity) => {
          p.knockVx = ivx;
          p.knockVz = ivz;
          p.knockedTimer = Math.max(p.knockedTimer, 0.55 + severity * 0.9);
          p.x += ivx * 0.04;
          p.z += ivz * 0.04;
        },
      });
    }
    return res;
  }

  public dispose(): void {
    // Pedestrian geometries are shared across all NPCs; dispose unique sets cleanly
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    this.pedestrians.forEach((p) => {
      p.root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          if (child.geometry && !disposedGeos.has(child.geometry)) {
            disposedGeos.add(child.geometry);
            child.geometry.dispose();
          }
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (m && !disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          }
        }
      });
    });
    // Traffic template geometries are owned by vehicleLoader; only detach wrappers here
    this.cars.forEach((c) => {
      this.root.remove(c.mesh);
    });
    this.pedestrians.forEach((p) => {
      this.root.remove(p.root);
    });
    this.cars = [];
    this.pedestrians = [];
  }
}
