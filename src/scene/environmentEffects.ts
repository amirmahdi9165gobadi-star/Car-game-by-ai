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
    carZ: number,
    waterDepth?: number,
    isRealWorldScale?: boolean
  ) => void;
  dispose: () => void;
}

const _targetSky = new THREE.Color();
const _targetFog = new THREE.Color();
const _targetSun = new THREE.Color();
const _targetHemiSky = new THREE.Color();
const _targetHemiGround = new THREE.Color();
const _sunDir = new THREE.Vector3();

/**
 * Natural outdoor sky + warm horizon + muted asphalt/earth ground PMREM cube map.
 * Avoids the white ceiling softbox hotspots of RoomEnvironment that make cars look plastic.
 */
export function createOutdoorEnvironmentTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(50, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {},
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        float y = vDir.y;
        vec3 zenith = vec3(0.27, 0.50, 0.78);
        vec3 skyMid = vec3(0.56, 0.74, 0.90);
        vec3 horizon = vec3(0.84, 0.87, 0.90);
        vec3 ground = vec3(0.22, 0.21, 0.19);
        vec3 darkEarth = vec3(0.11, 0.11, 0.10);

        vec3 col;
        if (y >= 0.0) {
          float h = smoothstep(0.0, 0.28, y);
          float z = smoothstep(0.22, 0.88, y);
          col = mix(horizon, skyMid, h);
          col = mix(col, zenith, z);
          // Subtle soft directional sun scatter rather than sharp white box
          vec3 sunDir = normalize(vec3(0.52, 0.68, -0.35));
          float sunDot = max(0.0, dot(vDir, sunDir));
          col += vec3(1.0, 0.94, 0.82) * pow(sunDot, 22.0) * 0.45;
        } else {
          float g = smoothstep(0.0, -0.38, y);
          col = mix(horizon * 0.68, ground, smoothstep(0.0, -0.09, y));
          col = mix(col, darkEarth, g);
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
      isRealWorldScale = false
    ) {
      const configKey = `${timeOfDay}|${weather}|${quality}|${isRealWorldScale ? 1 : 0}`;
      const isRain = weather === 'rain' || weather === 'heavy_rain';
      const isHeavyRain = weather === 'heavy_rain';
      const isOvercast = weather === 'cloudy' || weather === 'fog' || isRain;
      const isFog = weather === 'fog' || isHeavyRain;

      if (configKey !== lastConfigKey) {
        lastConfigKey = configKey;

        let sunInt = 1.62;
        let hemiInt = 0.56;
        let rimInt = 0.24;
        let winGlow = 0.08;
        let lampGlow = 0.12;
        let exposure = 0.90;
        let envInt = 0.52;
        let elevDeg = 46;
        let azimDeg = 135;

        if (timeOfDay === 'sunrise') {
          elevDeg = 10;
          azimDeg = 85;
          _targetSky.setHex(isOvercast ? 0x7b7882 : 0xde9d74);
          _targetFog.setHex(isOvercast ? 0x7a7882 : 0xe2a882);
          _targetSun.setHex(0xffb578);
          _targetHemiSky.setHex(0xf6be98);
          _targetHemiGround.setHex(0x52464b);
          sunInt = isRain ? 0.85 : 1.50;
          hemiInt = 0.52;
          rimInt = 0.26;
          winGlow = 0.85;
          lampGlow = 1.4;
          exposure = 0.94;
          envInt = 0.48;
        } else if (timeOfDay === 'day') {
          elevDeg = isOvercast ? 34 : 46;
          azimDeg = 142;
          _targetSky.setHex(isOvercast ? 0x8291a1 : 0x92b6da);
          _targetFog.setHex(isOvercast ? 0x80909f : 0x98b9d8);
          _targetSun.setHex(isOvercast ? 0xdde5ed : 0xfff1d8);
          _targetHemiSky.setHex(0x9ec2e6);
          _targetHemiGround.setHex(0x5c544a);
          sunInt = isHeavyRain ? 0.72 : isRain ? 0.92 : isOvercast ? 1.18 : 1.62;
          hemiInt = isOvercast ? 0.62 : 0.56;
          rimInt = 0.24;
          winGlow = isOvercast ? 0.42 : 0.06;
          lampGlow = isOvercast ? 0.85 : 0.1;
          exposure = isRain ? 0.88 : 0.90;
          envInt = isOvercast ? 0.42 : 0.52;
        } else if (timeOfDay === 'sunset') {
          elevDeg = 7.5;
          azimDeg = -115;
          _targetSky.setHex(isOvercast ? 0x675863 : 0xd88358);
          _targetFog.setHex(isOvercast ? 0x63555f : 0xd48058);
          _targetSun.setHex(0xff9448);
          _targetHemiSky.setHex(0xf0a678);
          _targetHemiGround.setHex(0x4a3b47);
          sunInt = isRain ? 0.78 : 1.52;
          hemiInt = 0.48;
          rimInt = 0.34;
          winGlow = 1.3;
          lampGlow = 2.0;
          exposure = 0.92;
          envInt = 0.44;
        } else {
          elevDeg = -6;
          azimDeg = 120;
          _targetSky.setHex(isOvercast ? 0x070b13 : 0x0d1626);
          _targetFog.setHex(isOvercast ? 0x080d16 : 0x0f1a2d);
          _targetSun.setHex(0x88b0ea);
          _targetHemiSky.setHex(0x2d4368);
          _targetHemiGround.setHex(0x141820);
          sunInt = 0.52;
          hemiInt = 0.38;
          rimInt = 0.22;
          winGlow = 2.4;
          lampGlow = 3.4;
          exposure = 1.04;
          envInt = 0.28;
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
          if (isRealWorldScale) {
            const urmiaFar =
              quality === 'low' ? 3200 : quality === 'medium' ? 5800 : quality === 'high' ? 9200 : 12500;
            scene.fog.near = isFog ? 35 : isRain ? 65 : 760;
            scene.fog.far = isFog ? 220 : isRain ? Math.min(480, urmiaFar) : urmiaFar;
          } else {
            const qualityFar =
              quality === 'low' ? 240 : quality === 'medium' ? 380 : quality === 'high' ? 540 : 760;
            scene.fog.near = isFog ? 18 : isRain ? 32 : 85;
            scene.fog.far = isFog ? 120 : isRain ? Math.min(220, qualityFar) : qualityFar;
          }
        }

        sunLight.color.copy(_targetSun);
        sunLight.intensity = sunInt;
        hemiLight.color.copy(_targetHemiSky);
        hemiLight.groundColor.copy(_targetHemiGround);
        hemiLight.intensity = hemiInt;
        rimLight.intensity = rimInt;
        scene.environmentIntensity = envInt;
        renderer.toneMappingExposure = exposure;

        // Wet Asphalt PBR Specular/Roughness Shift
        world.roadMaterial.roughness = isHeavyRain ? 0.14 : isRain ? 0.22 : 0.86;
        world.roadMaterial.metalness = isHeavyRain ? 0.34 : isRain ? 0.24 : 0.06;
        world.roadMaterial.envMapIntensity = isRain ? 1.25 : 0.45;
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
