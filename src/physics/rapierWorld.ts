import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { DynamicPropCollider } from '../simulation/worldPhysics';
import { getTerrainHeight } from '../world/terrainMath';

export interface DynamicPropDesc {
  id: string;
  kind: 'cone' | 'barrel' | 'crate' | 'barrier';
  x: number;
  y?: number;
  z: number;
  yaw?: number;
}

interface SyncedProp {
  id: string;
  kind: DynamicPropDesc['kind'];
  body: RAPIER.RigidBody;
  mesh: THREE.Mesh;
  radius: number;
  height: number;
  massKg: number;
}

/**
 * Integrates Rapier3D WASM rigid-body simulation for interactive dynamic street props
 * (traffic cones, highway barrels, port crates, road barriers) with bidirectional momentum coupling
 * back into the player vehicle physics engine.
 */
export class RapierPropWorld {
  public readonly root = new THREE.Group();
  private world: RAPIER.World | null = null;
  private playerBody: RAPIER.RigidBody | null = null;
  private props: SyncedProp[] = [];
  private disposed = false;

  constructor(private readonly isSoftwareGl: boolean) {
    this.root.name = 'rapier-dynamic-props';
  }

  public async init(propsList: DynamicPropDesc[]): Promise<void> {
    if (this.disposed) return;
    await RAPIER.init();
    if (this.disposed) return;

    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world = world;

    // Ground collider slab at y = 0
    const groundDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0);
    const groundBody = world.createRigidBody(groundDesc);
    world.createCollider(RAPIER.ColliderDesc.cuboid(750, 0.5, 750), groundBody);

