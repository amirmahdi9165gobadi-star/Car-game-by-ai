import * as THREE from 'three';
import type { TimeOfDayPreset, WeatherMode } from '../types/game';
import { GLSL_PROC_NOISE_LIB } from './proceduralSurfaceNoise';

export interface VolumetricAtmosphereParams {
  /** Volumetric mountain mist opacity multiplier (0..1). */
  fogDensity: number;
  /** Volumetric crepuscular sun-ray intensity multiplier (0..1). */
  rayIntensity: number;
  /** Cool/ambient shadow-side valley mist color hex (sRGB). */
  fogColorHex: number;
  /** Sunlit forward-scattered peak/horizon mist color hex (sRGB). */
  fogLitColorHex: number;
  /** Crepuscular sun-ray shaft color hex (sRGB). */
  rayColorHex: number;
  /** Henyey-Greenstein forward scattering anisotropy g (-0.9..0.9). */
  scatterG: number;
  /** Animated wind drift speed multiplier for FBM fog & dust streaks. */
  driftSpeed: number;
  /** Characteristic vertical height decay (m) for mountain valley fog (Urmia scale). */
  fogHeightScaleM: number;
}

export interface MountainFogAnchor {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  yaw: number;
  phase: number;
  layer: number;
}

export interface CrepuscularRaySpec {
  /** Azimuthal fan offset around the sun vector (radians). */
  yawOffsetRad: number;
  /** Pitch slant across the sky/ridge (radians, negative leans down-left/right). */
  slantRad: number;
  /** Half-angle spread width of the tapered beam at its base. */
  widthRatio: number;
  /** Relative beam length multiplier (0.7..1.25). */
  lengthRatio: number;
  /** Per-ray shimmer animation phase offset. */
  phase: number;
  /** Per-ray relative brightness weight (0.45..1.0). */
  strength: number;
}

export interface VolumetricMountainUniformState {
  fogDensity: number;
  fogColorHex: number;
  fogLitColorHex: number;
  scatterG: number;
  fogHeightScaleM: number;
  sunDir: THREE.Vector3;
  time: number;
}

export interface VolumetricMountainRig {
  group: THREE.Group;
  update: (
    time: number,
    camX: number,
    camY: number,
    camZ: number,
    sunDir: THREE.Vector3,
    timeOfDay: TimeOfDayPreset,
    weather: WeatherMode,
    isRealWorldScale: boolean
  ) => VolumetricMountainUniformState;
  dispose: () => void;
}

export interface MountainHeightFogUniforms {
  uMtnFogDensity: { value: number };
  uMtnFogColor: { value: THREE.Color };
  uMtnFogLitColor: { value: THREE.Color };
  uMtnSunDir: { value: THREE.Vector3 };
  uMtnScatterG: { value: number };
  uMtnHeightScale: { value: number };
  uMtnFogTime: { value: number };
}

function detHash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Physically grounded Henyey-Greenstein phase function for forward Mie scattering
 * through humid mountain mist and valley haze.
 */
export function computeHenyeyGreenstein(cosTheta: number, g: number): number {
  const gc = Math.max(-0.92, Math.min(0.92, g));
  const c = Math.max(-1, Math.min(1, cosTheta));
  const g2 = gc * gc;
  const denom = Math.pow(Math.max(1e-4, 1 + g2 - 2 * gc * c), 1.5);
  return (1 - g2) / (4 * Math.PI * denom);
}

/**
 * Pure helper solving volumetric mountain fog density, forward-scattering tint,
 * and crepuscular sun-ray intensity for every time-of-day and weather preset.
 */
