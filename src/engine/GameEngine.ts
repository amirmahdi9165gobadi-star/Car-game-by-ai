import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import type { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CourtyardAudio } from '../audio/carAudio';
import type { MinimapTelemetry } from '../components/Minimap';
import { PhysicsDebugVisualizer } from '../physics/physicsDebug';
import { RapierPropWorld, WORLD_DYNAMIC_PROPS } from '../physics/rapierWorld';
import {
  computeAcesFilmicParams,
  createAcesFilmicShaderPass,
  syncAcesUniforms,
} from '../scene/acesToneMapping';
import { computePuddleWeatherParams } from '../scene/asphaltSystem';
import { buildCourtyard } from '../scene/buildCourtyard';
import {
  computeLightingPreset,
  createEnvironmentEffects,
  createOutdoorEnvironmentTexture,
} from '../scene/environmentEffects';
import {
  computeBloomParams,
  createExhaustFlameRig,
  type ExhaustFlameRig,
} from '../scene/exhaustFlames';
import {
  createCameraMotionBlurController,
  type CameraMotionBlurController,
} from '../scene/cameraMotionBlur';
import {
  createPlanarRoadReflectionController,
  type PlanarRoadReflectionController,
} from '../scene/planarRoadReflection';
import {
  createVehicleRig,
  ensureVehicleAssetLoaded,
  preloadEssentialVehicleAssets,
  streamRemainingVehicleAssets,
  type LoadedVehicleAssets,
  type VehicleRig,
} from '../scene/vehicleLoader';
import { LivingWorldAIManager } from '../simulation/livingWorldAI';
import {
  MISSION_CATALOG,
  createMissionState,
  getActiveWaypoint,
  stepMissionState,
} from '../simulation/missions';
import {
  canEnterCar,
  createInitialWorldState,
  findNearestEnterableVehicle,
  isNearGate,
  recoverFlippedVehicle,
  repairVehicle,
  setUrmiaWorldBounds,
  stepCarPhysics,
  stepPlayerMovement,
  toggleCarEntry,
  type InputState,
  type PhysicsDebugTelemetry,
  type PlayMode,
} from '../simulation/worldPhysics';
import {
  DEFAULT_UPGRADES,
  GRAPHICS_PRESET_CONFIGS,
  VEHICLE_SPECS,
  type CameraMode,
  type GarageCameraPreset,
  type GraphicsQuality,
  type GraphicsSettings,
  type MissionType,
  type PerfTelemetry,
  type RegionId,
  type TimeOfDayPreset,
  type TransmissionMode,
  type VehicleCustomization,
  type VehicleId,
  type VehicleUpgrades,
  type WeatherMode,
  type WorldMapMode,
} from '../types/game';
import { buildOpenWorld, WORLD_STATIONS, type WorldStationMarker } from '../world/buildOpenWorld';
import { buildRealUrmiaCity, type RealUrmiaCityRig } from '../world/buildRealUrmiaCity';
import { createCharacterAvatar } from '../world/characterAvatar';
import {
  buildUrmiaSidewalkRoutes,
  buildUrmiaTrafficRoutes,
  findNearestUrmiaRoad,
  getUrmiaDefaultSpawn,
  getUrmiaRoadSurfaceOffset,
  getUrmiaWorldBounds,
  loadUrmiaCityData,
  setActiveUrmiaCityData,
  type UrmiaCityData,
} from '../world/realUrmiaData';
import {
  getUrmiaDemData,
  getUrmiaElevationASL,
  getUrmiaTerrainHeight,
  loadUrmiaDemData,
  setUrmiaDemData,
  type SatelliteImageryMode,
} from '../world/urmiaTerrain';
import { getRegionAt, getTerrainHeight } from '../world/terrainMath';
import { InputManager } from './inputManager';
import { ACHIEVEMENTS, type AchievementId } from './saveSystem';

export type GamePhase = 'title' | 'playing' | 'paused';

export interface HudSnapshot {
  mode: PlayMode;
  selectedVehicle: VehicleId;
  carCameraMode: CameraMode;
  canEnter: boolean;
  nearEnterVehicleName: string | null;
  nearGate: boolean;
  gateOpen: boolean;
  doorOpen: boolean;
  headlightsOn: boolean;
  sirenOn: boolean;
  speedKmh: number;
  rpmNorm: number;
  gearLabel: string;
  fuel: number;
  health: number;
  surface: string;
  waterDepth: number;
  regionId: RegionId;
  regionName: string;
  nearStation: WorldStationMarker | null;
  transmission: TransmissionMode;
  toast: string | null;
  missionType: MissionType;
  missionActive: boolean;
  missionWaypointIndex: number;
  missionWaypointTotal: number;
  missionWaypointLabel: string;
  missionElapsedSec: number;
  missionBestRaceSec: number | null;
  gpsWaypoint: { x: number; z: number } | null;
  isFlipped: boolean;
  physicsDebug: boolean;
  telemetry: PhysicsDebugTelemetry;
  perf: PerfTelemetry;
}

export interface SceneController {
  toggleCarEntry: () => void;
  cycleCameraMode: () => void;
  setCameraMode: (mode: CameraMode) => void;
  toggleDoor: () => void;
  toggleGate: () => void;
  toggleHeadlights: () => void;
  toggleSiren: () => void;
  setHorn: (active: boolean) => void;
  resetWorld: () => void;
  recoverFlip: () => void;
  repairActiveVehicle: () => void;
  togglePhysicsDebug: () => void;
  setGarageCameraPreset: (preset: GarageCameraPreset) => void;
  startMission: (type: MissionType) => void;
  setGpsWaypoint: (pos: { x: number; z: number } | null) => void;
  teleportTo: (x: number, z: number, yaw?: number) => void;
  shiftGear: (dir: 'up' | 'down') => void;
  triggerJump: () => void;
  setVirtualKey: (key: keyof InputState, pressed: boolean) => void;
  setAnalogAxis: (x: number, z: number) => void;
  setAnalogSteer: (x: number) => void;
  setAnalogThrottle: (z: number) => void;
  setWorldMapMode: (mode: WorldMapMode) => void;
  setUrmiaSatelliteImagery: (mode: SatelliteImageryMode) => void;
  setGisOverlayEnabled: (enabled: boolean) => void;
}

export interface GameEngineCallbacks {
  onLoadingProgress: (percent: number, label: string, ready: boolean, error: string | null) => void;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPhaseRequestPause: () => void;
  onToggleMap: () => void;
  onVehicleSwitched: (id: VehicleId) => void;
  onRegionDiscovered: (regionId: RegionId) => void;
  onMissionReward: (credits: number, missionType: MissionType, elapsedSec: number) => void;
  onAchievementUnlocked: (id: AchievementId, reward: number) => void;
  onDistanceTick: (deltaKm: number) => void;
  getVehicleConfig: (id: VehicleId) => { customization: VehicleCustomization; upgrades: VehicleUpgrades };
  getUnlockedAchievements: () => AchievementId[];
}

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _seatOffset = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') || probe.getContext('webgl');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) || '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

const CAMERA_MODES: CameraMode[] = ['chase', 'close', 'hood', 'cockpit', 'cinematic', 'orbit', 'free'];

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'دوربین تعقیب استاندارد',
  close: 'دوربین اسپرت نزدیک',
  hood: 'دوربین روی کاپوت',
  cockpit: 'دوربین داخل کابین',
  cinematic: 'دوربین سینمایی اکشن',
  orbit: 'دوربین چرخشی ۳۶۰°',
  free: 'دوربین آزاد پهپاد',
};

const FIXED_DT = 1 / 60;

export class GameEngine {
  private readonly isSoftwareGl = detectSoftwareWebGL();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly headSpotL: THREE.SpotLight;
  private readonly headSpotR: THREE.SpotLight;
  private readonly anisotropy: number;

  private prevCarPoses: { x: number; y: number; z: number; yaw: number }[] = [];
  private prevPlayerPose = { x: 0, y: 0, z: 0, yaw: 0 };

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private acesPass: ShaderPass | null = null;
  private usePostProcessing = false;

  private readonly courtyard;
  private readonly openWorld;
  private realUrmia: RealUrmiaCityRig | null = null;
  private urmiaData: UrmiaCityData | null = null;
  public worldMapMode: WorldMapMode = 'urmia';
  private allCameraBlockers: THREE.Object3D[];
  private readonly envEffects;
  private readonly planarReflection: PlanarRoadReflectionController;
  private readonly motionBlur: CameraMotionBlurController;
  private readonly exhaustFlames: ExhaustFlameRig;
  private readonly audio = new CourtyardAudio();
  private readonly rapierWorld: RapierPropWorld;
  private readonly physicsDebugVis: PhysicsDebugVisualizer;

  private loadedAssets: LoadedVehicleAssets | null = null;
  private livingAI: LivingWorldAIManager | null = null;
  private characterAvatar;
  private vehicleRigs: VehicleRig[] = [];

  private world;
  private mission = createMissionState('free_roam');
  private inputMgr: InputManager;

  // Dynamic Runtime State
  public phase: GamePhase = 'title';
  public garageOpen = false;
  public mapOpen = false;
  public garageCameraPreset: GarageCameraPreset = 'orbit';
  public timeOfDay: TimeOfDayPreset = 'sunset';
  private readonly _sunOffsetVec = new THREE.Vector3();
  public weather: WeatherMode = 'clear';
  public quality: GraphicsQuality = 'high';
  public graphicsSettings: GraphicsSettings = { ...GRAPHICS_PRESET_CONFIGS.high };
  public transmission: TransmissionMode = 'auto';
  public muted = false;
  public volume = 0.85;
  private showFps = false;
  private perfFrameCount = 0;
  private perfAccumSec = 0;
  private lastPerf: PerfTelemetry = {
    fps: 0,
    frameTimeMs: 0,
    drawCalls: 0,
    triangles: 0,
    activeChunks: 0,
    totalChunks: 0,
    activeTraffic: 0,
    activePeds: 0,
    heapMb: null,
    geometries: 0,
    textures: 0,
    softwareGl: false,
  };
  private lastShadowPos = new THREE.Vector3(NaN, NaN, NaN);
  private lastShadowUpdateElapsed = -10;
  private lastShadowTimeOfDay: TimeOfDayPreset | '' = '';
  private forceShadowRefresh = true;
  private lastWinEmissive = -1;
  private lastLampEmissive = -1;
  private lastWetnessKey = '';
  private minimapVehiclesCache: { x: number; z: number; vehicleId: VehicleId; active: boolean }[] = [];

  private gpsWaypoint: { x: number; z: number } | null = null;
  private discoveredCache = new Set<RegionId>(['old_residential']);
  private unlockedAch = new Set<AchievementId>();
  private refuelCooldown = 0;

  private cabinLookYaw = 0;
  private cabinLookPitch = -0.04;
  private orbitYaw = -2.42;
  private orbitPitch = 0.25;
  private orbitDist = 5.2;
  private freeYaw = -0.75;
  private freePitch = 0.35;
  private freeDist = 11.0;
  private chaseYaw = 0;
  private cameraTrauma = 0;
  private lastStepDist = 0;

  private toastText: string | null = null;
  private toastTimer = 0;
  private disposed = false;
  private frameId = 0;
  private prevTime = performance.now();
  private accumulator = 0;
  private elapsed = 0;
  private hudAccumulator = 0;
  private lastHudKey = '';
  private distanceTickAccum = 0;

