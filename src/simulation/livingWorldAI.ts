import * as THREE from 'three';
import type { LoadedVehicleAssets } from '../scene/vehicleLoader';
import type { GraphicsQuality } from '../types/game';
import { getTerrainHeight } from '../world/terrainMath';

export interface TrafficCarState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
  mesh: THREE.Group;
  wheels: THREE.Object3D[];
  loopIndex: number;
  waypointIndex: number;
  cruiseSpeed: number;
  currentSpeed: number;
  wheelSpin: number;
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
  legL: THREE.Mesh;
  legR: THREE.Mesh;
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

const LOOPS = [INNER_BOULEVARD_LOOP, DOWNTOWN_AVENUE_LOOP, GRAND_HIGHWAY_LOOP];

const SIDEWALK_LOOPS: [number, number][][] = [
  // Central City Park Plaza walkers
  [
    [19, -25],
    [43, -25],
    [43, -41],
    [19, -41],
  ],
  // Commercial Blvd sidewalk strollers
  [
    [-46, -24],
    [46, -24],
    [46, -64],
    [-46, -64],
  ],
  // Courtyard / Residential street walkers
  [
    [-45, -9],
    [-12, -9],
    [-12, 8],
    [-45, 8],
  ],
];

export class LivingWorldAIManager {
  public readonly root = new THREE.Group();
  private cars: TrafficCarState[] = [];
  private pedestrians: PedestrianState[] = [];
  private activeCarLimit = 14;
  private activePedLimit = 10;

  constructor(assets: LoadedVehicleAssets, isSoftwareGl: boolean) {
    this.root.name = 'living-world-ai';

    const spawnConfigs: { templateIdx: number; loopIdx: number; wpIdx: number; speed: number }[] = [
      { templateIdx: 2, loopIdx: 0, wpIdx: 0, speed: 9.5 }, // Taxi
      { templateIdx: 0, loopIdx: 0, wpIdx: 2, speed: 10.2 }, // Sedan
      { templateIdx: 3, loopIdx: 0, wpIdx: 4, speed: 11.4 }, // Police
      { templateIdx: 4, loopIdx: 0, wpIdx: 6, speed: 9.2 }, // SUV
      { templateIdx: 1, loopIdx: 1, wpIdx: 0, speed: 13.5 }, // Sports Sedan
      { templateIdx: 0, loopIdx: 1, wpIdx: 2, speed: 12.2 },
      { templateIdx: 2, loopIdx: 1, wpIdx: 4, speed: 12.0 },
      { templateIdx: 4, loopIdx: 1, wpIdx: 6, speed: 11.8 },
      { templateIdx: 1, loopIdx: 2, wpIdx: 0, speed: 21.0 }, // Grand Highway Sports
      { templateIdx: 0, loopIdx: 2, wpIdx: 1, speed: 18.5 },
      { templateIdx: 4, loopIdx: 2, wpIdx: 2, speed: 17.5 },
      { templateIdx: 2, loopIdx: 2, wpIdx: 4, speed: 18.2 },
      { templateIdx: 3, loopIdx: 2, wpIdx: 5, speed: 22.0 }, // Highway Police
      { templateIdx: 0, loopIdx: 2, wpIdx: 7, speed: 19.0 },
    ];

    for (const cfg of spawnConfigs) {
      const tpl = assets.trafficTemplates[cfg.templateIdx % assets.trafficTemplates.length];
      if (!tpl) continue;

      const wrapper = new THREE.Group();
      const clone = tpl.scene.clone(true);
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone);
      const nativeLen = Math.max(0.5, box.max.z - box.min.z);
      const scale = 4.35 / nativeLen;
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
      const loop = LOOPS[cfg.loopIdx];
      const [sx, sz] = loop[cfg.wpIdx % loop.length];
      const [nx, nz] = loop[(cfg.wpIdx + 1) % loop.length];
      const yaw = Math.atan2(nx - sx, nz - sz);
      const sy = getTerrainHeight(sx, sz);

      wrapper.position.set(sx, sy, sz);
      wrapper.rotation.y = yaw;
      this.root.add(wrapper);

      this.cars.push({
        x: sx,
        y: sy,
        z: sz,
        yaw,
        radius: 1.6,
        mesh: wrapper,
        wheels,
        loopIndex: cfg.loopIdx,
        waypointIndex: (cfg.wpIdx + 1) % loop.length,
        cruiseSpeed: cfg.speed,
        currentSpeed: cfg.speed,
        wheelSpin: 0,
      });
    }

