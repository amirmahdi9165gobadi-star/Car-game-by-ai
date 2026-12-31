import * as THREE from 'three';
import type { TimeOfDayPreset, VehicleId, WeatherMode } from '../types/game';

export interface ExhaustPipeAnchor {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface ExhaustFlameInput {
  /** Signed or unsigned car speed in m/s (1 m/s = 3.6 km/h). */
  speedMs: number;
  /** Throttle input intensity (0..1). */
  throttle: number;
  /** True when braking or handbraking. */
  braking: boolean;
  /** Lateral drift slip magnitude (0..1+). */
  driftSlip: number;
  /** Elapsed game time in seconds for living flicker & shock diamonds. */
  elapsed: number;
  /** Optional explicit backfire/shift/nitro surge (0..1). */
  surge?: number;
}

export interface ExhaustFlameState {
  /** Overall emissive HDR intensity multiplier (0.45..1.9). */
  intensity: number;
  /** Relative jet plume length scale along -Z (0.35..1.85). */
  lengthScale: number;
  /** Blend factor toward incandescent cyan-blue plasma core (0..1). */
  blueCoreMix: number;
  /** Animated high-frequency flicker coefficient (0.75..1.25). */
  flicker: number;
  /** Local dynamic PointLight intensity casting flickering orange glow onto diffuser & wet road. */
  lightIntensity: number;
  /** Whether trailing glowing ember sparks are actively bursting behind the pipes. */
  showEmbers: boolean;
}

export interface BloomSettings {
  strength: number;
  radius: number;
  threshold: number;
}

/**
 * Pure helper solving HDR bloom parameters tailored to lighting preset and active flame surge.
 */
export function computeBloomParams(
  timeOfDay: TimeOfDayPreset,
  weather: WeatherMode,
  flameIntensity = 0
): BloomSettings {
  const flameBoost = Math.max(0, Math.min(1.5, flameIntensity)) * 0.06;
  const isWet = weather === 'rain' || weather === 'heavy_rain';

  if (timeOfDay === 'night') {
    return {
      strength: Math.min(0.62, 0.44 + flameBoost + (isWet ? 0.04 : 0)),
      radius: 0.65,
      threshold: 0.92,
    };
  }
  if (timeOfDay === 'sunset' || timeOfDay === 'sunrise') {
    // High threshold keeps sunlit sky & banners crisp while true HDR flames (3.0–6.5+) bloom lushly
    return {
      strength: Math.min(0.50, 0.34 + flameBoost + (isWet ? 0.03 : 0)),
      radius: 0.58,
      threshold: 1.18,
    };
  }
  // Bright daytime: high threshold so sky/concrete stay clean while HDR flames still pop
  return {
    strength: Math.min(0.42, 0.28 + flameBoost),
    radius: 0.52,
    threshold: 1.38,
  };
}

/**
 * Pure helper computing exact rear exhaust tip positions in local vehicle space
 * (front faces +Z, rear exhaust exits backward along -Z).
 */
export function getVehicleExhaustAnchors(
  vehicleId: VehicleId,
  rearZ: number,
  groundY: number,
  halfWidth: number
): ExhaustPipeAnchor[] {
  const tipZ = rearZ + 0.04;

  if (vehicleId === 'ferrari_458') {
    // Iconic Ferrari 458 Italia triple central exhaust cluster right above the diffuser strakes
    const y = groundY + 0.345;
    return [
      { x: -0.112, y, z: tipZ, radius: 0.056 },
      { x: 0.0, y: y + 0.008, z: tipZ - 0.012, radius: 0.062 },
      { x: 0.112, y, z: tipZ, radius: 0.056 },
    ];
  }

  if (vehicleId === 'superbike_r') {
    return [
      { x: -0.16, y: groundY + 0.72, z: tipZ + 0.12, radius: 0.042 },
      { x: 0.16, y: groundY + 0.72, z: tipZ + 0.12, radius: 0.042 },
    ];
  }

  if (vehicleId === 'boxy_sedan' || vehicleId === 'city_saloon') {
    return [{ x: Math.min(0.52, halfWidth * 0.56), y: groundY + 0.24, z: tipZ + 0.04, radius: 0.042 }];
  }

  // Twin rear performance exhausts for supercars, muscle, coupes, rally, SUVs, pickups
  const spread = Math.max(0.28, Math.min(0.62, halfWidth * 0.54));
  const y = groundY + (vehicleId === 'executive_suv' || vehicleId === 'pickup_4x4' ? 0.38 : 0.29);
  return [
    { x: -spread, y, z: tipZ + 0.04, radius: 0.046 },
    { x: spread, y, z: tipZ + 0.04, radius: 0.046 },
  ];
}

/**
 * Computes yaw-invariant local chassis bounds relative to vehicleRoot.
 * Multiplying invRoot * obj.matrixWorld BEFORE transforming the geometry Box3
 * prevents world-space AABB corner inflation when parked on diagonal streets (e.g. 45 deg).
 */
export function computeLocalChassisBounds(
  vehicleRoot: THREE.Object3D,
  skip?: (obj: THREE.Mesh) => boolean
): THREE.Box3 {
  vehicleRoot.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  const meshBox = new THREE.Box3();
  const invRoot = vehicleRoot.matrixWorld.clone().invert();
  const relMat = new THREE.Matrix4();

  vehicleRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (skip && skip(obj)) return;
    if (obj.name.toLowerCase().includes('shadow')) return;
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    if (!obj.geometry.boundingBox) return;

    relMat.multiplyMatrices(invRoot, obj.matrixWorld);
    meshBox.copy(obj.geometry.boundingBox).applyMatrix4(relMat);
    if (meshBox.max.y - meshBox.min.y < 0.03 && meshBox.max.y < 0.08) return; // ignore flat ground shadow card
    bounds.union(meshBox);
  });

  return bounds;
}

