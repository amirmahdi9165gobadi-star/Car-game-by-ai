import * as THREE from 'three';

/**
 * Shared Pure-Math & GLSL Procedural Surface Noise Library
 *
 * Adds crisp, non-repeating, world-space multi-octave procedural noise to roads
 * (crushed aggregate, micro-speckle, weathered patch mottling, subtle tactile relief)
 * and terrain/dirt (pebble grit, soil clumping, dry/damp mottling, rock strata)
 * so flat colors never look smooth or plastic at driving height OR from distance.
 *
 * Zero extra textures or VRAM overhead — runs purely in math & fragment shaders.
 */

export interface AsphaltNoiseConfig {
  /** Fine mineral aggregate grit strength at ~0.18m..0.65m scales (0..0.45). */
  aggregateStrength: number;
  /** Medium weathered patch / seal-coat mottling strength at ~4.5m..16m (0..0.4). */
  patchStrength: number;
  /** Subtle warm/cool asphalt mineral tint drift (0..0.15). */
  tintStrength: number;
  /** Roughness breakup amplitude across worn vs gritty tarmac (0..0.35). */
  roughnessVar: number;
  /** Analytic micro-normal relief amplitude under grazing sunlight (0..0.6). */
  bumpStrength: number;
}

export interface TerrainNoiseConfig {
  /** Cache key suffix for Three.js shader program reuse. */
  variantId: string;
  /** Crisp close-range pebble/sand/soil grit scale (~0.35m..1.1m) strength (0..0.55). */
  gritStrength: number;
  /** World-space frequency (cycles/meter) for close-range grit. */
  gritScale: number;
  /** Mid-range soil clump & damp/dry patch scale (~3.5m..14m) strength (0..0.5). */
  clumpStrength: number;
  /** World-space frequency (cycles/meter) for soil clumping. */
  clumpScale: number;
  /** Macro geological strata / earth mottling scale (~35m..140m) strength (0..0.45). */
  macroStrength: number;
  /** World-space frequency (cycles/meter) for macro breakup. */
  macroScale: number;
  /** Subtle natural ochre-warm vs damp-cool mineral color variation (0..0.22). */
  tintStrength: number;
  /** Roughness breakup amplitude between dusty hollows and exposed pebbles (0..0.35). */
  roughnessVar: number;
  /** Analytic world-space micro-normal relief strength (0..0.9). */
  bumpStrength: number;
  /** Distance (meters) where fine grit starts fading out to avoid aliasing. */
  gritFadeStart: number;
  /** Distance (meters) where fine grit finishes fading out. */
  gritFadeEnd: number;
  /** Optional slope-gated rock fracture cracks & strata depth on steep cliffs (0..0.85). */
  cliffCrackStrength?: number;
}

export const DEFAULT_ASPHALT_NOISE_CONFIG: Readonly<AsphaltNoiseConfig> = {
  aggregateStrength: 0.24,
  patchStrength: 0.2,
  tintStrength: 0.055,
  roughnessVar: 0.18,
  bumpStrength: 0.28,
};

export const DEFAULT_TERRAIN_NOISE_CONFIG: Readonly<TerrainNoiseConfig> = {
  variantId: 'terrain-dirt',
  gritStrength: 0.34,
  gritScale: 1.55,
  clumpStrength: 0.3,
  clumpScale: 0.24,
  macroStrength: 0.26,
  macroScale: 0.028,
  tintStrength: 0.11,
  roughnessVar: 0.16,
  bumpStrength: 0.48,
  gritFadeStart: 28,
  gritFadeEnd: 165,
  cliffCrackStrength: 0.42,
};

export const MOUNTAIN_TERRAIN_NOISE_CONFIG: Readonly<TerrainNoiseConfig> = {
  variantId: 'terrain-mountain',
  gritStrength: 0.22,
  gritScale: 0.42,
  clumpStrength: 0.34,
  clumpScale: 0.045,
  macroStrength: 0.38,
  macroScale: 0.0085,
  tintStrength: 0.14,
  roughnessVar: 0.18,
  bumpStrength: 0.62,
  gritFadeStart: 140,
  gritFadeEnd: 1600,
  cliffCrackStrength: 0.68,
};

