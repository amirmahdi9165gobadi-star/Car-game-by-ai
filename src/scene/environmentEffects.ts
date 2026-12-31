import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import type { GraphicsQuality, TimeOfDayPreset, WeatherMode } from '../types/game';
import { computePuddleWeatherParams } from './asphaltSystem';
import {
  createVolumetricMountainAtmosphere,
  type VolumetricMountainUniformState,
} from './volumetricMountainAtmosphere';
import type { OpenWorldRig } from '../world/buildOpenWorld';

export interface SunDirectionVec {
  x: number;
  y: number;
  z: number;
}

export interface LightingPreset {
  elevDeg: number;
  azimDeg: number;
  sunDir: SunDirectionVec;
  skySunDir: SunDirectionVec;
  sunDistance: number;
  sunColorHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  rimColorHex: number;
  rimIntensity: number;
  skyHex: number;
  fogHex: number;
  windowGlow: number;
  lampGlow: number;
  exposure: number;
  envIntensity: number;
  skyVisible: boolean;
  skyTurbidity: number;
  skyRayleigh: number;
  skyMieCoeff: number;
  skyMieDirectionalG: number;
  shadowRadius: number;
  shadowBias: number;
  shadowNormalBias: number;
  shadowFrustumHalf: number;
  shadowNear: number;
  shadowFar: number;
}

export interface EnvironmentEffectsRig {
  update: (
    dt: number,
    camX: number,
    camZ: number,
    timeOfDay: TimeOfDayPreset,
    weather: WeatherMode,
    quality: GraphicsQuality,
    carSpeed: number,
    carDrift: number,
    carX: number,
    carY: number,
    carZ: number,
    waterDepth?: number,
    isRealWorldScale?: boolean,
    camY?: number
  ) => void;
  getSunOffset: (target?: THREE.Vector3) => THREE.Vector3;
  getLightingPreset: () => LightingPreset;
  getVolumetricState: () => VolumetricMountainUniformState | null;
  forceSync: () => void;
  dispose: () => void;
}

const DEG_TO_RAD = Math.PI / 180;

/**
 * Computes a unit-length solar vector matching Three.js Vector3.setFromSphericalCoords(1, phi, theta)
 * and the city yaw convention atan2(dx, dz).
 */
export function computeSunDirection(elevDeg: number, azimDeg: number): SunDirectionVec {
  const phi = (90 - elevDeg) * DEG_TO_RAD;
  const theta = azimDeg * DEG_TO_RAD;
  const sinPhi = Math.sin(phi);
  return {
    x: sinPhi * Math.sin(theta),
    y: Math.cos(phi),
    z: sinPhi * Math.cos(theta),
  };
}

/**
 * Pure lighting, sky scattering, and soft directional shadow preset solver
 * shared across runtime rendering and unit tests.
 */