  constructor(
    private readonly container: HTMLElement,
    initialVehicle: VehicleId,
    discoveredRegions: RegionId[],
    private readonly cb: GameEngineCallbacks,
    private readonly minimapTelemetryRef: React.MutableRefObject<MinimapTelemetry | null>
  ) {
    discoveredRegions.forEach((r) => this.discoveredCache.add(r));
    cb.getUnlockedAchievements().forEach((a) => this.unlockedAch.add(a));

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const initialLighting = computeLightingPreset(this.timeOfDay, this.weather);
    this.renderer.toneMappingExposure = initialLighting.exposure;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(initialLighting.skyHex);
    this.scene.fog = new THREE.Fog(initialLighting.fogHex, 85, 540);

    this.scene.environment = createOutdoorEnvironmentTexture(this.renderer, this.timeOfDay);
    this.scene.environmentIntensity = initialLighting.envIntensity;

    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.1, 1400);
    this.camera.position.set(3.2, 1.85, 3.0);
    this.camera.lookAt(0.1, 0.72, -0.35);

    this.hemiLight = new THREE.HemisphereLight(
      initialLighting.hemiSkyHex,
      initialLighting.hemiGroundHex,
      initialLighting.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(initialLighting.sunColorHex, initialLighting.sunIntensity);
    this.sunLight.position.set(
      initialLighting.sunDir.x * initialLighting.sunDistance,
      initialLighting.sunDir.y * initialLighting.sunDistance,
      initialLighting.sunDir.z * initialLighting.sunDistance
    );
    const shadowSize = this.isSoftwareGl ? 512 : 1536;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.near = initialLighting.shadowNear;
    this.sunLight.shadow.camera.far = initialLighting.shadowFar;
    this.sunLight.shadow.camera.left = -initialLighting.shadowFrustumHalf;
    this.sunLight.shadow.camera.right = initialLighting.shadowFrustumHalf;
    this.sunLight.shadow.camera.top = initialLighting.shadowFrustumHalf;
    this.sunLight.shadow.camera.bottom = -initialLighting.shadowFrustumHalf;
    this.sunLight.shadow.radius = initialLighting.shadowRadius;
    this.sunLight.shadow.bias = initialLighting.shadowBias;
    this.sunLight.shadow.normalBias = initialLighting.shadowNormalBias;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(initialLighting.rimColorHex, initialLighting.rimIntensity);
    this.rimLight.position.set(-initialLighting.sunDir.x * 28, 13, -initialLighting.sunDir.z * 28);
    this.scene.add(this.rimLight);

    // Single shared pair of active-vehicle headlights (avoids 17 simultaneous SpotLights in PBR shaders)
    this.headSpotL = new THREE.SpotLight(0xfff4d8, 0, 44, Math.PI / 4.8, 0.45, 1.4);
    this.headSpotR = new THREE.SpotLight(0xfff4d8, 0, 44, Math.PI / 4.8, 0.45, 1.4);
    this.scene.add(this.headSpotL, this.headSpotL.target, this.headSpotR, this.headSpotR.target);

    this.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    // Build Preserved Courtyard + 1400m Open World
    this.courtyard = buildCourtyard(this.anisotropy);
    this.scene.add(this.courtyard.root);

    this.openWorld = buildOpenWorld(this.anisotropy, this.isSoftwareGl);
    this.scene.add(this.openWorld.root);

    this.allCameraBlockers = [
      ...this.courtyard.wallCollidersForCamera,
      ...this.openWorld.wallCollidersForCamera,
    ];

    this.envEffects = createEnvironmentEffects(
      this.scene,
      this.sunLight,
      this.hemiLight,
      this.rimLight,
      this.renderer,
      this.openWorld,
      this.isSoftwareGl
    );

    this.world = createInitialWorldState(initialVehicle);
    this.prevCarPoses = this.world.vehicles.map((v) => ({ x: v.x, y: v.y, z: v.z, yaw: v.yaw }));
    this.prevPlayerPose = {
      x: this.world.player.x,
      y: this.world.player.y,
      z: this.world.player.z,
      yaw: this.world.player.yaw,
    };

    // Build placeholder home vehicle + avatar immediately so first paint is never empty
    const placeholder = createVehicleRig(
      'peugeot_405',
      null,
      this.anisotropy,
      this.isSoftwareGl,
      cb.getVehicleConfig(initialVehicle).customization
    );
    this.vehicleRigs = [placeholder];
    this.scene.add(placeholder.root);

    const tempShadowTex = new THREE.Texture();
    this.characterAvatar = createCharacterAvatar(tempShadowTex, this.isSoftwareGl);
    this.scene.add(this.characterAvatar.root);

    // Rapier3D dynamic street/port/airport props (async WASM load)
    this.rapierWorld = new RapierPropWorld(this.isSoftwareGl);
    this.scene.add(this.rapierWorld.root);
    this.rapierWorld.init(WORLD_DYNAMIC_PROPS).catch(() => {});

    this.physicsDebugVis = new PhysicsDebugVisualizer();
    this.scene.add(this.physicsDebugVis.root);

    this.inputMgr = new InputManager(this.renderer.domElement, {
      isPlaying: () => this.phase === 'playing' && !this.garageOpen && !this.mapOpen,
      isCarMode: () => this.world.mode === 'car',
      isManualTransmission: () => this.transmission === 'manual',
      onToggleCarEntry: () => this.doToggleCarEntry(),
      onCycleCamera: () => this.cycleCameraMode(),
      onToggleDoor: () => this.doToggleDoor(),
      onToggleGate: () => this.doToggleGate(),
      onToggleHeadlights: () => this.doToggleHeadlights(),
      onToggleSiren: () => this.doToggleSiren(),
      onToggleMap: () => this.cb.onToggleMap(),
      onHornChange: (a) => this.audio.setHorn(a),
      onResetWorld: () => this.resetWorld(),
      onRecoverFlip: () => this.doRecoverFlip(),
      onTogglePhysicsDebug: () => this.togglePhysicsDebug(),
      onPause: () => this.cb.onPhaseRequestPause(),
      onPointerLook: (dx, dy, isTouch) => this.handlePointerLook(dx, dy, isTouch),
      onWheelZoom: (deltaY) => this.handleWheelZoom(deltaY),
    });

    window.addEventListener('resize', this.onResize);
    this.applyQuality(this.quality);

    // Real-time planar road reflection pass for wet asphalt puddles
    this.planarReflection = createPlanarRoadReflectionController(this.isSoftwareGl, w, h);

    // Real-time masked camera motion blur keeping the active player car razor sharp
    this.motionBlur = createCameraMotionBlurController(this.isSoftwareGl, w, h);

    // Multi-layer HDR emissive exhaust flames & ember sparks attached to the active car
    this.exhaustFlames = createExhaustFlameRig();

    // Optional GPU Post-Processing (HDR Bloom + Masked Motion Blur + ACES Filmic Tone Mapping & Color Balance)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.48, 0.62, 0.78);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.motionBlur.composerPass);
      this.acesPass = createAcesFilmicShaderPass(computeAcesFilmicParams(this.timeOfDay, this.weather, 0));
      this.composer.addPass(this.acesPass);
    }

    // Fast two-phase GLB vehicle loading + Real Urmia OpenStreetMap GIS & DEM elevation in parallel
    cb.onLoadingProgress(6, 'در حال بارگذاری نقشه و توپوگرافی واقعی ارومیه (OSM + DEM)...', false, null);
    const urmiaLoadPromise = loadUrmiaCityData().catch(() => null);
    const urmiaDemPromise = loadUrmiaDemData().catch(() => null);

    Promise.all([
      preloadEssentialVehicleAssets(initialVehicle, this.anisotropy, (pct, label) => {
        if (!this.disposed) cb.onLoadingProgress(pct, label, false, null);
      }),
      urmiaLoadPromise,
      urmiaDemPromise,
    ])
      .then(([assets, urmiaData, urmiaDem]) => {
        if (this.disposed) return;
        this.loadedAssets = assets;
        this.rebuildAllVehicleRigs();

        // Replace character avatar with crisp contact shadow texture
        this.scene.remove(this.characterAvatar.root);
        this.characterAvatar.dispose();
        this.characterAvatar = createCharacterAvatar(assets.contactShadowTex, this.isSoftwareGl);
        this.scene.add(this.characterAvatar.root);

        this.livingAI = new LivingWorldAIManager(assets, this.isSoftwareGl);
        this.livingAI.setQuality(this.quality);
        this.scene.add(this.livingAI.root);

        if (urmiaDem) {
          setUrmiaDemData(urmiaDem);
        }

        if (urmiaData) {
          this.urmiaData = urmiaData;
          setActiveUrmiaCityData(urmiaData);
          setUrmiaWorldBounds(getUrmiaWorldBounds(urmiaData));
          this.realUrmia = buildRealUrmiaCity(urmiaData, this.anisotropy, this.isSoftwareGl);
          this.realUrmia.setVegetationDensity(this.graphicsSettings.vegetationDensity);
          this.scene.add(this.realUrmia.root);
          this.applyWorldMapMode('urmia', true);
          this.applyGraphicsSettings(this.graphicsSettings);
        } else {
          this.applyWorldMapMode('titan', true);
        }

        if (!this.isSoftwareGl) {
          this.renderer.compile(this.scene, this.camera);
        }
        cb.onLoadingProgress(
          100,
          this.realUrmia ? 'ارومیه واقعی (OSM) آماده است!' : 'دنیای باز آماده است!',
          true,
          null
        );

        // Background-stream remaining vehicles seamlessly without blocking gameplay
        streamRemainingVehicleAssets(
          assets,
          () => this.disposed,
          (readyIds) => {
            this.rebuildVehiclesMatching(readyIds);
          }
        );
      })
      .catch((err) => {
        if (this.disposed) return;
        const msg = err instanceof Error ? err.message : 'خطا در بارگذاری مدل‌های سه‌بعدی';
        cb.onLoadingProgress(0, msg, false, msg);
      });

