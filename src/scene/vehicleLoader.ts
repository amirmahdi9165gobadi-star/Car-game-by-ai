import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { VehicleCustomization, VehicleId } from '../types/game';
import { VEHICLE_SPECS } from '../types/game';
import {
  buildFullCabinInterior,
  buildProWheelAssembly,
  createAnimatedCockpitAssembly,
  createCarbonMaterial,
  createCarPaintMaterial,
  createRotorMaterial,
  createTintedGlassMaterial,
  createTireMaterial,
  type FullInteriorOptions,
} from './automotiveDetail';
import { buildPeugeot405 } from './buildPeugeot405';
import { buildProPlayerVehicleRig, buildProTrafficTemplate } from './buildProVehicles';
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
  setBodySpring: (pitch: number, roll: number, heave?: number) => void;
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
  ferrariGltf: GLTF | null;
  rallyChassisGltf: GLTF | null;
  lamborghiniGltf: GLTF | null;
  grandCherokeeGltf: GLTF | null;
  jeepGladiatorGltf: GLTF | null;
  chargerPatrolGltf: GLTF | null;
  chargerTaxiGltf: GLTF | null;
  ducatiV4rGltf: GLTF | null;
  trafficTemplates: TrafficTemplate[];
  contactShadowTex: THREE.Texture;
}

type AssetKey =
  | 'ferrariGltf'
  | 'rallyChassisGltf'
  | 'lamborghiniGltf'
  | 'grandCherokeeGltf'
  | 'jeepGladiatorGltf'
  | 'chargerPatrolGltf'
  | 'chargerTaxiGltf'
  | 'ducatiV4rGltf';

const ASSET_URLS: Record<AssetKey, string> = {
  ferrariGltf: '/models/ferrari.glb',
  rallyChassisGltf: '/models/rally-chassis.glb',
  lamborghiniGltf: '/models/lamborghini_light.glb',
  grandCherokeeGltf: '/models/grand_cherokee.glb',
  jeepGladiatorGltf: '/models/jeep_gladiator.glb',
  chargerPatrolGltf: '/models/charger_patrol.glb',
  chargerTaxiGltf: '/models/charger_2012.glb',
  ducatiV4rGltf: '/models/ducati_v4r.glb',
};

const VEHICLE_TO_ASSET_KEY: Partial<Record<VehicleId, AssetKey>> = {
  ferrari_458: 'ferrariGltf',
  rally_gt: 'rallyChassisGltf',
  apex_sports: 'lamborghiniGltf',
  executive_suv: 'grandCherokeeGltf',
  pickup_4x4: 'jeepGladiatorGltf',
  police_interceptor: 'chargerPatrolGltf',
  city_taxi: 'chargerTaxiGltf',
  superbike_r: 'ducatiV4rGltf',
};

const ASSET_KEY_TO_VEHICLES: Record<AssetKey, VehicleId[]> = {
  ferrariGltf: ['ferrari_458'],
  rallyChassisGltf: ['rally_gt'],
  lamborghiniGltf: ['apex_sports'],
  grandCherokeeGltf: ['executive_suv'],
  jeepGladiatorGltf: ['pickup_4x4'],
  chargerPatrolGltf: ['police_interceptor'],
  chargerTaxiGltf: ['city_taxi'],
  ducatiV4rGltf: ['superbike_r'],
};

const inflightAssetLoads = new Map<AssetKey, Promise<GLTF | null>>();
let sharedDracoLoader: DRACOLoader | null = null;
let sharedGltfLoader: GLTFLoader | null = null;

function getSharedGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath('/draco/gltf/');
    sharedDracoLoader.preload();
    sharedGltfLoader = new GLTFLoader();
    sharedGltfLoader.setDRACOLoader(sharedDracoLoader);
  }
  return sharedGltfLoader;
}

