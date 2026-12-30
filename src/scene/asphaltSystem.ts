import * as THREE from 'three';
import { createAsphaltPbrSet } from './realisticTextures';
import {
  DEFAULT_ASPHALT_NOISE_CONFIG,
  GLSL_PROC_NOISE_LIB,
} from './proceduralSurfaceNoise';

/**
 * Actual provided real asphalt texture reference assets in /public/assets/aistudio/.
 * Note: Only 2 asphalt reference images were present in the project attachments
 * (Utility_0024 macro mottling map and Mask_0027 weathered patina/micro-crackle mask).
 */
export const ASPHALT_UTILITY_TEXTURE_URL =
  '/assets/aistudio/cMesh_TexturePack01_Utility_0024_ba95b880.jpg';
export const ASPHALT_MASK_TEXTURE_URL =
  '/assets/aistudio/cMesh_TexturePack01_Mask_0027_f1d7e645.jpg';

/**
 * World-space meters per single primary asphalt texture tile.
 * At 11.5 m per 1024px tile, texel density is ~89 px/m (~1.1 cm/px),
 * keeping aggregate and micro-wear crisp at driver height without tiny tiling grids.
 */
export const ASPHALT_TILE_METERS = 11.5;
export const ASPHALT_UV_SCALE = 1 / ASPHALT_TILE_METERS;

/**
 * Non-harmonic rotated world-space scales for macro anti-tiling breakup.
 */
export const ASPHALT_MACRO_SCALE_A = 0.0231; // ~43.3 m period (Utility_0024)
export const ASPHALT_MACRO_SCALE_B = 0.0112; // ~89.3 m period, rotated 37° (Utility_0024)
export const ASPHALT_WEAR_SCALE = 0.0518; // ~19.3 m period, rotated 23° (Mask_0027)

export interface AsphaltVariantOptions {
  /** Subtle tint warmth shift for road classes (1.0 = neutral base). */
  tintStrength?: number;
  /** How strongly the secondary weathered wear mask (Mask_0027) modulates albedo (0..1). */
  wearStrength?: number;
  /** How strongly the macro tonal map (Utility_0024) modulates paving variation (0..1). */
  macroStrength?: number;
  /** Strength of subtle roughness variation across worn vs matte patches (0..1). */
  roughnessVar?: number;
  /** Cache key suffix so Three.js compiles cleanly per road shader variant if needed. */
  variantId?: string;
}