    // Kick off render loop
    if (this.isSoftwareGl) {
      this.renderer.render(this.scene, this.camera);
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  public getController(): SceneController {
    return {
      toggleCarEntry: () => this.doToggleCarEntry(),
      cycleCameraMode: () => this.cycleCameraMode(),
      setCameraMode: (m) => {
        this.world.carCameraMode = m;
        this.showToast(CAMERA_LABELS[m]);
      },
      toggleDoor: () => this.doToggleDoor(),
      toggleGate: () => this.doToggleGate(),
      toggleHeadlights: () => this.doToggleHeadlights(),
      toggleSiren: () => this.doToggleSiren(),
      setHorn: (a) => this.audio.setHorn(a),
      resetWorld: () => this.resetWorld(),
      recoverFlip: () => this.doRecoverFlip(),
      repairActiveVehicle: () => this.doRepairActiveVehicle(),
      togglePhysicsDebug: () => this.togglePhysicsDebug(),
      setGarageCameraPreset: (p) => this.setGarageCameraPreset(p),
      startMission: (t) => this.doStartMission(t),
      setGpsWaypoint: (pos) => {
        this.gpsWaypoint = pos;
        if (pos) this.showToast('مقصد جدید روی نقشه GPS تنظیم شد');
      },
      teleportTo: (x, z, yaw = 0) => this.teleportTo(x, z, yaw),
      shiftGear: (dir) => this.inputMgr.triggerShift(dir),
      triggerJump: () => this.inputMgr.triggerJump(),
      setVirtualKey: (k, p) => this.inputMgr.setVirtualKey(k, p),
      setAnalogAxis: (x, z) => this.inputMgr.setAnalogAxis(x, z),
      setAnalogSteer: (x) => this.inputMgr.setAnalogSteer(x),
      setAnalogThrottle: (z) => this.inputMgr.setAnalogThrottle(z),
      setWorldMapMode: (m) => this.applyWorldMapMode(m, false),
      setUrmiaSatelliteImagery: (m) => this.setUrmiaSatelliteImagery(m),
      setGisOverlayEnabled: (enabled) => this.setGisOverlayEnabled(enabled),
    };
  }

  public setGisOverlayEnabled(enabled: boolean): void {
    this.realUrmia?.setGisOverlayEnabled(enabled);
  }

  public setUrmiaSatelliteImagery(mode: SatelliteImageryMode): void {
    if (!this.realUrmia) return;
    void this.realUrmia.setSatelliteImagery(mode);
    if (mode === 'sentinel2') {
      this.showToast('تصویر ماهواره‌ای Sentinel-2 (CC BY 4.0) در حال بارگذاری...');
    } else if (mode === 'esri') {
      this.showToast('تصویر ماهواره‌ای Esri World Imagery در حال بارگذاری...');
    } else {
      this.showToast('حالت زمین توپوگرافی DEM فعال شد');
    }
  }

  private getActiveColliderGrid() {
    return this.worldMapMode === 'urmia' && this.realUrmia
      ? this.realUrmia.colliderGrid
      : this.openWorld.colliderGrid;
  }

  private getActiveWorldGroundY(x: number, z: number): number {
    return this.worldMapMode === 'urmia' && this.realUrmia
      ? getUrmiaTerrainHeight(x, z) + getUrmiaRoadSurfaceOffset(x, z, this.urmiaData)
      : getTerrainHeight(x, z);
  }

  private getActiveRegionLabel(x: number, z: number): { id: RegionId; name: string } {
    if (this.worldMapMode === 'urmia' && this.urmiaData) {
      const near = findNearestUrmiaRoad(this.urmiaData, x, z);
      const streetName = near?.road.name?.trim();
      const elevTag = getUrmiaDemData() ? ` · ${Math.round(getUrmiaElevationASL(x, z))}m` : '';
      if (streetName) {
        return { id: 'mafi_urmia', name: `ارومیه · ${streetName}${elevTag}` };
      }
      return { id: 'mafi_urmia', name: `ارومیه واقعی (OSM)${elevTag}` };
    }
    return getRegionAt(x, z);
  }

  public applyWorldMapMode(mode: WorldMapMode, silent: boolean): void {
    const useUrmia = mode === 'urmia' && Boolean(this.realUrmia && this.urmiaData);
    this.worldMapMode = useUrmia ? 'urmia' : 'titan';
    this.world.mapMode = this.worldMapMode;

    this.courtyard.root.visible = !useUrmia;
    this.openWorld.root.visible = !useUrmia;
    if (this.realUrmia) this.realUrmia.root.visible = useUrmia;
    this.forceShadowRefresh = true;

    this.allCameraBlockers = useUrmia && this.realUrmia
      ? this.realUrmia.wallCollidersForCamera
      : [...this.courtyard.wallCollidersForCamera, ...this.openWorld.wallCollidersForCamera];

    if (useUrmia && this.urmiaData && this.realUrmia) {
      const sp = getUrmiaDefaultSpawn();
      const spawnY = getUrmiaTerrainHeight(sp.x, sp.z) + getUrmiaRoadSurfaceOffset(sp.x, sp.z, this.urmiaData);
      const pX = sp.x - 2.2;
      const pZ = sp.z;
      const pY = getUrmiaTerrainHeight(pX, pZ) + getUrmiaRoadSurfaceOffset(pX, pZ, this.urmiaData);
      this.world.car.x = sp.x;
      this.world.car.y = spawnY;
      this.world.car.z = sp.z;
      this.world.car.yaw = sp.yaw;
      this.world.car.vx = 0;
      this.world.car.vz = 0;
      this.world.car.vy = 0;
      this.world.car.speed = 0;
      this.world.mode = 'car';
      this.world.player.x = pX;
      this.world.player.y = pY;
      this.world.player.z = pZ;
      this.world.player.yaw = sp.yaw;
      this.world.car.doorTargetOpen = false;
      this.world.gateTargetOpen = true;
      this.world.gateOpen = 1;

      const idx = this.world.activeVehicleIndex;
      if (this.prevCarPoses[idx]) this.prevCarPoses[idx] = { x: sp.x, y: spawnY, z: sp.z, yaw: sp.yaw };
      this.prevPlayerPose = { x: pX, y: pY, z: pZ, yaw: sp.yaw };

      // Keep extra showcase vehicles cleanly out of central Urmia lanes
      this.world.vehicles.forEach((v, i) => {
        if (i !== idx && this.vehicleRigs[i]) {
          this.vehicleRigs[i].root.visible = false;
        } else if (this.vehicleRigs[i]) {
          this.vehicleRigs[i].root.visible = true;
        }
      });

      const urmiaRef = this.urmiaData;
      this.livingAI?.setRoutes(
        buildUrmiaTrafficRoutes(urmiaRef),
        buildUrmiaSidewalkRoutes(urmiaRef),
        true,
        (x, z) => getUrmiaTerrainHeight(x, z) + getUrmiaRoadSurfaceOffset(x, z, urmiaRef)
      );
      this.snapCameraBehindCar();
      this.lastHudKey = '';
      if (!silent) {
        this.showToast('نقشه واقعی ارومیه (OpenStreetMap) فعال شد — چهارراه مافی');
      }
    } else {
      this.world.vehicles.forEach((_, i) => {
        if (this.vehicleRigs[i]) this.vehicleRigs[i].root.visible = true;
      });
      this.livingAI?.resetDefaultRoutes();
      this.resetWorld();
      this.lastHudKey = '';
      if (!silent) {
        this.showToast('نقشه کلاسیک تایتان (۱۶ منطقه) فعال شد');
      }
    }
  }

  public setGarageCameraPreset(preset: GarageCameraPreset): void {
    this.garageCameraPreset = preset;
  }

  public togglePhysicsDebug(): void {
    const next = !this.physicsDebugVis.isEnabled();
    this.physicsDebugVis.setEnabled(next);
    this.lastHudKey = '';
    this.showToast(next ? 'حالت دیباگ فیزیک فعال شد [F9]' : 'حالت دیباگ فیزیک خاموش شد');
  }

  public doRecoverFlip(): void {
    if (this.world.mode !== 'car') return;
    recoverFlippedVehicle(this.world.car);
    this.audio.playClick();
    this.lastHudKey = '';
    this.showToast('خودرو به حالت عادی بازگردانده شد');
  }

  public doRepairActiveVehicle(): void {
    repairVehicle(this.world.car);
    this.vehicleRigs[this.world.activeVehicleIndex]?.setDamageState?.(this.world.car.damageParts, 100);
    this.audio.playCheckpointChime();
    this.lastHudKey = '';
    this.showToast('تعمیر کامل بدنه، چراغ‌ها و سیستم تعلیق انجام شد');
  }

  public setAudioSettings(muted: boolean, volume: number): void {
    this.muted = muted;
    this.volume = volume;
    this.audio.setVolume(volume);
    this.audio.setMuted(muted);
    const isRain = this.weather === 'rain' || this.weather === 'heavy_rain';
    this.audio.setRain(isRain && this.phase === 'playing');
  }

  public setWeather(w: WeatherMode): void {
    this.weather = w;
    this.world.weather = w;
    this.forceShadowRefresh = true;
    const isRain = w === 'rain' || w === 'heavy_rain';
    this.audio.setRain(isRain && this.phase === 'playing');
  }

  public setTransmission(mode: TransmissionMode): void {
    this.transmission = mode;
    this.world.transmission = mode;
  }

  public setDriverAssists(absEnabled: boolean, tcEnabled: boolean): void {
    this.world.absEnabled = absEnabled;
    this.world.tcEnabled = tcEnabled;
  }

  public setShowFps(show: boolean): void {
    this.showFps = show;
    this.lastHudKey = '';
  }

  public applyQuality(q: GraphicsQuality): void {
    const base =
      q === 'custom' ? this.graphicsSettings : { ...GRAPHICS_PRESET_CONFIGS[q], preset: q };
    this.applyGraphicsSettings(base);
  }

  public applyGraphicsSettings(gs: GraphicsSettings): void {
    this.quality = gs.preset;
    this.graphicsSettings = { ...gs };
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.usePostProcessing = false;
    } else {
      const prCap =
        gs.preset === 'ultra' ? 1.5 : gs.preset === 'high' ? 1.25 : gs.preset === 'medium' ? 1.0 : 0.85;
      const targetPr = Math.max(0.75, Math.min(dpr, prCap));
      this.renderer.setPixelRatio(targetPr);

      const wantShadows = gs.shadowQuality !== 'off';
      this.renderer.shadowMap.enabled = wantShadows;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = wantShadows;
      if (wantShadows) {
        const size = gs.shadowQuality === 'low' ? 512 : gs.shadowQuality === 'medium' ? 1024 : 2048;
        if (this.sunLight.shadow.mapSize.x !== size || this.sunLight.shadow.mapSize.y !== size) {
          this.sunLight.shadow.mapSize.set(size, size);
          this.sunLight.shadow.map?.dispose();
          this.sunLight.shadow.map = null;
        }
        this.forceShadowRefresh = true;
      }
      this.usePostProcessing = Boolean(gs.postProcessing && this.composer);
    }

    // Dynamic view distance & fog scaling (supports full 25km real Zagros mountain horizon in Urmia)
    const farDist = this.worldMapMode === 'urmia'
      ? Math.max(gs.viewDistance + 600, 16500)
      : Math.max(420, Math.min(7200, Math.max(gs.viewDistance + 360, 1400)));
    if (Math.abs(this.camera.far - farDist) > 10) {
      this.camera.far = farDist;
      this.camera.updateProjectionMatrix();
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = this.worldMapMode === 'urmia' ? Math.max(320, gs.viewDistance * 0.48) : Math.max(55, gs.viewDistance * 0.16);
      this.scene.fog.far = this.worldMapMode === 'urmia' ? Math.max(2400, gs.viewDistance * 3.8) : Math.max(260, gs.viewDistance * 0.96);
    }

    // Keep time-of-day lighting, soft shadow frustum, and fog synchronized after quality changes
    this.envEffects?.forceSync();

    this.openWorld?.setVegetationDensity(gs.vegetationDensity);
    this.realUrmia?.setVegetationDensity(gs.vegetationDensity);
    this.livingAI?.setDensity(gs.trafficDensity, gs.npcDensity);
    this.lastPerf.softwareGl = this.isSoftwareGl;
  }

  public swapActiveVehicle(id: VehicleId, cust: VehicleCustomization): void {
    const idx = this.world.activeVehicleIndex;
    this.world.vehicles[idx].vehicleId = id;
    this.world.selectedVehicle = id;

    const applyRigForIndex = () => {
      if (this.disposed || this.world.vehicles[idx]?.vehicleId !== id) return;
      const latestCfg = this.cb.getVehicleConfig(id)?.customization ?? cust;
      if (this.vehicleRigs[idx]) {
        this.scene.remove(this.vehicleRigs[idx].root);
        this.vehicleRigs[idx].dispose();
      }
      const rig = createVehicleRig(id, this.loadedAssets, this.anisotropy, this.isSoftwareGl, latestCfg);
      const v = this.world.vehicles[idx];
      rig.root.position.set(v.x, v.y, v.z);
      rig.root.rotation.y = v.yaw;
      rig.setHeadlights(v.headlightsOn);
      rig.setDoorOpen(v.doorOpen);
      this.vehicleRigs[idx] = rig;
      this.scene.add(rig.root);
    };

    applyRigForIndex();
    this.audio.setVehicleAudio(id, VEHICLE_SPECS[id].engineProfile);

    if (this.loadedAssets) {
      void ensureVehicleAssetLoaded(this.loadedAssets, id).then(() => {
        applyRigForIndex();
      });
    }
  }