export const DIRT_ROAD_NOISE_CONFIG: Readonly<TerrainNoiseConfig> = {
  variantId: 'dirt-road',
  gritStrength: 0.38,
  gritScale: 2.1,
  clumpStrength: 0.32,
  clumpScale: 0.31,
  macroStrength: 0.22,
  macroScale: 0.048,
  tintStrength: 0.12,
  roughnessVar: 0.2,
  bumpStrength: 0.54,
  gritFadeStart: 22,
  gritFadeEnd: 140,
};

export const URBAN_GROUND_NOISE_CONFIG: Readonly<TerrainNoiseConfig> = {
  variantId: 'urban-ground',
  gritStrength: 0.3,
  gritScale: 1.65,
  clumpStrength: 0.26,
  clumpScale: 0.26,
  macroStrength: 0.2,
  macroScale: 0.036,
  tintStrength: 0.085,
  roughnessVar: 0.15,
  bumpStrength: 0.38,
  gritFadeStart: 26,
  gritFadeEnd: 150,
};

export const PARK_GRASS_NOISE_CONFIG: Readonly<TerrainNoiseConfig> = {
  variantId: 'park-grass',
  gritStrength: 0.24,
  gritScale: 2.2,
  clumpStrength: 0.28,
  clumpScale: 0.22,
  macroStrength: 0.22,
  macroScale: 0.042,
  tintStrength: 0.09,
  roughnessVar: 0.14,
  bumpStrength: 0.32,
  gritFadeStart: 24,
  gritFadeEnd: 145,
};

export const RIVER_BANK_NOISE_CONFIG: Readonly<TerrainNoiseConfig> = {
  variantId: 'river-bank',
  gritStrength: 0.36,
  gritScale: 2.0,
  clumpStrength: 0.3,
  clumpScale: 0.29,
  macroStrength: 0.24,
  macroScale: 0.04,
  tintStrength: 0.1,
  roughnessVar: 0.22,
  bumpStrength: 0.52,
  gritFadeStart: 24,
  gritFadeEnd: 150,
};

function clampNum(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.max(lo, Math.min(hi, v));
}

export function normalizeTerrainNoiseConfig(
  input: Partial<TerrainNoiseConfig> = {}
): TerrainNoiseConfig {
  const b = DEFAULT_TERRAIN_NOISE_CONFIG;
  const fadeStart = clampNum(input.gritFadeStart ?? b.gritFadeStart, 4, 2000);
  const fadeEnd = Math.max(fadeStart + 10, clampNum(input.gritFadeEnd ?? b.gritFadeEnd, 14, 5000));
  return {
    variantId: (input.variantId ?? b.variantId).replace(/[^a-zA-Z0-9_-]/g, ''),
    gritStrength: clampNum(input.gritStrength ?? b.gritStrength, 0, 0.55),
    gritScale: clampNum(input.gritScale ?? b.gritScale, 0.05, 8.0),
    clumpStrength: clampNum(input.clumpStrength ?? b.clumpStrength, 0, 0.5),
    clumpScale: clampNum(input.clumpScale ?? b.clumpScale, 0.005, 2.0),
    macroStrength: clampNum(input.macroStrength ?? b.macroStrength, 0, 0.45),
    macroScale: clampNum(input.macroScale ?? b.macroScale, 0.001, 0.25),
    tintStrength: clampNum(input.tintStrength ?? b.tintStrength, 0, 0.22),
    roughnessVar: clampNum(input.roughnessVar ?? b.roughnessVar, 0, 0.35),
    bumpStrength: clampNum(input.bumpStrength ?? b.bumpStrength, 0, 0.9),
    gritFadeStart: fadeStart,
    gritFadeEnd: fadeEnd,
    cliffCrackStrength: clampNum(input.cliffCrackStrength ?? 0, 0, 0.85),
  };
}

/**
 * Pure deterministic fract-based 2D hash matching GLSL `procHash2` (no sin banding,
 * numerically stable across ±12 km coordinates).
 */
export function procHash2(x: number, y: number): number {
  let px = ((x * 0.1031) % 1 + 1) % 1;
  let py = ((y * 0.1031) % 1 + 1) % 1;
  let pz = px;
  const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px += d;
  py += d;
  pz += d;
  const r = (px + py) * pz;
  return ((r % 1) + 1) % 1;
}

