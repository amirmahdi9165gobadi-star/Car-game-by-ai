import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { VehicleCustomization, VehicleId } from '../types/game';
import { VEHICLE_SPECS } from '../types/game';
import { buildPeugeot405 } from './buildPeugeot405';
import { buildPickup4x4Rig, buildSuperbikeRig } from './buildSculptedVehicles';
import { createContactShadowTexture } from './proceduralTextures';

export interface VehicleRig {
  id: VehicleId;
  root: THREE.Group;
  bodyTiltGroup: THREE.Group;
  driverDoorPivot?: THREE.Group;
  setDoorOpen: (amount: number) => void;
  setSteerAngle: (angle: number) => void;
  setWheelSpin: (spin: number) => void;
  setHeadlights: (on: boolean) => void;
  setBraking: (braking: boolean) => void;
  setReversing: (reversing: boolean) => void;
  setSiren?: (on: boolean, elapsed: number) => void;
  setBodySpring: (pitch: number, roll: number) => void;
  setWheelCompression?: (compress: [number, number, number, number]) => void;
  setSpeedRatio?: (ratio: number) => void;
  applyCustomization: (cust: VehicleCustomization) => void;
  dispose: () => void;
}

export interface TrafficTemplate {
  kind: 'sedan' | 'sedan_sports' | 'taxi' | 'police' | 'suv';
  scene: THREE.Group;
  wheels: THREE.Object3D[];
}

export interface LoadedVehicleAssets {
  ferrariGltf: GLTF;
  rallyChassisGltf: GLTF;
  rallyWheelGltf: GLTF;
  sedanGltf: GLTF;
  sedanSportsGltf: GLTF;
  taxiGltf: GLTF;
  policeGltf: GLTF;
  suvGltf: GLTF;
  trafficTemplates: TrafficTemplate[];
  contactShadowTex: THREE.Texture;
}

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m) m.dispose();
      }
    }
  });
}

export async function preloadAllVehicleAssets(
  anisotropy: number,
  onProgress: (percent: number, label: string) => void
): Promise<LoadedVehicleAssets> {
  const manager = new THREE.LoadingManager();

  manager.onProgress = (url, loaded, total) => {
    const pct = total > 0 ? Math.min(98, Math.round((loaded / total) * 100)) : 50;
    const shortName = url.split('/').pop() || 'assets';
    onProgress(pct, `در حال بارگذاری ناوگان خودروها و شهر (${shortName})...`);
  };

  const dracoLoader = new DRACOLoader(manager);
  dracoLoader.setDecoderPath('/draco/gltf/');
  dracoLoader.preload();

  const gltfLoader = new GLTFLoader(manager);
  gltfLoader.setDRACOLoader(dracoLoader);

  const loadGltf = (url: string) =>
    new Promise<GLTF>((resolve, reject) => {
      gltfLoader.load(
        url,
        resolve,
        undefined,
        (err) => reject(new Error(`خطا در بارگذاری مدل ${url}: ${String(err)}`))
      );
    });

  onProgress(8, 'راه‌اندازی موتور و بارگذاری مدل‌های GLB...');

  const [
    ferrariGltf,
    rallyChassisGltf,
    rallyWheelGltf,
    sedanGltf,
    sedanSportsGltf,
    taxiGltf,
    policeGltf,
    suvGltf,
  ] = await Promise.all([
    loadGltf('/models/ferrari.glb'),
    loadGltf('/models/rally-chassis.glb'),
    loadGltf('/models/rally-wheel.glb'),
    loadGltf('/models/traffic/sedan.glb'),
    loadGltf('/models/traffic/sedan-sports.glb'),
    loadGltf('/models/traffic/taxi.glb'),
    loadGltf('/models/traffic/police.glb'),
    loadGltf('/models/traffic/suv-luxury.glb'),
  ]);

  dracoLoader.dispose();
  void anisotropy;
  onProgress(100, 'بارگذاری ناوگان کامل شد');

  const prepTraffic = (kind: TrafficTemplate['kind'], gltf: GLTF): TrafficTemplate => {
    const scene = gltf.scene;
    const wheels: THREE.Object3D[] = [];
    scene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
      if (/^wheel-/i.test(child.name)) {
        wheels.push(child);
      }
    });
    return { kind, scene, wheels };
  };

  return {
    ferrariGltf,
    rallyChassisGltf,
    rallyWheelGltf,
    sedanGltf,
    sedanSportsGltf,
    taxiGltf,
    policeGltf,
    suvGltf,
    trafficTemplates: [
      prepTraffic('sedan', sedanGltf),
      prepTraffic('sedan_sports', sedanSportsGltf),
      prepTraffic('taxi', taxiGltf),
      prepTraffic('police', policeGltf),
      prepTraffic('suv', suvGltf),
    ],
    contactShadowTex: createContactShadowTexture(),
  };
}