  public applyActiveCustomization(cust: VehicleCustomization): void {
    const rig = this.vehicleRigs[this.world.activeVehicleIndex];
    rig?.applyCustomization(cust);
  }

  public clearInputs(): void {
    this.inputMgr.clearAll();
  }

  private rebuildVehiclesMatching(ids: VehicleId[]): void {
    const idSet = new Set(ids);
    for (let i = 0; i < this.world.vehicles.length; i++) {
      const v = this.world.vehicles[i];
      if (!idSet.has(v.vehicleId)) continue;
      if (this.vehicleRigs[i]) {
        this.scene.remove(this.vehicleRigs[i].root);
        this.vehicleRigs[i].dispose();
      }
      const cfg = this.cb.getVehicleConfig(v.vehicleId);
      const rig = createVehicleRig(v.vehicleId, this.loadedAssets, this.anisotropy, this.isSoftwareGl, cfg.customization);
      rig.root.position.set(v.x, v.y, v.z);
      rig.root.rotation.y = v.yaw;
      rig.setHeadlights(v.headlightsOn);
      rig.setDoorOpen(v.doorOpen);
      this.vehicleRigs[i] = rig;
      this.scene.add(rig.root);
    }
  }

  private rebuildAllVehicleRigs(): void {
    for (const r of this.vehicleRigs) {
      this.scene.remove(r.root);
      r.dispose();
    }
    this.vehicleRigs = this.world.vehicles.map((v) => {
      const cfg = this.cb.getVehicleConfig(v.vehicleId);
      const rig = createVehicleRig(v.vehicleId, this.loadedAssets, this.anisotropy, this.isSoftwareGl, cfg.customization);
      rig.root.position.set(v.x, v.y, v.z);
      rig.root.rotation.y = v.yaw;
      rig.setHeadlights(v.headlightsOn);
      rig.setDoorOpen(v.doorOpen);
      this.scene.add(rig.root);
      return rig;
    });
    this.audio.setVehicleAudio(this.world.selectedVehicle, VEHICLE_SPECS[this.world.selectedVehicle].engineProfile);
  }

  private showToast(msg: string): void {
    this.toastText = msg;
    this.toastTimer = 3.0;
  }

  private grantAchievement(id: AchievementId): void {
    if (this.unlockedAch.has(id)) return;
    this.unlockedAch.add(id);
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (def) {
      this.cb.onAchievementUnlocked(id, def.reward);
      this.showToast(`دستاورد جدید: ${def.title} (+${def.reward} Cr)`);
    }
  }

  private doToggleCarEntry(): void {
    const prevIdx = this.world.activeVehicleIndex;
    const result = toggleCarEntry(this.world, this.getActiveColliderGrid());
    const carName = VEHICLE_SPECS[this.world.selectedVehicle].name;
    if (result === 'entered') {
      this.audio.playDoorSound(false);
      this.audio.setVehicleAudio(this.world.selectedVehicle, VEHICLE_SPECS[this.world.selectedVehicle].engineProfile);
      this.audio.startEngine();
      this.chaseYaw = this.world.car.yaw;
      this.cabinLookYaw = 0;
      this.cabinLookPitch = -0.05;
      if (this.world.activeVehicleIndex !== prevIdx) {
        this.cb.onVehicleSwitched(this.world.selectedVehicle);
      }
      this.showToast(`سوار ${carName} شدید — با C دوربین را تغییر دهید`);
    } else if (result === 'exited') {
      this.audio.playDoorSound(true);
      this.audio.stopEngine();
      this.audio.setHorn(false);
      this.inputMgr.resetVirtualDriving();
      this.showToast('از خودرو پیاده شدید');
    } else if (result === 'too_far') {
      this.showToast('به یک خودرو نزدیک‌تر شوید');
    } else if (result === 'too_fast') {
      this.showToast('ابتدا سرعت خودرو را کم کنید');
    }
  }

  public cycleCameraMode(): void {
    const idx = CAMERA_MODES.indexOf(this.world.carCameraMode);
    const next = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    this.world.carCameraMode = next;
    this.audio.playClick();
    this.showToast(CAMERA_LABELS[next]);
  }

  private doToggleDoor(): void {
    this.world.car.doorTargetOpen = !this.world.car.doorTargetOpen;
    this.audio.playDoorSound(this.world.car.doorTargetOpen);
  }

  private doToggleGate(): void {
    this.world.gateTargetOpen = !this.world.gateTargetOpen;
    this.audio.playClick();
    this.showToast(this.world.gateTargetOpen ? 'درب حیاط باز شد — مسیر شهر و بزرگراه باز است' : 'درب حیاط بسته شد');
  }

  private doToggleHeadlights(): void {
    this.world.car.headlightsOn = !this.world.car.headlightsOn;
    this.vehicleRigs[this.world.activeVehicleIndex]?.setHeadlights(this.world.car.headlightsOn);
    this.audio.playClick();
  }

  private doToggleSiren(): void {
    const id = this.world.selectedVehicle;
    if (
      id !== 'police_interceptor' &&
      id !== 'patrol_cruiser' &&
      id !== 'ambulance_rescue' &&
      id !== 'kenney_firetruck'
    ) {
      return;
    }
    this.world.car.sirenOn = !this.world.car.sirenOn;
    this.audio.playClick();
    this.showToast(this.world.car.sirenOn ? 'آژیر اضطراری روشن شد' : 'آژیر خاموش شد');
  }

  private snapCameraBehindCar(): void {
    const car = this.world.car;
    this.chaseYaw = car.yaw;
    const rig = this.vehicleRigs[this.world.activeVehicleIndex];
    if (rig) {
      rig.root.position.set(car.x, car.y, car.z);
      rig.root.rotation.y = car.yaw;
    }
    if (this.worldMapMode === 'urmia' && this.realUrmia) {
      this.realUrmia.update(this.elapsed, car.x, car.z, this.quality);
    } else {
      this.openWorld.update(this.elapsed, car.x, car.z, this.quality);
    }
    const sin = Math.sin(car.yaw);
    const cos = Math.cos(car.yaw);
    if (this.world.carCameraMode === 'cockpit') {
      const spec = VEHICLE_SPECS[this.world.selectedVehicle];
      this.camera.position.set(
        car.x + spec.driverSeatOffset.x * cos + spec.driverSeatOffset.z * sin,
        car.y + spec.driverSeatOffset.y,
        car.z - spec.driverSeatOffset.x * sin + spec.driverSeatOffset.z * cos
      );
      this.camera.lookAt(car.x + sin * 6, car.y + spec.driverSeatOffset.y, car.z + cos * 6);
    } else if (this.world.carCameraMode === 'hood') {
      this.camera.position.set(car.x + 0.62 * sin, car.y + 1.18, car.z + 0.62 * cos);
      this.camera.lookAt(car.x + sin * 14, car.y + 0.96, car.z + cos * 14);
    } else {
      const dist = this.world.carCameraMode === 'close' ? 4.2 : 5.7;
      const height = this.world.carCameraMode === 'close' ? 1.65 : 2.32;
      this.camera.position.set(car.x - sin * dist, car.y + height, car.z - cos * dist);
      this.camera.lookAt(car.x + sin * 1.8, car.y + 0.78, car.z + cos * 1.8);
    }
    this.envEffects.getSunOffset(this._sunOffsetVec);
    this.sunLight.target.position.set(car.x, car.y, car.z);
    this.sunLight.position.set(
      car.x + this._sunOffsetVec.x,
      car.y + this._sunOffsetVec.y,
      car.z + this._sunOffsetVec.z
    );
  }

  private teleportTo(x: number, z: number, yaw = 0): void {
    const y = this.getActiveWorldGroundY(x, z);
    if (Math.abs(x) > 8 || z < -8) {
      this.world.gateTargetOpen = true;
      this.world.gateOpen = 1;
    }
    this.world.car.x = x;
    this.world.car.y = y;
    this.world.car.z = z;
    this.world.car.yaw = yaw;
    this.world.car.vx = 0;
    this.world.car.vz = 0;
    this.world.car.vy = 0;
    this.world.car.speed = 0;
    this.world.player.x = x;
    this.world.player.y = y;
    this.world.player.z = z;
    if (this.world.mode !== 'car') {
      this.world.mode = 'car';
      this.world.car.doorTargetOpen = false;
      this.audio.setVehicleAudio(this.world.selectedVehicle, VEHICLE_SPECS[this.world.selectedVehicle].engineProfile);
      this.audio.startEngine();
    }
    const idx = this.world.activeVehicleIndex;
    if (this.prevCarPoses[idx]) {
      this.prevCarPoses[idx] = { x, y, z, yaw };
    }
    this.prevPlayerPose = { x, y, z, yaw: this.world.player.yaw };
    if (this.minimapTelemetryRef.current) {
      this.minimapTelemetryRef.current = {
        ...this.minimapTelemetryRef.current,
        carX: x,
        carZ: z,
        carYaw: yaw,
        playerX: x,
        playerZ: z,
        inCar: true,
      };
    }
    this.snapCameraBehindCar();
    this.showToast(`انتقال سریع به ${this.getActiveRegionLabel(x, z).name}`);
  }

  private doStartMission(type: MissionType): void {
    this.mission = createMissionState(type);
    this.audio.playClick();
    if (type === 'free_roam') {
      this.openWorld.setCheckpoint(null);
      this.showToast('حالت گشت‌وگذار آزاد در کل نقشه');
      return;
    }

    const def = MISSION_CATALOG.find((m) => m.type === type);
    this.world.gateTargetOpen = true;
    this.world.gateOpen = 1;
    if (def) {
      this.world.car.x = def.startX;
      this.world.car.z = def.startZ;
      this.world.car.y = getTerrainHeight(def.startX, def.startZ);
      this.world.car.yaw = def.startYaw;
      this.world.car.vx = 0;
      this.world.car.vz = 0;
      this.world.car.vy = 0;
      this.world.car.speed = 0;
      const idx = this.world.activeVehicleIndex;
      this.prevCarPoses[idx] = {
        x: this.world.car.x,
        y: this.world.car.y,
        z: this.world.car.z,
        yaw: this.world.car.yaw,
      };
    }
    if (this.world.mode !== 'car') {
      this.world.mode = 'car';
      this.world.car.doorTargetOpen = false;
      this.audio.setVehicleAudio(this.world.selectedVehicle, VEHICLE_SPECS[this.world.selectedVehicle].engineProfile);
      this.audio.startEngine();
    }
    this.snapCameraBehindCar();
    const wp = getActiveWaypoint(this.mission);
    this.openWorld.setCheckpoint(wp, false);
    this.showToast(`${def?.title ?? 'مأموریت'} آغاز شد!`);
  }