export interface DecodedAsphaltSources {
  size: number;
  utilityLuma: Float32Array;
  maskLuma: Float32Array;
  utilityTex: THREE.CanvasTexture;
  maskTex: THREE.CanvasTexture;
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface GlobalAsphaltSystem {
  readonly map: THREE.Texture;
  readonly normalMap: THREE.Texture;
  readonly roughnessMap: THREE.Texture;
  readonly macroTex: THREE.Texture;
  readonly wearTex: THREE.Texture;
  readonly ready: Promise<boolean>;
  isRealTexturesLoaded: () => boolean;
  /**
   * Patches any asphalt MeshStandardMaterial to blend world-space rotated macro
   * variation (Utility_0024) and secondary wear breakup (Mask_0027), and
   * automatically upgrades its maps once the reference JPEGs finish decoding.
   */
  enhanceMaterial: (mat: THREE.MeshStandardMaterial, opts?: AsphaltVariantOptions) => void;
  /**
   * Synchronizes wet/dry asphalt PBR response across every registered road material.
   */
  syncWetness: (roughness: number, metalness: number, envMapIntensity: number) => void;
  /** Returns all currently registered asphalt materials using this global system. */
  getMaterials: () => readonly THREE.MeshStandardMaterial[];
  dispose: () => void;
}

interface PatchedMaterialEntry {
  mat: THREE.MeshStandardMaterial;
  uniforms: {
    uAsphaltMacroTex: { value: THREE.Texture };
    uAsphaltWearTex: { value: THREE.Texture };
    uMacroStrength: { value: number };
    uWearStrength: { value: number };
    uRoughVar: { value: number };
    uTintStrength: { value: number };
  };
}

/**
 * Pure helper: maps world XZ meters directly to continuous asphalt UVs.
 * Guarantees uniform texel density across avenues, alleys, intersections,
 * curves, bridges, and parking lots with zero width stretching or segment seams.
 */
export function computeWorldSpaceAsphaltUV(
  worldX: number,
  worldZ: number,
  uvScale = ASPHALT_UV_SCALE
): [number, number] {
  return [worldX * uvScale, worldZ * uvScale];
}

/**
 * Rewrites a BufferGeometry's UV attribute in-place from its world-space XZ vertex positions.
 * Intended strictly for asphalt meshes (roads, alleys, bridge decks, parking lots).
 */
export function applyWorldSpaceAsphaltUVs(
  geometry: THREE.BufferGeometry,
  uvScale = ASPHALT_UV_SCALE
): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position');
  if (!pos) return geometry;
  let uv = geometry.getAttribute('uv');
  if (!uv || uv.count !== pos.count) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geometry.setAttribute('uv', uv);
  }
  for (let i = 0; i < pos.count; i++) {
    const [u, v] = computeWorldSpaceAsphaltUV(pos.getX(i), pos.getZ(i), uvScale);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Pure helper: computes normalized average luminance edge delta across left/right
 * and top/bottom borders (0 = perfectly seamless, 1 = stark seam).
 */
export function computeEdgeSeamScore(luma: Float32Array, size: number): number {
  if (size <= 1 || luma.length !== size * size) return 0;
  let diffSum = 0;
  for (let i = 0; i < size; i++) {
    diffSum += Math.abs(luma[i * size] - luma[i * size + (size - 1)]);
    diffSum += Math.abs(luma[i] - luma[(size - 1) * size + i]);
  }
  return diffSum / (size * 2);
}

/**
 * Pure helper: softly cross-blends wrapped opposite edges if a source image
 * has a measurable edge seam, leaving already-seamless textures crisp.
 */
export function makeSeamlessLuma(src: Float32Array, size: number, blendWidthRatio = 0.08): Float32Array {
  const seamScore = computeEdgeSeamScore(src, size);
  if (seamScore < 0.045) return src; // Already seamless — preserve maximum detail

  const out = new Float32Array(src);
  const bw = Math.max(4, Math.floor(size * blendWidthRatio));
  const half = Math.floor(size / 2);

  // Horizontal offset blend across the center seam wrapped to borders
  const tmp = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const shiftedX = (x + half) % size;
      const dEdge = Math.min(x, size - 1 - x);
      const t = dEdge < bw ? 0.5 * (1 - Math.cos((Math.PI * dEdge) / bw)) : 1;
      const origVal = out[y * size + x];
      const wrapVal = out[y * size + shiftedX];
      tmp[y * size + x] = origVal * t + wrapVal * (1 - t);
    }
  }
  // Vertical offset blend
  for (let y = 0; y < size; y++) {
    const dEdge = Math.min(y, size - 1 - y);
    const t = dEdge < bw ? 0.5 * (1 - Math.cos((Math.PI * dEdge) / bw)) : 1;
    const shiftedY = (y + half) % size;
    for (let x = 0; x < size; x++) {
      const origVal = tmp[y * size + x];
      const wrapVal = tmp[shiftedY * size + x];
      out[y * size + x] = origVal * t + wrapVal * (1 - t);
    }
  }
  return out;
}

/**
 * Pure deterministic integer hash for fine aggregate mineral speckle (no grid artifacts).
 */