function loadGltfKey(key: AssetKey): Promise<GLTF | null> {
  const existing = inflightAssetLoads.get(key);
  if (existing) return existing;

  const loader = getSharedGltfLoader();
  const url = ASSET_URLS[key];
  const promise = new Promise<GLTF | null>((resolve) => {
    loader.load(
      url,
      (gltf) => resolve(gltf),
      undefined,
      () => resolve(null)
    );
  });
  inflightAssetLoads.set(key, promise);
  return promise;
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

function smoothMeshGeometry(mesh: THREE.Mesh): void {
  try {
    const pos = mesh.geometry?.getAttribute('position');
    if (!pos) return;
    const cloned = mesh.geometry.clone();
    cloned.deleteAttribute('normal');
    const welded = mergeVertices(cloned, 1e-4);
    welded.computeVertexNormals();
    mesh.geometry.dispose();
    mesh.geometry = welded;
    cloned.dispose();
  } catch {
    mesh.geometry?.computeVertexNormals();
  }
}

/**
 * Fast phase-1 startup loader: loads only the lightweight AI traffic base GLBs
 * plus the user's selected starting vehicle so the world boots in ~2-3s.
 */
export async function preloadEssentialVehicleAssets(
  initialVehicle: VehicleId,
  anisotropy: number,
  onProgress: (percent: number, label: string) => void
): Promise<LoadedVehicleAssets> {
  onProgress(15, 'در حال بارگذاری خودروهای اصلی و ترافیک شهری...');

  const essentialKeys = new Set<AssetKey>(['chargerTaxiGltf', 'grandCherokeeGltf']);
  const initKey = VEHICLE_TO_ASSET_KEY[initialVehicle];
  if (initKey) essentialKeys.add(initKey);

  const keyList = Array.from(essentialKeys);
  let finished = 0;

  const assets: LoadedVehicleAssets = {
    ferrariGltf: null,
    rallyChassisGltf: null,
    lamborghiniGltf: null,
    grandCherokeeGltf: null,
    jeepGladiatorGltf: null,
    chargerPatrolGltf: null,
    chargerTaxiGltf: null,
    ducatiV4rGltf: null,
    trafficTemplates: [],
    contactShadowTex: createContactShadowTexture(),
  };

  await Promise.all(
    keyList.map(async (key) => {
      const gltf = await loadGltfKey(key);
      assets[key] = gltf;
      finished += 1;
      const pct = Math.min(90, 20 + Math.round((finished / keyList.length) * 65));
      onProgress(pct, 'در حال آماده‌سازی مدل‌های سه‌بعدی خودروها...');
    })
  );

  onProgress(95, 'آماده‌سازی ترافیک شهری و حیاط...');

  const buildGlbTraffic = (
    kind: TrafficTemplate['kind'],
    gltf: GLTF | null,
    config: RealGlbVehicleConfig,
    paintColor: string
  ): TrafficTemplate => {
    if (!gltf) return buildProTrafficTemplate(kind, anisotropy, false);
    const rig = buildRealGlbVehicleRig(gltf, config, assets.contactShadowTex, true, {
      paintColor,
      rimColor: '#cbd5e1',
      clearcoat: 0.5,
      metalness: 0.38,
      roughness: 0.3,
    });
    const wheels: THREE.Object3D[] = [];
    rig.root.traverse((o) => {
      if (/^wheel-/i.test(o.name) && o.children[0]) {
        wheels.push(o.children[0]);
      }
    });
    return { kind, scene: rig.root, wheels };
  };

  // Use lightweight charger_2012.glb (34k verts) for AI sedans/taxis/police to avoid FPS spikes
  assets.trafficTemplates = [
    buildGlbTraffic(
      'sedan',
      assets.chargerTaxiGltf,
      {
        id: 'city_taxi',
        preYaw: 0,
        paintMatRegex: /mm_ext1$/i,
        rimMatRegex: /mm_wheel/i,
        glassMatRegex: /mm_windows|d_glass|glass_light/i,
        headlightRegex: /HEADLIGHT_.*mm_lights|light_emiss/i,
        taillightRegex: /TAILLIGHT_.*mm_lights|BRAKES_.*mm_lights/i,
        wheelMeshRegex: /LOD_A_TYRE|LOD_A_WHEEL/i,
      },
      '#64748b'
    ),
    buildGlbTraffic(
      'sedan_sports',
      assets.chargerTaxiGltf,
      {
        id: 'city_taxi',
        preYaw: 0,
        paintMatRegex: /mm_ext1$/i,
        rimMatRegex: /mm_wheel/i,
        glassMatRegex: /mm_windows|d_glass|glass_light/i,
        headlightRegex: /HEADLIGHT_.*mm_lights|light_emiss/i,
        taillightRegex: /TAILLIGHT_.*mm_lights|BRAKES_.*mm_lights/i,
        wheelMeshRegex: /LOD_A_TYRE|LOD_A_WHEEL/i,
      },
      '#991b1b'
    ),
    buildGlbTraffic(
      'taxi',
      assets.chargerTaxiGltf,
      {
        id: 'city_taxi',
        preYaw: 0,
        paintMatRegex: /mm_ext1$/i,
        rimMatRegex: /mm_wheel/i,
        glassMatRegex: /mm_windows|d_glass|glass_light/i,
        headlightRegex: /HEADLIGHT_.*mm_lights|light_emiss/i,
        taillightRegex: /TAILLIGHT_.*mm_lights|BRAKES_.*mm_lights/i,
        wheelMeshRegex: /LOD_A_TYRE|LOD_A_WHEEL/i,
        isTaxi: true,
      },
      '#d99b08'
    ),
    buildGlbTraffic(
      'police',
      assets.chargerTaxiGltf,
      {
        id: 'city_taxi',
        preYaw: 0,
        paintMatRegex: /mm_ext1$/i,
        rimMatRegex: /mm_wheel/i,
        glassMatRegex: /mm_windows|d_glass|glass_light/i,
        headlightRegex: /HEADLIGHT_.*mm_lights|light_emiss/i,
        taillightRegex: /TAILLIGHT_.*mm_lights|BRAKES_.*mm_lights/i,
        wheelMeshRegex: /LOD_A_TYRE|LOD_A_WHEEL/i,
        isPolice: true,
      },
      '#1e293b'
    ),
    buildGlbTraffic(
      'suv',
      assets.grandCherokeeGltf,
      {
        id: 'executive_suv',
        preYaw: Math.PI,
        paintMatRegex: /^carskin_skin1$/i,
        rimMatRegex: /magsilver_tire/i,
        glassMatRegex: /windshield_window|headlightglass/i,
        headlightRegex: /headlightreflector|hlchrome/i,
        taillightRegex: /brakelight/i,
        wheelMeshRegex: /KIT00_FRONT_TIRE|rubber_tire|magsilver_tire|plainnothing_tire_back/i,
      },
      '#27303d'
    ),
  ];

  onProgress(100, 'بارگذاری ناوگان آماده است');
  return assets;
}

/**
 * Ensures a specific vehicle's GLB is loaded (for immediate Garage switching).
 */
export async function ensureVehicleAssetLoaded(
  assets: LoadedVehicleAssets,
  id: VehicleId
): Promise<void> {
  const key = VEHICLE_TO_ASSET_KEY[id];
  if (!key || assets[key]) return;
  const gltf = await loadGltfKey(key);
  if (gltf) assets[key] = gltf;
}

/**
 * Phase-2 non-blocking background streamer for the remaining showcase vehicles.
 */
export function streamRemainingVehicleAssets(
  assets: LoadedVehicleAssets,
  isDisposed: () => boolean,
  onVehicleReady: (vehicleIds: VehicleId[]) => void
): void {
  const order: AssetKey[] = [
    'ferrariGltf',
    'lamborghiniGltf',
    'rallyChassisGltf',
    'jeepGladiatorGltf',
    'ducatiV4rGltf',
    'chargerPatrolGltf',
  ];

  void (async () => {
    for (const key of order) {
      if (isDisposed()) return;
      if (assets[key]) continue;
      const gltf = await loadGltfKey(key);
      if (isDisposed()) return;
      if (gltf) {
        assets[key] = gltf;
        onVehicleReady(ASSET_KEY_TO_VEHICLES[key]);
      }
      // Small yield between parses so main thread stays responsive during gameplay
      await new Promise((r) => setTimeout(r, 80));
    }
  })();
}

/**
 * Splits a mesh's triangles in root-local coordinates into wheel quadrants
 * so even GLBs with merged wheel/tire/brake meshes get 4 independently
 * steering & spinning concentric wheels.
 */
function splitMeshTrianglesIntoBuckets(
  mesh: THREE.Mesh,
  toRootMatrix: THREE.Matrix4,
  isBike: boolean
): { key: 'FL' | 'FR' | 'RL' | 'RR' | 'F' | 'R'; geometry: THREE.BufferGeometry }[] {
  const srcGeo = mesh.geometry;
  const posAttr = srcGeo.getAttribute('position');
  if (!posAttr) return [];

  const normAttr = srcGeo.getAttribute('normal');
  const uvAttr = srcGeo.getAttribute('uv');
  const index = srcGeo.getIndex();

  const normalMat = new THREE.Matrix3().getNormalMatrix(toRootMatrix);
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);

  type BucketKey = 'FL' | 'FR' | 'RL' | 'RR' | 'F' | 'R';
  const buckets = new Map<BucketKey, { pos: number[]; norm: number[]; uv: number[] }>();
  const ensureBucket = (k: BucketKey) => {
    let b = buckets.get(k);
    if (!b) {
      b = { pos: [], norm: [], uv: [] };
      buckets.set(k, b);
    }
    return b;
  };

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const nTmp = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

    v0.fromBufferAttribute(posAttr, i0).applyMatrix4(toRootMatrix);
    v1.fromBufferAttribute(posAttr, i1).applyMatrix4(toRootMatrix);
    v2.fromBufferAttribute(posAttr, i2).applyMatrix4(toRootMatrix);

    const cx = (v0.x + v1.x + v2.x) / 3;
    const cz = (v0.z + v1.z + v2.z) / 3;

    const key: BucketKey = isBike
      ? cz >= 0
        ? 'F'
        : 'R'
      : cx >= 0
        ? cz >= 0
          ? 'FL'
          : 'RL'
        : cz >= 0
          ? 'FR'
          : 'RR';

    const b = ensureBucket(key);
    b.pos.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);

    if (normAttr) {
      for (const idx of [i0, i1, i2]) {
        nTmp.fromBufferAttribute(normAttr, idx).applyMatrix3(normalMat).normalize();
        b.norm.push(nTmp.x, nTmp.y, nTmp.z);
      }
    }
    if (uvAttr) {
      for (const idx of [i0, i1, i2]) {
        b.uv.push(uvAttr.getX(idx), uvAttr.getY(idx));
      }
    }
  }

  const out: { key: BucketKey; geometry: THREE.BufferGeometry }[] = [];
  buckets.forEach((b, key) => {
    if (b.pos.length === 0) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    if (b.norm.length === b.pos.length) {
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    } else {
      g.computeVertexNormals();
    }
    if (b.uv.length > 0) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    }
    out.push({ key, geometry: g });
  });
  return out;
}