  public resetWorld(): void {
    const fresh = createInitialWorldState(this.world.selectedVehicle);
    this.world.mode = fresh.mode;
    this.world.carCameraMode = fresh.carCameraMode;
    this.world.gateOpen = fresh.gateOpen;
    this.world.gateTargetOpen = fresh.gateTargetOpen;
    this.world.activeVehicleIndex = 0;
    this.world.vehicles = fresh.vehicles;
    this.world.car = fresh.vehicles[0];
    Object.assign(this.world.player, fresh.player);
    this.prevCarPoses = this.world.vehicles.map((v) => ({ x: v.x, y: v.y, z: v.z, yaw: v.yaw }));
    this.prevPlayerPose = {
      x: this.world.player.x,
      y: this.world.player.y,
      z: this.world.player.z,
      yaw: this.world.player.yaw,
    };

    this.mission = createMissionState('free_roam');
    this.openWorld.setCheckpoint(null);
    this.gpsWaypoint = null;
    this.chaseYaw = this.world.car.yaw;
    this.cabinLookYaw = 0;
    this.cabinLookPitch = -0.05;

    this.vehicleRigs.forEach((rig, idx) => {
      const v = this.world.vehicles[idx];
      if (!v) return;
      rig.root.position.set(v.x, v.y, v.z);
      rig.root.rotation.y = v.yaw;
      rig.setHeadlights(false);
      rig.setDoorOpen(0);
    });

    this.snapCameraBehindCar();
    this.audio.stopEngine();
    this.audio.setHorn(false);
    if (this.worldMapMode === 'urmia' && this.realUrmia && this.urmiaData) {
      this.applyWorldMapMode('urmia', true);
      this.showToast('خودرو به چهارراه مافی (بلوار رسالت واقعی) بازگشت');
    } else {
      this.showToast('همه خودروها به موقعیت اولیه حیاط و شهر بازگشتند');
    }
  }