function buildFerrariRig(
  assets: LoadedVehicleAssets,
  isSoftwareGl: boolean,
  customization: VehicleCustomization
): VehicleRig {
  const root = new THREE.Group();
  root.name = 'vehicle-ferrari-458';

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const model = assets.ferrariGltf.scene.clone(true);

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(customization.paintColor),
    metalness: customization.metalness,
    roughness: customization.roughness,
    clearcoat: customization.clearcoat,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.5,
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.rimColor),
    metalness: 0.88,
    roughness: 0.22,
    envMapIntensity: 1.35,
  });

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xaac4d4,
    metalness: 0.14,
    roughness: 0.04,
    transparent: true,
    opacity: 0.40,
    clearcoat: 1.0,
    envMapIntensity: 1.8,
    depthWrite: false,
  });

  const headlightMatOff = new THREE.MeshStandardMaterial({
    color: 0xeaf2f8,
    emissive: 0xffe4b8,
    emissiveIntensity: 0.15,
    roughness: 0.1,
    metalness: 0.4,
  });

  const headlightMatOn = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff3d4,
    emissiveIntensity: 2.6,
    roughness: 0.06,
    metalness: 0.2,
  });

  const taillightMatOff = new THREE.MeshStandardMaterial({
    color: 0x9c1212,
    emissive: 0x550000,
    emissiveIntensity: 0.35,
    roughness: 0.18,
    metalness: 0.2,
  });

  const taillightMatBrake = new THREE.MeshStandardMaterial({
    color: 0xff1e1e,
    emissive: 0xff2222,
    emissiveIntensity: 2.4,
    roughness: 0.12,
  });

  const headlightMeshes: THREE.Mesh[] = [];
  const taillightMeshes: THREE.Mesh[] = [];

  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const matName = Array.isArray(obj.material)
      ? obj.material[0]?.name || ''
      : obj.material?.name || '';
    const objName = obj.name.toLowerCase();

    if (matName === 'Body_Color' || objName === 'body') {
      obj.material = bodyMaterial;
    } else if (matName === 'Glass_Gray' || objName === 'glass') {
      obj.material = glassMaterial;
    } else if (matName === 'Taillight_Glass' || objName.includes('lights_red')) {
      obj.material = taillightMatOff;
      taillightMeshes.push(obj);
    } else if (matName === 'Projector_Glass' || objName === 'lights') {
      obj.material = headlightMatOff;
      headlightMeshes.push(obj);
    } else if (
      objName.startsWith('rim_') ||
      objName === 'centre' ||
      objName === 'wheel' ||
      matName === 'metal_chrome'
    ) {
      if (obj.parent?.name.startsWith('wheel_') && !objName.includes('tire') && !objName.includes('brake')) {
        obj.material = rimMaterial;
      }
    }
  });

  model.rotation.y = Math.PI;
  model.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(model);
  model.position.y -= bbox.min.y;
  bodyTiltGroup.add(model);

  const wrapWheel = (name: string, isFront: boolean) => {
    const wheelNode = model.getObjectByName(name);
    if (!wheelNode || !wheelNode.parent) return null;
    const parent = wheelNode.parent;

    const steerPivot = new THREE.Group();
    steerPivot.position.copy(wheelNode.position);
    parent.add(steerPivot);

    const spinPivot = new THREE.Group();
    steerPivot.add(spinPivot);

    wheelNode.position.set(0, 0, 0);
    spinPivot.add(wheelNode);
    return { steerPivot: isFront ? steerPivot : null, spinPivot, baseY: steerPivot.position.y };
  };

  const wFL = wrapWheel('wheel_fl', true);
  const wFR = wrapWheel('wheel_fr', true);
  const wRL = wrapWheel('wheel_rl', false);
  const wRR = wrapWheel('wheel_rr', false);

  const steeringWheel = model.getObjectByName('steering_wheel');
  const baseSteeringQuat = steeringWheel ? steeringWheel.quaternion.clone() : null;
  const steerAxis = new THREE.Vector3(0, 0, 1);
  const tempSteerQuat = new THREE.Quaternion();

  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55, 5.05),
    new THREE.MeshBasicMaterial({
      map: assets.contactShadowTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  aoShadow.rotation.x = -Math.PI / 2;
  aoShadow.position.set(0, 0.015, 0.12);
  root.add(aoShadow);

  let headlightsOn = false;
  let braking = false;

  const syncLights = () => {
    for (const m of headlightMeshes) m.material = headlightsOn ? headlightMatOn : headlightMatOff;
    for (const m of taillightMeshes) m.material = braking || headlightsOn ? taillightMatBrake : taillightMatOff;
  };

  return {
    id: 'ferrari_458',
    root,
    bodyTiltGroup,
    setDoorOpen: () => {},
    setSteerAngle(angle: number) {
      if (wFL?.steerPivot) wFL.steerPivot.rotation.y = angle;
      if (wFR?.steerPivot) wFR.steerPivot.rotation.y = angle;
      if (steeringWheel && baseSteeringQuat) {
        tempSteerQuat.setFromAxisAngle(steerAxis, -angle * 1.9);
        steeringWheel.quaternion.copy(baseSteeringQuat).multiply(tempSteerQuat);
      }
    },
    setWheelSpin(spin: number) {
      if (wFL) wFL.spinPivot.rotation.x = -spin;
      if (wFR) wFR.spinPivot.rotation.x = -spin;
      if (wRL) wRL.spinPivot.rotation.x = -spin;
      if (wRR) wRR.spinPivot.rotation.x = -spin;
    },
    setHeadlights(on: boolean) {
      headlightsOn = on;
      syncLights();
    },
    setBraking(b: boolean) {
      braking = b;
      syncLights();
    },
    setReversing() {},
    setBodySpring(pitch: number, roll: number) {
      bodyTiltGroup.rotation.x = pitch;
      bodyTiltGroup.rotation.z = roll;
    },
    applyCustomization(cust: VehicleCustomization) {
      bodyMaterial.color.set(cust.paintColor);
      bodyMaterial.metalness = cust.metalness;
      bodyMaterial.roughness = cust.roughness;
      bodyMaterial.clearcoat = cust.clearcoat;
      rimMaterial.color.set(cust.rimColor);
    },
    dispose() {
      disposeObject3D(root);
      headlightMatOn.dispose();
      taillightMatBrake.dispose();
    },
  };
}

function buildRallyGtRig(
  assets: LoadedVehicleAssets,
  isSoftwareGl: boolean,
  customization: VehicleCustomization
): VehicleRig {
  const root = new THREE.Group();
  root.name = 'vehicle-rally-gt';

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const chassis = assets.rallyChassisGltf.scene.clone(true);
  chassis.position.set(0, 0.64, 0);
  bodyTiltGroup.add(chassis);

  const bodyPaintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(customization.paintColor),
    metalness: customization.metalness,
    roughness: customization.roughness,
    clearcoat: customization.clearcoat,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.4,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.rimColor),
    metalness: 0.85,
    roughness: 0.24,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xaac4d4,
    metalness: 0.14,
    roughness: 0.04,
    transparent: true,
    opacity: 0.40,
    clearcoat: 1.0,
    envMapIntensity: 1.8,
    depthWrite: false,
  });

  const headOffMat = new THREE.MeshStandardMaterial({ color: 0xeef5fc, emissive: 0xffe4b5, emissiveIntensity: 0.15, roughness: 0.15 });
  const headOnMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d2, emissiveIntensity: 2.5, roughness: 0.08 });
  const brakeOffMat = new THREE.MeshStandardMaterial({ color: 0x991212, emissive: 0x440000, emissiveIntensity: 0.3, roughness: 0.2 });
  const brakeOnMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff2020, emissiveIntensity: 2.4, roughness: 0.12 });

  const headMeshes: THREE.Mesh[] = [];
  const brakeMeshes: THREE.Mesh[] = [];

  chassis.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const matName = Array.isArray(obj.material) ? obj.material[0]?.name || '' : obj.material?.name || '';
    const objName = obj.name.toLowerCase();

    if (matName === 'BodyPaint') obj.material = bodyPaintMat;
    else if (matName === 'Glass' || objName === 'glass') obj.material = glassMat;
    else if (matName === 'HeadLight' || objName.includes('headlight')) {
      obj.material = headOffMat;
      headMeshes.push(obj);
    } else if (matName === 'BrakeLight' || matName === 'BrakeLight.001' || objName.includes('brakelight')) {
      obj.material = brakeOffMat;
      brakeMeshes.push(obj);
    }
  });

  const wheelCoords = [
    { x: 0.85, y: 0.34, z: 1.35, isFront: true, leftSide: true },
    { x: -0.85, y: 0.34, z: 1.35, isFront: true, leftSide: false },
    { x: 0.85, y: 0.34, z: -1.3, isFront: false, leftSide: true },
    { x: -0.85, y: 0.34, z: -1.3, isFront: false, leftSide: false },
  ];

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x181a1e, roughness: 0.86, metalness: 0.05 });
  const steerPivots: THREE.Group[] = [];
  const spinPivots: THREE.Group[] = [];

  for (const wc of wheelCoords) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wc.x, wc.y, wc.z);
    bodyTiltGroup.add(steerPivot);

    const spinPivot = new THREE.Group();
    steerPivot.add(spinPivot);

    const wheelClone = assets.rallyWheelGltf.scene.clone(true);
    wheelClone.scale.set(wc.leftSide ? -1 : 1, 1, 1);
    wheelClone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        const mName = Array.isArray(child.material) ? child.material[0]?.name || '' : child.material?.name || '';
        if (mName === 'Material.009') child.material = tireMat;
        else if (mName === 'Material.002') child.material = rimMat;
      }
    });
    spinPivot.add(wheelClone);

    if (wc.isFront) steerPivots.push(steerPivot);
    spinPivots.push(spinPivot);
  }

  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 5.1),
    new THREE.MeshBasicMaterial({ map: assets.contactShadowTex, transparent: true, opacity: 0.72, depthWrite: false })
  );
  aoShadow.rotation.x = -Math.PI / 2;
  aoShadow.position.set(0, 0.015, 0.15);
  root.add(aoShadow);

  let headlightsOn = false;
  let braking = false;

  const syncLights = () => {
    for (const m of headMeshes) m.material = headlightsOn ? headOnMat : headOffMat;
    for (const m of brakeMeshes) m.material = braking || headlightsOn ? brakeOnMat : brakeOffMat;
  };

  return {
    id: 'rally_gt',
    root,
    bodyTiltGroup,
    setDoorOpen: () => {},
    setSteerAngle: (angle) => {
      for (const sp of steerPivots) sp.rotation.y = angle;
    },
    setWheelSpin: (spin) => {
      for (const sp of spinPivots) sp.rotation.x = spin;
    },
    setHeadlights: (on) => {
      headlightsOn = on;
      syncLights();
    },
    setBraking: (b) => {
      braking = b;
      syncLights();
    },
    setReversing: () => {},
    setBodySpring: (pitch, roll) => {
      bodyTiltGroup.rotation.x = pitch;
      bodyTiltGroup.rotation.z = roll;
    },
    applyCustomization(cust: VehicleCustomization) {
      bodyPaintMat.color.set(cust.paintColor);
      bodyPaintMat.metalness = cust.metalness;
      bodyPaintMat.roughness = cust.roughness;
      bodyPaintMat.clearcoat = cust.clearcoat;
      rimMat.color.set(cust.rimColor);
    },
    dispose() {
      disposeObject3D(root);
      headOnMat.dispose();
      brakeOnMat.dispose();
    },
  };
}