export function computeVolumetricAtmosphereParams(
  timeOfDay: TimeOfDayPreset,
  weather: WeatherMode
): VolumetricAtmosphereParams {
  const isHeavyRain = weather === 'heavy_rain';
  const isRain = weather === 'rain' || isHeavyRain;
  const isFog = weather === 'fog';
  const isCloudy = weather === 'cloudy';

  if (timeOfDay === 'sunset') {
    return {
      fogDensity: isFog ? 1.0 : isHeavyRain ? 0.96 : isRain ? 0.88 : isCloudy ? 0.86 : 0.78,
      rayIntensity: isHeavyRain ? 0.16 : isRain ? 0.28 : isFog ? 0.42 : isCloudy ? 0.56 : 0.94,
      fogColorHex: isRain ? 0x5c5368 : isFog ? 0x9c8b96 : 0x7a657c,
      fogLitColorHex: isRain ? 0xd9a07b : 0xffad66,
      rayColorHex: isRain ? 0xffb982 : 0xffb86c,
      scatterG: isRain || isFog ? 0.62 : 0.78,
      driftSpeed: isHeavyRain ? 2.1 : isRain ? 1.5 : 1.0,
      fogHeightScaleM: isFog ? 360 : isRain ? 310 : 255,
    };
  }

  if (timeOfDay === 'sunrise') {
    return {
      fogDensity: isFog ? 1.0 : isRain ? 0.92 : 0.88,
      rayIntensity: isHeavyRain ? 0.16 : isRain ? 0.26 : isFog ? 0.44 : isCloudy ? 0.52 : 0.86,
      fogColorHex: isRain ? 0x6f687a : 0x9b8ca0,
      fogLitColorHex: isRain ? 0xe0b292 : 0xffc694,
      rayColorHex: 0xffcda0,
      scatterG: isRain || isFog ? 0.64 : 0.76,
      driftSpeed: isHeavyRain ? 1.9 : 0.9,
      fogHeightScaleM: isFog ? 380 : 290,
    };
  }

  if (timeOfDay === 'day') {
    return {
      fogDensity: isFog ? 0.98 : isHeavyRain ? 0.90 : isRain ? 0.78 : isCloudy ? 0.68 : 0.46,
      rayIntensity: isHeavyRain ? 0.12 : isRain ? 0.20 : isFog ? 0.36 : isCloudy ? 0.46 : 0.40,
      fogColorHex: isRain || isCloudy ? 0x8d9bab : 0x9ec0e0,
      fogLitColorHex: isRain || isCloudy ? 0xdce6f0 : 0xfff3d8,
      rayColorHex: isRain || isCloudy ? 0xe2ebf4 : 0xfff2cf,
      scatterG: isRain || isFog ? 0.58 : 0.70,
      driftSpeed: isHeavyRain ? 2.0 : 0.85,
      fogHeightScaleM: isFog ? 340 : 210,
    };
  }

  // Night: moody low valley mist + subtle silver-blue moon rays
  return {
    fogDensity: isFog ? 0.85 : isRain ? 0.72 : 0.54,
    rayIntensity: isHeavyRain ? 0.06 : isRain ? 0.10 : 0.18,
    fogColorHex: 0x162236,
    fogLitColorHex: 0x45638f,
    rayColorHex: 0x7ba5e0,
    scatterG: 0.66,
    driftSpeed: isHeavyRain ? 1.8 : 0.7,
    fogHeightScaleM: isFog ? 310 : 220,
  };
}

/**
 * Pure helper generating deterministic ridge-hugging mountain valley mist anchors.
 * In 'urmia' mode, wraps the real western/southwestern Zagros & Mount Sir arc
 * (-148° NW through -102° W sunset to +22° S) strictly clear of downtown streets.
 * In 'titan' mode, wraps the outer highland perimeter proportionally.
 */
export function computeMountainFogAnchors(
  mode: 'urmia' | 'titan',
  count = 44
): MountainFogAnchor[] {
  const isUrmia = mode === 'urmia';
  const anchors: MountainFogAnchor[] = [];
  const startAzimDeg = isUrmia ? -148 : -165;
  const endAzimDeg = isUrmia ? 22 : 115;

  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const h1 = detHash(i * 3.17 + 1.1);
    const h2 = detHash(i * 7.53 + 2.7);
    const h3 = detHash(i * 11.29 + 4.3);
    const layer = i % 3;

    const azimDeg = startAzimDeg + (endAzimDeg - startAzimDeg) * t + (h1 - 0.5) * 9.5;
    const azimRad = (azimDeg * Math.PI) / 180;

    // 3 parallax depth bands wrapping foothills -> mid-ridges -> high Zagros flanks
    const dist = isUrmia
      ? layer === 0
        ? 3600 + h2 * 1400
        : layer === 1
          ? 5600 + h2 * 1900
          : 7900 + h2 * 2400
      : layer === 0
        ? 210 + h2 * 70
        : layer === 1
          ? 300 + h2 * 90
          : 410 + h2 * 120;

    const x = Math.sin(azimRad) * dist;
    const z = Math.cos(azimRad) * dist;

    // Base mist height climbs naturally from foothill valleys into higher western/SW saddles
    const ridgeBoost = Math.exp(-Math.pow((azimDeg + 65) / 68, 2));
    const y = isUrmia
      ? 24 + layer * 68 + ridgeBoost * 110 + (h3 - 0.5) * 48
      : 4 + layer * 9 + ridgeBoost * 14 + (h3 - 0.5) * 6;

    const width = isUrmia ? 1750 + layer * 520 + h1 * 900 : 120 + layer * 38 + h1 * 65;
    const height = isUrmia ? 260 + layer * 95 + h2 * 130 : 28 + layer * 10 + h2 * 14;

    anchors.push({
      x,
      y,
      z,
      width,
      height,
      yaw: Math.atan2(-x, -z),
      phase: h3 * Math.PI * 2,
      layer,
    });
  }

  return anchors;
}