interface RealGlbVehicleConfig {
  id: VehicleId;
  preYaw: number;
  paintMatRegex: RegExp;
  rimMatRegex: RegExp;
  glassMatRegex: RegExp;
  headlightRegex: RegExp;
  taillightRegex: RegExp;
  wheelMeshRegex: RegExp;
  steeringWheelRegex?: RegExp;
  steeringAxis?: [number, number, number];
  steeringSpinSign?: 1 | -1;
  fallbackCockpit?: {
    style: 'supercar' | 'muscle' | 'suv' | 'classic';
    includeFullDash: boolean;
    offset: [number, number, number];
    wheelScale?: number;
  };
  fullFallbackCabin?: FullInteriorOptions;
  sirenMeshRegex?: RegExp;
  isBike?: boolean;
  isTaxi?: boolean;
  isPolice?: boolean;
}

function buildRealGlbVehicleRig(
  gltf: GLTF,
  config: RealGlbVehicleConfig,
  shadowTex: THREE.Texture,
  isSoftwareGl: boolean,
  customization: VehicleCustomization
): VehicleRig {
  const spec = VEHICLE_SPECS[config.id];
  const root = new THREE.Group();
  root.name = `vehicle-glb-${config.id}`;

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const alignGroup = new THREE.Group();
  const model = gltf.scene.clone(true);
  alignGroup.add(model);
  alignGroup.rotation.y = config.preYaw;
  alignGroup.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(alignGroup);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  const targetLen = spec.halfLength * 2;
  const scaleFactor = targetLen / Math.max(0.001, rawSize.z);
  alignGroup.scale.setScalar(scaleFactor);
  alignGroup.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(alignGroup);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  alignGroup.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
  bodyTiltGroup.add(alignGroup);
  bodyTiltGroup.updateMatrixWorld(true);

  const bodyMaterial = createCarPaintMaterial(customization, isSoftwareGl);
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.rimColor),
    metalness: 0.8,
    roughness: 0.24,
    envMapIntensity: 0.72,
  });
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x182634,
    roughness: 0.09,
    metalness: 0.12,
    clearcoat: 0.65,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.72,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const headOffMat = new THREE.MeshStandardMaterial({
    color: 0xeaf2f8,
    emissive: 0xffe4b8,
    emissiveIntensity: 0.24,
    roughness: 0.16,
    metalness: 0.25,
    envMapIntensity: 0.65,
  });
  const headOnMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff3d4,
    emissiveIntensity: 2.6,
    roughness: 0.08,
  });
  const tailOffMat = new THREE.MeshStandardMaterial({
    color: 0x991212,
    emissive: 0x550000,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    envMapIntensity: 0.55,
  });
  const tailBrakeMat = new THREE.MeshStandardMaterial({
    color: 0xff1e1e,
    emissive: 0xff2222,
    emissiveIntensity: 2.4,
    roughness: 0.12,
  });

  const headMeshes: THREE.Mesh[] = [];
  const tailMeshes: THREE.Mesh[] = [];
  const sirenMeshes: THREE.Mesh[] = [];
  const wheelSourceMeshes: THREE.Mesh[] = [];
  let steeringWheelObj: THREE.Object3D | null = null;

  const clonedMatCache = new Map<THREE.Material, THREE.Material>();
  const sanitizeOtherMaterial = (orig: THREE.Material, isGlassHint: boolean): THREE.Material => {
    const existing = clonedMatCache.get(orig);
    if (existing) return existing;
    const mat = orig.clone();
    if ('transmission' in mat) {
      (mat as THREE.MeshPhysicalMaterial).transmission = 0;
    }
    if ('envMapIntensity' in mat) {
      const mStd = mat as THREE.MeshStandardMaterial;
      mStd.envMapIntensity = Math.min(mStd.envMapIntensity ?? 1, isGlassHint ? 0.72 : 0.62);
    }
    if (!isGlassHint) {
      if ('roughness' in mat) {
        const mStd = mat as THREE.MeshStandardMaterial;
        mStd.roughness = Math.max(mStd.roughness ?? 0.45, 0.24);
      }
      if ('metalness' in mat) {
        const mStd = mat as THREE.MeshStandardMaterial;
        mStd.metalness = Math.min(mStd.metalness ?? 0, 0.84);
      }
      if ('clearcoat' in mat) {
        const mPhys = mat as THREE.MeshPhysicalMaterial;
        mPhys.clearcoat = Math.min(mPhys.clearcoat ?? 0, 0.45);
      }
    }
    if (!isGlassHint && mat.transparent) {
      // Fix Sketchfab GLB exports that mistakenly tag opaque bodywork/grille with alphaMode=BLEND
      const mName = (mat.name || '').toLowerCase();
      if (!/decal|badge|doorline|emblem|stencil/.test(mName)) {
        mat.transparent = false;
        mat.opacity = 1.0;
        mat.depthWrite = true;
      }
    }
    clonedMatCache.set(orig, mat);
    return mat;
  };

  alignGroup.traverse((obj) => {
    if (config.steeringWheelRegex && config.steeringWheelRegex.test(obj.name) && !steeringWheelObj) {
      steeringWheelObj = obj;
    }
    if (!(obj instanceof THREE.Mesh)) return;

    const objName = obj.name || '';
    const parentName = obj.parent?.name || '';
    const grandParentName = obj.parent?.parent?.name || '';
    const hierarchyName = `${objName} ${parentName} ${grandParentName}`;
    const origMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const matName = origMat?.name || '';
    const combined = `${hierarchyName} ${matName}`;

    // Only exterior chassis/rims cast dynamic sun shadows (cuts GPU shadow draw overhead substantially)
    const isTinyOrInterior = /interior|cab|seat|dash|mirror|badge|screw|caliper|brake|glass|window|lens|light/i.test(
      combined
    );
    obj.castShadow = !isSoftwareGl && !isTinyOrInterior;
    obj.receiveShadow = true;

    if (config.wheelMeshRegex.test(combined) && !/steering|caliper|calliper/i.test(combined)) {
      wheelSourceMeshes.push(obj);
    }

    if (config.sirenMeshRegex && config.sirenMeshRegex.test(combined)) {
      sirenMeshes.push(obj);
    }

    if (config.paintMatRegex.test(matName)) {
      if (origMat && 'normalMap' in origMat && (origMat as THREE.MeshStandardMaterial).normalMap && !bodyMaterial.normalMap) {
        bodyMaterial.normalMap = (origMat as THREE.MeshStandardMaterial).normalMap;
      }
      obj.material = bodyMaterial;
    } else if (config.rimMatRegex.test(matName) && !/tire|tyre|rubber|brake|rotor|caliper/i.test(combined)) {
      obj.material = rimMaterial;
    } else if (config.taillightRegex.test(combined) && !/surround|surr|misc|ext|cab|bumper/i.test(objName.toLowerCase())) {
      obj.material = tailOffMat;
      tailMeshes.push(obj);
    } else if (config.headlightRegex.test(combined) && !/glass|lens|surr|misc|ext|bumper/i.test(objName.toLowerCase())) {
      obj.material = headOffMat;
      headMeshes.push(obj);
    } else if (config.glassMatRegex.test(combined) || (origMat && 'transmission' in origMat && ((origMat as THREE.MeshPhysicalMaterial).transmission ?? 0) > 0.05)) {
      obj.material = glassMaterial;
    } else if (origMat) {
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => sanitizeOtherMaterial(m, /glass|window|lens/i.test(m.name)));
      } else {
        obj.material = sanitizeOtherMaterial(origMat, /glass|window|lens/i.test(matName));
      }
    }
  });

  // Extract & split wheels into concentric steer/spin pivots in root space
  type BucketKey = 'FL' | 'FR' | 'RL' | 'RR' | 'F' | 'R';
  const wheelBuckets = new Map<BucketKey, { meshParts: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[] }[]; box: THREE.Box3 }>();
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  for (const wMesh of wheelSourceMeshes) {
    wMesh.updateWorldMatrix(true, false);
    const toRoot = new THREE.Matrix4().multiplyMatrices(rootInv, wMesh.matrixWorld);
    const splitParts = splitMeshTrianglesIntoBuckets(wMesh, toRoot, Boolean(config.isBike));
    for (const part of splitParts) {
      part.geometry.computeBoundingBox();
      if (!part.geometry.boundingBox) continue;
      let entry = wheelBuckets.get(part.key);
      if (!entry) {
        entry = { meshParts: [], box: new THREE.Box3() };
        wheelBuckets.set(part.key, entry);
      }
      entry.meshParts.push({ geo: part.geometry, mat: wMesh.material });
      entry.box.union(part.geometry.boundingBox);
    }
    wMesh.visible = false;
  }

  const steerPivots: THREE.Group[] = [];
  const spinPivots: THREE.Group[] = [];
  const wheelSuspEntries: { group: THREE.Group; baseY: number; idx: number }[] = [];

  wheelBuckets.forEach((entry, key) => {
    const center = new THREE.Vector3();
    entry.box.getCenter(center);
    const steerGroup = new THREE.Group();
    steerGroup.name = `wheel-${key}`;
    steerGroup.position.copy(center);
    const spinGroup = new THREE.Group();
    steerGroup.add(spinGroup);

    for (const part of entry.meshParts) {
      part.geo.translate(-center.x, -center.y, -center.z);
      const m = new THREE.Mesh(part.geo, part.mat);
      m.castShadow = !isSoftwareGl;
      m.receiveShadow = true;
      spinGroup.add(m);
    }

    root.add(steerGroup);
    if (key === 'FL' || key === 'FR' || key === 'F') {
      steerPivots.push(steerGroup);
    }
    spinPivots.push(spinGroup);
    const idx =
      key === 'FL' || key === 'F' ? 0 : key === 'FR' ? 1 : key === 'RL' || key === 'R' ? 2 : 3;
    wheelSuspEntries.push({ group: steerGroup, baseY: center.y, idx });
  });

  // Final roof bounds for Police strobes or Taxi sign
  bodyTiltGroup.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(bodyTiltGroup);
  const roofTopY = finalBox.max.y;

  let taxiSignMat: THREE.MeshStandardMaterial | null = null;
  if (config.isTaxi) {
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.6, metalness: 0.3 });
    taxiSignMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.18), baseMat);
    base.position.set(0, roofTopY + 0.015, 0.08);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.11, 0.14), taxiSignMat);
    sign.position.set(0, roofTopY + 0.085, 0.08);
    bodyTiltGroup.add(base, sign);
  }

  let sirenRedMat: THREE.MeshStandardMaterial | null = null;
  let sirenBlueMat: THREE.MeshStandardMaterial | null = null;
  if (config.isPolice) {
    sirenRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xff1111, emissiveIntensity: 0.35, transparent: true, opacity: 0.88 });
    sirenBlueMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x1166ff, emissiveIntensity: 0.35, transparent: true, opacity: 0.88 });
    const barRed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.18), sirenRedMat);
    barRed.position.set(-0.32, roofTopY - 0.015, -0.1);
    const barBlue = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.18), sirenBlueMat);
    barBlue.position.set(0.32, roofTopY - 0.015, -0.1);
    bodyTiltGroup.add(barRed, barBlue);
  }

  const baseSteeringQuat = steeringWheelObj ? (steeringWheelObj as THREE.Object3D).quaternion.clone() : null;
  const steerAxis = new THREE.Vector3(
    ...(config.steeringAxis ?? ([0, 0, 1] as [number, number, number]))
  );
  const steerSpinSign = config.steeringSpinSign ?? -1;
  const tempSteerQuat = new THREE.Quaternion();

  // Bike handlebar steering pivot (Ducati clip-on bars + levers)
  let bikeHandlePivot: THREE.Group | null = null;
  if (config.isBike) {
    const handleMeshes: THREE.Mesh[] = [];
    alignGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && /^v4r(7|2)(_|$)/i.test(obj.name)) {
        handleMeshes.push(obj);
      }
    });
    if (handleMeshes.length > 0) {
      bodyTiltGroup.updateMatrixWorld(true);
      const hBox = new THREE.Box3();
      for (const hm of handleMeshes) hBox.expandByObject(hm);
      const hCenter = new THREE.Vector3();
      hBox.getCenter(hCenter);
      bikeHandlePivot = new THREE.Group();
      bikeHandlePivot.name = 'bike-handlebar-pivot';
      bikeHandlePivot.position.set(0, hCenter.y, hCenter.z + 0.04);
      bodyTiltGroup.add(bikeHandlePivot);
      bikeHandlePivot.updateMatrixWorld(true);
      for (const hm of handleMeshes) {
        bikeHandlePivot.attach(hm);
      }
    }
  }

  // Fallback sculpted cockpit or complete interior cabin for GLBs lacking interior/wheel nodes
  let fallbackCockpitRig: ReturnType<typeof createAnimatedCockpitAssembly> | null = null;
  if (!steeringWheelObj && !config.isBike) {
    if (config.fullFallbackCabin) {
      fallbackCockpitRig = buildFullCabinInterior(bodyTiltGroup, config.fullFallbackCabin);
    } else if (config.fallbackCockpit) {
      fallbackCockpitRig = createAnimatedCockpitAssembly({
        style: config.fallbackCockpit.style,
        includeFullDash: config.fallbackCockpit.includeFullDash,
        wheelScale: config.fallbackCockpit.wheelScale ?? 1.0,
      });
      fallbackCockpitRig.group.position.set(...config.fallbackCockpit.offset);
      bodyTiltGroup.add(fallbackCockpitRig.group);
    }
  }

  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.halfWidth * 2.75, spec.halfLength * 2.28),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.78, depthWrite: false })
  );
  aoShadow.rotation.x = -Math.PI / 2;
  aoShadow.position.set(0, 0.015, 0);
  root.add(aoShadow);

  let headlightsOn = false;
  let braking = false;

  const syncLights = () => {
    for (const m of headMeshes) m.material = headlightsOn ? headOnMat : headOffMat;
    for (const m of tailMeshes) m.material = braking || headlightsOn ? tailBrakeMat : tailOffMat;
  };

  return {
    id: config.id,
    root,
    bodyTiltGroup,
    setDoorOpen: () => {},
    setSteerAngle(angle: number) {
      for (const sp of steerPivots) sp.rotation.y = angle;
      if (steeringWheelObj && baseSteeringQuat) {
        tempSteerQuat.setFromAxisAngle(steerAxis, steerSpinSign * angle * 1.65);
        steeringWheelObj.quaternion.copy(baseSteeringQuat).multiply(tempSteerQuat);
      }
      if (bikeHandlePivot) {
        bikeHandlePivot.rotation.y = angle * 0.72;
      }
      if (fallbackCockpitRig) {
        fallbackCockpitRig.steeringSpinGroup.rotation.z = -angle * 1.65;
      }
    },
    setWheelSpin(spin: number) {
      for (const sp of spinPivots) sp.rotation.x = spin;
    },
    setHeadlights(on: boolean) {
      headlightsOn = on;
      syncLights();
      if (taxiSignMat) taxiSignMat.emissiveIntensity = on ? 2.3 : 1.3;
    },
    setBraking(b: boolean) {
      braking = b;
      syncLights();
    },
    setReversing() {},
    setSiren(on: boolean, elapsed: number) {
      if (!sirenRedMat || !sirenBlueMat) return;
      if (!on) {
        sirenRedMat.emissiveIntensity = 0.25;
        sirenBlueMat.emissiveIntensity = 0.25;
        return;
      }
      const pulse = Math.sin(elapsed * 16) > 0;
      sirenRedMat.emissiveIntensity = pulse ? 4.2 : 0.2;
      sirenBlueMat.emissiveIntensity = pulse ? 0.2 : 4.2;
      for (const sm of sirenMeshes) {
        const m = Array.isArray(sm.material) ? sm.material[0] : sm.material;
        if (m && 'emissiveIntensity' in m) {
          (m as THREE.MeshStandardMaterial).emissiveIntensity = pulse ? 2.8 : 0.8;
        }
      }
    },
    setBodySpring(pitch: number, roll: number, heave = 0) {
      bodyTiltGroup.rotation.x = pitch;
      bodyTiltGroup.rotation.z = roll;
      bodyTiltGroup.position.y = heave;
    },
    setWheelCompression(compress: [number, number, number, number]) {
      for (let i = 0; i < wheelSuspEntries.length; i++) {
        const w = wheelSuspEntries[i];
        w.group.position.y = w.baseY + compress[w.idx];
      }
    },
    applyCustomization(cust: VehicleCustomization) {
      bodyMaterial.color.set(cust.paintColor);
      bodyMaterial.metalness = THREE.MathUtils.clamp(cust.metalness, 0.14, 0.56);
      bodyMaterial.roughness = THREE.MathUtils.clamp(cust.roughness, 0.22, 0.72);
      bodyMaterial.clearcoat = THREE.MathUtils.clamp(cust.clearcoat, 0, 1) * 0.65;
      rimMaterial.color.set(cust.rimColor);
    },
    dispose() {
      disposeObject3D(root);
      headOnMat.dispose();
      tailBrakeMat.dispose();
    },
  };
}