    // Build Lightweight Articulated Pedestrians
    const shirtPalette = [0x3b82f6, 0xef4444, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899, 0x64748b];
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a882, roughness: 0.78 });
    const pantMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 });
    const torsoGeo = new THREE.CapsuleGeometry(0.16, 0.34, 4, 8);
    const headGeo = new THREE.SphereGeometry(0.115, 10, 8);
    const legGeo = new THREE.CapsuleGeometry(0.06, 0.48, 4, 6);

    for (let i = 0; i < 10; i++) {
      const loopIdx = i % SIDEWALK_LOOPS.length;
      const loop = SIDEWALK_LOOPS[loopIdx];
      const wpIdx = i % loop.length;
      const [px, pz] = loop[wpIdx];
      const [nx, nz] = loop[(wpIdx + 1) % loop.length];
      const yaw = Math.atan2(nx - px, nz - pz);

      const g = new THREE.Group();
      const shirtMat = new THREE.MeshStandardMaterial({
        color: shirtPalette[i % shirtPalette.length],
        roughness: 0.82,
      });
      const torso = new THREE.Mesh(torsoGeo, shirtMat);
      torso.position.y = 1.1;
      torso.castShadow = !isSoftwareGl;
      g.add(torso);

      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.y = 1.5;
      g.add(head);

      const legL = new THREE.Mesh(legGeo, pantMat);
      legL.position.set(0.08, 0.45, 0);
      const legR = new THREE.Mesh(legGeo, pantMat);
      legR.position.set(-0.08, 0.45, 0);
      g.add(legL, legR);

      g.position.set(px + (i % 3) * 0.7, getTerrainHeight(px, pz), pz);
      g.rotation.y = yaw;
      this.root.add(g);

      this.pedestrians.push({
        x: g.position.x,
        z: g.position.z,
        yaw,
        speed: 1.35 + (i % 3) * 0.2,
        walkPhase: i * 1.1,
        loopIndex: loopIdx,
        wpIndex: (wpIdx + 1) % loop.length,
        root: g,
        legL,
        legR,
      });
    }
  }

  public setQuality(quality: GraphicsQuality): void {
    this.activeCarLimit =
      quality === 'low' ? 6 : quality === 'medium' ? 10 : quality === 'high' ? 12 : this.cars.length;
    this.activePedLimit = quality === 'low' ? 4 : quality === 'medium' ? 7 : this.pedestrians.length;
    this.cars.forEach((c, idx) => {
      c.mesh.visible = idx < this.activeCarLimit;
    });
    this.pedestrians.forEach((p, idx) => {
      p.root.visible = idx < this.activePedLimit;
    });
  }

  public step(dt: number, playerX: number, playerZ: number, playerSpeed = 0): void {
    // 1. Update AI Traffic Vehicles
    for (let i = 0; i < this.activeCarLimit && i < this.cars.length; i++) {
      const car = this.cars[i];
      const loop = LOOPS[car.loopIndex];
      const target = loop[car.waypointIndex];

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
      const distSq = (car.x - playerX) * (car.x - playerX) + (car.z - playerZ) * (car.z - playerZ);
      const isVisible = distSq < 260 * 260;
      car.mesh.visible = isVisible;
      if (isVisible) {
        car.y = getTerrainHeight(car.x, car.z);
        car.wheelSpin += (car.currentSpeed / 0.34) * dt;
        car.mesh.position.set(car.x, car.y, car.z);
        car.mesh.rotation.y = car.yaw;
        for (const w of car.wheels) w.rotation.x = car.wheelSpin;
      } else {
        car.y = 0;
      }
    }

    // 2. Update Sidewalk Pedestrians (distance-throttled near player camera)
    for (let i = 0; i < this.activePedLimit && i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      const distPlayer = Math.hypot(playerX - p.x, playerZ - p.z);
      const fleeing = distPlayer < 9.0 && Math.abs(playerSpeed) > 6.5;

      if (fleeing) {
        // React and sprint perpendicularly away from speeding car
        const awayYaw = Math.atan2(p.x - playerX, p.z - playerZ);
        p.yaw = awayYaw;
        const fleeSpeed = 4.2;
        p.x += Math.sin(p.yaw) * fleeSpeed * dt;
        p.z += Math.cos(p.yaw) * fleeSpeed * dt;
        p.walkPhase += fleeSpeed * dt * 3.4;
      } else {
        const loop = SIDEWALK_LOOPS[p.loopIndex];
        const target = loop[p.wpIndex];
        const dx = target[0] - p.x;
        const dz = target[1] - p.z;
        if (Math.hypot(dx, dz) < 1.2) {
          p.wpIndex = (p.wpIndex + 1) % loop.length;
        }
        const desiredYaw = Math.atan2(dx, dz);
        let diff = desiredYaw - p.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        p.yaw += diff * Math.min(1, dt * 5.0);
        p.x += Math.sin(p.yaw) * p.speed * dt;
        p.z += Math.cos(p.yaw) * p.speed * dt;
        p.walkPhase += p.speed * dt * 3.2;
      }

      const pedVisible = distPlayer < 160;
      p.root.visible = pedVisible;
      if (pedVisible) {
        const py = getTerrainHeight(p.x, p.z);
        p.root.position.set(p.x, py, p.z);
        p.root.rotation.y = p.yaw;
        const swing = Math.sin(p.walkPhase) * (fleeing ? 0.85 : 0.48);
        p.legL.rotation.x = swing;
        p.legR.rotation.x = -swing;
      }
    }
  }

  public getActiveTraffic(): { x: number; z: number; yaw: number; radius: number }[] {
    const res: { x: number; z: number; yaw: number; radius: number }[] = [];
    for (let i = 0; i < this.activeCarLimit && i < this.cars.length; i++) {
      const c = this.cars[i];
      res.push({ x: c.x, z: c.z, yaw: c.yaw, radius: c.radius });
    }
    return res;
  }

  public dispose(): void {
    this.cars.forEach((c) => {
      c.mesh.traverse((child) => {
        if (child instanceof THREE.Mesh) child.geometry?.dispose();
      });
    });
    this.pedestrians.forEach((p) => {
      p.root.traverse((child) => {
        if (child instanceof THREE.Mesh) child.geometry?.dispose();
      });
    });
    this.cars = [];
    this.pedestrians = [];
  }
}