export function computeLightingPreset(
  timeOfDay: TimeOfDayPreset,
  weather: WeatherMode
): LightingPreset {
  const isRain = weather === 'rain' || weather === 'heavy_rain';
  const isHeavyRain = weather === 'heavy_rain';
  const isOvercast = weather === 'cloudy' || weather === 'fog' || isRain;

  if (timeOfDay === 'sunrise') {
    const elevDeg = isOvercast ? 12.0 : 9.5;
    const azimDeg = 82;
    const sunDir = computeSunDirection(elevDeg, azimDeg);
    return {
      elevDeg,
      azimDeg,
      sunDir,
      skySunDir: sunDir,
      sunDistance: 80,
      sunColorHex: isOvercast ? 0xd9b39a : 0xffb676,
      sunIntensity: isHeavyRain ? 0.65 : isRain ? 0.88 : isOvercast ? 1.12 : 1.72,
      hemiSkyHex: isOvercast ? 0x8a8290 : 0xdcb9a8,
      hemiGroundHex: 0x453b42,
      hemiIntensity: isOvercast ? 0.56 : 0.48,
      rimColorHex: 0x89acd6,
      rimIntensity: isOvercast ? 0.24 : 0.34,
      skyHex: isOvercast ? 0x76707f : 0xdca07b,
      fogHex: isOvercast ? 0x746e7c : 0xe0a580,
      windowGlow: isOvercast ? 1.1 : 0.85,
      lampGlow: isOvercast ? 1.9 : 1.45,
      exposure: isRain ? 0.98 : 1.05,
      envIntensity: isOvercast ? 0.38 : 0.48,
      skyVisible: true,
      skyTurbidity: isOvercast ? 10.5 : 7.2,
      skyRayleigh: isOvercast ? 1.0 : 1.65,
      skyMieCoeff: isOvercast ? 0.0085 : 0.0034,
      skyMieDirectionalG: 0.78,
      shadowRadius: 4.6,
      shadowBias: -0.00035,
      shadowNormalBias: 0.044,
      shadowFrustumHalf: 48,
      shadowNear: 2,
      shadowFar: 195,
    };
  }

  if (timeOfDay === 'day') {
    const elevDeg = isOvercast ? 34 : 46;
    const azimDeg = 142;
    const sunDir = computeSunDirection(elevDeg, azimDeg);
    return {
      elevDeg,
      azimDeg,
      sunDir,
      skySunDir: sunDir,
      sunDistance: 62,
      sunColorHex: isOvercast ? 0xdde5ed : 0xfff1d8,
      sunIntensity: isHeavyRain ? 0.72 : isRain ? 0.92 : isOvercast ? 1.18 : 1.62,
      hemiSkyHex: 0x9ec2e6,
      hemiGroundHex: 0x5c544a,
      hemiIntensity: isOvercast ? 0.62 : 0.56,
      rimColorHex: 0xc2d8ee,
      rimIntensity: 0.24,
      skyHex: isOvercast ? 0x8291a1 : 0x92b6da,
      fogHex: isOvercast ? 0x80909f : 0x98b9d8,
      windowGlow: isOvercast ? 0.42 : 0.06,
      lampGlow: isOvercast ? 0.85 : 0.1,
      exposure: isRain ? 0.92 : 0.97,
      envIntensity: isOvercast ? 0.42 : 0.52,
      skyVisible: false,
      skyTurbidity: isOvercast ? 10 : 1.4,
      skyRayleigh: isOvercast ? 0.8 : 0.48,
      skyMieCoeff: isOvercast ? 0.008 : 0.0012,
      skyMieDirectionalG: 0.72,
      shadowRadius: isOvercast ? 4.8 : 3.2,
      shadowBias: -0.00045,
      shadowNormalBias: 0.028,
      shadowFrustumHalf: 36,
      shadowNear: 2,
      shadowFar: 135,
    };
  }

  if (timeOfDay === 'sunset') {
    const elevDeg = isOvercast ? 10.5 : 6.8;
    // WSW cross-raking azimuth (~38 deg ahead-left along Dastgheib Blvd, ~78 deg cross in Courtyard)
    const azimDeg = -102;
    const sunDir = computeSunDirection(elevDeg, azimDeg);
    return {
      elevDeg,
      azimDeg,
      sunDir,
      skySunDir: sunDir,
      sunDistance: 84,
      sunColorHex: isOvercast ? 0xd9a788 : 0xff9347,
      sunIntensity: isHeavyRain ? 0.65 : isRain ? 0.90 : isOvercast ? 1.18 : 1.95,
      hemiSkyHex: isOvercast ? 0x867c94 : 0xbd9cc2,
      hemiGroundHex: 0x4d3f4a,
      hemiIntensity: isOvercast ? 0.62 : 0.58,
      rimColorHex: 0x86a8d9,
      rimIntensity: isOvercast ? 0.30 : 0.48,
      skyHex: isOvercast ? 0x5c4f5f : 0xcf7a52,
      fogHex: isOvercast ? 0x594c5c : 0xd47d54,
      windowGlow: isOvercast ? 1.6 : 1.35,
      lampGlow: isOvercast ? 2.6 : 2.15,
      exposure: isRain ? 0.98 : 1.04,
      envIntensity: isOvercast ? 0.42 : 0.50,
      skyVisible: true,
      skyTurbidity: isOvercast ? 14.0 : 11.2,
      skyRayleigh: isOvercast ? 1.3 : 2.6,
      skyMieCoeff: isOvercast ? 0.009 : 0.0046,
      skyMieDirectionalG: 0.86,
      shadowRadius: 5.5,
      shadowBias: -0.00035,
      shadowNormalBias: 0.045,
      shadowFrustumHalf: 48,
      shadowNear: 2,
      shadowFar: 195,
    };
  }

  // Night: keep moonlight slightly elevated so directional shadow projection stays crisp and natural
  const skyElevDeg = -6;
  const azimDeg = 120;
  return {
    elevDeg: skyElevDeg,
    azimDeg,
    sunDir: computeSunDirection(24, azimDeg),
    skySunDir: computeSunDirection(skyElevDeg, azimDeg),
    sunDistance: 64,
    sunColorHex: 0x88b0ea,
    sunIntensity: 0.52,
    hemiSkyHex: 0x2d4368,
    hemiGroundHex: 0x141820,
    hemiIntensity: 0.38,
    rimColorHex: 0x5378ab,
    rimIntensity: 0.22,
    skyHex: isOvercast ? 0x070b13 : 0x0d1626,
    fogHex: isOvercast ? 0x080d16 : 0x0f1a2d,
    windowGlow: 2.4,
    lampGlow: 3.4,
    exposure: isRain ? 1.12 : 1.18,
    envIntensity: 0.28,
    skyVisible: false,
    skyTurbidity: 4.0,
    skyRayleigh: 0.2,
    skyMieCoeff: 0.0012,
    skyMieDirectionalG: 0.72,
    shadowRadius: 4.2,
    shadowBias: -0.0004,
    shadowNormalBias: 0.032,
    shadowFrustumHalf: 34,
    shadowNear: 2,
    shadowFar: 135,
  };
}