function hashPixel(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Pure helper: derives physically grounded warm dusty asphalt RGB, roughness, and height
 * buffers from the two supplied grayscale texture reference maps.
 * Kept restrained (no exaggerated dark tar cracks or cartoon bumps).
 */
export function synthesizeAsphaltBuffersFromSources(
  utilityLuma: Float32Array,
  maskLuma: Float32Array,
  size: number
): {
  albedoRgba: Uint8ClampedArray;
  roughnessRgba: Uint8ClampedArray;
  normalRgba: Uint8ClampedArray;
} {
  const n = size * size;
  const albedoRgba = new Uint8ClampedArray(n * 4);
  const roughnessRgba = new Uint8ClampedArray(n * 4);
  const normalRgba = new Uint8ClampedArray(n * 4);
  const heights = new Float32Array(n);

  // Measure source means so tone mapping stays stable even if brightness differs
  let utilSum = 0;
  let maskSum = 0;
  for (let i = 0; i < n; i++) {
    utilSum += utilityLuma[i];
    maskSum += maskLuma[i];
  }
  const utilMean = utilSum / n || 0.5;
  const maskMean = maskSum / n || 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      // Centered deviations around 0 for controlled natural mixing
      const uDev = utilityLuma[i] - utilMean;
      const mDev = maskLuma[i] - maskMean;

      // Subtle fine crushed-stone mineral grain (keeps close-ups natural)
      const grit = hashPixel(x, y, 719) - 0.5;
      const stoneSpeck = grit > 0.34 ? (grit - 0.34) * 1.4 : 0;

      // Gentle clamped mask deviation prevents stark bright/dark blotches
      const clampedM = Math.max(-0.26, Math.min(0.24, mDev));
      const clampedU = Math.max(-0.22, Math.min(0.22, uDev));

      // Authentic warm sun-baked dusty asphalt tone (matches Urmia daylight reference photos)
      const baseLum =
        104 +
        clampedU * 44 +
        clampedM * 36 +
        grit * 15 +
        stoneSpeck * 18;

      const idx = i * 4;
      // Subtle warm taupe-gray mineral balance (slightly warmer than cool slate)
      albedoRgba[idx] = Math.max(58, Math.min(168, Math.round(baseLum + 5 + clampedU * 8)));
      albedoRgba[idx + 1] = Math.max(56, Math.min(162, Math.round(baseLum + 1 + clampedU * 4)));
      albedoRgba[idx + 2] = Math.max(50, Math.min(150, Math.round(baseLum - 5 - clampedU * 3)));
      albedoRgba[idx + 3] = 255;

      // Height field: mostly gentle aggregate + restrained patina micro-crackle (no deep potholes!)
      heights[i] = clampedU * 0.22 + clampedM * 0.55 + grit * 0.26 + stoneSpeck * 0.2;

      // Roughness (linear): matte dusty pores ~0.94, lightly worn mineral patches ~0.76
      const rFloat = Math.max(0.68, Math.min(0.97, 0.88 - clampedM * 0.22 - clampedU * 0.08 - stoneSpeck * 0.1));
      const rByte = Math.round(rFloat * 255);
      roughnessRgba[idx] = rByte;
      roughnessRgba[idx + 1] = rByte;
      roughnessRgba[idx + 2] = rByte;
      roughnessRgba[idx + 3] = 255;
    }
  }

  // Subtle Sobel-like wrapped normal map (low amplitude so sunlight grazes realistically)
  const strength = 1.45;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heights[y * size + xm];
      const hR = heights[y * size + xp];
      const hD = heights[ym * size + x];
      const hU = heights[yp * size + x];

      const nx = (hL - hR) * strength;
      const ny = (hD - hU) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      normalRgba[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      normalRgba[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      normalRgba[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      normalRgba[idx + 3] = 255;
    }
  }

  return { albedoRgba, roughnessRgba, normalRgba };
}

function configureAsphaltTexture(
  tex: THREE.Texture,
  anisotropy: number,
  isColor: boolean
): THREE.Texture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