function buildFerrariRig(
  ferrariGltf: GLTF,
  contactShadowTex: THREE.Texture,
  anisotropy: number,
  isSoftwareGl: boolean,
  customization: VehicleCustomization
): VehicleRig {
  const root = new THREE.Group();
  root.name = 'vehicle-ferrari-458';

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const model = ferrariGltf.scene.clone(true);

  const bodyMaterial = createCarPaintMaterial(customization, isSoftwareGl);
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.rimColor),
    metalness: 0.8,
    roughness: 0.24,
    envMapIntensity: 0.72,
  });
  const rotorMat = createRotorMaterial(anisotropy);
  const tireMat = createTireMaterial(anisotropy);
  const glassMaterial = createTintedGlassMaterial();

  const headlightMatOff = new THREE.MeshStandardMaterial({
    color: 0xeaf2f8,
    emissive: 0xffe4b8,
    emissiveIntensity: 0.22,
    roughness: 0.14,
    metalness: 0.3,
    envMapIntensity: 0.65,
  });

  const headlightMatOn = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff3d4,
    emissiveIntensity: 2.6,
    roughness: 0.08,
    metalness: 0.2,
  });

  const taillightMatOff = new THREE.MeshStandardMaterial({
    color: 0x9c1212,
    emissive: 0x550000,
    emissiveIntensity: 0.35,
    roughness: 0.2,
    metalness: 0.2,
    envMapIntensity: 0.55,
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
    const matName = Array.isArray(obj.material)
      ? obj.material[0]?.name || ''
      : obj.material?.name || '';
    const objName = obj.name.toLowerCase();
    const isMinor = /glass|light|brake|interior|mirror|steering/.test(objName);
    obj.castShadow = !isSoftwareGl && !isMinor;
    obj.receiveShadow = true;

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
    } else if (objName.includes('tire') || matName.toLowerCase().includes('rubber') || matName.toLowerCase().includes('tire')) {
      obj.material = tireMat;
    } else if (objName.includes('brake')) {
      obj.material = rotorMat;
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
  model.scale.setScalar(1.04);
  model.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(model);
  model.position.y -= bbox.min.y;
  bodyTiltGroup.add(model);

  bodyTiltGroup.updateMatrixWorld(true);
  root.updateMatrixWorld(true);

  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.28, metalness: 0.45 });

  const wrapWheel = (name: string, isFront: boolean, isLeft: boolean) => {
    const wheelNode = model.getObjectByName(name);
    if (!wheelNode) return null;
    const worldWheelPos = new THREE.Vector3();
    wheelNode.getWorldPosition(worldWheelPos);

    const steerPivot = new THREE.Group();
    steerPivot.position.copy(worldWheelPos);
    root.add(steerPivot);
    steerPivot.updateMatrixWorld(true);

    const spinPivot = new THREE.Group();
    steerPivot.add(spinPivot);
    spinPivot.updateMatrixWorld(true);

    spinPivot.attach(wheelNode);

    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.16, 0.11), caliperMat);
    caliper.position.set(isLeft ? -0.05 : 0.05, 0.12, -0.17);
    caliper.rotation.x = 0.5;
    steerPivot.add(caliper);

    return {
      pivot: steerPivot,
      steerPivot: isFront ? steerPivot : null,
      spinPivot,
      baseY: steerPivot.position.y,
    };
  };

  const wFL = wrapWheel('wheel_fl', true, true);
  const wFR = wrapWheel('wheel_fr', true, false);
  const wRL = wrapWheel('wheel_rl', false, true);
  const wRR = wrapWheel('wheel_rr', false, false);

  const steeringWheel = model.getObjectByName('steering_wheel');
  const baseSteeringQuat = steeringWheel ? steeringWheel.quaternion.clone() : null;
  const steerAxis = new THREE.Vector3(0, 0.9397, 0.342).normalize();
  const tempSteerQuat = new THREE.Quaternion();

  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 5.2),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.8,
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
        tempSteerQuat.setFromAxisAngle(steerAxis, -angle * 1.65);
        steeringWheel.quaternion.copy(baseSteeringQuat).multiply(tempSteerQuat);
      }
    },
    setWheelSpin(spin: number) {
      if (wFL) wFL.spinPivot.rotation.x = spin;
      if (wFR) wFR.spinPivot.rotation.x = spin;
      if (wRL) wRL.spinPivot.rotation.x = spin;
      if (wRR) wRR.spinPivot.rotation.x = spin;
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
    setBodySpring(pitch: number, roll: number, heave = 0) {
      bodyTiltGroup.rotation.x = pitch;
      bodyTiltGroup.rotation.z = roll;
      bodyTiltGroup.position.y = heave;
    },
    setWheelCompression(compress: [number, number, number, number]) {
      if (wFL) wFL.pivot.position.y = wFL.baseY + compress[0];
      if (wFR) wFR.pivot.position.y = wFR.baseY + compress[1];
      if (wRL) wRL.pivot.position.y = wRL.baseY + compress[2];
      if (wRR) wRR.pivot.position.y = wRR.baseY + compress[3];
    },
    applyCustomization(cust: VehicleCustomization) {
      bodyMaterial.color.set(cust.paintColor);
      bodyMaterial.metalness = THREE.MathUtils.clamp(cust.metalness, 0.14, 0.56);
      bodyMaterial.roughness = THREE.MathUtils.clamp(cust.roughness, 0.22, 0.72);
      bodyMaterial.clearcoat = THREE.MathUtils.clamp(cust.clearcoat, 0, 1) * 0.65;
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
  rallyChassisGltf: GLTF,
  contactShadowTex: THREE.Texture,
  anisotropy: number,
  isSoftwareGl: boolean,
  customization: VehicleCustomization
): VehicleRig {
  const root = new THREE.Group();
  root.name = 'vehicle-rally-gt';

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const chassis = rallyChassisGltf.scene.clone(true);
  chassis.position.set(0, 0.64, 0);
  chassis.scale.set(1.03, 1.02, 1.03);
  bodyTiltGroup.add(chassis);

  const bodyPaintMat = createCarPaintMaterial(customization, isSoftwareGl);
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.rimColor),
    metalness: 0.8,
    roughness: 0.24,
    envMapIntensity: 0.72,
  });
  const glassMat = createTintedGlassMaterial();
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.6, metalness: 0.25 });
  const carbonMat = createCarbonMaterial(anisotropy);
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.18, metalness: 0.85, envMapIntensity: 0.72 });
  const tireMat = createTireMaterial(anisotropy);
  const rotorMat = createRotorMaterial(anisotropy);
  const mudflapMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.72, metalness: 0.1 });

  const headOffMat = new THREE.MeshStandardMaterial({ color: 0xeef5fc, emissive: 0xffe4b5, emissiveIntensity: 0.2, roughness: 0.15 });
  const headOnMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d2, emissiveIntensity: 2.6, roughness: 0.08 });
  const brakeOffMat = new THREE.MeshStandardMaterial({ color: 0x991212, emissive: 0x440000, emissiveIntensity: 0.35, roughness: 0.2 });
  const brakeOnMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff2020, emissiveIntensity: 2.4, roughness: 0.12 });

  const headMeshes: THREE.Mesh[] = [];
  const brakeMeshes: THREE.Mesh[] = [];

  chassis.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = !isSoftwareGl;
    obj.receiveShadow = true;
    const matName = Array.isArray(obj.material) ? obj.material[0]?.name || '' : obj.material?.name || '';
    const objName = obj.name.toLowerCase();

    if (matName === 'BodyPaint') {
      smoothMeshGeometry(obj);
      obj.material = bodyPaintMat;
    } else if (matName === 'Glass' || objName === 'glass') {
      smoothMeshGeometry(obj);
      obj.material = glassMat;
    } else if (matName === 'HeadLight' || objName.includes('headlight')) {
      obj.material = headOffMat;
      headMeshes.push(obj);
    } else if (matName === 'BrakeLight' || matName === 'BrakeLight.001' || objName.includes('brakelight')) {
      obj.material = brakeOffMat;
      brakeMeshes.push(obj);
    } else {
      smoothMeshGeometry(obj);
    }
  });

  const glbSteeringWheel = chassis.getObjectByName('Wheel');
  if (glbSteeringWheel) {
    glbSteeringWheel.visible = false;
  }

  const cabin = buildFullCabinInterior(bodyTiltGroup, {
    cabinWidth: 1.44,
    floorY: 0.24,
    dashZ: 0.85,
    frontSeatZ: -0.08,
    driverX: 0.34,
    wheelScale: 0.9,
    omitSteeringWheel: false,
    doorPanels: true,
    style: 'sport',
  });

  const cageMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.55 });
  for (const cx of [-0.66, 0.66]) {
    const barPts = [
      new THREE.Vector3(cx, 0.52, 0.65),
      new THREE.Vector3(cx * 0.94, 1.24, 0.22),
      new THREE.Vector3(cx * 0.94, 1.24, -0.58),
      new THREE.Vector3(cx, 0.52, -0.95),
    ];
    bodyTiltGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(barPts), 14, 0.018, 8, false), cageMat));
  }

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.04, 0.18), carbonMat);
  splitter.position.set(0, 0.19, 1.88);
  bodyTiltGroup.add(splitter);

  for (const px of [-0.24, 0.24]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 14), darkTrimMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(px, 0.72, 1.72);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.02, 14), headOffMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(px, 0.72, 1.78);
    bodyTiltGroup.add(pod, lens);
    headMeshes.push(lens);
  }

  for (const side of [-1, 1]) {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.025), mudflapMat);
    flap.position.set(side * 0.82, 0.2, -1.61);
    bodyTiltGroup.add(flap);
  }

  const wheelCoords = [
    { x: 0.88, y: 0.35, z: 1.38, isFront: true, leftSide: true },
    { x: -0.88, y: 0.35, z: 1.38, isFront: true, leftSide: false },
    { x: 0.88, y: 0.35, z: -1.34, isFront: false, leftSide: true },
    { x: -0.88, y: 0.35, z: -1.34, isFront: false, leftSide: false },
  ];

  const steerPivots: THREE.Group[] = [];
  const spinPivots: THREE.Group[] = [];
  const wheelSuspEntries: { group: THREE.Group; baseY: number }[] = [];

  for (const wc of wheelCoords) {
    const wAsm = buildProWheelAssembly({
      radius: 0.35,
      width: 0.27,
      rimStyle: 'sport_10spoke',
      isLeft: wc.leftSide,
      caliperColor: 0xd91c1c,
      tireMat,
      rimMat,
      rotorMat,
      darkTrimMat,
      chromeMat,
    });
    wAsm.steerGroup.position.set(wc.x, wc.y, wc.z);
    root.add(wAsm.steerGroup);
    if (wc.isFront) steerPivots.push(wAsm.steerGroup);
    spinPivots.push(wAsm.spinGroup);
    wheelSuspEntries.push({ group: wAsm.steerGroup, baseY: wc.y });
  }

  const aoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 5.2),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.78, depthWrite: false })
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
      cabin.steeringSpinGroup.rotation.z = -angle * 1.65;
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
    setBodySpring: (pitch, roll, heave = 0) => {
      bodyTiltGroup.rotation.x = pitch;
      bodyTiltGroup.rotation.z = roll;
      bodyTiltGroup.position.y = heave;
    },
    setWheelCompression: (compress) => {
      for (let i = 0; i < wheelSuspEntries.length; i++) {
        wheelSuspEntries[i].group.position.y = wheelSuspEntries[i].baseY + compress[i];
      }
    },
    applyCustomization(cust: VehicleCustomization) {
      bodyPaintMat.color.set(cust.paintColor);
      bodyPaintMat.metalness = THREE.MathUtils.clamp(cust.metalness, 0.14, 0.56);
      bodyPaintMat.roughness = THREE.MathUtils.clamp(cust.roughness, 0.22, 0.72);
      bodyPaintMat.clearcoat = THREE.MathUtils.clamp(cust.clearcoat, 0, 1) * 0.65;
      rimMat.color.set(cust.rimColor);
    },
    dispose() {
      disposeObject3D(root);
      headOnMat.dispose();
      brakeOnMat.dispose();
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
    clearcoat: 0.7,
    metalness: 0.42,
    roughness: 0.28,
  };

  const shadowTex = assets?.contactShadowTex ?? createContactShadowTexture();

  if (id === 'ferrari_458' && assets?.ferrariGltf) {
    return buildFerrariRig(assets.ferrariGltf, shadowTex, anisotropy, isSoftwareGl, cust);
  }
  if (id === 'rally_gt' && assets?.rallyChassisGltf) {
    return buildRallyGtRig(assets.rallyChassisGltf, shadowTex, anisotropy, isSoftwareGl, cust);
  }

  if (id === 'apex_sports' && assets?.lamborghiniGltf) {
    return buildRealGlbVehicleRig(
      assets.lamborghiniGltf,
      {
        id: 'apex_sports',
        preYaw: 0,
        paintMatRegex: /^Body$/i,
        rimMatRegex: /^(Hubcap|Wheel_Screw)$/i,
        glassMatRegex: /Window_Glass|Glass_Lights|Front_Light_Lens/i,
        headlightRegex: /^Front_Light$/i,
        taillightRegex: /^Red_Lights$/i,
        wheelMeshRegex: /Wheels_17|Tires_18|Brake disk/i,
        fullFallbackCabin: {
          cabinWidth: 1.44,
          cabinLength: 1.42,
          floorY: 0.22,
          dashZ: 0.72,
          dashHeightOffset: -0.02,
          frontSeatZ: -0.1,
          driverX: 0.36,
          wheelScale: 0.86,
          seatScaleY: 0.78,
          twoSeater: true,
          doorPanels: true,
          style: 'sport',
        },
      },
      shadowTex,
      isSoftwareGl,
      cust
    );
  }

  if (id === 'executive_suv' && assets?.grandCherokeeGltf) {
    return buildRealGlbVehicleRig(
      assets.grandCherokeeGltf,
      {
        id: 'executive_suv',
        preYaw: Math.PI,
        paintMatRegex: /^carskin_skin1$/i,
        rimMatRegex: /magsilver_tire/i,
        glassMatRegex: /windshield_window|headlightglass/i,
        headlightRegex: /headlightreflector|hlchrome/i,
        taillightRegex: /brakelight/i,
        wheelMeshRegex: /KIT00_FRONT_TIRE|rubber_tire|magsilver_tire|plainnothing_tire_back/i,
        fallbackCockpit: {
          style: 'suv',
          includeFullDash: false,
          offset: [0.38, 1.18, 0.50],
          wheelScale: 1.04,
        },
      },
      shadowTex,
      isSoftwareGl,
      cust
    );
  }

  if (id === 'pickup_4x4' && assets?.jeepGladiatorGltf) {
    return buildRealGlbVehicleRig(
      assets.jeepGladiatorGltf,
      {
        id: 'pickup_4x4',
        preYaw: -0.3803,
        paintMatRegex: /Paint_Material$/i,
        rimMatRegex: /Wheel.*Material/i,
        glassMatRegex: /Window_Material/i,
        headlightRegex: /LightEmissiveA/i,
        taillightRegex: /RED_GLASS/i,
        wheelMeshRegex: /_Wheel1A_3D/i,
        fallbackCockpit: {
          style: 'suv',
          includeFullDash: false,
          offset: [0.40, 1.24, 0.60],
          wheelScale: 1.06,
        },
      },
      shadowTex,
      isSoftwareGl,
      cust
    );
  }

  if (id === 'police_interceptor' && assets?.chargerPatrolGltf) {
    return buildRealGlbVehicleRig(
      assets.chargerPatrolGltf,
      {
        id: 'police_interceptor',
        preYaw: 0,
        paintMatRegex: /^chassis$/i,
        rimMatRegex: /^rims$/i,
        glassMatRegex: /^glass$|light_glass/i,
        headlightRegex: /orange_glass|^Light$/i,
        taillightRegex: /red_glass/i,
        wheelMeshRegex: /M_Rim_High|M_Tire_High|M_BrakeDisc_High/i,
        sirenMeshRegex: /CopLights|COP_L/i,
        fullFallbackCabin: {
          cabinWidth: 1.48,
          cabinLength: 2.0,
          floorY: 0.34,
          dashZ: 0.82,
          frontSeatZ: -0.05,
          rearSeatZ: -0.78,
          driverX: 0.35,
          wheelScale: 0.96,
          doorPanels: true,
          style: 'sedan',
        },
        isPolice: true,
      },
      shadowTex,
      isSoftwareGl,
      cust
    );
  }

  if (id === 'city_taxi' && assets?.chargerTaxiGltf) {
    return buildRealGlbVehicleRig(
      assets.chargerTaxiGltf,
      {
        id: 'city_taxi',
        preYaw: 0,
        paintMatRegex: /mm_ext1$/i,
        rimMatRegex: /mm_wheel/i,
        glassMatRegex: /mm_windows|d_glass|glass_light/i,
        headlightRegex: /HEADLIGHT_.*mm_lights|light_emiss/i,
        taillightRegex: /TAILLIGHT_.*mm_lights|BRAKES_.*mm_lights/i,
        wheelMeshRegex: /LOD_A_TYRE|LOD_A_WHEEL/i,
        steeringWheelRegex: /STEERING_WHEEL/i,
        steeringAxis: [0, 0, 1],
        steeringSpinSign: 1,
        isTaxi: true,
      },
      shadowTex,
      isSoftwareGl,
      cust
    );
  }

  if (id === 'superbike_r' && assets?.ducatiV4rGltf) {
    return buildRealGlbVehicleRig(
      assets.ducatiV4rGltf,
      {
        id: 'superbike_r',
        preYaw: Math.PI / 2,
        paintMatRegex: /^Vt_Liu$/i,
        rimMatRegex: /^Vt_Liu\.009$/i,
        glassMatRegex: /^Vt_Liu\.014$/i,
        headlightRegex: /^Vt_Liu\.012$/i,
        taillightRegex: /^Vt_Liu\.019$/i,
        wheelMeshRegex: /^(v4r20|v4r12|v4r17|v4r4|v4r13|v4r16)/i,
        isBike: true,
      },
      shadowTex,
      isSoftwareGl,
      cust
    );
  }

  if (
    id === 'ferrari_458' ||
    id === 'rally_gt' ||
    id === 'apex_sports' ||
    id === 'executive_suv' ||
    id === 'police_interceptor' ||
    id === 'city_taxi'
  ) {
    const fallbackId = id === 'ferrari_458' || id === 'rally_gt' ? 'apex_sports' : id;
    return buildProPlayerVehicleRig(fallbackId, shadowTex, anisotropy, isSoftwareGl, cust);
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