const _targetSky = new THREE.Color();
const _targetFog = new THREE.Color();
const _targetSun = new THREE.Color();
const _targetHemiSky = new THREE.Color();
const _targetHemiGround = new THREE.Color();
const _targetRim = new THREE.Color();
const _sunDir = new THREE.Vector3();

/**
 * Natural outdoor sky + warm horizon + muted asphalt/earth ground PMREM cube map.
 * Supports distinct sunset, sunrise, day, and night reflections so metallic car paint
 * and wet puddles match the actual solar elevation and horizon palette.
 */
export function createOutdoorEnvironmentTexture(
  renderer: THREE.WebGLRenderer,
  timeOfDay: TimeOfDayPreset = 'sunset'
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  let zenithHex = 0x457fc7;
  let skyMidHex = 0x8fbce6;
  let horizonHex = 0xd6dee6;
  let groundHex = 0x383530;
  let darkEarthHex = 0x1c1c1a;
  let sunGlowHex = 0xfff0d1;
  let sunGlowPower = 22.0;
  let sunGlowStrength = 0.45;
  let domeSunDir = computeSunDirection(46, 142);

  if (timeOfDay === 'sunset') {
    zenithHex = 0x36446b;
    skyMidHex = 0x9b6e78;
    horizonHex = 0xe8925c;
    groundHex = 0x34282b;
    darkEarthHex = 0x1a1417;
    sunGlowHex = 0xffa65c;
    sunGlowPower = 18.0;
    sunGlowStrength = 0.85;
    domeSunDir = computeSunDirection(6.8, -102);
  } else if (timeOfDay === 'sunrise') {
    zenithHex = 0x4a628d;
    skyMidHex = 0xb88b8c;
    horizonHex = 0xeead82;
    groundHex = 0x382f30;
    darkEarthHex = 0x1d1819;
    sunGlowHex = 0xffc088;
    sunGlowPower = 20.0;
    sunGlowStrength = 0.7;
    domeSunDir = computeSunDirection(9.5, 82);
  } else if (timeOfDay === 'night') {
    zenithHex = 0x09101f;
    skyMidHex = 0x14223a;
    horizonHex = 0x1e304c;
    groundHex = 0x0f1218;
    darkEarthHex = 0x080a0e;
    sunGlowHex = 0x88b0ea;
    sunGlowPower = 28.0;
    sunGlowStrength = 0.35;
    domeSunDir = computeSunDirection(24, 120);
  }

  const domeGeo = new THREE.SphereGeometry(50, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(zenithHex) },
      uSkyMid: { value: new THREE.Color(skyMidHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uGround: { value: new THREE.Color(groundHex) },
      uDarkEarth: { value: new THREE.Color(darkEarthHex) },
      uSunGlow: { value: new THREE.Color(sunGlowHex) },
      uSunDir: { value: new THREE.Vector3(domeSunDir.x, domeSunDir.y, domeSunDir.z).normalize() },
      uSunPower: { value: sunGlowPower },
      uSunStrength: { value: sunGlowStrength },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uSkyMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uDarkEarth;
      uniform vec3 uSunGlow;
      uniform vec3 uSunDir;
      uniform float uSunPower;
      uniform float uSunStrength;
      varying vec3 vDir;
      void main() {
        float y = vDir.y;
        vec3 col;
        if (y >= 0.0) {
          float h = smoothstep(0.0, 0.28, y);
          float z = smoothstep(0.22, 0.88, y);
          col = mix(uHorizon, uSkyMid, h);
          col = mix(col, uZenith, z);
          float sunDot = max(0.0, dot(vDir, uSunDir));
          col += uSunGlow * pow(sunDot, uSunPower) * uSunStrength;
          // Broad warm low-angle horizon scatter ring around the sun azimuth
          float horizonBand = exp(-abs(y) * 5.5);
          col += uSunGlow * horizonBand * pow(max(0.0, sunDot), 3.0) * (uSunStrength * 0.42);
        } else {
          float g = smoothstep(0.0, -0.38, y);
          col = mix(uHorizon * 0.56, uGround, smoothstep(0.0, -0.09, y));
          col = mix(col, uDarkEarth, g);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);
  const envRT = pmrem.fromScene(envScene, 0.045);
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return envRT.texture;
}

export function createEnvironmentEffects(
  scene: THREE.Scene,
  sunLight: THREE.DirectionalLight,
  hemiLight: THREE.HemisphereLight,
  rimLight: THREE.DirectionalLight,
  renderer: THREE.WebGLRenderer,
  world: OpenWorldRig,
  isSoftwareGl: boolean
): EnvironmentEffectsRig {
  // Atmospheric Scattering Sky Dome (three/addons/objects/Sky.js)
  const sky = new Sky();
  sky.scale.setScalar(12000);
  scene.add(sky);

  const initialPreset = computeLightingPreset('sunset', 'clear');
  const skyUniforms = sky.material.uniforms;
  skyUniforms['turbidity'].value = initialPreset.skyTurbidity;
  skyUniforms['rayleigh'].value = initialPreset.skyRayleigh;
  skyUniforms['mieCoefficient'].value = initialPreset.skyMieCoeff;
  skyUniforms['mieDirectionalG'].value = initialPreset.skyMieDirectionalG;
  skyUniforms['sunPosition'].value.set(
    initialPreset.skySunDir.x,
    initialPreset.skySunDir.y,
    initialPreset.skySunDir.z
  );

  // Cache PMREM environment textures per time-of-day preset (reuse GameEngine's initial sunset env if present)
  const envCache = new Map<TimeOfDayPreset, THREE.Texture>();
  if (scene.environment) {
    envCache.set('sunset', scene.environment);
  }
  let currentEnvTime: TimeOfDayPreset | null = scene.environment ? 'sunset' : null;

  // Rain Particle Field
  const MAX_RAIN = isSoftwareGl ? 450 : 2200;
  const rainPositions = new Float32Array(MAX_RAIN * 6);
  const rainSeeds = new Float32Array(MAX_RAIN * 3);

  for (let i = 0; i < MAX_RAIN; i++) {
    const ox = (Math.random() - 0.5) * 48;
    const oy = Math.random() * 24;
    const oz = (Math.random() - 0.5) * 48;
    rainSeeds[i * 3] = ox;
    rainSeeds[i * 3 + 1] = oy;
    rainSeeds[i * 3 + 2] = oz;
  }

  const rainGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(rainPositions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  rainGeo.setAttribute('position', posAttr);

  const rainMat = new THREE.LineBasicMaterial({
    color: 0xd0e6fa,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  scene.add(rainLines);

  // Pooled Tire Dust / Wet Spray / Smoke Ring Buffer (InstancedMesh zero-GC!)
  const SMOKE_POOL = isSoftwareGl ? 24 : 56;
  const smokeGeo = new THREE.DodecahedronGeometry(0.32, 1);
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee6,
    roughness: 0.95,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, SMOKE_POOL);
  smokeInst.frustumCulled = false;
  scene.add(smokeInst);

  const smokePos = new Float32Array(SMOKE_POOL * 3);
  const smokeAge = new Float32Array(SMOKE_POOL);
  for (let i = 0; i < SMOKE_POOL; i++) smokeAge[i] = 99;
  let smokeCursor = 0;
  let smokeSpawnAccum = 0;
  const _dummy = new THREE.Object3D();

  let lastConfigKey = '';
  let activePreset: LightingPreset = initialPreset;
  _sunDir.set(initialPreset.sunDir.x, initialPreset.sunDir.y, initialPreset.sunDir.z);
  const _sunOffset = new THREE.Vector3(
    initialPreset.sunDir.x * initialPreset.sunDistance,
    initialPreset.sunDir.y * initialPreset.sunDistance,
    initialPreset.sunDir.z * initialPreset.sunDistance
  );
  const volumetricMountains = createVolumetricMountainAtmosphere(scene);
  let lastVolumetricState: VolumetricMountainUniformState | null = null;
  let volElapsed = 0;

  const applyShadowConfig = (preset: LightingPreset) => {
    sunLight.shadow.radius = preset.shadowRadius;
    sunLight.shadow.bias = preset.shadowBias;
    sunLight.shadow.normalBias = preset.shadowNormalBias;

    const sc = sunLight.shadow.camera;
    const h = preset.shadowFrustumHalf;
    if (
      sc.left !== -h ||
      sc.right !== h ||
      sc.top !== h ||
      sc.bottom !== -h ||
      sc.near !== preset.shadowNear ||
      sc.far !== preset.shadowFar
    ) {
      sc.left = -h;
      sc.right = h;
      sc.top = h;
      sc.bottom = -h;
      sc.near = preset.shadowNear;
      sc.far = preset.shadowFar;
      sc.updateProjectionMatrix();
    }
  };

  applyShadowConfig(initialPreset);

  return {
    getSunOffset(target?: THREE.Vector3): THREE.Vector3 {
      if (target) return target.copy(_sunOffset);
      return _sunOffset.clone();
    },
    getLightingPreset(): LightingPreset {
      return activePreset;
    },
    getVolumetricState(): VolumetricMountainUniformState | null {
      return lastVolumetricState;
    },
    forceSync(): void {
      lastConfigKey = '';
    },
    update(
      dt,
      camX,
      camZ,
      timeOfDay,
      weather,
      quality,
      carSpeed,
      carDrift,
      carX,
      carY,
      carZ,
      waterDepth = 0,
      isRealWorldScale = false,
      camY
    ) {
      volElapsed += Math.min(0.1, Math.max(0, dt));
      const configKey = `${timeOfDay}|${weather}|${quality}|${isRealWorldScale ? 1 : 0}`;
      const isRain = weather === 'rain' || weather === 'heavy_rain';
      const isHeavyRain = weather === 'heavy_rain';
      const isFog = weather === 'fog' || isHeavyRain;

      // Keep atmospheric sky dome centered on camera and safely inside camera.far for both maps
      const skyScale = isRealWorldScale ? 12000 : 1200;
      if (sky.scale.x !== skyScale) {
        sky.scale.setScalar(skyScale);
      }
      sky.position.set(camX, 0, camZ);

      if (configKey !== lastConfigKey) {
        lastConfigKey = configKey;

        const preset = computeLightingPreset(timeOfDay, weather);
        activePreset = preset;

        _sunDir.set(preset.sunDir.x, preset.sunDir.y, preset.sunDir.z);
        _sunOffset.set(
          preset.sunDir.x * preset.sunDistance,
          preset.sunDir.y * preset.sunDistance,
          preset.sunDir.z * preset.sunDistance
        );

        _targetSky.setHex(preset.skyHex);
        _targetFog.setHex(preset.fogHex);
        _targetSun.setHex(preset.sunColorHex);
        _targetHemiSky.setHex(preset.hemiSkyHex);
        _targetHemiGround.setHex(preset.hemiGroundHex);
        _targetRim.setHex(preset.rimColorHex);

        skyUniforms['sunPosition'].value.set(
          preset.skySunDir.x,
          preset.skySunDir.y,
          preset.skySunDir.z
        );
        skyUniforms['turbidity'].value = preset.skyTurbidity;
        skyUniforms['rayleigh'].value = preset.skyRayleigh;
        skyUniforms['mieCoefficient'].value = preset.skyMieCoeff;
        skyUniforms['mieDirectionalG'].value = preset.skyMieDirectionalG;
        sky.visible = preset.skyVisible;

        if (scene.background instanceof THREE.Color) {
          scene.background.copy(_targetSky);
        }
        if (scene.fog instanceof THREE.Fog) {
          scene.fog.color.copy(_targetFog);
          if (isRealWorldScale) {
            const urmiaFar =
              quality === 'low' ? 3200 : quality === 'medium' ? 5800 : quality === 'high' ? 9200 : 12500;
            scene.fog.near = isFog ? 35 : isRain ? 65 : 720;
            scene.fog.far = isFog ? 220 : isRain ? Math.min(480, urmiaFar) : urmiaFar;
          } else {
            const qualityFar =
              quality === 'low' ? 240 : quality === 'medium' ? 380 : quality === 'high' ? 540 : 760;
            scene.fog.near = isFog ? 18 : isRain ? 32 : 85;
            scene.fog.far = isFog ? 120 : isRain ? Math.min(220, qualityFar) : qualityFar;
          }
        }

        // Swap cached PMREM reflection dome to match current time-of-day sky palette
        if (currentEnvTime !== timeOfDay) {
          let envTex = envCache.get(timeOfDay);
          if (!envTex) {
            envTex = createOutdoorEnvironmentTexture(renderer, timeOfDay);
            envCache.set(timeOfDay, envTex);
          }
          scene.environment = envTex;
          currentEnvTime = timeOfDay;
        }

        sunLight.color.copy(_targetSun);
        sunLight.intensity = preset.sunIntensity;
        applyShadowConfig(preset);

        hemiLight.color.copy(_targetHemiSky);
        hemiLight.groundColor.copy(_targetHemiGround);
        hemiLight.intensity = preset.hemiIntensity;

        // Place cool sky fill rim opposite the sun for balanced warm-key / cool-shadow depth
        rimLight.color.copy(_targetRim);
        rimLight.intensity = preset.rimIntensity;
        rimLight.position.set(-_sunDir.x * 28, 13, -_sunDir.z * 28);

        scene.environmentIntensity = preset.envIntensity;
        renderer.toneMappingExposure = preset.exposure;

        // Puddle Roughness Map Shift: keep scalar roughness=1.0 so dry tarmac stays matte (~0.88)
        // while low-roughness wet puddles (0.025..0.06) expand naturally with weather and reflect sky tint!
        const puddleParams = computePuddleWeatherParams(weather);
        world.syncAsphaltWetness(
          puddleParams.roadRoughness,
          puddleParams.roadMetalness,
          puddleParams.envMapIntensity,
          puddleParams.puddleCoverage,
          _targetSky
        );

        for (const wm of world.windowMaterials) {
          wm.emissiveIntensity = preset.windowGlow;
        }
        world.lampBulbMaterial.emissiveIntensity = preset.lampGlow;
      }

      // Update Falling Rain Streaks
      rainLines.visible = isRain;
      if (isRain) {
        const baseCount = quality === 'low' ? 350 : quality === 'medium' ? 850 : quality === 'high' ? 1400 : 2100;
        const activeCount = Math.min(MAX_RAIN, isHeavyRain ? baseCount : Math.round(baseCount * 0.65));
        rainGeo.setDrawRange(0, activeCount * 2);

        const fallSpeed = isHeavyRain ? 29.0 : 22.0;
        const arr = posAttr.array as Float32Array;
        for (let i = 0; i < activeCount; i++) {
          let oy = rainSeeds[i * 3 + 1] - fallSpeed * dt;
          if (oy < 0.2) oy += 24.0;
          rainSeeds[i * 3 + 1] = oy;

          const wx = camX + rainSeeds[i * 3];
          const wz = camZ + rainSeeds[i * 3 + 2];

          const idx = i * 6;
          arr[idx] = wx;
          arr[idx + 1] = oy;
          arr[idx + 2] = wz;
          arr[idx + 3] = wx - (isHeavyRain ? 0.18 : 0.09);
          arr[idx + 4] = oy - 0.85;
          arr[idx + 5] = wz - 0.07;
        }
        posAttr.needsUpdate = true;
      }

      // Pooled Drift Smoke / Wet Spray / River & Flood Splash
      const inWater = waterDepth > 0.05;
      if (inWater) {
        smokeMat.color.setHex(0xe6f4ff);
        smokeMat.opacity = 0.48;
      } else {
        smokeMat.color.setHex(0xd8dee6);
        smokeMat.opacity = 0.36;
      }

      const shouldEmit =
        carDrift > 0.24 ||
        (isRain && Math.abs(carSpeed) > 14) ||
        (inWater && Math.abs(carSpeed) > 1.8);
      if (shouldEmit) {
        const rate = inWater
          ? (waterDepth > 0.14 ? 42 : 26)
          : carDrift > 0.24
            ? 28
            : 16;
        smokeSpawnAccum += dt * rate;
        while (smokeSpawnAccum >= 1) {
          smokeSpawnAccum -= 1;
          const idx = smokeCursor;
          smokeCursor = (smokeCursor + 1) % SMOKE_POOL;
          const sideSpread = inWater ? 1.85 : 1.4;
          smokePos[idx * 3] = carX + (Math.random() - 0.5) * sideSpread;
          smokePos[idx * 3 + 1] = carY + (inWater ? 0.32 + Math.random() * 0.25 : 0.24);
          smokePos[idx * 3 + 2] = carZ + (Math.random() - 0.5) * sideSpread;
          smokeAge[idx] = 0;
        }
      }

      let activeSmoke = 0;
      for (let i = 0; i < SMOKE_POOL; i++) {
        const age = smokeAge[i];
        if (age <= 0.85) {
          activeSmoke++;
          smokeAge[i] = age + dt;
          const t = age / 0.85;
          const s = (0.35 + t * 1.4) * (1 - t * 0.25);
          _dummy.position.set(smokePos[i * 3], smokePos[i * 3 + 1] + t * 0.9, smokePos[i * 3 + 2]);
          _dummy.scale.setScalar(s);
          _dummy.rotation.set(t * 2, t * 1.5, 0);
          _dummy.updateMatrix();
          smokeInst.setMatrixAt(i, _dummy.matrix);
        } else if (smokeInst.visible) {
          _dummy.scale.setScalar(0.0001);
          _dummy.position.set(0, -100, 0);
          _dummy.updateMatrix();
          smokeInst.setMatrixAt(i, _dummy.matrix);
        }
      }
      if (activeSmoke > 0 || smokeInst.visible) {
        smokeInst.instanceMatrix.needsUpdate = true;
      }
      smokeInst.visible = activeSmoke > 0;

      // Update drifting volumetric mountain fog banks & crepuscular sun rays
      lastVolumetricState = volumetricMountains.update(
        volElapsed,
        camX,
        typeof camY === 'number' ? camY : carY + 2.4,
        camZ,
        _sunDir,
        timeOfDay,
        weather,
        isRealWorldScale
      );
    },
    dispose() {
      volumetricMountains.dispose();
      rainGeo.dispose();
      rainMat.dispose();
      smokeGeo.dispose();
      smokeMat.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
      for (const tex of envCache.values()) {
        if (tex !== scene.environment) {
          tex.dispose();
        }
      }
      envCache.clear();
    },
  };
}
