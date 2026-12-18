import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import type { GraphicsQuality, TimeOfDayPreset, WeatherMode } from '../types/game';
import type { OpenWorldRig } from '../world/buildOpenWorld';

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
    carZ: number
  ) => void;
  dispose: () => void;
}

const _targetSky = new THREE.Color();
const _targetFog = new THREE.Color();
const _targetSun = new THREE.Color();
const _targetHemiSky = new THREE.Color();
const _targetHemiGround = new THREE.Color();
const _sunDir = new THREE.Vector3();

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
  sky.scale.setScalar(4500);
  scene.add(sky);

  const skyUniforms = sky.material.uniforms;
  skyUniforms['turbidity'].value = 6.5;
  skyUniforms['rayleigh'].value = 2.0;
  skyUniforms['mieCoefficient'].value = 0.005;
  skyUniforms['mieDirectionalG'].value = 0.8;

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

  return {
    update(dt, camX, camZ, timeOfDay, weather, quality, carSpeed, carDrift, carX, carY, carZ) {
      const configKey = `${timeOfDay}|${weather}|${quality}`;
      const isRain = weather === 'rain' || weather === 'heavy_rain';
      const isHeavyRain = weather === 'heavy_rain';
      const isOvercast = weather === 'cloudy' || weather === 'fog' || isRain;
      const isFog = weather === 'fog' || isHeavyRain;

      if (configKey !== lastConfigKey) {
        lastConfigKey = configKey;

        let sunInt = 2.0;
        let hemiInt = 0.55;
        let rimInt = 0.42;
        let winGlow = 0.08;
        let lampGlow = 0.12;
        let exposure = 1.05;
        let elevDeg = 46;
        let azimDeg = 135;

        if (timeOfDay === 'sunrise') {
          elevDeg = 8;
          azimDeg = 85;
          _targetSky.setHex(isOvercast ? 0x7b7882 : 0xde9d74);
          _targetFog.setHex(isOvercast ? 0x7a7882 : 0xe2a882);
          _targetSun.setHex(0xffb578);
          _targetHemiSky.setHex(0xf6be98);
          _targetHemiGround.setHex(0x52464b);
          sunInt = isRain ? 0.9 : 1.75;
          hemiInt = 0.5;
          winGlow = 0.85;
          lampGlow = 1.4;
          exposure = 1.02;
        } else if (timeOfDay === 'day') {
          elevDeg = isOvercast ? 34 : 46;
          azimDeg = 142;
          _targetSky.setHex(isOvercast ? 0x8291a1 : 0x95b8db);
          _targetFog.setHex(isOvercast ? 0x80909f : 0x9abbd9);
          _targetSun.setHex(isOvercast ? 0xdde5ed : 0xfff0d4);
          _targetHemiSky.setHex(0xa8c8ea);
          _targetHemiGround.setHex(0x665e55);
          sunInt = isHeavyRain ? 0.78 : isRain ? 0.98 : isOvercast ? 1.25 : 1.92;
          hemiInt = isOvercast ? 0.62 : 0.48;
          winGlow = isOvercast ? 0.42 : 0.06;
          lampGlow = isOvercast ? 0.85 : 0.1;
          exposure = isRain ? 0.92 : 0.96;
        } else if (timeOfDay === 'sunset') {
          elevDeg = 5.5;
          azimDeg = -115;
          _targetSky.setHex(isOvercast ? 0x675863 : 0xd88358);
          _targetFog.setHex(isOvercast ? 0x63555f : 0xd48058);
          _targetSun.setHex(0xff9448);
          _targetHemiSky.setHex(0xf0a678);
          _targetHemiGround.setHex(0x4a3b47);
          sunInt = isRain ? 0.82 : 1.78;
          hemiInt = 0.46;
          rimInt = 0.55;
          winGlow = 1.3;
          lampGlow = 2.0;
          exposure = 0.98;
        } else {
          elevDeg = -6;
          azimDeg = 120;
          _targetSky.setHex(isOvercast ? 0x070b13 : 0x0d1626);
          _targetFog.setHex(isOvercast ? 0x080d16 : 0x0f1a2d);
          _targetSun.setHex(0x88b0ea);
          _targetHemiSky.setHex(0x2d4368);
          _targetHemiGround.setHex(0x141820);
          sunInt = 0.54;
          hemiInt = 0.36;
          rimInt = 0.28;
          winGlow = 2.4;
          lampGlow = 3.4;
          exposure = 1.08;
        }

        const phi = THREE.MathUtils.degToRad(90 - elevDeg);
        const theta = THREE.MathUtils.degToRad(azimDeg);
        _sunDir.setFromSphericalCoords(1, phi, theta);
        skyUniforms['sunPosition'].value.copy(_sunDir);
        skyUniforms['turbidity'].value = isOvercast ? 10 : timeOfDay === 'sunset' ? 8.5 : 1.4;
        skyUniforms['rayleigh'].value = timeOfDay === 'night' ? 0.2 : isOvercast ? 0.8 : 0.48;
        skyUniforms['mieCoefficient'].value = isOvercast ? 0.008 : 0.0012;
        skyUniforms['mieDirectionalG'].value = 0.72;
        // Clear daytime horizon looks crispest with rich azure sky background + fog; Sky shader handles sunset/sunrise golden glow
        sky.visible = timeOfDay === 'sunrise' || timeOfDay === 'sunset';

        if (scene.background instanceof THREE.Color) {
          scene.background.copy(_targetSky);
        }
        if (scene.fog instanceof THREE.Fog) {
          scene.fog.color.copy(_targetFog);
          const qualityFar =
            quality === 'low' ? 240 : quality === 'medium' ? 380 : quality === 'high' ? 540 : 760;
          scene.fog.near = isFog ? 18 : isRain ? 32 : 85;
          scene.fog.far = isFog ? 120 : isRain ? Math.min(220, qualityFar) : qualityFar;
        }

        sunLight.color.copy(_targetSun);
        sunLight.intensity = sunInt;
        hemiLight.color.copy(_targetHemiSky);
        hemiLight.groundColor.copy(_targetHemiGround);
        hemiLight.intensity = hemiInt;
        rimLight.intensity = rimInt;
        renderer.toneMappingExposure = exposure;

        // Wet Asphalt PBR Specular/Roughness Shift
        world.roadMaterial.roughness = isHeavyRain ? 0.12 : isRain ? 0.19 : 0.84;
        world.roadMaterial.metalness = isHeavyRain ? 0.38 : isRain ? 0.28 : 0.08;
        world.roadMaterial.envMapIntensity = isRain ? 1.9 : 0.9;
        world.roadMaterial.needsUpdate = true;

        for (const wm of world.windowMaterials) {
          wm.emissiveIntensity = winGlow;
        }
        world.lampBulbMaterial.emissiveIntensity = lampGlow;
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

      // Pooled Drift Smoke / Wet Tire Spray
      const shouldEmit = carDrift > 0.24 || (isRain && Math.abs(carSpeed) > 14);
      if (shouldEmit) {
        smokeSpawnAccum += dt * (carDrift > 0.24 ? 26 : 16);
        while (smokeSpawnAccum >= 1) {
          smokeSpawnAccum -= 1;
          const idx = smokeCursor;
          smokeCursor = (smokeCursor + 1) % SMOKE_POOL;
          smokePos[idx * 3] = carX + (Math.random() - 0.5) * 1.4;
          smokePos[idx * 3 + 1] = carY + 0.24;
          smokePos[idx * 3 + 2] = carZ + (Math.random() - 0.5) * 1.4;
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
    },
    dispose() {
      rainGeo.dispose();
      rainMat.dispose();
      smokeGeo.dispose();
      smokeMat.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
    },
  };
}
