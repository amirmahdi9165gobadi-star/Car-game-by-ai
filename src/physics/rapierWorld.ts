import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export interface DynamicPropDesc {
  id: string;
  kind: 'cone' | 'barrel' | 'crate';
  x: number;
  y: number;
  z: number;
}

interface SyncedProp {
  body: RAPIER.RigidBody;
  mesh: THREE.Mesh;
}

/**
 * Integrates Rapier3D WASM rigid-body simulation for interactive dynamic street props
 * (traffic cones, highway barrels, port crates) reacting physically to the player vehicle.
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

    for (const p of propsList) {
      const halfH = p.kind === 'cone' ? 0.34 : p.kind === 'barrel' ? 0.46 : 0.45;
      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y + halfH + 0.04, p.z)
        .setLinearDamping(0.6)
        .setAngularDamping(0.8);
      const rb = world.createRigidBody(bodyDesc);

      const colliderDesc =
        p.kind === 'cone'
          ? RAPIER.ColliderDesc.cylinder(0.34, 0.25).setMass(4.5).setRestitution(0.35)
          : p.kind === 'barrel'
            ? RAPIER.ColliderDesc.cylinder(0.46, 0.38).setMass(16.0).setRestitution(0.28)
            : RAPIER.ColliderDesc.cuboid(0.45, 0.45, 0.45).setMass(22.0).setRestitution(0.2);
      world.createCollider(colliderDesc, rb);

      const mesh = new THREE.Mesh(
        p.kind === 'cone' ? coneGeo : p.kind === 'barrel' ? barrelGeo : crateGeo,
        p.kind === 'cone' ? coneMat : p.kind === 'barrel' ? barrelMat : crateMat
      );
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = true;
      mesh.position.set(p.x, p.y + halfH, p.z);
      this.root.add(mesh);
      this.props.push({ body: rb, mesh });
    }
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
      const { body, mesh } = this.props[i];
      if (body.isSleeping()) continue;
      const t = body.translation();
      const r = body.rotation();
      mesh.position.set(t.x, t.y, t.z);
      mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const p of this.props) {
      p.mesh.geometry.dispose();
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
  // Racing circuit pit cones
  { id: 'c1', kind: 'cone', x: 344, y: 0, z: -225 },
  { id: 'c2', kind: 'cone', x: 344, y: 0, z: -218 },
  { id: 'c3', kind: 'cone', x: 344, y: 0, z: -211 },
  { id: 'c4', kind: 'cone', x: 344, y: 0, z: -204 },
  // Airport runway barrels & crates
  { id: 'b1', kind: 'barrel', x: 96, y: 0, z: 432 },
  { id: 'b2', kind: 'barrel', x: 96, y: 0, z: 458 },
  { id: 'b3', kind: 'crate', x: 145, y: 0, z: 434 },
  { id: 'b4', kind: 'crate', x: 146.1, y: 0, z: 434.2 },
  // Port dockyard cargo crates
  { id: 'p1', kind: 'crate', x: -405, y: 0, z: 325 },
  { id: 'p2', kind: 'crate', x: -405, y: 0.95, z: 325 },
  { id: 'p3', kind: 'barrel', x: -422, y: 0, z: 295 },
  { id: 'p4', kind: 'barrel', x: -423.2, y: 0, z: 295.4 },
  // Commercial roadside cones near gas station
  { id: 'g1', kind: 'cone', x: -24, y: 0, z: -25 },
  { id: 'g2', kind: 'cone', x: -40, y: 0, z: -25 },
];