function makeNeutralGrayDataTex(anisotropy: number, value = 128): THREE.DataTexture {
  const data = new Uint8Array([
    value, value, value, 255,
    value, value, value, 255,
    value, value, value, 255,
    value, value, value, 255,
  ]);
  const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
  configureAsphaltTexture(tex, anisotropy, false);
  return tex;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load asphalt texture: ${url}`));
    img.src = url;
  });
}

function extractLumaFromImage(img: HTMLImageElement, targetSize: number): Float32Array {
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Float32Array(targetSize * targetSize).fill(0.5);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetSize, targetSize);
  const pixels = ctx.getImageData(0, 0, targetSize, targetSize).data;
  const luma = new Float32Array(targetSize * targetSize);
  for (let i = 0; i < luma.length; i++) {
    const idx = i * 4;
    luma[i] = (pixels[idx] * 0.299 + pixels[idx + 1] * 0.587 + pixels[idx + 2] * 0.114) / 255;
  }
  return makeSeamlessLuma(luma, targetSize);
}

function makeCanvasFromRgba(rgba: Uint8ClampedArray, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = new ImageData(new Uint8ClampedArray(rgba), size, size);
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function makeGrayscaleCanvas(luma: Float32Array, size: number): HTMLCanvasElement {
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(luma[i] * 255)));
    const idx = i * 4;
    rgba[idx] = v;
    rgba[idx + 1] = v;
    rgba[idx + 2] = v;
    rgba[idx + 3] = 255;
  }
  return makeCanvasFromRgba(rgba, size);
}

function downsampleLuma(src: Float32Array, srcSize: number, dstSize: number): Float32Array {
  if (srcSize === dstSize) return src;
  const step = srcSize / dstSize;
  const out = new Float32Array(dstSize * dstSize);
  for (let y = 0; y < dstSize; y++) {
    const y0 = Math.floor(y * step);
    const y1 = Math.min(srcSize, Math.floor((y + 1) * step));
    for (let x = 0; x < dstSize; x++) {
      const x0 = Math.floor(x * step);
      const x1 = Math.min(srcSize, Math.floor((x + 1) * step));
      let sum = 0;
      let count = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          sum += src[sy * srcSize + sx];
          count++;
        }
      }
      out[y * dstSize + x] = count > 0 ? sum / count : 0.5;
    }
  }
  return out;
}

// Module-level promise cache so the 4K source JPEGs are only fetched & decoded once per session.
let cachedRawImagesPromise: Promise<[HTMLImageElement, HTMLImageElement]> | null = null;
let cachedCpuBuffers: {
  size: number;
  utilityLuma: Float32Array;
  maskLuma: Float32Array;
  albedoRgba: Uint8ClampedArray;
  roughnessRgba: Uint8ClampedArray;
  normalRgba: Uint8ClampedArray;
} | null = null;

async function loadAndSynthesizeAsphaltCpu(): Promise<NonNullable<typeof cachedCpuBuffers>> {
  if (cachedCpuBuffers) return cachedCpuBuffers;
  if (!cachedRawImagesPromise) {
    cachedRawImagesPromise = Promise.all([
      loadHtmlImage(ASPHALT_UTILITY_TEXTURE_URL),
      loadHtmlImage(ASPHALT_MASK_TEXTURE_URL),
    ]).catch((err) => {
      cachedRawImagesPromise = null;
      throw err;
    });
  }
  const [utilImg, maskImg] = await cachedRawImagesPromise;
  // 1024x1024 keeps VRAM compact (~15 MB total with mipmaps) while remaining razor-sharp
  const size = 1024;
  const utilityLuma = extractLumaFromImage(utilImg, size);
  const maskLuma = extractLumaFromImage(maskImg, size);
  const { albedoRgba, roughnessRgba, normalRgba } = synthesizeAsphaltBuffersFromSources(
    utilityLuma,
    maskLuma,
    size
  );
  cachedCpuBuffers = {
    size,
    utilityLuma,
    maskLuma,
    albedoRgba,
    roughnessRgba,
    normalRgba,
  };
  return cachedCpuBuffers;
}

/**
 * Creates a shared city-wide asphalt PBR system backed by the two provided
 * seamless reference textures (Utility_0024 and Mask_0027).
 *
 * Frame 0 mounts immediately with a synchronous procedural fallback; once the
 * two real reference images decode, every registered asphalt material across
 * the entire city (including dynamically streamed chunks) upgrades seamlessly.
 */
export function createGlobalAsphaltSystem(
  anisotropy: number,
  registerTex?: (t: THREE.Texture) => THREE.Texture
): GlobalAsphaltSystem {
  const track = <T extends THREE.Texture>(t: T): T => (registerTex ? (registerTex(t) as T) : t);
  const ownedTextures: THREE.Texture[] = [];
  const own = <T extends THREE.Texture>(t: T): T => {
    ownedTextures.push(t);
    return track(t);
  };

  // Immediate synchronous PBR fallback so frame 0 renders with zero flash
  const fallback = createAsphaltPbrSet(anisotropy);
  configureAsphaltTexture(fallback.map, anisotropy, true);
  configureAsphaltTexture(fallback.normalMap, anisotropy, false);
  configureAsphaltTexture(fallback.roughnessMap, anisotropy, false);

  let activeMap: THREE.Texture = own(fallback.map);
  let activeNormalMap: THREE.Texture = own(fallback.normalMap);
  let activeRoughnessMap: THREE.Texture = own(fallback.roughnessMap);
  let activeMacroTex: THREE.Texture = own(makeNeutralGrayDataTex(anisotropy, 128));
  let activeWearTex: THREE.Texture = own(makeNeutralGrayDataTex(anisotropy, 128));

  let disposed = false;
  let loadedReal = false;
  const entries: PatchedMaterialEntry[] = [];

  const enhanceMaterial = (
    mat: THREE.MeshStandardMaterial,
    opts: AsphaltVariantOptions = {}
  ) => {
    const tintStrength = opts.tintStrength ?? 1.0;
    const wearStrength = opts.wearStrength ?? 0.36;
    const macroStrength = opts.macroStrength ?? 0.42;
    const roughnessVar = opts.roughnessVar ?? 0.14;
    const variantId = opts.variantId ?? 'std';

    mat.map = activeMap;
    mat.normalMap = activeNormalMap;
    mat.roughnessMap = activeRoughnessMap;

    const uniforms = {
      uAsphaltMacroTex: { value: activeMacroTex },
      uAsphaltWearTex: { value: activeWearTex },
      uMacroStrength: { value: macroStrength },
      uWearStrength: { value: wearStrength },
      uRoughVar: { value: roughnessVar },
      uTintStrength: { value: tintStrength },
    };

    const prevOnBeforeCompile = mat.onBeforeCompile;
    const noiseCfg = DEFAULT_ASPHALT_NOISE_CONFIG;
    mat.customProgramCacheKey = () => `global-asphalt-v2-${variantId}`;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevOnBeforeCompile) prevOnBeforeCompile.call(mat, shader, renderer);

      Object.assign(shader.uniforms, uniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vAsphaltWorldPos;
varying vec3 vAsphaltRightView;
varying vec3 vAsphaltFwdView;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 _asphaltWp = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  _asphaltWp = batchingMatrix * _asphaltWp;
#endif
#ifdef USE_INSTANCING
  _asphaltWp = instanceMatrix * _asphaltWp;
#endif
_asphaltWp = modelMatrix * _asphaltWp;
vAsphaltWorldPos = _asphaltWp.xyz;
vAsphaltRightView = normalize( mat3( viewMatrix ) * vec3( 1.0, 0.0, 0.0 ) );
vAsphaltFwdView = normalize( mat3( viewMatrix ) * vec3( 0.0, 0.0, 1.0 ) );`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform sampler2D uAsphaltMacroTex;
uniform sampler2D uAsphaltWearTex;
uniform float uMacroStrength;
uniform float uWearStrength;
uniform float uRoughVar;
uniform float uTintStrength;
varying vec3 vAsphaltWorldPos;
varying vec3 vAsphaltRightView;
varying vec3 vAsphaltFwdView;

vec2 asphaltRot2D( vec2 p, float c, float s ) {
  return vec2( p.x * c - p.y * s, p.x * s + p.y * c );
}
${GLSL_PROC_NOISE_LIB}

float asphaltProcHeight( vec2 wp, float fineFade, float midFade ) {
  float fineGrit = procValueNoise2( wp * 5.6 ) - 0.5;
  float agg = procValueNoise2( wp * 1.9 + vec2( 11.7, -7.3 ) ) - 0.5;
  float patchN = procFbm2Low( wp * 0.21 + vec2( -3.1, 8.4 ) ) - 0.5;
  return ( fineGrit * 0.45 + agg * 0.55 ) * fineFade + patchN * 0.35 * midFade;
}`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
vec2 _awp = vAsphaltWorldPos.xz;
float _camDist = length( vViewPosition );
float _detailFade = 1.0 - smoothstep( 140.0, 520.0, _camDist );
float _fineFade = 1.0 - smoothstep( 28.0, 95.0, _camDist );

// Macro paving-batch mottling from Utility_0024 at two non-harmonic rotated world scales
vec2 _uvMacroA = _awp * ${ASPHALT_MACRO_SCALE_A.toFixed(4)};
vec2 _uvMacroB = asphaltRot2D( _awp, 0.7986, 0.6018 ) * ${ASPHALT_MACRO_SCALE_B.toFixed(4)} + vec2( 0.43, 0.19 );
float _macroA = texture2D( uAsphaltMacroTex, _uvMacroA ).r - 0.5;
float _macroB = texture2D( uAsphaltMacroTex, _uvMacroB ).r - 0.5;
float _macroSignal = ( _macroA * 0.62 + _macroB * 0.38 ) * uMacroStrength;

// Secondary wear/patina breakup from Mask_0027 rotated 23° so no tile grid ever shows
vec2 _uvWear = asphaltRot2D( _awp, 0.9205, 0.3907 ) * ${ASPHALT_WEAR_SCALE.toFixed(4)} + vec2( 0.37, 0.61 );
float _wearSignal = ( texture2D( uAsphaltWearTex, _uvWear ).r - 0.5 ) * uWearStrength * ( 0.45 + 0.55 * _detailFade );

// Procedural multi-octave asphalt mineral aggregate & weathered patch breakup
float _pFineGrit = procValueNoise2( _awp * 5.6 ) - 0.5;
float _pAgg = procValueNoise2( _awp * 1.9 + vec2( 11.7, -7.3 ) ) - 0.5;
float _pPatch = procFbm2( _awp * 0.21 + vec2( -3.1, 8.4 ) ) - 0.5;
float _pMacro = procValueNoise2( _awp * 0.055 + vec2( 2.5, -4.2 ) ) - 0.5;
float _pSpeck = smoothstep( 0.30, 0.49, _pFineGrit ) * _fineFade * 0.065;
float _pTone = ( _pFineGrit * 0.55 + _pAgg * 0.45 ) * ${noiseCfg.aggregateStrength.toFixed(4)} * _fineFade
             + ( _pPatch * 0.65 + _pMacro * 0.35 ) * ${noiseCfg.patchStrength.toFixed(4)}
             + _pSpeck;

float _toneMod = clamp( 1.0 + _macroSignal * 0.22 + _wearSignal * 0.18 + _pTone, 0.78, 1.22 );
// Ultra-subtle mineral warmth drift between paving batches (never artificial hues)
float _warmMix = _macroB * 0.035 * uTintStrength + ( _pPatch * 0.6 + _pMacro * 0.4 ) * ${noiseCfg.tintStrength.toFixed(4)} * uTintStrength;
vec3 _mineralDrift = vec3( 1.0 + _warmMix, 1.0 + _warmMix * 0.34, 1.0 - _warmMix * 0.88 );
diffuseColor.rgb *= _toneMod * _mineralDrift;`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
{
  vec2 _anwp = vAsphaltWorldPos.xz;
  float _anDist = length( vViewPosition );
  float _anFine = 1.0 - smoothstep( 28.0, 95.0, _anDist );
  float _anMid = 1.0 - smoothstep( 140.0, 420.0, _anDist );
  if ( _anMid > 0.01 ) {
    float _anEps = 0.28;
    float _ah0 = asphaltProcHeight( _anwp, _anFine, _anMid );
    float _ahx = asphaltProcHeight( _anwp + vec2( _anEps, 0.0 ), _anFine, _anMid );
    float _ahz = asphaltProcHeight( _anwp + vec2( 0.0, _anEps ), _anFine, _anMid );
    float _agx = ( _ahx - _ah0 ) / _anEps * ${noiseCfg.bumpStrength.toFixed(4)};
    float _agz = ( _ahz - _ah0 ) / _anEps * ${noiseCfg.bumpStrength.toFixed(4)};
    normal = normalize( normal - vAsphaltRightView * clamp( _agx, -0.5, 0.5 ) - vAsphaltFwdView * clamp( _agz, -0.5, 0.5 ) );
  }
}`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
vec2 _rwp = vAsphaltWorldPos.xz;
vec2 _rUvWear = asphaltRot2D( _rwp, 0.9205, 0.3907 ) * ${ASPHALT_WEAR_SCALE.toFixed(4)} + vec2( 0.37, 0.61 );
vec2 _rUvMacro = _rwp * ${ASPHALT_MACRO_SCALE_A.toFixed(4)};
float _rWear = ( texture2D( uAsphaltWearTex, _rUvWear ).r - 0.5 );
float _rMacro = ( texture2D( uAsphaltMacroTex, _rUvMacro ).r - 0.5 );
float _rProc = ( procValueNoise2( _rwp * 5.6 ) - 0.5 ) * 0.45 + ( procValueNoise2( _rwp * 1.9 + vec2( 11.7, -7.3 ) ) - 0.5 ) * 0.35 + ( procFbm2Low( _rwp * 0.21 + vec2( -3.1, 8.4 ) ) - 0.5 ) * 0.20;
roughnessFactor = clamp( roughnessFactor * ( 1.0 - ( _rWear * 0.72 + _rMacro * 0.28 ) * uRoughVar - _rProc * ${noiseCfg.roughnessVar.toFixed(4)} ), 0.08, 0.99 );`
        );
    };
    mat.needsUpdate = true;

    entries.push({ mat, uniforms });
  };

  const syncWetness = (roughness: number, metalness: number, envMapIntensity: number) => {
    for (const { mat } of entries) {
      mat.roughness = roughness;
      mat.metalness = metalness;
      mat.envMapIntensity = envMapIntensity;
    }
  };

  const ready = (async (): Promise<boolean> => {
    // Gracefully stay on procedural fallback in headless Node/unit-test contexts without DOM Image
    if (typeof window === 'undefined' || typeof Image === 'undefined' || typeof document === 'undefined') {
      return false;
    }
    try {
      const cpu = await loadAndSynthesizeAsphaltCpu();
      if (disposed) return false;

      const mapTex = own(new THREE.CanvasTexture(makeCanvasFromRgba(cpu.albedoRgba, cpu.size)));
      configureAsphaltTexture(mapTex, anisotropy, true);

      const normalTex = own(new THREE.CanvasTexture(makeCanvasFromRgba(cpu.normalRgba, cpu.size)));
      configureAsphaltTexture(normalTex, anisotropy, false);

      const roughTex = own(new THREE.CanvasTexture(makeCanvasFromRgba(cpu.roughnessRgba, cpu.size)));
      configureAsphaltTexture(roughTex, anisotropy, false);

      // Compact 512x512 secondary textures keep VRAM low while breaking repetition across km-scale roads
      const macroLuma = downsampleLuma(cpu.utilityLuma, cpu.size, 512);
      const wearLuma = downsampleLuma(cpu.maskLuma, cpu.size, 512);
      const macroTex = own(new THREE.CanvasTexture(makeGrayscaleCanvas(macroLuma, 512)));
      configureAsphaltTexture(macroTex, anisotropy, false);
      const wearTex = own(new THREE.CanvasTexture(makeGrayscaleCanvas(wearLuma, 512)));
      configureAsphaltTexture(wearTex, anisotropy, false);

      activeMap = mapTex;
      activeNormalMap = normalTex;
      activeRoughnessMap = roughTex;
      activeMacroTex = macroTex;
      activeWearTex = wearTex;
      loadedReal = true;

      for (const entry of entries) {
        entry.mat.map = activeMap;
        entry.mat.normalMap = activeNormalMap;
        entry.mat.roughnessMap = activeRoughnessMap;
        entry.uniforms.uAsphaltMacroTex.value = activeMacroTex;
        entry.uniforms.uAsphaltWearTex.value = activeWearTex;
        entry.mat.needsUpdate = true;
      }

      return true;
    } catch {
      return false;
    }
  })();

  return {
    get map() {
      return activeMap;
    },
    get normalMap() {
      return activeNormalMap;
    },
    get roughnessMap() {
      return activeRoughnessMap;
    },
    get macroTex() {
      return activeMacroTex;
    },
    get wearTex() {
      return activeWearTex;
    },
    ready,
    isRealTexturesLoaded: () => loadedReal,
    enhanceMaterial,
    syncWetness,
    getMaterials: () => entries.map((e) => e.mat),
    dispose: () => {
      disposed = true;
      // Only dispose directly if no external registerTex callback manages lifecycle
      if (!registerTex) {
        for (const t of ownedTextures) t.dispose();
      }
      ownedTextures.length = 0;
      entries.length = 0;
    },
  };
}