/**
 * Pure helper generating deterministic fan parameters for volumetric crepuscular sun rays.
 */
export function computeCrepuscularRaySpecs(count = 18): CrepuscularRaySpec[] {
  const rays: CrepuscularRaySpec[] = [];
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const h1 = detHash(i * 5.71 + 19.3);
    const h2 = detHash(i * 9.13 + 31.7);
    const h3 = detHash(i * 13.37 + 7.9);

    // Wider symmetric fan around solar ridge azimuth with subtle organic clustering
    const centered = (t - 0.5) * 2; // -1..1
    const yawOffsetRad = centered * 0.58 + (h1 - 0.5) * 0.06;
    const slantRad = -0.14 + centered * 0.18 + (h2 - 0.5) * 0.08;
    // Stronger hero rays near center, softer tapering rays toward flanks
    const centerBias = Math.exp(-centered * centered * 1.55);

    rays.push({
      yawOffsetRad,
      slantRad,
      widthRatio: 0.044 + h1 * 0.056 + (1 - centerBias) * 0.014,
      lengthRatio: 0.82 + h2 * 0.44,
      phase: h3 * Math.PI * 2,
      strength: 0.46 + centerBias * 0.54 * (0.76 + h3 * 0.24),
    });
  }
  return rays;
}

function buildCurvedFogCurtainGeometry(
  radius: number,
  height: number,
  baseY: number,
  startAzimDeg: number,
  endAzimDeg: number,
  segs = 48
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const az = ((startAzimDeg + (endAzimDeg - startAzimDeg) * u) * Math.PI) / 180;
    const sx = Math.sin(az) * radius;
    const sz = Math.cos(az) * radius;

    positions.push(sx, baseY, sz);
    uvs.push(u, 0);

    positions.push(sx, baseY + height, sz);
    uvs.push(u, 1);

    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

interface FogShellSpec {
  radius: number;
  baseY: number;
  height: number;
  startAzimDeg: number;
  endAzimDeg: number;
  layerNorm: number;
  phase: number;
  segs: number;
}

/**
 * Merges multiple concentric curved mountain-mist shells into a single draw call.
 * Eliminates edge-on flat billboard slivers from every playable road on the map
 * while preserving genuine parallax depth across foothills, mid-ridges, and crests.
 */
function buildMergedLayeredFogShellsGeometry(shells: FogShellSpec[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const s of shells) {
    totalVerts += (s.segs + 1) * 2;
    totalIndices += s.segs * 6;
  }

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const phases = new Float32Array(totalVerts);
  const layers = new Float32Array(totalVerts);
  const indices = new Uint32Array(totalIndices);

  let vCursor = 0;
  let iCursor = 0;

  for (const s of shells) {
    const startV = vCursor;
    for (let i = 0; i <= s.segs; i++) {
      const u = i / s.segs;
      const azDeg = s.startAzimDeg + (s.endAzimDeg - s.startAzimDeg) * u;
      const az = (azDeg * Math.PI) / 180;
      // Gently swell height around the taller western/SW Zagros & Mount Sir ridges
      const ridgeProfile =
        1.0 + 0.34 * Math.exp(-Math.pow((azDeg + 65) / 58, 2));
      const h = s.height * ridgeProfile;
      const sx = Math.sin(az) * s.radius;
      const sz = Math.cos(az) * s.radius;

      // Bottom vertex
      positions[vCursor * 3] = sx;
      positions[vCursor * 3 + 1] = s.baseY;
      positions[vCursor * 3 + 2] = sz;
      uvs[vCursor * 2] = u;
      uvs[vCursor * 2 + 1] = 0;
      phases[vCursor] = s.phase;
      layers[vCursor] = s.layerNorm;
      vCursor++;

      // Top vertex
      positions[vCursor * 3] = sx;
      positions[vCursor * 3 + 1] = s.baseY + h;
      positions[vCursor * 3 + 2] = sz;
      uvs[vCursor * 2] = u;
      uvs[vCursor * 2 + 1] = 1;
      phases[vCursor] = s.phase;
      layers[vCursor] = s.layerNorm;
      vCursor++;

      if (i < s.segs) {
        const a = startV + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices[iCursor++] = a;
        indices[iCursor++] = c;
        indices[iCursor++] = b;
        indices[iCursor++] = b;
        indices[iCursor++] = c;
        indices[iCursor++] = d;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aLayer', new THREE.BufferAttribute(layers, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a single merged fan of volumetric crepuscular light shafts in local space
 * centered at the solar apex (0, 0, 0) extending diagonally down toward -Z / -Y
 * (the camera rotates the group smoothly to aim directly from the live sun position).
 */
function buildCrepuscularRayFanGeometry(specs: CrepuscularRaySpec[]): THREE.BufferGeometry {
  const count = specs.length;
  const positions = new Float32Array(count * 4 * 3);
  const uvs = new Float32Array(count * 4 * 2);
  const phases = new Float32Array(count * 4);
  const strengths = new Float32Array(count * 4);
  const indices = new Uint32Array(count * 6);

  for (let i = 0; i < count; i++) {
    const r = specs[i];
    const len = 1.0 * r.lengthRatio;
    const topHalfW = r.widthRatio * 0.28;
    const botHalfW = r.widthRatio * 1.95;

    // Fan shafts outward around the local sun apex in XY plane facing camera (+Z)
    const ang = r.yawOffsetRad * 2.15 + r.slantRad * 0.72;
    const dirX = Math.sin(ang);
    const dirY = -Math.cos(ang); // streams downward from sun crest across the mountains
    const perpX = -dirY;
    const perpY = dirX;
    // Slight depth stagger prevents additive coplanar shimmer
    const zOff = (i - count * 0.5) * 0.008;

    const p0x = -perpX * topHalfW;
    const p0y = -perpY * topHalfW;
    const p1x = perpX * topHalfW;
    const p1y = perpY * topHalfW;
    const p2x = dirX * len + perpX * botHalfW;
    const p2y = dirY * len + perpY * botHalfW;
    const p3x = dirX * len - perpX * botHalfW;
    const p3y = dirY * len - perpY * botHalfW;

    const vBase = i * 4;
    const verts: [number, number, number, number][] = [
      [p0x, p0y, 0, 0],
      [p1x, p1y, 1, 0],
      [p2x, p2y, 1, 1],
      [p3x, p3y, 0, 1],
    ];
    for (let k = 0; k < 4; k++) {
      const vi = vBase + k;
      positions[vi * 3] = verts[k][0];
      positions[vi * 3 + 1] = verts[k][1];
      positions[vi * 3 + 2] = zOff;
      uvs[vi * 2] = verts[k][2];
      uvs[vi * 2 + 1] = verts[k][3];
      phases[vi] = r.phase;
      strengths[vi] = r.strength;
    }

    const ii = i * 6;
    indices[ii] = vBase;
    indices[ii + 1] = vBase + 1;
    indices[ii + 2] = vBase + 2;
    indices[ii + 3] = vBase;
    indices[ii + 4] = vBase + 2;
    indices[ii + 5] = vBase + 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aStrength', new THREE.BufferAttribute(strengths, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Patches any outer mountain MeshStandardMaterial with real altitude-based
 * exponential valley mist + forward solar in-scattering so mountain ridges
 * sit physically inside the volumetric fog layer.
 */
export function attachMountainHeightFog(
  mat: THREE.MeshStandardMaterial
): MountainHeightFogUniforms {
  const uniforms: MountainHeightFogUniforms = {
    uMtnFogDensity: { value: 0.78 },
    uMtnFogColor: { value: new THREE.Color(0x7a657c) },
    uMtnFogLitColor: { value: new THREE.Color(0xffad66) },
    uMtnSunDir: { value: new THREE.Vector3(-0.97, 0.12, -0.21).normalize() },
    uMtnScatterG: { value: 0.78 },
    uMtnHeightScale: { value: 255 },
    uMtnFogTime: { value: 0 },
  };

  const prevOnBeforeCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;
  const hasCustomKey = prevCacheKey && prevCacheKey !== THREE.Material.prototype.customProgramCacheKey;

  mat.customProgramCacheKey = function () {
    const prevKey = hasCustomKey ? prevCacheKey.call(mat) : '';
    return `${prevKey ? prevKey + '-' : ''}mtn-vol-fog-v1`;
  };

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) prevOnBeforeCompile.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vMtnFogWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 _mtnWp = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  _mtnWp = batchingMatrix * _mtnWp;
#endif
#ifdef USE_INSTANCING
  _mtnWp = instanceMatrix * _mtnWp;
#endif
vMtnFogWorldPos = ( modelMatrix * _mtnWp ).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uMtnFogDensity;
uniform vec3 uMtnFogColor;
uniform vec3 uMtnFogLitColor;
uniform vec3 uMtnSunDir;
uniform float uMtnScatterG;
uniform float uMtnHeightScale;
uniform float uMtnFogTime;
varying vec3 vMtnFogWorldPos;

float mtnNoise2( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float a = fract( sin( dot( i, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
  float b = fract( sin( dot( i + vec2( 1.0, 0.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
  float c = fract( sin( dot( i + vec2( 0.0, 1.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
  float d = fract( sin( dot( i + vec2( 1.0, 1.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}`
      )
      .replace(
        '#include <fog_fragment>',
        `{
  vec3 _mfVec = vMtnFogWorldPos - cameraPosition;
  float _mfDist = length( _mfVec );
  float _mfDistFactor = smoothstep( 1200.0, 5200.0, _mfDist );
  float _mfWisp = mtnNoise2( vMtnFogWorldPos.xz * 0.00055 + vec2( uMtnFogTime * 0.008, -uMtnFogTime * 0.005 ) );
  float _mfH = max( 0.0, vMtnFogWorldPos.y - ( 18.0 + ( _mfWisp - 0.5 ) * 85.0 ) );
  float _mfHeightFalloff = exp( -_mfH / max( 65.0, uMtnHeightScale * 1.18 ) );
  float _mfAmt = clamp( _mfDistFactor * _mfHeightFalloff * uMtnFogDensity * 0.88, 0.0, 0.88 );
  vec3 _mfDir = _mfVec / max( 1.0, _mfDist );
  float _mfCos = dot( _mfDir, normalize( uMtnSunDir ) );
  float _mfG2 = uMtnScatterG * uMtnScatterG;
  float _mfPhase = ( 1.0 - _mfG2 ) / pow( max( 0.05, 1.0 + _mfG2 - 2.0 * uMtnScatterG * _mfCos ), 1.5 );
  float _mfSunMix = clamp( _mfPhase * 0.16, 0.0, 0.94 );
  vec3 _mfCol = mix( uMtnFogColor, uMtnFogLitColor, _mfSunMix );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, _mfCol, _mfAmt );
  // Subtle warm sunlit rim-scatter kissing the misty upper Zagros slopes toward the sun
  gl_FragColor.rgb += uMtnFogLitColor * pow( max( 0.0, _mfCos ), 5.0 ) * _mfDistFactor * _mfHeightFalloff * uMtnFogDensity * 0.24;
}
#include <fog_fragment>`
      );
  };
  mat.needsUpdate = true;
  return uniforms;
}

/**
 * Creates the full zero-404, low-draw-call volumetric mountain fog & crepuscular
 * sun-ray system mounted directly in the main Three.js scene.
 *
 * Uses only 3 total draw calls (curved mountain fog arc, merged valley mist banks,
 * and volumetric sun-ray fan) so both desktop GPUs and software WebGL stay crisp & smooth.
 */
export function createVolumetricMountainAtmosphere(
  scene: THREE.Scene
): VolumetricMountainRig {
  const group = new THREE.Group();
  group.name = 'volumetric-mountain-atmosphere';
  scene.add(group);

  // Shared live uniforms
  const uTime = { value: 0 };
  const uFogDensity = { value: 0.78 };
  const uRayIntensity = { value: 0.94 };
  const uFogColor = { value: new THREE.Color(0x7a657c) };
  const uFogLitColor = { value: new THREE.Color(0xffad66) };
  const uRayColor = { value: new THREE.Color(0xffb86c) };
  const uSunDir = { value: new THREE.Vector3(-0.97, 0.12, -0.21).normalize() };
  const uScatterG = { value: 0.78 };

  // --- 1. Curved Volumetric Mountain Fog Arc Curtain (low valley skirt outside playable bounds) ---
  const urmiaCurtainGeo = buildCurvedFogCurtainGeometry(6150, 340, -15, -175, 65, 64);
  const titanCurtainGeo = buildCurvedFogCurtainGeometry(285, 48, -2, -176, 130, 48);

  const curtainMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uTime,
      uFogDensity,
      uFogColor,
      uFogLitColor,
      uSunDir,
      uScatterG,
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4( position, 1.0 );
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${GLSL_PROC_NOISE_LIB}
      uniform float uTime;
      uniform float uFogDensity;
      uniform vec3 uFogColor;
      uniform vec3 uFogLitColor;
      uniform vec3 uSunDir;
      uniform float uScatterG;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        // Soft smooth fade on both horizontal azimuth ends & bottom/top vertical borders
        float edgeU = smoothstep( 0.0, 0.14, vUv.x ) * smoothstep( 0.0, 0.14, 1.0 - vUv.x );
        // Exponential height falloff keeps valleys thick and mountain crests peeking cleanly
        float hShape = pow( max( 0.0, 1.0 - vUv.y ), 1.45 ) * smoothstep( 0.0, 0.12, vUv.y );
        vec2 nUv = vec2( vUv.x * 8.5 + uTime * 0.011, vUv.y * 2.4 - uTime * 0.004 );
        float f1 = procFbm2Low( nUv );
        float f2 = procFbm2Low( nUv * 2.2 + vec2( -uTime * 0.016, 3.7 ) );
        float cloud = smoothstep( 0.18, 0.78, f1 * 0.62 + f2 * 0.38 );

        float alpha = edgeU * hShape * cloud * uFogDensity * 0.44;
        if ( alpha < 0.004 ) discard;

        vec3 viewDir = normalize( vWorldPos - cameraPosition );
        float cosTheta = dot( viewDir, normalize( uSunDir ) );
        float g2 = uScatterG * uScatterG;
        float hg = ( 1.0 - g2 ) / pow( max( 0.05, 1.0 + g2 - 2.0 * uScatterG * cosTheta ), 1.5 );
        float sunMix = clamp( hg * 0.16 + ( 1.0 - vUv.y ) * 0.15, 0.0, 0.98 );
        vec3 col = mix( uFogColor, uFogLitColor, sunMix );
        // Warm bright rim at the top edge of the mountain mist when backlit by the low sun
        col += uFogLitColor * pow( max( 0.0, cosTheta ), 5.0 ) * ( 0.42 * ( 0.35 + 0.65 * vUv.y ) );
        gl_FragColor = vec4( col, alpha );
      }
    `,
  });

  const curtainMesh = new THREE.Mesh(urmiaCurtainGeo, curtainMat);
  curtainMesh.renderOrder = 3;
  curtainMesh.frustumCulled = false;
  group.add(curtainMesh);

  // --- 2. Merged Concentric Layered Mountain Mist Shells (zero edge-on slivers, 1 draw call!) ---
  const urmiaMistGeo = buildMergedLayeredFogShellsGeometry([
    { radius: 6450, baseY: -20, height: 390, startAzimDeg: -172, endAzimDeg: 58, layerNorm: 0.0, phase: 0.0, segs: 56 },
    { radius: 7900, baseY: 22, height: 590, startAzimDeg: -172, endAzimDeg: 58, layerNorm: 0.5, phase: 2.3, segs: 56 },
    { radius: 9600, baseY: 68, height: 820, startAzimDeg: -172, endAzimDeg: 58, layerNorm: 1.0, phase: 4.7, segs: 56 },
  ]);
  const titanMistGeo = buildMergedLayeredFogShellsGeometry([
    { radius: 240, baseY: -2, height: 38, startAzimDeg: -176, endAzimDeg: 130, layerNorm: 0.0, phase: 0.0, segs: 42 },
    { radius: 335, baseY: 4, height: 58, startAzimDeg: -176, endAzimDeg: 130, layerNorm: 0.5, phase: 2.1, segs: 42 },
    { radius: 440, baseY: 10, height: 80, startAzimDeg: -176, endAzimDeg: 130, layerNorm: 1.0, phase: 4.4, segs: 42 },
  ]);

  const mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uTime,
      uFogDensity,
      uFogColor,
      uFogLitColor,
      uSunDir,
      uScatterG,
    },
    vertexShader: `
      attribute float aPhase;
      attribute float aLayer;
      varying vec2 vUv;
      varying float vPhase;
      varying float vLayer;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        vLayer = aLayer;
        vec4 wp = modelMatrix * vec4( position, 1.0 );
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${GLSL_PROC_NOISE_LIB}
      uniform float uTime;
      uniform float uFogDensity;
      uniform vec3 uFogColor;
      uniform vec3 uFogLitColor;
      uniform vec3 uSunDir;
      uniform float uScatterG;
      varying vec2 vUv;
      varying float vPhase;
      varying float vLayer;
      varying vec3 vWorldPos;
      void main() {
        float edgeU = smoothstep( 0.0, 0.14, vUv.x ) * smoothstep( 0.0, 0.14, 1.0 - vUv.x );
        float vBand = smoothstep( 0.0, 0.22, vUv.y ) * pow( max( 0.0, 1.0 - vUv.y ), 1.32 );
        float edge = edgeU * vBand;
        if ( edge < 0.01 ) discard;

        float driftDir = ( vLayer > 0.4 && vLayer < 0.6 ) ? -1.0 : 1.0;
        vec2 pUv = vec2(
          vUv.x * ( 10.0 + vLayer * 3.0 ) + vPhase + uTime * 0.009 * driftDir * ( 0.75 + vLayer * 0.45 ),
          vUv.y * 2.2 - vPhase * 0.3
        );
        float w1 = procFbm2Low( pUv );
        float w2 = procFbm2Low( pUv * 2.3 + vec2( -uTime * 0.013, 2.9 ) );
        float wisp = smoothstep( 0.26, 0.80, w1 * 0.60 + w2 * 0.40 );
        float alpha = edge * wisp * uFogDensity * ( 0.26 + vLayer * 0.10 );
        if ( alpha < 0.005 ) discard;

        vec3 viewDir = normalize( vWorldPos - cameraPosition );
        float cosTheta = dot( viewDir, normalize( uSunDir ) );
        float g2 = uScatterG * uScatterG;
        float hg = ( 1.0 - g2 ) / pow( max( 0.05, 1.0 + g2 - 2.0 * uScatterG * cosTheta ), 1.5 );
        float sunMix = clamp( hg * 0.17 + vUv.y * 0.20, 0.0, 0.98 );
        vec3 col = mix( uFogColor, uFogLitColor, sunMix );
        col += uFogLitColor * pow( max( 0.0, cosTheta ), 6.0 ) * ( 0.38 * ( 0.35 + 0.65 * vUv.y ) );
        gl_FragColor = vec4( col, alpha );
      }
    `,
  });

  const mistMesh = new THREE.Mesh(urmiaMistGeo, mistMat);
  mistMesh.renderOrder = 3;
  mistMesh.frustumCulled = false;
  group.add(mistMesh);

  // --- 3. Volumetric Crepuscular Sun Rays Fan (22 god-ray shafts, 1 draw call!) ---
  const rayGeo = buildCrepuscularRayFanGeometry(computeCrepuscularRaySpecs(22));
  const rayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uTime,
      uRayIntensity,
      uRayColor,
    },
    vertexShader: `
      attribute float aPhase;
      attribute float aStrength;
      varying vec2 vUv;
      varying float vPhase;
      varying float vStrength;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        vStrength = aStrength;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uRayIntensity;
      uniform vec3 uRayColor;
      varying vec2 vUv;
      varying float vPhase;
      varying float vStrength;
      void main() {
        // Soft bell-curve lateral cross section so shafts blend seamlessly with zero sharp edges
        float lat = sin( vUv.x * 3.14159265 );
        lat = pow( max( 0.0, lat ), 2.2 );

        // Smooth solar crest emergence & long atmospheric fade toward valley floor
        float axial = smoothstep( 0.0, 0.07, vUv.y ) * pow( max( 0.0, 1.0 - vUv.y ), 1.18 );

        // Internal animated volumetric dust/mist streaks drifting across each shaft
        float streak = 0.70 + 0.30 * sin( vUv.x * 18.0 + vPhase + uTime * 0.25 )
                     * cos( vUv.y * 5.0 - uTime * 0.14 + vPhase * 0.7 );
        float shimmer = 0.86 + 0.14 * sin( uTime * 0.42 + vPhase * 2.1 );

        float alpha = lat * axial * streak * shimmer * vStrength * uRayIntensity * 0.34;
        if ( alpha < 0.002 ) discard;

        // Hotter golden-ivory core near the ridge crest, deeper warm amber down the shaft
        vec3 col = mix( vec3( 1.0, 0.94, 0.80 ), uRayColor, smoothstep( 0.0, 0.58, vUv.y ) );
        gl_FragColor = vec4( col * alpha, 1.0 );
      }
    `,
  });

  const rayMesh = new THREE.Mesh(rayGeo, rayMat);
  rayMesh.renderOrder = 4;
  rayMesh.frustumCulled = false;
  group.add(rayMesh);

  let currentScaleMode: 'urmia' | 'titan' = 'urmia';
  let driftTime = 0;
  const _dirToSun = new THREE.Vector3();
  const _rayOrigin = new THREE.Vector3();

  const update = (
    time: number,
    camX: number,
    camY: number,
    camZ: number,
    sunDir: THREE.Vector3,
    timeOfDay: TimeOfDayPreset,
    weather: WeatherMode,
    isRealWorldScale: boolean
  ): VolumetricMountainUniformState => {
    const mode: 'urmia' | 'titan' = isRealWorldScale ? 'urmia' : 'titan';
    if (mode !== currentScaleMode) {
      currentScaleMode = mode;
      curtainMesh.geometry = mode === 'urmia' ? urmiaCurtainGeo : titanCurtainGeo;
      mistMesh.geometry = mode === 'urmia' ? urmiaMistGeo : titanMistGeo;
    }

    const p = computeVolumetricAtmosphereParams(timeOfDay, weather);
    driftTime = time * p.driftSpeed;

    uTime.value = driftTime;
    uFogDensity.value = p.fogDensity;
    uRayIntensity.value = p.rayIntensity;
    uFogColor.value.setHex(p.fogColorHex);
    uFogLitColor.value.setHex(p.fogLitColorHex);
    uRayColor.value.setHex(p.rayColorHex);
    uScatterG.value = p.scatterG;
    uSunDir.value.copy(sunDir).normalize();

    // Keep mountain fog shells anchored outside playable city bounds so no road ever crosses a shell
    curtainMesh.position.set(0, 0, 0);
    mistMesh.position.set(0, 0, 0);

    // Anchor crepuscular sun-ray apex just behind the mountain ridge along the live sun vector
    _dirToSun.copy(uSunDir.value);
    const rayDist = mode === 'urmia' ? 8200 : 520;
    const rayLen = mode === 'urmia' ? 8400 : 560;
    // Keep rays anchored cleanly above the horizon even when sun elevation is low or night moon
    const clampedSunY = Math.max(0.08, _dirToSun.y);
    _rayOrigin.set(
      camX + _dirToSun.x * rayDist,
      camY + clampedSunY * rayDist * 1.06 + (mode === 'urmia' ? 300 : 28),
      camZ + _dirToSun.z * rayDist
    );
    rayMesh.position.copy(_rayOrigin);
    rayMesh.scale.setScalar(rayLen);
    // Face directly toward the camera so the ray fan spreads naturally over the horizon & mountains
    rayMesh.lookAt(camX, camY + (mode === 'urmia' ? 110 : 12), camZ);
    rayMesh.visible = p.rayIntensity > 0.02;

    return {
      fogDensity: p.fogDensity,
      fogColorHex: p.fogColorHex,
      fogLitColorHex: p.fogLitColorHex,
      scatterG: p.scatterG,
      fogHeightScaleM: p.fogHeightScaleM,
      sunDir: uSunDir.value,
      time: driftTime,
    };
  };

  const dispose = () => {
    scene.remove(group);
    urmiaCurtainGeo.dispose();
    titanCurtainGeo.dispose();
    curtainMat.dispose();
    urmiaMistGeo.dispose();
    titanMistGeo.dispose();
    mistMat.dispose();
    rayGeo.dispose();
    rayMat.dispose();
  };

  return { group, update, dispose };
}