    // Kinematic player car rigid body proxy pushed into Rapier props
    const carBodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0.12, 0.7, -0.35);
    this.playerBody = world.createRigidBody(carBodyDesc);
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.0, 0.65, 2.3), this.playerBody);

    // Shared prop geometries & materials
    const coneGeo = new THREE.ConeGeometry(0.26, 0.68, 10);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42 });

    const barrelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.92, 12);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.48, metalness: 0.35 });

    const crateGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x9c6b3b, roughness: 0.85 });

    const barrierGeo = new THREE.BoxGeometry(1.7, 0.78, 0.46);
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.55, metalness: 0.15 });

    for (const p of propsList) {
      const halfH =
        p.kind === 'cone'
          ? 0.34
          : p.kind === 'barrel'
            ? 0.46
            : p.kind === 'barrier'
              ? 0.39
              : 0.45;
      const baseGroundY = p.y ?? getTerrainHeight(p.x, p.z);
      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p.x, baseGroundY + halfH + 0.04, p.z)
        .setLinearDamping(0.55)
        .setAngularDamping(0.75);
      if (p.yaw) {
        const hy = p.yaw * 0.5;
        bodyDesc.setRotation({ x: 0, y: Math.sin(hy), z: 0, w: Math.cos(hy) });
      }
      const rb = world.createRigidBody(bodyDesc);

      const massKg =
        p.kind === 'cone'
          ? 6.0
          : p.kind === 'barrel'
            ? 24.0
            : p.kind === 'barrier'
              ? 55.0
              : 32.0;
      const radius =
        p.kind === 'cone'
          ? 0.28
          : p.kind === 'barrel'
            ? 0.4
            : p.kind === 'barrier'
              ? 0.78
              : 0.52;

      const colliderDesc =
        p.kind === 'cone'
          ? RAPIER.ColliderDesc.cylinder(0.34, 0.25).setMass(massKg).setRestitution(0.35)
          : p.kind === 'barrel'
            ? RAPIER.ColliderDesc.cylinder(0.46, 0.38).setMass(massKg).setRestitution(0.28)
            : p.kind === 'barrier'
              ? RAPIER.ColliderDesc.cuboid(0.85, 0.39, 0.23).setMass(massKg).setRestitution(0.18)
              : RAPIER.ColliderDesc.cuboid(0.45, 0.45, 0.45).setMass(massKg).setRestitution(0.2);
      world.createCollider(colliderDesc, rb);

      const mesh = new THREE.Mesh(
        p.kind === 'cone'
          ? coneGeo
          : p.kind === 'barrel'
            ? barrelGeo
            : p.kind === 'barrier'
              ? barrierGeo
              : crateGeo,
        p.kind === 'cone'
          ? coneMat
          : p.kind === 'barrel'
            ? barrelMat
            : p.kind === 'barrier'
              ? barrierMat
              : crateMat
      );
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = true;
      mesh.position.set(p.x, baseGroundY + halfH, p.z);
      if (p.yaw) mesh.rotation.y = p.yaw;
      this.root.add(mesh);
      this.props.push({
        id: p.id,
        kind: p.kind,
        body: rb,
        mesh,
        radius,
        height: halfH * 2,
        massKg,
      });
    }
  }

  public getActiveColliders(focusX: number, focusZ: number, radiusLimit = 55): DynamicPropCollider[] {
    if (!this.world) return [];
    const res: DynamicPropCollider[] = [];
    const limitSq = radiusLimit * radiusLimit;
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      const t = p.body.translation();
      const dx = t.x - focusX;
      const dz = t.z - focusZ;
      if (dx * dx + dz * dz > limitSq) continue;
      const lin = p.body.linvel();
      res.push({
        id: p.id,
        x: t.x,
        y: t.y - p.height * 0.5,
        z: t.z,
        radius: p.radius,
        height: p.height,
        massKg: p.massKg,
        vx: lin.x,
        vz: lin.z,
        onImpact: (ivx, ivz, liftVy) => {
          p.body.wakeUp();
          p.body.applyImpulse(
            {
              x: ivx * p.massKg * 0.48,
              y: liftVy * p.massKg * 0.42,
              z: ivz * p.massKg * 0.48,
            },
            true
          );
          p.body.applyTorqueImpulse(
            {
              x: (Math.random() - 0.5) * p.massKg * 0.28,
              y: (Math.random() - 0.5) * p.massKg * 0.2,
              z: (Math.random() - 0.5) * p.massKg * 0.28,
            },
            true
          );
        },
      });
    }
    return res;
  }

  public step(carX: number, carY: number, carZ: number, carYaw: number): void {
    if (!this.world || !this.playerBody) return;

    const halfYaw = carYaw * 0.5;
    this.playerBody.setNextKinematicTranslation({ x: carX, y: carY + 0.65, z: carZ });
    this.playerBody.setNextKinematicRotation({
      x: 0,
      y: Math.sin(halfYaw),
      z: 0,
      w: Math.cos(halfYaw),
    });

    this.world.step();

    for (let i = 0; i < this.props.length; i++) {
      const { body, mesh, height } = this.props[i];
      if (body.isSleeping()) continue;
      const t = body.translation();
      const floorH = getTerrainHeight(t.x, t.z) + height * 0.48;
      if (t.y < floorH) {
        body.setTranslation({ x: t.x, y: floorH, z: t.z }, true);
        const lv = body.linvel();
        if (lv.y < 0) body.setLinvel({ x: lv.x * 0.9, y: -lv.y * 0.2, z: lv.z * 0.9 }, true);
      }
      const r = body.rotation();
      const nt = body.translation();
      mesh.position.set(nt.x, nt.y, nt.z);
      mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  public dispose(): void {
    this.disposed = true;
    const disposedGeos = new Set<THREE.BufferGeometry>();
    for (const p of this.props) {
      if (!disposedGeos.has(p.mesh.geometry)) {
        p.mesh.geometry.dispose();
        disposedGeos.add(p.mesh.geometry);
      }
    }
    this.props = [];
    if (this.world) {
      try {
        this.world.free();
      } catch {
        // Ignore wasm dispose error
      }
      this.world = null;
    }
  }
}

export const WORLD_DYNAMIC_PROPS: DynamicPropDesc[] = [
  // Racing circuit pit cones & safety barriers
  { id: 'c1', kind: 'cone', x: 344, z: -225 },
  { id: 'c2', kind: 'cone', x: 344, z: -218 },
  { id: 'c3', kind: 'cone', x: 344, z: -211 },
  { id: 'c4', kind: 'cone', x: 344, z: -204 },
  { id: 'rb1', kind: 'barrier', x: 346, z: -135, yaw: Math.PI / 2 },
  { id: 'rb2', kind: 'barrier', x: 346, z: -131, yaw: Math.PI / 2 },
  // Mafi Urmia Dastgheib & Niayesh work-zone cones & barriers
  { id: 'mc1', kind: 'cone', x: 184, z: -149 },
  { id: 'mc2', kind: 'cone', x: 184, z: -146 },
  { id: 'mc3', kind: 'barrier', x: 244, z: -129 },
  { id: 'mc4', kind: 'cone', x: 241, z: -129 },
  // Downtown central intersection barriers & cones
  { id: 'dc1', kind: 'barrier', x: -10, z: -149 },
  { id: 'dc2', kind: 'cone', x: 10, z: -149 },
  { id: 'dc3', kind: 'cone', x: 12, z: -149 },
  // Airport runway barrels & crates
  { id: 'b1', kind: 'barrel', x: 96, z: 432 },
  { id: 'b2', kind: 'barrel', x: 96, z: 458 },
  { id: 'b3', kind: 'crate', x: 145, z: 434 },
  { id: 'b4', kind: 'crate', x: 146.1, z: 434.2 },
  // Port dockyard cargo crates & barrels
  { id: 'p1', kind: 'crate', x: -405, z: 325 },
  { id: 'p2', kind: 'crate', x: -405, y: 0.95, z: 325 },
  { id: 'p3', kind: 'barrel', x: -422, z: 295 },
  { id: 'p4', kind: 'barrel', x: -423.2, z: 295.4 },
  // Commercial roadside cones near gas station
  { id: 'g1', kind: 'cone', x: -24, z: -25 },
  { id: 'g2', kind: 'cone', x: -40, z: -25 },
  { id: 'g3', kind: 'barrel', x: -32, z: -26.5 },
];