export function procValueNoise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = procHash2(ix, iy);
  const b = procHash2(ix + 1, iy);
  const c = procHash2(ix, iy + 1);
  const d = procHash2(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function procFbm2(x: number, y: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let cx = x;
  let cy = y;
  for (let i = 0; i < octaves; i++) {
    sum += procValueNoise2(cx, cy) * amp;
    norm += amp;
    // Rotate each octave slightly (0.8 / 0.6 = ~36.9°) so zero axis-aligned grid artifacts form
    const nx = cx * 1.62 - cy * 1.21 + 17.3;
    const ny = cx * 1.21 + cy * 1.62 - 9.7;
    cx = nx;
    cy = ny;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0.5;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clampNum((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

export interface SurfaceNoiseSample {
  albedoMult: number;
  warmShift: number;
  roughMult: number;
  gradX: number;
  gradZ: number;
}

/**
 * Pure CPU twin of the GLSL procedural asphalt noise added to every road mesh.
 */
export function sampleAsphaltProceduralNoise(
  wx: number,
  wz: number,
  cfg: AsphaltNoiseConfig = DEFAULT_ASPHALT_NOISE_CONFIG,
  camDist = 12
): SurfaceNoiseSample {
  const fineFade = 1 - smoothstep(28, 95, camDist);
  const midFade = 1 - smoothstep(140, 420, camDist);

  const fineGrit = procValueNoise2(wx * 5.6, wz * 5.6) - 0.5;
  const agg = procValueNoise2(wx * 1.9 + 11.7, wz * 1.9 - 7.3) - 0.5;
  const patch = procFbm2(wx * 0.21 - 3.1, wz * 0.21 + 8.4, 3) - 0.5;
  const macro = procValueNoise2(wx * 0.055 + 2.5, wz * 0.055 - 4.2) - 0.5;

  const h = (fineGrit * 0.45 + agg * 0.55) * fineFade + patch * 0.35 * midFade;
  const eps = 0.28;
  const hx =
    ((procValueNoise2((wx + eps) * 5.6, wz * 5.6) - 0.5) * 0.45 +
      (procValueNoise2((wx + eps) * 1.9 + 11.7, wz * 1.9 - 7.3) - 0.5) * 0.55) *
      fineFade +
    (procFbm2((wx + eps) * 0.21 - 3.1, wz * 0.21 + 8.4, 2) - 0.5) * 0.35 * midFade;
  const hz =
    ((procValueNoise2(wx * 5.6, (wz + eps) * 5.6) - 0.5) * 0.45 +
      (procValueNoise2(wx * 1.9 + 11.7, (wz + eps) * 1.9 - 7.3) - 0.5) * 0.55) *
      fineFade +
    (procFbm2(wx * 0.21 - 3.1, (wz + eps) * 0.21 + 8.4, 2) - 0.5) * 0.35 * midFade;

  const albedoMult = clampNum(
    1 +
      (fineGrit * 0.55 + agg * 0.45) * cfg.aggregateStrength * fineFade +
      (patch * 0.65 + macro * 0.35) * cfg.patchStrength,
    0.78,
    1.22
  );
  const warmShift = (patch * 0.6 + macro * 0.4) * cfg.tintStrength;
  const roughMult = clampNum(
    1 - (fineGrit * 0.45 + agg * 0.35 + patch * 0.2) * cfg.roughnessVar,
    0.72,
    1.28
  );

  return {
    albedoMult,
    warmShift,
    roughMult,
    gradX: ((hx - h) / eps) * cfg.bumpStrength,
    gradZ: ((hz - h) / eps) * cfg.bumpStrength,
  };
}

/**
 * Pure CPU twin of the GLSL procedural terrain & dirt noise.
 */
export function sampleTerrainProceduralNoise(
  wx: number,
  wz: number,
  rawCfg: Partial<TerrainNoiseConfig> = DEFAULT_TERRAIN_NOISE_CONFIG,
  camDist = 18
): SurfaceNoiseSample {
  const cfg = normalizeTerrainNoiseConfig(rawCfg);
  const fineFade = 1 - smoothstep(cfg.gritFadeStart, cfg.gritFadeEnd, camDist);
  const clumpFade = 1 - smoothstep(cfg.gritFadeEnd * 1.8, cfg.gritFadeEnd * 6.5, camDist);

  const micro = procValueNoise2(wx * cfg.gritScale * 2.1, wz * cfg.gritScale * 2.1) - 0.5;
  const grit = procValueNoise2(wx * cfg.gritScale + 5.7, wz * cfg.gritScale - 8.1) - 0.5;
  const clump = procFbm2(wx * cfg.clumpScale + 19.4, wz * cfg.clumpScale - 13.2, 3) - 0.5;
  const macro = procFbm2(wx * cfg.macroScale - 4.6, wz * cfg.macroScale + 7.9, 2) - 0.5;

  const h = (micro * 0.42 + grit * 0.58) * fineFade + clump * 0.5 * clumpFade;
  const eps = 0.4 / Math.max(0.2, cfg.gritScale);
  const hx =
    ((procValueNoise2((wx + eps) * cfg.gritScale * 2.1, wz * cfg.gritScale * 2.1) - 0.5) * 0.42 +
      (procValueNoise2((wx + eps) * cfg.gritScale + 5.7, wz * cfg.gritScale - 8.1) - 0.5) * 0.58) *
      fineFade +
    (procFbm2((wx + eps) * cfg.clumpScale + 19.4, wz * cfg.clumpScale - 13.2, 2) - 0.5) *
      0.5 *
      clumpFade;
  const hz =
    ((procValueNoise2(wx * cfg.gritScale * 2.1, (wz + eps) * cfg.gritScale * 2.1) - 0.5) * 0.42 +
      (procValueNoise2(wx * cfg.gritScale + 5.7, (wz + eps) * cfg.gritScale - 8.1) - 0.5) * 0.58) *
      fineFade +
    (procFbm2(wx * cfg.clumpScale + 19.4, (wz + eps) * cfg.clumpScale - 13.2, 2) - 0.5) *
      0.5 *
      clumpFade;

  const albedoMult = clampNum(
    1 +
      (micro * 0.48 + grit * 0.52) * cfg.gritStrength * fineFade +
      clump * cfg.clumpStrength * (0.45 + 0.55 * clumpFade) +
      macro * cfg.macroStrength,
    0.68,
    1.32
  );
  const warmShift = (clump * 0.55 + macro * 0.45) * cfg.tintStrength;
  const roughMult = clampNum(
    1 - (grit * 0.45 + clump * 0.35 + macro * 0.2) * cfg.roughnessVar,
    0.72,
    1.28
  );

  return {
    albedoMult,
    warmShift,
    roughMult,
    gradX: ((hx - h) / eps) * cfg.bumpStrength,
    gradZ: ((hz - h) / eps) * cfg.bumpStrength,
  };
}

/**
 * Shared compact, GPU-fast GLSL noise functions (stable across ±12 km coordinates,
 * zero sin-banding, safe across WebGL2 hardware & SwiftShader software renderers).
 */
export const GLSL_PROC_NOISE_LIB = /* glsl */ `
float procHash2( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}

float procValueNoise2( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float a = procHash2( i );
  float b = procHash2( i + vec2( 1.0, 0.0 ) );
  float c = procHash2( i + vec2( 0.0, 1.0 ) );
  float d = procHash2( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

float procFbm2( vec2 p ) {
  float sum = 0.0;
  float amp = 0.5;
  vec2 q = p;
  for ( int i = 0; i < 3; i++ ) {
    sum += procValueNoise2( q ) * amp;
    q = mat2( 1.62, 1.21, -1.21, 1.62 ) * q + vec2( 17.3, -9.7 );
    amp *= 0.5;
  }
  return sum / 0.875;
}

float procFbm2Low( vec2 p ) {
  float a = procValueNoise2( p );
  vec2 q = mat2( 1.62, 1.21, -1.21, 1.62 ) * p + vec2( 17.3, -9.7 );
  float b = procValueNoise2( q );
  return a * 0.6667 + b * 0.3333;
}
`;

/**
 * Patches any terrain, dirt, sand, park turf, urban lot, or mountain
 * MeshStandardMaterial with true world-space multi-octave procedural GLSL noise
 * across albedo, roughness, and analytic view-space normal relief.
 */
export function attachTerrainProceduralNoise(
  mat: THREE.MeshStandardMaterial,
  rawOpts: Partial<TerrainNoiseConfig> = {}
): THREE.MeshStandardMaterial {
  const cfg = normalizeTerrainNoiseConfig(rawOpts);
  const prevOnBeforeCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;

  const hasCustomKey = prevCacheKey && prevCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  mat.customProgramCacheKey = function () {
    const prevKey = hasCustomKey ? prevCacheKey.call(mat) : '';
    return `${prevKey ? prevKey + '-' : ''}proc-terrain-v1-${cfg.variantId}`;
  };

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) prevOnBeforeCompile.call(mat, shader, renderer);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vProcTerrainWorldPos;
varying vec3 vProcTerrainWorldNormal;
varying vec3 vProcTerrainRightView;
varying vec3 vProcTerrainFwdView;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 _ptWp = vec4( transformed, 1.0 );
vec3 _ptWn = objectNormal;
#ifdef USE_BATCHING
  _ptWp = batchingMatrix * _ptWp;
  _ptWn = mat3( batchingMatrix ) * _ptWn;
#endif
#ifdef USE_INSTANCING
  _ptWp = instanceMatrix * _ptWp;
  _ptWn = mat3( instanceMatrix ) * _ptWn;
#endif
_ptWp = modelMatrix * _ptWp;
vProcTerrainWorldPos = _ptWp.xyz;
vProcTerrainWorldNormal = normalize( mat3( modelMatrix ) * _ptWn );
vProcTerrainRightView = normalize( mat3( viewMatrix ) * vec3( 1.0, 0.0, 0.0 ) );
vProcTerrainFwdView = normalize( mat3( viewMatrix ) * vec3( 0.0, 0.0, 1.0 ) );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vProcTerrainWorldPos;
varying vec3 vProcTerrainWorldNormal;
varying vec3 vProcTerrainRightView;
varying vec3 vProcTerrainFwdView;
${GLSL_PROC_NOISE_LIB}

float procCliffFracture( vec3 wp ) {
  vec2 uvFace = wp.xz * 0.095 + vec2( wp.y * 0.14, -wp.y * 0.085 );
  float warp = ( procFbm2Low( uvFace * 0.7 ) - 0.5 ) * 0.55;
  float r1 = abs( procValueNoise2( uvFace + vec2( warp, -warp * 0.7 ) ) - 0.5 );
  float crack1 = 1.0 - smoothstep( 0.0, 0.09, r1 );
  float r2 = abs( procValueNoise2( uvFace * 2.35 + vec2( 7.3 - warp, 3.1 + warp ) ) - 0.5 );
  float crack2 = ( 1.0 - smoothstep( 0.0, 0.08, r2 ) ) * 0.65;
  float strata = pow( max( 0.0, -sin( wp.y * 0.92 + warp * 5.2 ) ), 3.0 ) * 0.55;
  return clamp( max( max( crack1, crack2 ), strata ), 0.0, 1.0 );
}

float procTerrainHeight( vec2 wp, float fineFade, float clumpFade ) {
  float micro = procValueNoise2( wp * ${(cfg.gritScale * 2.1).toFixed(4)} ) - 0.5;
  float grit = procValueNoise2( wp * ${cfg.gritScale.toFixed(4)} + vec2( 5.7, -8.1 ) ) - 0.5;
  float clump = procFbm2Low( wp * ${cfg.clumpScale.toFixed(4)} + vec2( 19.4, -13.2 ) ) - 0.5;
  return ( micro * 0.42 + grit * 0.58 ) * fineFade + clump * 0.5 * clumpFade;
}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec2 _twp = vProcTerrainWorldPos.xz;
float _tCamDist = length( vViewPosition );
float _tFineFade = 1.0 - smoothstep( ${cfg.gritFadeStart.toFixed(1)}, ${cfg.gritFadeEnd.toFixed(1)}, _tCamDist );
float _tClumpFade = 1.0 - smoothstep( ${(cfg.gritFadeEnd * 1.8).toFixed(1)}, ${(cfg.gritFadeEnd * 6.5).toFixed(1)}, _tCamDist );

// World-space pebble/sand grit, soil clumping, and macro earth/rock strata
float _tMicro = procValueNoise2( _twp * ${(cfg.gritScale * 2.1).toFixed(4)} ) - 0.5;
float _tGrit = procValueNoise2( _twp * ${cfg.gritScale.toFixed(4)} + vec2( 5.7, -8.1 ) ) - 0.5;
float _tClump = procFbm2( _twp * ${cfg.clumpScale.toFixed(4)} + vec2( 19.4, -13.2 ) ) - 0.5;
float _tMacro = procFbm2Low( _twp * ${cfg.macroScale.toFixed(4)} + vec2( -4.6, 7.9 ) ) - 0.5;

// Sparse mineral pebble speckles right around the car
float _tPebble = smoothstep( 0.28, 0.48, _tMicro ) * _tFineFade * ${(cfg.gritStrength * 0.42).toFixed(4)};

float _tAlbedoMod = clamp(
  1.0
  + ( _tMicro * 0.48 + _tGrit * 0.52 ) * ${cfg.gritStrength.toFixed(4)} * _tFineFade
  + _tClump * ${cfg.clumpStrength.toFixed(4)} * ( 0.45 + 0.55 * _tClumpFade )
  + _tMacro * ${cfg.macroStrength.toFixed(4)}
  + _tPebble,
  0.68,
  1.32
);

// Restrained dry-ochre vs damp-umber mineral color drift (keeps real biome hues intact!)
float _tWarm = ( _tClump * 0.55 + _tMacro * 0.45 ) * ${cfg.tintStrength.toFixed(4)};
vec3 _tTint = vec3( 1.0 + _tWarm * 1.15, 1.0 + _tWarm * 0.35, 1.0 - _tWarm * 1.05 );
diffuseColor.rgb *= _tAlbedoMod * _tTint;
${(cfg.cliffCrackStrength ?? 0) > 0.01 ? `{
  float _cSlope = smoothstep( 0.075, 0.28, 1.0 - abs( vProcTerrainWorldNormal.y ) );
  if ( _cSlope > 0.01 ) {
    float _cMask = procCliffFracture( vProcTerrainWorldPos );
    diffuseColor.rgb *= 1.0 - _cMask * _cSlope * ${(cfg.cliffCrackStrength! * 0.58).toFixed(4)};
  }
}` : ''}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec2 _nwp = vProcTerrainWorldPos.xz;
  float _nDist = length( vViewPosition );
  float _nFineFade = 1.0 - smoothstep( ${cfg.gritFadeStart.toFixed(1)}, ${cfg.gritFadeEnd.toFixed(1)}, _nDist );
  float _nClumpFade = 1.0 - smoothstep( ${(cfg.gritFadeEnd * 1.8).toFixed(1)}, ${(cfg.gritFadeEnd * 6.5).toFixed(1)}, _nDist );
  if ( _nClumpFade > 0.01 ) {
    float _nEps = ${(0.4 / Math.max(0.2, cfg.gritScale)).toFixed(4)};
    float _h0 = procTerrainHeight( _nwp, _nFineFade, _nClumpFade );
    float _hx = procTerrainHeight( _nwp + vec2( _nEps, 0.0 ), _nFineFade, _nClumpFade );
    float _hz = procTerrainHeight( _nwp + vec2( 0.0, _nEps ), _nFineFade, _nClumpFade );
    float _gx = ( _hx - _h0 ) / _nEps * ${cfg.bumpStrength.toFixed(4)};
    float _gz = ( _hz - _h0 ) / _nEps * ${cfg.bumpStrength.toFixed(4)};
    ${(cfg.cliffCrackStrength ?? 0) > 0.01 ? `float _cSlopeN = smoothstep( 0.075, 0.28, 1.0 - abs( vProcTerrainWorldNormal.y ) );
    if ( _cSlopeN > 0.01 ) {
      float _ce = 0.85;
      float _ch0 = -procCliffFracture( vProcTerrainWorldPos );
      float _chx = -procCliffFracture( vProcTerrainWorldPos + vec3( _ce, 0.0, 0.0 ) );
      float _chz = -procCliffFracture( vProcTerrainWorldPos + vec3( 0.0, 0.0, _ce ) );
      _gx += ( _chx - _ch0 ) / _ce * ${(cfg.cliffCrackStrength! * 2.2).toFixed(4)} * _cSlopeN;
      _gz += ( _chz - _ch0 ) / _ce * ${(cfg.cliffCrackStrength! * 2.2).toFixed(4)} * _cSlopeN;
    }` : ''}
    normal = normalize( normal - vProcTerrainRightView * clamp( _gx, -0.95, 0.95 ) - vProcTerrainFwdView * clamp( _gz, -0.95, 0.95 ) );
  }
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  vec2 _rwp = vProcTerrainWorldPos.xz;
  float _rGrit = procValueNoise2( _rwp * ${cfg.gritScale.toFixed(4)} + vec2( 5.7, -8.1 ) ) - 0.5;
  float _rClump = procFbm2Low( _rwp * ${cfg.clumpScale.toFixed(4)} + vec2( 19.4, -13.2 ) ) - 0.5;
  roughnessFactor = clamp( roughnessFactor * ( 1.0 - ( _rGrit * 0.55 + _rClump * 0.45 ) * ${cfg.roughnessVar.toFixed(4)} ), 0.12, 0.99 );
}`
      );
  };

  mat.needsUpdate = true;
  return mat;
}