/**
 * Pure helper driving animated HDR exhaust flame intensity, length, Mach-diamond
 * cyan-blue core mix, and flickering firelight radiance.
 */
export function computeExhaustFlameState(input: ExhaustFlameInput): ExhaustFlameState {
  const speedMs = Math.abs(Number.isFinite(input.speedMs) ? input.speedMs : 0);
  const throttle = Math.max(0, Math.min(1, Number.isFinite(input.throttle) ? input.throttle : 0));
  const drift = Math.max(0, Math.min(1.2, Number.isFinite(input.driftSlip) ? input.driftSlip : 0));
  const surge = Math.max(0, Math.min(1, Number.isFinite(input.surge) ? (input.surge as number) : 0));
  const t = Number.isFinite(input.elapsed) ? input.elapsed : 0;

  // Multi-harmonic organic combustion flicker (never looks robotic or frozen)
  const f1 = Math.sin(t * 34.0);
  const f2 = Math.sin(t * 53.7 + 1.3);
  const f3 = Math.cos(t * 19.3 + 2.7);
  const flicker = 0.88 + 0.14 * (f1 * 0.5 + f2 * 0.3 + f3 * 0.2);

  // Tuned idle/overrun pilot pulse ensures glowing emissive flames & bloom are visibly alive even parked
  const idlePop = 0.14 * Math.pow(Math.max(0, Math.sin(t * 4.2) * Math.cos(t * 1.9 + 0.4)), 2.0);
  const speedFactor = Math.min(1, speedMs / 36);
  const driveEnergy = Math.min(
    1.25,
    throttle * 0.72 + speedFactor * 0.42 + drift * 0.35 + surge * 0.65
  );

  const rawIntensity = (0.72 + idlePop + driveEnergy * 0.88) * flicker;
  const intensity = Math.max(0.45, Math.min(1.9, rawIntensity));

  const lengthScale = Math.max(
    0.42,
    Math.min(1.85, (0.58 + idlePop * 1.15 + driveEnergy * 0.96) * (0.9 + 0.15 * f1))
  );

  const blueCoreMix = Math.max(
    0.18,
    Math.min(0.95, 0.28 + throttle * 0.34 + speedFactor * 0.22 + surge * 0.28 + (input.braking ? 0.08 : 0))
  );

  const lightIntensity = Math.max(0.8, Math.min(5.2, intensity * 2.15));
  const showEmbers = intensity > 0.68;

  return {
    intensity,
    lengthScale,
    blueCoreMix,
    flicker,
    lightIntensity,
    showEmbers,
  };
}