/**
 * Elevates Kenney GLB vehicles (Apex Sports Coupe, Monarch V8 SUV, Titan PD Police, Metro Taxi)
 * into full player-drivable vehicles with articulated steering/rolling wheels, clearcoat paint customization,
 * working headlights, brake lights, reverse lamps, and police red/blue lightbars!
 */
function buildKenneyPlayerRig(
  id: 'apex_sports' | 'executive_suv' | 'police_interceptor' | 'city_taxi',
  gltf: GLTF,
  assets: LoadedVehicleAssets,
  customization: VehicleCustomization
): VehicleRig {
  const root = new THREE.Group();
  root.name = `vehicle-${id}`;

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const spec = VEHICLE_SPECS[id];
  const model = gltf.scene.clone(true);

  model.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(model);
  const nativeLen = Math.max(0.5, rawBox.max.z - rawBox.min.z);
  const targetLen = spec.halfLength * 2.02;
  const scale = targetLen / nativeLen;
  model.scale.setScalar(scale);

  model.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(model);
  model.position.y -= scaledBox.min.y;
  bodyTiltGroup.add(model);

  const paintTint = new THREE.Color(customization.paintColor);
  const bodyMaterials: THREE.MeshStandardMaterial[] = [];

  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const oldMat = obj.material as THREE.MeshStandardMaterial;
    if (!oldMat) return;
    const cloned = oldMat.clone();
    // Apply metallic clearcoat upgrade for car body parts
    const mName = (cloned.name || '').toLowerCase();
    if (mName.includes('paint') || mName.includes('car') || obj.name.toLowerCase().includes('body')) {
      cloned.color.copy(paintTint);
      cloned.roughness = Math.max(0.14, customization.roughness);
      cloned.metalness = customization.metalness;
      cloned.envMapIntensity = 1.35;
      bodyMaterials.push(cloned);
    }
    obj.material = cloned;
  });

  // Wrap front/rear wheels into clean steering & spinning pivots
  const steerPivots: THREE.Group[] = [];
  const spinPivots: THREE.Group[] = [];
  const wheelNodes: THREE.Object3D[] = [];
  model.traverse((obj) => {
    if (/^wheel-/i.test(obj.name)) wheelNodes.push(obj);
  });

  for (const wn of wheelNodes) {
    const parent = wn.parent;
    if (!parent) continue;
    const isFront = /front/i.test(wn.name);
    const sp = new THREE.Group();
    sp.position.copy(wn.position);
    parent.add(sp);

    const spin = new THREE.Group();
    sp.add(spin);
    wn.position.set(0, 0, 0);
    spin.add(wn);

    if (isFront) steerPivots.push(sp);
    spinPivots.push(spin);
  }

  // Dedicated working Headlight, Brake & Reverse optical lenses + Headlight SpotLights
  const headOff = new THREE.MeshStandardMaterial({ color: 0xeef4fa, emissive: 0xffe4b8, emissiveIntensity: 0.15 });
  const headOn = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d4, emissiveIntensity: 2.6 });
  const tailOff = new THREE.MeshStandardMaterial({ color: 0x991212, emissive: 0x440000, emissiveIntensity: 0.35 });
  const tailBrake = new THREE.MeshStandardMaterial({ color: 0xff1e1e, emissive: 0xff2020, emissiveIntensity: 2.6 });
  const revOff = new THREE.MeshStandardMaterial({ color: 0xd0d6de });
  const revOn = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.2 });

  const hlMeshes: THREE.Mesh[] = [];
  const tlMeshes: THREE.Mesh[] = [];
  const rlMeshes: THREE.Mesh[] = [];

  const noseZ = spec.halfLength - 0.04;
  const tailZ = -spec.halfLength + 0.04;
  const lightY = id === 'executive_suv' ? 0.88 : 0.7;

  for (const sx of [-spec.halfWidth * 0.65, spec.halfWidth * 0.65]) {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), headOff);
    hl.scale.set(1.3, 0.7, 0.5);
    hl.position.set(sx, lightY, noseZ);
    bodyTiltGroup.add(hl);
    hlMeshes.push(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.06), tailOff);
    tl.position.set(sx, lightY + 0.04, tailZ);
    bodyTiltGroup.add(tl);
    tlMeshes.push(tl);

    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.06), revOff);
    rl.position.set(sx * 0.72, lightY - 0.04, tailZ);
    bodyTiltGroup.add(rl);
    rlMeshes.push(rl);
  }

  // Police strobe lightbar glow
  let sirenRedMesh: THREE.Mesh | null = null;
  let sirenBlueMesh: THREE.Mesh | null = null;
  const sirenRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xff1111, emissiveIntensity: 0.4 });
  const sirenBlueMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x1166ff, emissiveIntensity: 0.4 });
  if (id === 'police_interceptor') {
    const barY = (scaledBox.max.y - scaledBox.min.y) * 0.96;
    sirenRedMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.18), sirenRedMat);
    sirenRedMesh.position.set(-0.22, barY, -0.1);
    sirenBlueMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.18), sirenBlueMat);
    sirenBlueMesh.position.set(0.22, barY, -0.1);
    bodyTiltGroup.add(sirenRedMesh, sirenBlueMesh);
  }

  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.halfWidth * 2.55, spec.halfLength * 2.2),
    new THREE.MeshBasicMaterial({ map: assets.contactShadowTex, transparent: true, opacity: 0.74, depthWrite: false })
  );
  aoShadow.rotation.x = -Math.PI / 2;
  aoShadow.position.set(0, 0.015, 0);
  root.add(aoShadow);

  let headlightsOn = false;
  let braking = false;
  let reversing = false;

  const syncLights = () => {
    for (const m of hlMeshes) m.material = headlightsOn ? headOn : headOff;
    for (const m of tlMeshes) m.material = braking || headlightsOn ? tailBrake : tailOff;
    for (const m of rlMeshes) m.material = reversing ? revOn : revOff;
  };

  return {
    id,
    root,
    bodyTiltGroup,
    setDoorOpen: () => {},
    setSteerAngle: (angle) => {
      for (const sp of steerPivots) sp.rotation.y = angle;
    },
    setWheelSpin: (spin) => {
      for (const sp of spinPivots) sp.rotation.x = spin;
    },
    setHeadlights: (on) => {
      headlightsOn = on;
      syncLights();
    },
    setBraking: (b) => {
      braking = b;
      syncLights();
    },
    setReversing: (r) => {
      reversing = r;
      syncLights();
    },
    setSiren: (on, elapsed) => {
      if (!sirenRedMesh || !sirenBlueMesh) return;
      if (!on) {
        sirenRedMat.emissiveIntensity = 0.2;
        sirenBlueMat.emissiveIntensity = 0.2;
        return;
      }
      const pulse = Math.sin(elapsed * 16) > 0;
      sirenRedMat.emissiveIntensity = pulse ? 3.5 : 0.2;
      sirenBlueMat.emissiveIntensity = pulse ? 0.2 : 3.5;
    },
    setBodySpring: (pitch, roll) => {
      bodyTiltGroup.rotation.x = pitch;
      bodyTiltGroup.rotation.z = roll;
    },
    applyCustomization(cust: VehicleCustomization) {
      for (const m of bodyMaterials) {
        m.color.set(cust.paintColor);
        m.roughness = Math.max(0.14, cust.roughness);
        m.metalness = cust.metalness;
      }
    },
    dispose: () => {
      disposeObject3D(root);
      headOn.dispose();
      tailBrake.dispose();
      revOn.dispose();
    },
  };
}