  private handlePointerLook(dx: number, dy: number, isTouch: boolean): void {
    const sensitivity = isTouch ? 0.0055 : 0.0042;
    if (this.garageOpen || this.world.carCameraMode === 'orbit') {
      this.orbitYaw -= dx * sensitivity;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * sensitivity, 0.06, 1.15);
    } else if (this.world.carCameraMode === 'free' && this.world.mode === 'car') {
      this.freeYaw -= dx * sensitivity;
      this.freePitch = THREE.MathUtils.clamp(this.freePitch + dy * sensitivity, 0.04, 1.2);
    } else if (this.world.mode === 'foot') {
      this.world.player.yaw -= dx * sensitivity;
      this.world.player.pitch = THREE.MathUtils.clamp(this.world.player.pitch - dy * sensitivity, -1.15, 1.05);
    } else if (this.world.carCameraMode === 'cockpit') {
      this.cabinLookYaw = THREE.MathUtils.clamp(this.cabinLookYaw - dx * sensitivity, -2.1, 2.1);
      this.cabinLookPitch = THREE.MathUtils.clamp(this.cabinLookPitch - dy * sensitivity, -0.7, 0.7);
    }
  }

  private handleWheelZoom(deltaY: number): void {
    if (this.garageOpen || this.world.carCameraMode === 'orbit') {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + deltaY * 0.004, 3.0, 10.5);
    } else if (this.world.carCameraMode === 'free') {
      this.freeDist = THREE.MathUtils.clamp(this.freeDist + deltaY * 0.008, 4.0, 26.0);
    }
  }

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.bloomPass?.setSize(w, h);
    this.planarReflection.resize(w, h);
    this.motionBlur.resize(w, h);
    if (this.usePostProcessing && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 75);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.prevTime) / 1000;
    this.prevTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) this.toastText = null;
    }
    if (this.refuelCooldown > 0) {
      this.refuelCooldown = Math.max(0, this.refuelCooldown - dt);
    }

    const activeUpgrades = this.cb.getVehicleConfig(this.world.selectedVehicle).upgrades ?? DEFAULT_UPGRADES;

    if (this.phase === 'playing' && !this.garageOpen && !this.mapOpen) {
      const mergedInput = this.inputMgr.sampleMergedInput();

      // Fixed 1/60s simulation accumulator scaled by physicsQuality
      const maxSubsteps =
        this.graphicsSettings.physicsQuality === 'balanced'
          ? 3
          : this.graphicsSettings.physicsQuality === 'ultra'
            ? 5
            : 4;
      this.accumulator = Math.min(FIXED_DT * maxSubsteps, this.accumulator + dt);
      while (this.accumulator >= FIXED_DT) {
        this.accumulator -= FIXED_DT;

        for (let i = 0; i < this.world.vehicles.length; i++) {
          const v = this.world.vehicles[i];
          if (!this.prevCarPoses[i]) this.prevCarPoses[i] = { x: v.x, y: v.y, z: v.z, yaw: v.yaw };
          else {
            this.prevCarPoses[i].x = v.x;
            this.prevCarPoses[i].y = v.y;
            this.prevCarPoses[i].z = v.z;
            this.prevCarPoses[i].yaw = v.yaw;
          }
        }
        this.prevPlayerPose.x = this.world.player.x;
        this.prevPlayerPose.y = this.world.player.y;
        this.prevPlayerPose.z = this.world.player.z;
        this.prevPlayerPose.yaw = this.world.player.yaw;

        const activeGrid = this.getActiveColliderGrid();
        this.livingAI?.step(
          FIXED_DT,
          this.world.car.x,
          this.world.car.z,
          this.world.car.speed,
          activeGrid
        );

        const trafficList = this.livingAI ? this.livingAI.getActiveTraffic() : [];
        const pedList = this.livingAI ? this.livingAI.getActivePedestrians() : [];
        const dynFocusX = this.world.mode === 'car' ? this.world.car.x : this.world.player.x;
        const dynFocusZ = this.world.mode === 'car' ? this.world.car.z : this.world.player.z;
        const dynamicProps = this.rapierWorld.getActiveColliders(dynFocusX, dynFocusZ);

        if (this.world.mode === 'foot') {
          if (this.inputMgr.lookTurn.left) this.world.player.yaw += 2.1 * FIXED_DT;
          if (this.inputMgr.lookTurn.right) this.world.player.yaw -= 2.1 * FIXED_DT;

          stepPlayerMovement(
            this.world,
            mergedInput,
            FIXED_DT,
            activeGrid,
            trafficList,
            pedList,
            dynamicProps
          );

          if (this.world.player.walkDistance - this.lastStepDist >= 1.15) {
            this.lastStepDist = this.world.player.walkDistance;
            this.audio.playFootstep();
          }
        }

        stepCarPhysics(
          this.world,
          mergedInput,
          FIXED_DT,
          activeGrid,
          trafficList,
          activeUpgrades,
          pedList,
          dynamicProps
        );

        if (this.world.lastCrashIntensity > 0.08) {
          this.cameraTrauma = Math.min(1, this.cameraTrauma + this.world.lastCrashIntensity * 0.75);
          this.audio.playCrashImpact(this.world.lastCrashIntensity);
        }

        // Check Airtime Stunt Achievement & Suspension Landing Thud
        if (this.world.lastAirtimeSec > 0.35) {
          this.audio.playLandingThud(this.world.lastAirtimeSec);
          if (this.world.lastAirtimeSec > 0.85) {
            this.grantAchievement('airtime_stunt');
          }
          this.world.lastAirtimeSec = 0;
        }
      }

      // Step Rapier3D dynamic props once per rendered frame (never inside substep loop)
      this.rapierWorld.step(this.world.car.x, this.world.car.y, this.world.car.z, this.world.car.yaw);

      // Developer Physics Debug Overlay update (no-op when disabled)
      if (this.physicsDebugVis.isEnabled()) {
        const dbgProps = this.rapierWorld.getActiveColliders(this.world.car.x, this.world.car.z);
        this.physicsDebugVis.update(this.world.car, this.getActiveColliderGrid(), dbgProps);
      }

      // Audio updates at render rate (engine harmonics, surface roadbed, turbo BOV & siren)
      this.audio.updateDrivingAudio({
        rpmNorm: this.world.car.rpmNorm,
        speedMs: this.world.car.speed,
        driftSlip: this.world.car.driftSlip,
        active: this.world.mode === 'car',
        throttle: this.world.car.throttle,
        surface: this.world.car.surface,
        gear: this.world.car.gear,
        sirenOn: this.world.car.sirenOn,
        turboBoost: this.world.car.turboBoost,
      });

      // Track distance & achievements
      if (this.world.distanceAccumM >= 50) {
        this.distanceTickAccum += this.world.distanceAccumM / 1000;
        this.world.distanceAccumM = 0;
        if (this.distanceTickAccum >= 0.25) {
          this.cb.onDistanceTick(this.distanceTickAccum);
          this.distanceTickAccum = 0;
        }
      }

      const activeFocusX = this.world.mode === 'car' ? this.world.car.x : this.world.player.x;
      const activeFocusZ = this.world.mode === 'car' ? this.world.car.z : this.world.player.z;

      const activeReg = this.getActiveRegionLabel(activeFocusX, activeFocusZ);
      this.audio.updateEnvironmentAmbience(dt, activeReg.id, true, this.timeOfDay);

      // Region discovery & first-drive milestone
      if (this.world.car.z < -12) {
        this.grantAchievement('first_drive');
      }
      if (Math.abs(this.world.car.speed) * 3.6 >= 200) {
        this.grantAchievement('speed_demon_200');
      }
      const reg = activeReg;
      if (!this.discoveredCache.has(reg.id)) {
        this.discoveredCache.add(reg.id);
        this.cb.onRegionDiscovered(reg.id);
        this.showToast(`منطقه جدید کشف شد: ${reg.name} (+۲۵۰ سکه)`);
        if (this.discoveredCache.size >= 5) this.grantAchievement('explorer_5_regions');
        if (this.discoveredCache.size >= 10) this.grantAchievement('explorer_all_regions');
      }

      // Gas Station / Garage Auto-Service when slowed/stopped inside station radius
      if (this.world.mode === 'car' && Math.abs(this.world.car.speed) < 3.5 && this.refuelCooldown === 0) {
        for (const st of WORLD_STATIONS) {
          if (Math.hypot(this.world.car.x - st.x, this.world.car.z - st.z) <= st.radius) {
            if (st.kind === 'gas' && this.world.car.fuel < 98) {
              this.world.car.fuel = 100;
              this.refuelCooldown = 4.0;
              this.audio.playCheckpointChime();
              this.showToast(`سوخت‌گیری کامل در ${st.name}`);
            } else if (st.kind === 'garage' && this.world.car.health < 99) {
              repairVehicle(this.world.car);
              this.vehicleRigs[this.world.activeVehicleIndex]?.setDamageState?.(this.world.car.damageParts, 100);
              this.refuelCooldown = 4.0;
              this.audio.playCheckpointChime();
              this.showToast(`تعمیر کامل بدنه و چراغ‌ها در ${st.name}`);
            }
            break;
          }
        }
      }

      // GPS waypoint arrival clear
      if (this.gpsWaypoint && Math.hypot(activeFocusX - this.gpsWaypoint.x, activeFocusZ - this.gpsWaypoint.z) < 12) {
        this.gpsWaypoint = null;
        this.audio.playCheckpointChime();
        this.showToast('به مقصد GPS رسیدید!');
      }

      // Mission progression
      if (this.mission.active && this.world.mode === 'car') {
        const res = stepMissionState(this.mission, this.world.car.x, this.world.car.z, dt);
        if (res === 'checkpoint') {
          this.audio.playCheckpointChime();
          const nextWp = getActiveWaypoint(this.mission);
          this.openWorld.setCheckpoint(nextWp, this.mission.currentIndex === this.mission.waypoints.length - 1);
          this.showToast(`ایستگاه ${this.mission.currentIndex + 1}/${this.mission.waypoints.length}: ${nextWp?.label ?? ''}`);
        } else if (res === 'completed') {
          this.audio.playCheckpointChime();
          this.openWorld.setCheckpoint(null);
          const reward = this.mission.rewardCredits;
          this.cb.onMissionReward(reward, this.mission.type, this.mission.lastResultSec ?? 0);
          this.showToast(`تبریک! تکمیل در ${(this.mission.lastResultSec ?? 0).toFixed(1)} ثانیه (+${reward} سکه)`);
        }
      }
    } else {
      this.audio.updateDrivingAudio({ rpmNorm: 0, speedMs: 0, driftSlip: 0, active: false });
      this.audio.updateEnvironmentAmbience(dt, 'old_residential', false, this.timeOfDay);
    }

    // Sub-frame render pose interpolation eliminates 60Hz-vs-display micro-judder
    const interpAlpha =
      this.phase === 'playing' && !this.garageOpen && !this.mapOpen
        ? THREE.MathUtils.clamp(this.accumulator / FIXED_DT, 0, 1)
        : 1;

    const lerpAngle = (a: number, b: number, t: number) => {
      let diff = b - a;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return a + diff * t;
    };

    const refFocusX = this.world.mode === 'car' ? this.world.car.x : this.world.player.x;
    const refFocusZ = this.world.mode === 'car' ? this.world.car.z : this.world.player.z;

    // Sync vehicle rigs with distance culling (parked > 320m hidden)
    let activeCarRenderX = this.world.car.x;
    let activeCarRenderY = this.world.car.y;
    let activeCarRenderZ = this.world.car.z;
    let activeCarRenderYaw = this.world.car.yaw;

    for (let i = 0; i < this.world.vehicles.length && i < this.vehicleRigs.length; i++) {
      const v = this.world.vehicles[i];
      const rig = this.vehicleRigs[i];
      const isActive = i === this.world.activeVehicleIndex;
      const distSq = (v.x - refFocusX) * (v.x - refFocusX) + (v.z - refFocusZ) * (v.z - refFocusZ);
      const rigVisible = isActive || distSq < 190 * 190;
      rig.root.visible = rigVisible;
      if (!rigVisible) continue;

      const prev = this.prevCarPoses[i];
      const rx = prev && Math.abs(v.x - prev.x) < 10 ? THREE.MathUtils.lerp(prev.x, v.x, interpAlpha) : v.x;
      const ry = prev && Math.abs(v.y - prev.y) < 10 ? THREE.MathUtils.lerp(prev.y, v.y, interpAlpha) : v.y;
      const rz = prev && Math.abs(v.z - prev.z) < 10 ? THREE.MathUtils.lerp(prev.z, v.z, interpAlpha) : v.z;
      const ryaw = prev ? lerpAngle(prev.yaw, v.yaw, interpAlpha) : v.yaw;

      if (isActive) {
        activeCarRenderX = rx;
        activeCarRenderY = ry;
        activeCarRenderZ = rz;
        activeCarRenderYaw = ryaw;
      }

      const specRig = VEHICLE_SPECS[v.vehicleId];
      const rollRise =
        Math.abs(v.rolloverAngle) > 0.002
          ? Math.abs(Math.sin(v.rolloverAngle)) * specRig.halfWidth * 0.65 +
            (1 - Math.cos(v.rolloverAngle)) * 0.25
          : 0;
      rig.root.rotation.order = 'YXZ';
      rig.root.position.set(rx, ry + rollRise, rz);
      rig.root.rotation.y = ryaw;
      rig.root.rotation.z = v.rolloverAngle;
      rig.setDoorOpen(v.doorOpen);
      rig.setSteerAngle(v.steerAngle);
      rig.setWheelSpin(v.wheelSpin);
      rig.setBraking(v.braking);
      rig.setReversing(v.reversing);
      rig.setBodySpring(v.pitch + v.pitchSpring, v.roll + v.rollSpring, v.suspHeave);
      rig.setWheelCompression?.(v.wheelCompress);
      rig.setDamageState?.(v.damageParts, v.health);
      rig.setSpeedRatio?.(Math.min(1, Math.abs(v.speed) / specRig.topSpeedMs));
      rig.setSiren?.(v.sirenOn, this.elapsed);
    }

    // Update single shared pair of headlights on active car
    if (this.world.car.headlightsOn && !this.isSoftwareGl) {
      const sinY = Math.sin(activeCarRenderYaw);
      const cosY = Math.cos(activeCarRenderYaw);
      this.headSpotL.intensity = 4.5;
      this.headSpotR.intensity = 4.5;
      this.headSpotL.position.set(
        activeCarRenderX + 0.65 * cosY + 2.02 * sinY,
        activeCarRenderY + 0.66,
        activeCarRenderZ - 0.65 * sinY + 2.02 * cosY
      );
      this.headSpotL.target.position.set(
        activeCarRenderX + 0.55 * cosY + 18.0 * sinY,
        activeCarRenderY + 0.12,
        activeCarRenderZ - 0.55 * sinY + 18.0 * cosY
      );
      this.headSpotR.position.set(
        activeCarRenderX - 0.65 * cosY + 2.02 * sinY,
        activeCarRenderY + 0.66,
        activeCarRenderZ + 0.65 * sinY + 2.02 * cosY
      );
      this.headSpotR.target.position.set(
        activeCarRenderX - 0.55 * cosY + 18.0 * sinY,
        activeCarRenderY + 0.12,
        activeCarRenderZ + 0.55 * sinY + 18.0 * cosY
      );
    } else {
      this.headSpotL.intensity = 0;
      this.headSpotR.intensity = 0;
    }

    // Sync 3rd-person Character Avatar when on foot (interpolated)
    const pRenderX = Math.abs(this.world.player.x - this.prevPlayerPose.x) < 10
      ? THREE.MathUtils.lerp(this.prevPlayerPose.x, this.world.player.x, interpAlpha)
      : this.world.player.x;
    const pRenderY = Math.abs(this.world.player.y - this.prevPlayerPose.y) < 10
      ? THREE.MathUtils.lerp(this.prevPlayerPose.y, this.world.player.y, interpAlpha)
      : this.world.player.y;
    const pRenderZ = Math.abs(this.world.player.z - this.prevPlayerPose.z) < 10
      ? THREE.MathUtils.lerp(this.prevPlayerPose.z, this.world.player.z, interpAlpha)
      : this.world.player.z;
    const pRenderYaw = lerpAngle(this.prevPlayerPose.yaw, this.world.player.yaw, interpAlpha);

    const movingFoot = this.world.mode === 'foot' && this.phase === 'playing' && !this.garageOpen && (
      this.inputMgr.kb.forward || this.inputMgr.kb.backward || this.inputMgr.kb.left || this.inputMgr.kb.right ||
      this.inputMgr.virtual.forward || this.inputMgr.virtual.backward || this.inputMgr.virtual.left || this.inputMgr.virtual.right ||
      Math.hypot(this.inputMgr.analog.x, this.inputMgr.analog.z) > 0.1
    );
    this.characterAvatar.update(
      pRenderX,
      pRenderY,
      pRenderZ,
      pRenderYaw,
      this.world.player.walkDistance,
      movingFoot,
      this.world.player.isSprinting,
      this.world.player.grounded,
      this.world.mode === 'foot' && this.phase !== 'title'
    );

    const activeFocusX = this.world.mode === 'car' ? activeCarRenderX : pRenderX;
    const activeFocusY = this.world.mode === 'car' ? activeCarRenderY : pRenderY;
    const activeFocusZ = this.world.mode === 'car' ? activeCarRenderZ : pRenderZ;

    if (this.worldMapMode === 'urmia' && this.realUrmia) {
      this.realUrmia.update(
        this.elapsed,
        activeFocusX,
        activeFocusZ,
        this.quality,
        this.world.mode === 'car' ? this.world.car.vx : 0,
        this.world.mode === 'car' ? this.world.car.vz : 0,
        this.graphicsSettings.viewDistance
      );
    } else {
      this.courtyard.setGateOpen(this.world.gateOpen);
      this.courtyard.updateFoliage(this.elapsed, activeFocusX, activeFocusZ);
      this.openWorld.update(
        this.elapsed,
        activeFocusX,
        activeFocusZ,
        this.quality,
        this.world.mode === 'car' ? this.world.car.vx : 0,
        this.world.mode === 'car' ? this.world.car.vz : 0,
        this.graphicsSettings.viewDistance
      );
    }

    // Follow shadow frustum around active focus and throttle costly shadow map rebuilds
    this.envEffects.getSunOffset(this._sunOffsetVec);
    this.sunLight.target.position.set(activeFocusX, activeFocusY, activeFocusZ);
    this.sunLight.position.set(
      activeFocusX + this._sunOffsetVec.x,
      activeFocusY + this._sunOffsetVec.y,
      activeFocusZ + this._sunOffsetVec.z
    );
    if (this.renderer.shadowMap.enabled && this.sunLight.castShadow) {
      const movedSq = Number.isNaN(this.lastShadowPos.x)
        ? Infinity
        : (activeFocusX - this.lastShadowPos.x) ** 2 +
          (activeFocusY - this.lastShadowPos.y) ** 2 +
          (activeFocusZ - this.lastShadowPos.z) ** 2;
      const age = this.elapsed - this.lastShadowUpdateElapsed;
      const todChanged = this.timeOfDay !== this.lastShadowTimeOfDay;
      if (this.forceShadowRefresh || todChanged || movedSq > 2.25 || (movedSq > 0.04 && age > 0.1)) {
        this.renderer.shadowMap.needsUpdate = true;
        this.lastShadowPos.set(activeFocusX, activeFocusY, activeFocusZ);
        this.lastShadowUpdateElapsed = this.elapsed;
        this.lastShadowTimeOfDay = this.timeOfDay;
        this.forceShadowRefresh = false;
      }
    }

    // Decay trauma
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.2);

    // Update Camera Rig (Title / Garage / Foot 3rd-Person / 7 Vehicle Cameras)
    this.updateCamera(
      dt,
      activeFocusX,
      activeFocusY,
      activeFocusZ,
      activeCarRenderYaw,
      pRenderYaw,
      activeCarRenderX,
      activeCarRenderY,
      activeCarRenderZ
    );

    // Dynamic Sky/Time/Weather & Pooled Tire Smoke/Wet Spray
    this.envEffects.update(
      dt,
      this.camera.position.x,
      this.camera.position.z,
      this.timeOfDay,
      this.weather,
      this.quality,
      this.world.car.speed,
      this.world.car.driftSlip,
      activeCarRenderX,
      activeCarRenderY,
      activeCarRenderZ,
      this.world.car.waterDepth,
      this.worldMapMode === 'urmia',
      this.camera.position.y
    );

    // Sync time-of-day window glow, shopfront lights, streetlamps & wet asphalt ONLY when changed
    const puddleParams = computePuddleWeatherParams(this.weather);
    const skyCol = this.scene.background instanceof THREE.Color ? this.scene.background : undefined;
    const wetKey = `${this.worldMapMode}|${puddleParams.roadRoughness.toFixed(3)}|${puddleParams.roadMetalness.toFixed(3)}|${puddleParams.envMapIntensity.toFixed(3)}|${puddleParams.puddleCoverage.toFixed(3)}|${skyCol ? skyCol.getHex() : 0}`;
    if (this.realUrmia && this.worldMapMode === 'urmia') {
      const refWin = this.openWorld.windowMaterials[0]?.emissiveIntensity ?? 0;
      if (Math.abs(refWin - this.lastWinEmissive) > 0.005) {
        this.lastWinEmissive = refWin;
        for (const wm of this.realUrmia.windowMaterials) {
          wm.emissiveIntensity = refWin;
        }
      }
      const refLamp = this.openWorld.lampBulbMaterial.emissiveIntensity;
      if (Math.abs(refLamp - this.lastLampEmissive) > 0.005) {
        this.lastLampEmissive = refLamp;
        this.realUrmia.lampBulbMaterial.emissiveIntensity = refLamp;
      }
      if (wetKey !== this.lastWetnessKey) {
        this.lastWetnessKey = wetKey;
        this.realUrmia.syncAsphaltWetness(
          puddleParams.roadRoughness,
          puddleParams.roadMetalness,
          puddleParams.envMapIntensity,
          puddleParams.puddleCoverage,
          skyCol
        );
      }
      const volState = this.envEffects.getVolumetricState();
      if (volState) this.realUrmia.syncMountainAtmosphere(volState);
    } else if (wetKey !== this.lastWetnessKey) {
      this.lastWetnessKey = wetKey;
      this.openWorld.syncAsphaltWetness(
        puddleParams.roadRoughness,
        puddleParams.roadMetalness,
        puddleParams.envMapIntensity,
        puddleParams.puddleCoverage,
        skyCol
      );
    }

    // Update Minimap Telemetry (reuse vehicle array to avoid per-frame GC churn)
    const activeWp = getActiveWaypoint(this.mission);
    const activeRegion = this.getActiveRegionLabel(activeFocusX, activeFocusZ);
    const vList = this.world.vehicles;
    if (this.minimapVehiclesCache.length !== vList.length) {
      this.minimapVehiclesCache = vList.map((v, idx) => ({
        x: v.x,
        z: v.z,
        vehicleId: v.vehicleId,
        active: idx === this.world.activeVehicleIndex,
      }));
    } else {
      for (let i = 0; i < vList.length; i++) {
        const dst = this.minimapVehiclesCache[i];
        const src = vList[i];
        dst.x = src.x;
        dst.z = src.z;
        dst.vehicleId = src.vehicleId;
        dst.active = i === this.world.activeVehicleIndex;
      }
    }
    this.minimapTelemetryRef.current = {
      carX: this.world.car.x,
      carZ: this.world.car.z,
      carYaw: this.world.car.yaw,
      playerX: this.world.player.x,
      playerZ: this.world.player.z,
      playerYaw: this.world.player.yaw,
      inCar: this.world.mode === 'car',
      vehicles: this.minimapVehiclesCache,
      traffic: this.livingAI ? this.livingAI.getActiveTraffic() : [],
      checkpoint: activeWp ? { x: activeWp.x, z: activeWp.z } : null,
      gpsWaypoint: this.gpsWaypoint,
      regionName: activeRegion.name,
      worldMapMode: this.worldMapMode,
    };

    // Rolling FPS & renderer memory telemetry (sampled at ~2Hz to avoid hot-loop overhead)
    this.perfFrameCount++;
    this.perfAccumSec += Math.max(0.0005, rawDt);
    if (this.perfAccumSec >= 0.5) {
      const avgSec = this.perfAccumSec / this.perfFrameCount;
      const chunkStats =
        this.worldMapMode === 'urmia' && this.realUrmia
          ? this.realUrmia.getStreamingStats()
          : this.openWorld.getStreamingStats();
      const aiStats = this.livingAI?.getStats() ?? { activeTraffic: 0, activePeds: 0 };
      const perfMem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      const mainStats = this.usePostProcessing
        ? { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles }
        : this.motionBlur.getMainRenderStats();
      this.lastPerf = {
        fps: Math.round(1 / Math.max(0.001, avgSec)),
        frameTimeMs: Number((avgSec * 1000).toFixed(1)),
        drawCalls: mainStats.calls || this.renderer.info.render.calls,
        triangles: mainStats.triangles || this.renderer.info.render.triangles,
        activeChunks: chunkStats.activeChunks,
        totalChunks: chunkStats.totalChunks,
        activeTraffic: aiStats.activeTraffic,
        activePeds: aiStats.activePeds,
        heapMb: perfMem ? Number((perfMem.usedJSHeapSize / 1048576).toFixed(1)) : null,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        softwareGl: this.isSoftwareGl,
      };
      this.perfFrameCount = 0;
      this.perfAccumSec = 0;
    }

    // Throttled HUD Snapshot (~20Hz max, only when changed)
    this.hudAccumulator += dt;
    if (this.hudAccumulator >= 0.05) {
      this.hudAccumulator = 0;
      this.emitHudIfChanged(activeFocusX, activeFocusZ, activeWp?.label ?? '', activeRegion);
    }

    // Update HDR emissive exhaust flames BEFORE planar reflection so wet puddles mirror the glow!
    const activeCarRoot = this.vehicleRigs[this.world.activeVehicleIndex]?.root ?? null;
    const activeVehicleId = this.world.vehicles[this.world.activeVehicleIndex]?.vehicleId ?? this.world.car.vehicleId;
    this.exhaustFlames.attachToVehicle(activeVehicleId, activeCarRoot);
    const flameState = this.exhaustFlames.update(dt, {
      speedMs: this.world.mode === 'car' ? this.world.car.speed : 0,
      throttle: this.world.mode === 'car' ? Math.max(0, this.world.car.throttle) : 0,
      braking: Boolean(this.world.car.braking),
      driftSlip: this.world.mode === 'car' ? this.world.car.driftSlip : 0,
      elapsed: this.elapsed,
    });
    const bloomParams = computeBloomParams(this.timeOfDay, this.weather, flameState.intensity);
    if (this.bloomPass) {
      this.bloomPass.strength = bloomParams.strength;
      this.bloomPass.radius = bloomParams.radius;
      this.bloomPass.threshold = bloomParams.threshold;
    }
    this.motionBlur.setBloomParams(bloomParams.strength, bloomParams.radius, bloomParams.threshold);

    // Sync unified ACES Filmic tone mapping & light/color balance across GPU and software WebGL paths
    const acesParams = computeAcesFilmicParams(this.timeOfDay, this.weather, flameState.intensity);
    this.renderer.toneMappingExposure = acesParams.exposure;
    if (this.acesPass) {
      syncAcesUniforms(this.acesPass.uniforms, acesParams);
    }
    this.motionBlur.setAcesParams(acesParams);

    // Real-time planar reflection pass mirroring cars, flames, buildings, and sky onto wet road puddles
    const activeRoadWorld = this.worldMapMode === 'urmia' && this.realUrmia ? this.realUrmia : this.openWorld;
    const planarState = this.planarReflection.render(
      this.renderer,
      this.scene,
      this.camera,
      activeCarRenderY,
      activeRoadWorld.getAsphaltMaterials(),
      this.weather,
      this.elapsed
    );
    activeRoadWorld.setPlanarReflection(planarState);

    // Masked camera motion blur (keeps active player car silhouette razor sharp)
    this.camera.updateMatrixWorld();
    this.motionBlur.update(
      dt,
      this.camera,
      this.world.mode === 'car' ? this.world.car.speed : 0,
      this.world.carCameraMode,
      this.world.mode === 'car',
      this.phase !== 'playing' || this.garageOpen || this.mapOpen,
      activeCarRenderX,
      activeCarRenderY,
      activeCarRenderZ,
      activeCarRenderYaw
    );

    if (this.usePostProcessing && this.composer) {
      this.motionBlur.prepareMask(this.renderer, this.scene, this.camera, activeCarRoot);
      this.composer.render();
    } else {
      this.motionBlur.renderDirect(this.renderer, this.scene, this.camera, activeCarRoot);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateCamera(
    dt: number,
    fx: number,
    fy: number,
    fz: number,
    carYaw = this.world.car.yaw,
    playerYaw = this.world.player.yaw,
    carFx = fx,
    carFy = fy,
    carFz = fz
  ): void {
    const car = this.world.car;
    const spec = VEHICLE_SPECS[this.world.selectedVehicle];
    const shake = this.cameraTrauma * this.cameraTrauma * 0.35;
    const sx = shake > 0.005 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0.005 ? (Math.random() - 0.5) * shake : 0;

    let targetFov = 58;

    if (this.phase === 'title') {
      const angle = -0.68 + Math.sin(this.elapsed * 0.25) * 0.48;
      const radius = 5.35;
      _camTargetPos.set(
        carFx + Math.sin(angle) * radius,
        carFy + 1.65 + Math.sin(this.elapsed * 0.35) * 0.08,
        carFz + Math.cos(angle) * radius
      );
      _camTargetLook.set(carFx - 0.15, carFy + 0.65, carFz - 0.1);
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-3.5 * dt));
      this.camera.lookAt(_camTargetLook);
    } else if (this.garageOpen) {
      const showDist = Math.max(6.4, spec.halfLength * 2.9);
      const midY = spec.category === 'suv' || spec.category === 'offroad' || spec.category === 'service' ? 0.96 : 0.72;
      _rayOrigin.set(carFx, carFy + midY, carFz);
      if (this.garageCameraPreset === 'interior') {
        targetFov = 66;
        const sin = Math.sin(carYaw);
        const cos = Math.cos(carYaw);
        _camTargetPos.set(
          carFx + spec.driverSeatOffset.x * cos + spec.driverSeatOffset.z * sin,
          carFy + spec.driverSeatOffset.y,
          carFz - spec.driverSeatOffset.x * sin + spec.driverSeatOffset.z * cos
        );
        this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-14 * dt));
        _camTargetLook.set(
          this.camera.position.x + sin * 4.5,
          this.camera.position.y - 0.14,
          this.camera.position.z + cos * 4.5
        );
        this.camera.lookAt(_camTargetLook);
      } else {
        const presetAngle =
          this.garageCameraPreset === 'front'
            ? carYaw + 0.58
            : this.garageCameraPreset === 'rear'
              ? carYaw + Math.PI - 0.52
              : this.garageCameraPreset === 'side'
                ? carYaw + Math.PI * 0.52
                : carYaw + this.orbitYaw + this.elapsed * 0.12;
        const distMult =
          this.garageCameraPreset === 'side' ? 1.08 : this.garageCameraPreset === 'orbit' ? 1.02 : 1.05;
        const camH =
          this.garageCameraPreset === 'orbit'
            ? 1.56 + Math.sin(this.orbitPitch) * 0.9
            : this.garageCameraPreset === 'side'
              ? 1.32
              : 1.48;
        _camTargetPos.set(
          carFx + Math.sin(presetAngle) * showDist * distMult,
          carFy + camH,
          carFz + Math.cos(presetAngle) * showDist * distMult
        );
        this.pullCameraInFromWalls(_rayOrigin, _camTargetPos, 4.8);
        this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-14 * dt));
        const rightX = Math.cos(presetAngle) * 0.92;
        const rightZ = -Math.sin(presetAngle) * 0.92;
        _camTargetLook.set(_rayOrigin.x + rightX, _rayOrigin.y, _rayOrigin.z + rightZ);
        this.camera.lookAt(_camTargetLook);
      }
    } else if (this.world.mode === 'foot') {
      // Smooth 3rd-person shoulder follow camera over articulated avatar
      const yaw = playerYaw;
      const pitch = this.world.player.pitch;
      const backDist = 3.1;
      _rayOrigin.set(fx, fy + 1.48, fz);
      _camTargetPos.set(
        fx - Math.sin(yaw) * Math.cos(pitch * 0.5) * backDist - Math.cos(yaw) * 0.25,
        fy + 1.68 - Math.sin(pitch) * 1.5,
        fz - Math.cos(yaw) * Math.cos(pitch * 0.5) * backDist + Math.sin(yaw) * 0.25
      );

      this.pullCameraInFromWalls(_rayOrigin, _camTargetPos, 0.7);
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-14 * dt));
      _camTargetLook.set(
        fx + Math.sin(yaw) * 5.0,
        fy + 1.42 + Math.sin(pitch) * 3.8,
        fz + Math.cos(yaw) * 5.0
      );
      this.camera.lookAt(_camTargetLook);
    } else {
      const sin = Math.sin(carYaw);
      const cos = Math.cos(carYaw);
      const speedNorm = Math.min(1, Math.abs(car.speed) / spec.topSpeedMs);
      targetFov = 58 + speedNorm * 15;

      if (this.world.carCameraMode === 'cockpit') {
        targetFov = 62 + speedNorm * 8;
        _seatOffset.set(spec.driverSeatOffset.x, spec.driverSeatOffset.y, spec.driverSeatOffset.z);
        this.camera.position.set(
          fx + _seatOffset.x * cos + _seatOffset.z * sin + sx * 0.4,
          fy + _seatOffset.y + sy * 0.4,
          fz - _seatOffset.x * sin + _seatOffset.z * cos
        );
        const totalYaw = carYaw + this.cabinLookYaw;
        _camTargetLook.set(
          this.camera.position.x + Math.sin(totalYaw) * Math.cos(this.cabinLookPitch) * 6.0,
          this.camera.position.y + Math.sin(this.cabinLookPitch) * 6.0,
          this.camera.position.z + Math.cos(totalYaw) * Math.cos(this.cabinLookPitch) * 6.0
        );
        this.camera.lookAt(_camTargetLook);
      } else if (this.world.carCameraMode === 'hood') {
        targetFov = 64 + speedNorm * 12;
        const hz = spec.category === 'motorcycle' ? 0.35 : 0.62;
        this.camera.position.set(fx + hz * sin + sx * 0.5, fy + 1.18 + sy * 0.5, fz + hz * cos);
        _camTargetLook.set(fx + sin * 14, fy + 0.96, fz + cos * 14);
        this.camera.lookAt(_camTargetLook);
      } else if (this.world.carCameraMode === 'chase' || this.world.carCameraMode === 'close') {
        const isClose = this.world.carCameraMode === 'close';
        const dist = isClose ? 4.35 : 5.75 + speedNorm * 1.15;
        const height = isClose ? 1.65 : 2.3;

        // Smooth velocity-blended chase yaw eliminates jerky camera snapping on sharp steers/drifts
        let targetChaseYaw = carYaw;
        if (car.speed > 2.2) {
          const velYaw = Math.atan2(car.vx, car.vz);
          let yawDelta = velYaw - carYaw;
          while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
          while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
          const velBlend = THREE.MathUtils.clamp((car.speed - 2.2) / 22, 0, 1) * 0.42;
          targetChaseYaw = carYaw + yawDelta * velBlend;
        }
        let chaseDiff = targetChaseYaw - this.chaseYaw;
        while (chaseDiff > Math.PI) chaseDiff -= Math.PI * 2;
        while (chaseDiff < -Math.PI) chaseDiff += Math.PI * 2;
        this.chaseYaw += chaseDiff * (1 - Math.exp(-5.8 * dt));

        const camSin = Math.sin(this.chaseYaw);
        const camCos = Math.cos(this.chaseYaw);
        _rayOrigin.set(fx, fy + 1.35, fz);
        _camTargetPos.set(fx - camSin * dist + sx, fy + height + sy, fz - camCos * dist);
        this.pullCameraInFromWalls(_rayOrigin, _camTargetPos, 0.9);
        this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-11.5 * dt));
        _camTargetLook.set(fx + sin * 2.0, fy + 0.82, fz + cos * 2.0);
        this.camera.lookAt(_camTargetLook);
      } else if (this.world.carCameraMode === 'cinematic') {
        targetFov = 52;
        const sideAngle = carYaw + Math.sin(this.elapsed * 0.38) * 1.1 + 0.7;
        _rayOrigin.set(fx, fy + 1.0, fz);
        _camTargetPos.set(
          fx + Math.sin(sideAngle) * 7.2,
          fy + 1.9 + Math.cos(this.elapsed * 0.5) * 0.5,
          fz + Math.cos(sideAngle) * 7.2
        );
        this.pullCameraInFromWalls(_rayOrigin, _camTargetPos, 1.0);
        this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-5.0 * dt));
        _camTargetLook.set(fx + sin * 1.2, fy + 0.8, fz + cos * 1.2);
        this.camera.lookAt(_camTargetLook);
      } else if (this.world.carCameraMode === 'free') {
        _rayOrigin.set(fx, fy + 1.1, fz);
        _camTargetPos.set(
          fx + Math.sin(this.freeYaw) * Math.cos(this.freePitch) * this.freeDist,
          fy + 1.1 + Math.sin(this.freePitch) * this.freeDist,
          fz + Math.cos(this.freeYaw) * Math.cos(this.freePitch) * this.freeDist
        );
        this.pullCameraInFromWalls(_rayOrigin, _camTargetPos, 1.0);
        this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-9.0 * dt));
        this.camera.lookAt(_rayOrigin);
      } else {
        // Orbit camera
        const totalYaw = carYaw + this.orbitYaw;
        _rayOrigin.set(fx, fy + 0.98, fz);
        _camTargetPos.set(
          fx + Math.sin(totalYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
          fy + 0.98 + Math.sin(this.orbitPitch) * this.orbitDist,
          fz + Math.cos(totalYaw) * Math.cos(this.orbitPitch) * this.orbitDist
        );
        this.pullCameraInFromWalls(_rayOrigin, _camTargetPos, 1.0);
        this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-10 * dt));
        this.camera.lookAt(_rayOrigin);
      }
    }

    const aspect = this.camera.aspect || 1.6;
    if (aspect < 0.85) {
      targetFov += (0.85 - Math.max(0.42, aspect)) * 32;
    }

    if (Math.abs(this.camera.fov - targetFov) > 0.15) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  private pullCameraInFromWalls(origin: THREE.Vector3, target: THREE.Vector3, minDist: number): void {
    _rayDir.subVectors(target, origin);
    const desiredDist = _rayDir.length();
    if (desiredDist < 0.1) return;
    _rayDir.normalize();
    _raycaster.set(origin, _rayDir);
    _raycaster.far = desiredDist;
    const hits = _raycaster.intersectObjects(this.allCameraBlockers, false);
    if (hits.length > 0 && hits[0].distance > minDist) {
      target.copy(origin).addScaledVector(_rayDir, hits[0].distance - 0.35);
    }
  }

  private emitHudIfChanged(
    fx: number,
    fz: number,
    wpLabel: string,
    activeRegion: { id: RegionId; name: string }
  ): void {
    const car = this.world.car;
    const speedKmh = Math.round(Math.abs(car.speed) * 3.6);
    const gearLabel = car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : String(car.gear);

    const enterIdx = this.world.mode === 'foot' ? findNearestEnterableVehicle(this.world) : -1;
    const canEnter = enterIdx >= 0;
    const nearEnterVehicleName = enterIdx >= 0 ? VEHICLE_SPECS[this.world.vehicles[enterIdx].vehicleId].name : null;
    const nearGate = isNearGate(this.world.player, car, this.world.mode);

    let nearStation: WorldStationMarker | null = null;
    for (const st of WORLD_STATIONS) {
      if (Math.hypot(fx - st.x, fz - st.z) <= st.radius + 3) {
        nearStation = st;
        break;
      }
    }

    const elapsedTenth = Math.floor(this.mission.elapsedSec * 10);
    const fuelInt = Math.round(car.fuel);
    const healthInt = Math.round(car.health);
    const key = [
      this.world.mode,
      this.world.selectedVehicle,
      this.world.carCameraMode,
      canEnter,
      nearEnterVehicleName ?? '',
      nearGate,
      this.world.gateTargetOpen,
      car.doorTargetOpen,
      car.headlightsOn,
      car.sirenOn,
      speedKmh,
      gearLabel,
      fuelInt,
      healthInt,
      car.surface,
      Math.round(car.waterDepth * 100),
      activeRegion.id,
      nearStation?.id ?? '',
      this.transmission,
      this.mission.type,
      this.mission.active,
      this.mission.currentIndex,
      elapsedTenth,
      this.toastText ?? '',
      this.gpsWaypoint ? `${this.gpsWaypoint.x},${this.gpsWaypoint.z}` : '',
      this.discoveredCache.size,
      car.isFlipped,
      this.physicsDebugVis.isEnabled(),
      this.physicsDebugVis.isEnabled() ? Math.round(car.telemetry.combinedSlipUtil * 100) : 0,
      car.telemetry.absActive ? 1 : 0,
      car.telemetry.tcActive ? 1 : 0,
      this.showFps ? `${this.lastPerf.fps}:${this.lastPerf.drawCalls}:${this.lastPerf.activeChunks}` : '',
    ].join('|');

    if (key === this.lastHudKey) return;
    this.lastHudKey = key;

    this.cb.onHudUpdate({
      mode: this.world.mode,
      selectedVehicle: this.world.selectedVehicle,
      carCameraMode: this.world.carCameraMode,
      canEnter,
      nearEnterVehicleName,
      nearGate,
      gateOpen: this.world.gateTargetOpen,
      doorOpen: car.doorTargetOpen,
      headlightsOn: car.headlightsOn,
      sirenOn: car.sirenOn,
      speedKmh,
      rpmNorm: car.rpmNorm,
      gearLabel,
      fuel: fuelInt,
      health: healthInt,
      surface: car.surface,
      waterDepth: car.waterDepth,
      regionId: activeRegion.id,
      regionName: activeRegion.name,
      nearStation,
      transmission: this.transmission,
      toast: this.toastText,
      missionType: this.mission.type,
      missionActive: this.mission.active,
      missionWaypointIndex: this.mission.currentIndex,
      missionWaypointTotal: this.mission.waypoints.length,
      missionWaypointLabel: wpLabel,
      missionElapsedSec: this.mission.elapsedSec,
      missionBestRaceSec: this.mission.bestRaceSec,
      gpsWaypoint: this.gpsWaypoint,
      isFlipped: car.isFlipped,
      physicsDebug: this.physicsDebugVis.isEnabled(),
      telemetry: {
        ...car.telemetry,
        wheelContacts: [...car.telemetry.wheelContacts] as [boolean, boolean, boolean, boolean],
        wheelGroundY: [...car.telemetry.wheelGroundY] as [number, number, number, number],
      },
      perf: { ...this.lastPerf },
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    this.inputMgr.dispose();
    this.physicsDebugVis.dispose();
    this.vehicleRigs.forEach((r) => r.dispose());
    this.characterAvatar.dispose();
    this.livingAI?.dispose();
    this.rapierWorld.dispose();
    this.openWorld.dispose();
    this.realUrmia?.dispose();
    this.envEffects.dispose();
    this.planarReflection.dispose();
    this.motionBlur.dispose();
    this.exhaustFlames.dispose();
    this.audio.dispose();
    this.composer?.dispose();
    if (this.scene.environment) {
      this.scene.environment.dispose();
      this.scene.environment = null;
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export { canEnterCar };