/**
 * Builds a single merged BufferGeometry of crossed tapered curved flame ribbons +
 * concentric volumetric cone shells for all exhaust pipes (1 total draw call!).
 */
function buildMergedExhaustFlamesGeometry(anchors: ExhaustPipeAnchor[]): THREE.BufferGeometry {
  const radialSegs = 14;
  const heightSegs = 10;
  // 3 concentric shells per pipe: tight inner plasma core (0), fiery amber tongue (1), soft crimson corona (2)
  const shells = [
    { layer: 0, radMul: 0.52, lenMul: 0.58 },
    { layer: 1, radMul: 0.78, lenMul: 0.92 },
    { layer: 2, radMul: 1.06, lenMul: 1.15 },
  ];

  const vertsPerShell = (radialSegs + 1) * (heightSegs + 1);
  const idxPerShell = radialSegs * heightSegs * 6;
  const totalShells = anchors.length * shells.length;

  const positions = new Float32Array(totalShells * vertsPerShell * 3);
  const uvs = new Float32Array(totalShells * vertsPerShell * 2);
  const layers = new Float32Array(totalShells * vertsPerShell);
  const seeds = new Float32Array(totalShells * vertsPerShell);
  const indices = new Uint32Array(totalShells * idxPerShell);

  let vCursor = 0;
  let iCursor = 0;

  for (let pIdx = 0; pIdx < anchors.length; pIdx++) {
    const pipe = anchors[pIdx];
    const seed = pIdx * 1.73 + 0.5;
    // Gentle outward fan keeps the Ferrari's 3 central jets crisply separated
    const splayX = anchors.length === 3 ? (pIdx - 1) * 0.055 : 0;

    for (const sh of shells) {
      const baseV = vCursor;
      const baseLen = 0.44 * sh.lenMul;
      const baseRad = pipe.radius * sh.radMul;

      for (let iy = 0; iy <= heightSegs; iy++) {
        const v = iy / heightSegs; // 0 = exhaust exit lip, 1 = flame tip trailing backward (-Z)
        const swell = Math.sin(Math.pow(v, 0.48) * Math.PI);
        const taper = Math.pow(1.0 - v, 0.72);
        const ringR = baseRad * (0.62 * (1.0 - v) + 0.52 * swell * taper + 0.03);
        const z = pipe.z - v * baseLen;
        const cx = pipe.x + splayX * v;
        const cy = pipe.y + v * v * 0.05;

        for (let ix = 0; ix <= radialSegs; ix++) {
          const u = ix / radialSegs;
          const ang = u * Math.PI * 2;
          positions[vCursor * 3] = cx + Math.cos(ang) * ringR;
          positions[vCursor * 3 + 1] = cy + Math.sin(ang) * ringR;
          positions[vCursor * 3 + 2] = z;

          uvs[vCursor * 2] = u;
          uvs[vCursor * 2 + 1] = v;
          layers[vCursor] = sh.layer;
          seeds[vCursor] = seed;
          vCursor++;
        }
      }

      for (let iy = 0; iy < heightSegs; iy++) {
        for (let ix = 0; ix < radialSegs; ix++) {
          const a = baseV + iy * (radialSegs + 1) + ix;
          const b = a + 1;
          const c = a + (radialSegs + 1);
          const d = c + 1;
          indices[iCursor++] = a;
          indices[iCursor++] = b;
          indices[iCursor++] = c;
          indices[iCursor++] = b;
          indices[iCursor++] = d;
          indices[iCursor++] = c;
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aLayer', new THREE.BufferAttribute(layers, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

export interface ExhaustFlameRig {
  readonly group: THREE.Group;
  /** Re-anchors exhaust flames flush onto the active vehicle's real rear exhaust tips. */
  attachToVehicle: (vehicleId: VehicleId, vehicleRoot: THREE.Object3D | null) => void;
  /** Updates HDR emissive flames, shock diamonds, sparks, and dynamic orange diffuser light. */
  update: (dt: number, input: ExhaustFlameInput) => ExhaustFlameState;
  dispose: () => void;
}

/**
 * Creates a multi-layer HDR emissive exhaust flame & glowing ember spark rig
 * that attaches directly to the active player vehicle (inheriting suspension pitch/roll,
 * staying razor sharp inside camera motion blur, and reflecting cleanly inside wet puddles).
 */
export function createExhaustFlameRig(): ExhaustFlameRig {
  const group = new THREE.Group();
  group.name = 'exhaust-flames-rig';

  const uTime = { value: 0 };
  const uIntensity = { value: 0.9 };
  const uLengthScale = { value: 0.85 };
  const uBlueCoreMix = { value: 0.42 };

  const flameMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false, // Emit true linear HDR (> 1.0) so bloom creates luscious fiery halos!
    fog: false,
    uniforms: {
      uTime,
      uIntensity,
      uLengthScale,
      uBlueCoreMix,
    },
    vertexShader: `
      attribute float aLayer;
      attribute float aSeed;
      uniform float uTime;
      uniform float uLengthScale;
      varying vec2 vUv;
      varying float vLayer;
      varying float vSeed;

      void main() {
        vUv = uv;
        vLayer = aLayer;
        vSeed = aSeed;

        vec3 p = position;
        float dist = vUv.y;
        // Stretch jet backward dynamically along local -Z with throttle/speed surge
        float stretch = 0.35 + uLengthScale * 0.85;
        p.z += (p.z) * 0.0; // anchor unchanged relative to group origin
        // Apply flame flutter around the plume axis
        float swayX = sin( uTime * 38.0 + dist * 9.0 + aSeed * 3.1 ) * 0.018 * dist;
        float swayY = cos( uTime * 44.0 + dist * 11.0 + aSeed * 2.3 ) * 0.014 * dist;
        float puff = 1.0 + 0.14 * sin( uTime * 29.0 - dist * 14.0 + aSeed );
        p.x += swayX * puff;
        p.y += swayY * puff + dist * dist * 0.022; // Slight natural buoyancy curl upward at the tail!
        // Scale flame tip length outward from exhaust nozzle (compact at idle, roaring at full throttle)
        p.z -= dist * 0.56 * ( stretch - 0.58 );

        gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 );
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uBlueCoreMix;
      varying vec2 vUv;
      varying float vLayer;
      varying float vSeed;

      float flameHash( vec2 p ) {
        return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 );
      }

      float flameNoise( vec2 p ) {
        vec2 i = floor( p );
        vec2 f = fract( p );
        vec2 u = f * f * ( 3.0 - 2.0 * f );
        return mix(
          mix( flameHash( i ), flameHash( i + vec2( 1.0, 0.0 ) ), u.x ),
          mix( flameHash( i + vec2( 0.0, 1.0 ) ), flameHash( i + vec2( 1.0, 1.0 ) ), u.x ),
          u.y
        );
      }

      void main() {
        // Turbulent flame tongues rushing backward toward -Z
        vec2 nUv = vec2( vUv.x * 5.0 + vSeed, vUv.y * 4.5 - uTime * 11.5 );
        float n1 = flameNoise( nUv );
        float n2 = flameNoise( nUv * 2.15 + vec2( uTime * 3.2, -uTime * 15.0 ) );
        float turb = n1 * 0.62 + n2 * 0.38;

        // Sharp nozzle ignition, roaring turbulent lick toward the tapered tail
        float headFade = smoothstep( 0.0, 0.05, vUv.y );
        float tailCut = 1.0 - smoothstep( 0.48, 0.99, vUv.y - ( turb - 0.48 ) * 0.44 );
        float alpha = headFade * tailCut;

        // Supersonic Mach shock-diamond rings along the inner core
        float diamond = pow( max( 0.0, sin( vUv.y * 20.0 - uTime * 28.0 + vSeed ) ), 3.0 );

        vec3 hdrCol = vec3( 0.0 );
        if ( vLayer < 0.5 ) {
          // Layer 0: Crisp incandescent cyan-blue / golden-white plasma core (rich saturation, never flat cream)
          vec3 hotBlue = vec3( 0.85, 2.2, 4.6 );
          vec3 hotGold = vec3( 3.8, 2.35, 0.62 );
          hdrCol = mix( hotGold, hotBlue, uBlueCoreMix * ( 1.0 - vUv.y * 0.78 ) );
          hdrCol *= ( 1.0 + diamond * 0.65 );
          alpha *= 0.92;
        } else if ( vLayer < 1.5 ) {
          // Layer 1: Rich fiery orange-amber flame tongue tapering to deep ember red
          vec3 rootAmber = vec3( 3.2, 1.05, 0.12 );
          vec3 tipFire = vec3( 2.2, 0.24, 0.02 );
          hdrCol = mix( rootAmber, tipFire, smoothstep( 0.10, 0.85, vUv.y ) );
          alpha *= 0.72 * ( 0.68 + turb * 0.56 );
        } else {
          // Layer 2: Translucent deep crimson-orange heat corona that blooms warmly
          vec3 corona = mix( vec3( 1.65, 0.38, 0.04 ), vec3( 1.1, 0.10, 0.01 ), vUv.y );
          hdrCol = corona;
          alpha *= 0.36 * ( 0.55 + turb * 0.65 );
        }

        if ( alpha < 0.015 ) discard;
        gl_FragColor = vec4( hdrCol * alpha * uIntensity, 1.0 );
      }
    `,
  });

  let currentGeo: THREE.BufferGeometry | null = null;
  let flameMesh: THREE.Mesh | null = null;
  let currentAnchors: ExhaustPipeAnchor[] = [];

  // Dynamic local orange point light illuminating the Ferrari rear diffuser, chrome rings & wet puddle!
  const flameLight = new THREE.PointLight(0xff7824, 1.8, 7.8, 1.9);
  flameLight.castShadow = false;
  flameLight.position.set(0, 0.34, -2.55);
  group.add(flameLight);

  // Lightweight HDR glowing ember spark burst (1 Points draw call!)
  const EMBER_COUNT = 28;
  const emberPos = new Float32Array(EMBER_COUNT * 3);
  const emberAge = new Float32Array(EMBER_COUNT);
  const emberVel = new Float32Array(EMBER_COUNT * 3);
  const emberGeo = new THREE.BufferGeometry();
  const emberPosAttr = new THREE.BufferAttribute(emberPos, 3);
  emberGeo.setAttribute('position', emberPosAttr);

  const uEmberOpacity = { value: 0.9 };
  const emberMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
    uniforms: {
      uOpacity: uEmberOpacity,
    },
    vertexShader: `
      void main() {
        vec4 mvPos = modelViewMatrix * vec4( position, 1.0 );
        gl_PointSize = clamp( 44.0 / max( 1.0, -mvPos.z ), 2.0, 14.0 );
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      void main() {
        float d = length( gl_PointCoord - vec2( 0.5 ) );
        float glow = smoothstep( 0.5, 0.04, d );
        float core = smoothstep( 0.22, 0.0, d );
        vec3 col = mix( vec3( 3.2, 0.85, 0.08 ), vec3( 5.0, 3.2, 1.2 ), core );
        if ( glow < 0.01 ) discard;
        gl_FragColor = vec4( col * glow * glow * uOpacity, 1.0 );
      }
    `,
  });
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.frustumCulled = false;
  group.add(emberPoints);

  for (let i = 0; i < EMBER_COUNT; i++) {
    emberAge[i] = 99;
    emberPos[i * 3 + 1] = -999;
  }

  let attachedRoot: THREE.Object3D | null = null;
  let attachedVehicleId: VehicleId | null = null;
  let spawnCursor = 0;
  let spawnAccum = 0;

  const attachToVehicle = (vehicleId: VehicleId, vehicleRoot: THREE.Object3D | null) => {
    if (vehicleRoot === attachedRoot && vehicleId === attachedVehicleId) return;

    if (group.parent) {
      group.parent.remove(group);
    }
    attachedRoot = vehicleRoot;
    attachedVehicleId = vehicleId;

    if (!vehicleRoot) return;

    const bounds = computeLocalChassisBounds(
      vehicleRoot,
      (obj) => obj === flameMesh || obj.parent === group
    );

    const rearZ = bounds.isEmpty() ? -2.25 : bounds.min.z;
    const groundY = bounds.isEmpty() ? 0 : Math.max(0, bounds.min.y);
    const halfWidth = bounds.isEmpty() ? 0.96 : (bounds.max.x - bounds.min.x) * 0.5;

    currentAnchors = getVehicleExhaustAnchors(vehicleId, rearZ, groundY, halfWidth);

    if (currentGeo) {
      if (flameMesh) group.remove(flameMesh);
      currentGeo.dispose();
    }
    currentGeo = buildMergedExhaustFlamesGeometry(currentAnchors);
    flameMesh = new THREE.Mesh(currentGeo, flameMat);
    flameMesh.name = 'exhaust-flames-mesh';
    flameMesh.frustumCulled = false;
    flameMesh.renderOrder = 5;
    group.add(flameMesh);

    const avgY =
      currentAnchors.reduce((acc, a) => acc + a.y, 0) / Math.max(1, currentAnchors.length);
    const avgZ =
      currentAnchors.reduce((acc, a) => acc + a.z, 0) / Math.max(1, currentAnchors.length);
    // Keep firelight right behind & slightly below the exhaust tips for clean diffuser & puddle illumination
    flameLight.position.set(0, Math.max(0.20, avgY - 0.04), avgZ - 0.36);

    vehicleRoot.add(group);
  };

  const update = (dt: number, input: ExhaustFlameInput): ExhaustFlameState => {
    const safeDt = Math.max(0.001, Math.min(0.05, dt));
    const state = computeExhaustFlameState(input);

    uTime.value = input.elapsed;
    uIntensity.value = state.intensity;
    uLengthScale.value = state.lengthScale;
    uBlueCoreMix.value = state.blueCoreMix;

    flameLight.intensity = state.lightIntensity * 0.72;
    flameLight.color.setRGB(
      1.0,
      0.46 + state.blueCoreMix * 0.08,
      0.14 + state.blueCoreMix * 0.14
    );

    // Update trailing HDR glowing ember sparks behind exhaust pipes
    if (currentAnchors.length > 0 && state.showEmbers) {
      const rate = 18 + state.intensity * 26;
      spawnAccum += safeDt * rate;
      while (spawnAccum >= 1) {
        spawnAccum -= 1;
        const idx = spawnCursor;
        spawnCursor = (spawnCursor + 1) % EMBER_COUNT;
        const pipe = currentAnchors[idx % currentAnchors.length];
        emberAge[idx] = 0;
        emberPos[idx * 3] = pipe.x + (Math.random() - 0.5) * 0.06;
        emberPos[idx * 3 + 1] = pipe.y + (Math.random() - 0.5) * 0.04;
        emberPos[idx * 3 + 2] = pipe.z - 0.18 - Math.random() * 0.12;
        emberVel[idx * 3] = (Math.random() - 0.5) * 0.7;
        emberVel[idx * 3 + 1] = 0.25 + Math.random() * 0.75;
        emberVel[idx * 3 + 2] = -(2.4 + state.lengthScale * 3.4 + Math.random() * 2.0);
      }
    }

    for (let i = 0; i < EMBER_COUNT; i++) {
      if (emberAge[i] > 0.52) {
        emberPos[i * 3 + 1] = -999;
        continue;
      }
      emberAge[i] += safeDt;
      emberPos[i * 3] += emberVel[i * 3] * safeDt;
      emberPos[i * 3 + 1] += emberVel[i * 3 + 1] * safeDt;
      emberPos[i * 3 + 2] += emberVel[i * 3 + 2] * safeDt;
      emberVel[i * 3 + 2] *= 1 - safeDt * 1.8;
    }
    emberPosAttr.needsUpdate = true;
    uEmberOpacity.value = Math.min(1, 0.45 + state.intensity * 0.35);

    return state;
  };

  const dispose = () => {
    if (group.parent) group.parent.remove(group);
    if (currentGeo) currentGeo.dispose();
    flameMat.dispose();
    emberGeo.dispose();
    emberMat.dispose();
    flameLight.dispose();
  };

  return { group, attachToVehicle, update, dispose };
}