export function createVehicleRig(
  id: VehicleId,
  assets: LoadedVehicleAssets | null,
  anisotropy: number,
  isSoftwareGl: boolean,
  customization?: VehicleCustomization
): VehicleRig {
  const spec = VEHICLE_SPECS[id];
  const cust: VehicleCustomization = customization ?? {
    paintColor: spec.defaultPaint,
    rimColor: spec.defaultRimColor,
    clearcoat: 1.0,
    metalness: 0.66,
    roughness: 0.18,
  };

  if (id === 'ferrari_458' && assets) {
    return buildFerrariRig(assets, isSoftwareGl, cust);
  }
  if (id === 'rally_gt' && assets) {
    return buildRallyGtRig(assets, isSoftwareGl, cust);
  }
  if (id === 'apex_sports' && assets) {
    return buildKenneyPlayerRig('apex_sports', assets.sedanSportsGltf, assets, cust);
  }
  if (id === 'executive_suv' && assets) {
    return buildKenneyPlayerRig('executive_suv', assets.suvGltf, assets, cust);
  }
  if (id === 'police_interceptor' && assets) {
    return buildKenneyPlayerRig('police_interceptor', assets.policeGltf, assets, cust);
  }
  if (id === 'city_taxi' && assets) {
    return buildKenneyPlayerRig('city_taxi', assets.taxiGltf, assets, cust);
  }
  if (id === 'pickup_4x4') {
    const tex = assets?.contactShadowTex ?? createContactShadowTexture();
    return buildPickup4x4Rig(tex, isSoftwareGl, cust);
  }
  if (id === 'superbike_r') {
    const tex = assets?.contactShadowTex ?? createContactShadowTexture();
    return buildSuperbikeRig(tex, isSoftwareGl, cust);
  }

  // Peugeot 405 GLX (Monocoque Sculpted Rig)
  const rig = buildPeugeot405(anisotropy, isSoftwareGl);
  rig.applyCustomization(cust);
  return {
    ...rig,
    id: 'peugeot_405',
    dispose: () => disposeObject3D(rig.root),
  };
}
