import * as THREE from 'three';
import type { SpatialAABB, SpatialHashGrid } from '../engine/spatialGrid';
import type { CarState, DynamicPropCollider } from '../simulation/worldPhysics';
import { VEHICLE_SPECS } from '../types/game';

const _aabbScratch: SpatialAABB[] = [];

/**
 * Developer Physics Debug Renderer (`F9` or Settings toggle):
 * Visualizes active vehicle OBB collision volume, center of mass, velocity vector,
 * 4-wheel suspension travel rays, tire contact points (green=grounded, red=air),
 * nearby static AABB colliders, and Rapier dynamic props.
 * Performs zero allocation/draw work when disabled.
 */
export class PhysicsDebugVisualizer {
  public readonly root = new THREE.Group();
  private enabled = false;

  private readonly vehicleBox: THREE.LineSegments;
  private readonly comSphere: THREE.Mesh;
  private readonly velocityLine: THREE.Line;
  private readonly velocityPos: Float32Array;
  private readonly suspRays: THREE.Line[] = [];
  private readonly contactSpheres: THREE.Mesh[] = [];
  private readonly staticBoxPool: THREE.LineSegments[] = [];
  private readonly propCirclePool: THREE.LineLoop[] = [];

  private readonly groundedMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  private readonly airMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  constructor() {
    this.root.name = 'physics-debug-overlay';
    this.root.visible = false;

    const unitBoxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.vehicleBox = new THREE.LineSegments(
      unitBoxGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 })
    );
    this.root.add(this.vehicleBox);

    this.comSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    this.root.add(this.comSphere);

    this.velocityPos = new Float32Array(6);
    const velGeo = new THREE.BufferGeometry();
    velGeo.setAttribute('position', new THREE.BufferAttribute(this.velocityPos, 3));
    this.velocityLine = new THREE.Line(
      velGeo,
      new THREE.LineBasicMaterial({ color: 0xf97316 })
    );
    this.root.add(this.velocityLine);

    // 4-wheel suspension rays + contact patches (FL, FR, RL, RR)
    for (let i = 0; i < 4; i++) {
      const rayPos = new Float32Array(6);
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.BufferAttribute(rayPos, 3));
      const ray = new THREE.Line(
        rGeo,
        new THREE.LineBasicMaterial({ color: 0xa855f7 })
      );
      this.suspRays.push(ray);
      this.root.add(ray);

      const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), this.groundedMat);
      this.contactSpheres.push(sphere);
      this.root.add(sphere);
    }

    // Pool of 24 static AABB debug wireframes
    const staticMat = new THREE.LineBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 24; i++) {
      const seg = new THREE.LineSegments(unitBoxGeo, staticMat);
      seg.visible = false;
      this.staticBoxPool.push(seg);
      this.root.add(seg);
    }

    // Pool of 12 dynamic prop wireframes
    const ringPts: THREE.Vector3[] = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    const propMat = new THREE.LineBasicMaterial({ color: 0x34d399 });
    for (let i = 0; i < 12; i++) {
      const loop = new THREE.LineLoop(ringGeo, propMat);
      loop.visible = false;
      this.propCirclePool.push(loop);
      this.root.add(loop);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    this.root.visible = on;
  }

  public update(
    car: CarState,
    colliderGrid: SpatialHashGrid,
    dynamicProps: DynamicPropCollider[]
  ): void {
    if (!this.enabled) return;

    const spec = VEHICLE_SPECS[car.vehicleId];
    const sinY = Math.sin(car.yaw);
    const cosY = Math.cos(car.yaw);

    // 1. Vehicle OBB wireframe & Center of Mass
    this.vehicleBox.position.set(car.x, car.y + 0.68 + car.suspHeave, car.z);
    this.vehicleBox.rotation.set(car.pitch + car.pitchSpring, car.yaw, car.roll + car.rollSpring + car.rolloverAngle);
    this.vehicleBox.scale.set(spec.halfWidth * 2, 1.32, spec.halfLength * 2);

    this.comSphere.position.set(car.x, car.y + 0.58 + car.suspHeave, car.z);

    // 2. Velocity vector arrow (scaled 0.25m per m/s)
    const vAttr = this.velocityLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.velocityPos[0] = car.x;
    this.velocityPos[1] = car.y + 0.8;
    this.velocityPos[2] = car.z;
    this.velocityPos[3] = car.x + car.vx * 0.28;
    this.velocityPos[4] = car.y + 0.8 + car.vy * 0.25;
    this.velocityPos[5] = car.z + car.vz * 0.28;
    vAttr.needsUpdate = true;

    // 3. 4-Wheel suspension rays & contact patch spheres
    const hw = spec.trackWidth * 0.46;
    const hl = spec.wheelbase * 0.46;
    const corners: [number, number][] = [
      [hw, hl],
      [-hw, hl],
      [hw, -hl],
      [-hw, -hl],
    ];
    for (let i = 0; i < 4; i++) {
      const [lx, lz] = corners[i];
      const wx = car.x + cosY * lx + sinY * lz;
      const wz = car.z - sinY * lx + cosY * lz;
      const groundY = car.telemetry.wheelGroundY[i];
      const topY = car.y + spec.suspensionRest + spec.wheelRadius + car.suspHeave;

      const rAttr = this.suspRays[i].geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = rAttr.array as Float32Array;
      arr[0] = wx;
      arr[1] = topY;
      arr[2] = wz;
      arr[3] = wx;
      arr[4] = groundY + 0.04;
      arr[5] = wz;
      rAttr.needsUpdate = true;

      const contactSphere = this.contactSpheres[i];
      contactSphere.position.set(wx, groundY + 0.08, wz);
      contactSphere.material = car.telemetry.wheelContacts[i] ? this.groundedMat : this.airMat;
    }

    // 4. Nearby static AABBs
    const nearby = colliderGrid.queryRadius(car.x, car.z, 26, _aabbScratch);
    for (let i = 0; i < this.staticBoxPool.length; i++) {
      const seg = this.staticBoxPool[i];
      if (i < nearby.length) {
        const b = nearby[i];
        const h = b.maxY ?? 2.4;
        const cy = h * 0.5;
        seg.position.set((b.minX + b.maxX) * 0.5, cy, (b.minZ + b.maxZ) * 0.5);
        seg.scale.set(b.maxX - b.minX, Math.max(0.4, h), b.maxZ - b.minZ);
        seg.visible = true;
      } else {
        seg.visible = false;
      }
    }

    // 5. Dynamic Rapier prop rings
    for (let i = 0; i < this.propCirclePool.length; i++) {
      const loop = this.propCirclePool[i];
      if (i < dynamicProps.length) {
        const pr = dynamicProps[i];
        loop.position.set(pr.x, pr.y + 0.12, pr.z);
        loop.scale.setScalar(pr.radius);
        loop.visible = true;
      } else {
        loop.visible = false;
      }
    }
  }

  public dispose(): void {
    this.vehicleBox.geometry.dispose();
    this.comSphere.geometry.dispose();
    this.velocityLine.geometry.dispose();
    this.suspRays.forEach((r) => r.geometry.dispose());
    this.contactSpheres.forEach((s) => s.geometry.dispose());
    this.groundedMat.dispose();
    this.airMat.dispose();
  }
}
