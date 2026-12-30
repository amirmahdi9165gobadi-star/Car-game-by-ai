import * as THREE from 'three';

/**
 * Pure-Math Cracked Rock Normal Mapping & PBR Synthesis
 *
 * Generates organic, non-grid geological rock textures using heavily domain-warped
 * ridged tectonic fault lines, sparse fracture-zone fissures, irregular chipped
 * strata ledges, and multi-scale pitted mineral grain.
 *
 * Buffer synthesis is pure TypeScript (zero WebGL calls) so unit tests verify
 * seamless wrapping, unit-length Sobel normals, crevice depth, and geometry UVs.
 */

export type RockMaterialVariant = 'sandstone' | 'granite' | 'slate';

export interface RockPbrBuffers {
  size: number;
  variant: RockMaterialVariant;
  heights: Float32Array;
  crackMask: Float32Array;
  albedoRgba: Uint8Array;
  normalRgba: Uint8Array;
  roughnessRgba: Uint8Array;
}

export interface RockPbrTextureSet {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  dispose: () => void;
}

export interface WorleyCrackSample {
  /** Nearest cell distance (normalized by cell size). */
  f1: number;
  /** Second-nearest cell distance (normalized by cell size). */
  f2: number;
  /** Fracture edge proximity: 0 right on crack seam, growing inward. */
  edge: number;
  /** Stable hash ID [0..1) of the nearest fracture cell. */
  cellId: number;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0 || 1));
  return t * t * (3 - 2 * t);
}

/** Deterministic periodic integer hash returning [0..1). */
function hashPeriodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function periodicValueNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const a = hashPeriodic(ix, iy, period, seed);
  const b = hashPeriodic(ix + 1, iy, period, seed);
  const c = hashPeriodic(ix, iy + 1, period, seed);
  const d = hashPeriodic(ix + 1, iy + 1, period, seed);

  const ab = a + (b - a) * sx;
  const cd = c + (d - c) * sx;
  return ab + (cd - ab) * sy;
}

export function tileableRockFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += periodicValueNoise(u, v, period, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return norm > 0 ? sum / norm : 0.5;
}

export function tileableRidgedFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    const n = periodicValueNoise(u, v, period, seed + o * 131);
    const ridge = 1 - Math.abs(n * 2 - 1);
    sum += ridge * ridge * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return norm > 0 ? sum / norm : 0.5;
}

/**
 * Tileable cellular (Worley) fracture edge field returning distance to the
 * nearest crack boundary (`edge = f2 - f1`). Wraps seamlessly across [0..1).
 */
export function tileableWorleyCrackField(
  u: number,
  v: number,
  cellCount: number,
  seed: number
): WorleyCrackSample {
  const wu = ((u % 1) + 1) % 1;
  const wv = ((v % 1) + 1) % 1;
  const px = wu * cellCount;
  const py = wv * cellCount;
  const ix = Math.floor(px);
  const iy = Math.floor(py);

  let minD1 = 999;
  let minD2 = 999;
  let cellId = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const jx = 0.08 + 0.84 * hashPeriodic(cx, cy, cellCount, seed);
      const jy = 0.08 + 0.84 * hashPeriodic(cx, cy, cellCount, seed + 419);
      const ddx = cx + jx - px;
      const ddy = cy + jy - py;
      const dist = Math.hypot(ddx, ddy);

      if (dist < minD1) {
        minD2 = minD1;
        minD1 = dist;
        cellId = hashPeriodic(cx, cy, cellCount, seed + 911);
      } else if (dist < minD2) {
        minD2 = dist;
      }
    }
  }

  return {
    f1: minD1,
    f2: minD2,
    edge: Math.max(0, minD2 - minD1),
    cellId,
  };
}

/**
 * Builds a wrapped Sobel 3x3 tangent-space normal map from a tileable heightfield.
 * Normal strength is normalized to a 256px reference width so bevel slopes stay
 * physically consistent at 256, 512, or 1024px.
 */
export function buildSobelNormalRgba(
  heights: Float32Array,
  size: number,
  strength: number
): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const scale = strength * (size / 256) * 0.25;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    const rowM = ym * size;
    const row0 = y * size;
    const rowP = yp * size;

    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = heights[rowM + xm];
      const tc = heights[rowM + x];
      const tr = heights[rowM + xp];
      const ml = heights[row0 + xm];
      const mr = heights[row0 + xp];
      const bl = heights[rowP + xm];
      const bc = heights[rowP + x];
      const br = heights[rowP + xp];

      // +X right, +Y up tangent space (Three.js OpenGL normalMap convention)
      const dX = tr + 2 * mr + br - (tl + 2 * ml + bl);
      const dY = bl + 2 * bc + br - (tl + 2 * tc + tr);

      const nx = -dX * scale;
      const ny = -dY * scale;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (row0 + x) * 4;
      out[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  return out;
}

interface VariantPalette {
  seed: number;
  baseRgb: [number, number, number];
  altRgb: [number, number, number];
  ridgeRgb: [number, number, number];
  creviceRgb: [number, number, number];
  strataFreq: number;
  strataWeight: number;
  strataTilt: number;
  normalStrength: number;
  baseRoughness: number;
  crackRoughness: number;
  pitStrength: number;
}

const VARIANT_PALETTES: Record<RockMaterialVariant, VariantPalette> = {
  sandstone: {
    seed: 4411,
    baseRgb: [168, 138, 102],
    altRgb: [132, 98, 66],
    ridgeRgb: [210, 184, 146],
    creviceRgb: [54, 38, 24],
    strataFreq: 4,
    strataWeight: 0.28,
    strataTilt: 0,
    normalStrength: 13.5,
    baseRoughness: 0.84,
    crackRoughness: 0.99,
    pitStrength: 0.22,
  },
  granite: {
    seed: 7829,
    baseRgb: [152, 147, 140],
    altRgb: [108, 104, 99],
    ridgeRgb: [202, 198, 190],
    creviceRgb: [46, 44, 41],
    strataFreq: 2,
    strataWeight: 0.05,
    strataTilt: 0,
    normalStrength: 11.8,
    baseRoughness: 0.78,
    crackRoughness: 0.97,
    pitStrength: 0.25,
  },
  slate: {
    seed: 9173,
    baseRgb: [108, 102, 95],
    altRgb: [72, 68, 64],
    ridgeRgb: [158, 150, 138],
    creviceRgb: [28, 26, 24],
    strataFreq: 5,
    strataWeight: 0.34,
    strataTilt: 1,
    normalStrength: 14.2,
    baseRoughness: 0.81,
    crackRoughness: 0.99,
    pitStrength: 0.22,
  },
};

function stretch(v: number, lo = 0.22, hi = 0.78): number {
  return clamp01((v - lo) / (hi - lo || 1));
}

/**
 * Evaluates a guaranteed-crossing, seamlessly wrapping organic rock fracture line
 * by warping integer-frequency diagonal contours with multi-octave fBM.
 * Never forms closed cobblestone grids and never misses a rock tile.
 */
function sampleContourFault(
  u: number,
  v: number,
  kx: number,
  ky: number,
  phase: number,
  width: number
): number {
  const s = Math.sin((u * kx + v * ky + phase) * Math.PI * 2);
  const d = Math.abs(s);
  const line = 1 - smoothstep(0.0, width, d);
  return Math.pow(line, 1.35);
}

/**
 * Synthesizes seamless organic cracked-rock height, tangent-space normal,
 * crevice-shaded albedo, and matte roughness buffers.
 */
export function synthesizeRockPbrBuffers(
  size = 512,
  variant: RockMaterialVariant = 'sandstone'
): RockPbrBuffers {
  const cfg = VARIANT_PALETTES[variant];
  const pixelCount = size * size;
  const heights = new Float32Array(pixelCount);
  const crackMask = new Float32Array(pixelCount);
  const albedoRgba = new Uint8Array(pixelCount * 4);
  const roughnessRgba = new Uint8Array(pixelCount * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;

      // Strong multi-octave domain warp so fractures bend, kink, and fork organically (never parallel waves!)
      const wMacroU = (tileableRockFbm(u, v, 2, 3, cfg.seed + 17) - 0.5) * 0.62;
      const wMacroV = (tileableRockFbm(u + 0.43, v + 0.19, 2, 3, cfg.seed + 53) - 0.5) * 0.62;
      const wMidU = (tileableRockFbm(u, v, 6, 3, cfg.seed + 113) - 0.5) * 0.18;
      const wMidV = (tileableRockFbm(u + 0.21, v + 0.67, 6, 3, cfg.seed + 179) - 0.5) * 0.18;
      const wFineU = (periodicValueNoise(u, v, 16, cfg.seed + 241) - 0.5) * 0.042;
      const wFineV = (periodicValueNoise(u + 0.51, v + 0.31, 16, cfg.seed + 293) - 0.5) * 0.042;

      const wu = u + wMacroU + wMidU + wFineU;
      const wv = v + wMacroV + wMidV + wFineV;

      // 1) Bold, cross-angled sweeping primary tectonic faults (zero brick grid, zero parallel stripes!)
      const phaseSeed = (cfg.seed % 97) / 97;
      const faultA = sampleContourFault(wu, wv, 1, 1, phaseSeed + 0.13, 0.24);
      const faultB = sampleContourFault(
        u - wMacroU * 0.9 - wMidV * 1.2 + wFineU,
        v + wMacroV * 0.9 + wMidU * 1.2 + wFineV,
        1,
        -2,
        phaseSeed + 0.47,
        0.21
      );
      // Naturally pinch faults along their length so cracks widen in stress zones and taper off cleanly
      const pinchA = 0.15 + 0.85 * smoothstep(0.2, 0.78, stretch(tileableRockFbm(u + 0.13, v + 0.71, 2, 2, cfg.seed + 509)));
      const pinchB = 0.12 + 0.88 * smoothstep(0.24, 0.8, stretch(tileableRockFbm(u + 0.67, v + 0.29, 2, 2, cfg.seed + 571)));
      const primaryFault = Math.max(faultA * pinchA, faultB * pinchB * 0.92);

      // 2) Cross-angled secondary splintering & branching fractures (zone-gated!)
      const zoneMask = smoothstep(0.26, 0.74, stretch(tileableRockFbm(u + 0.19, v + 0.41, 3, 2, cfg.seed + 619)));
      const splinterA = sampleContourFault(
        u + wMacroV * 0.7 + wMidU * 1.6 + wFineU * 2.0,
        v - wMacroU * 0.7 + wMidV * 1.6 + wFineV * 2.0,
        2,
        -1,
        phaseSeed + 0.29,
        0.165
      );
      const splinterB = sampleContourFault(
        u - wMacroU * 0.6 + wMidV * 1.25 + wFineV,
        v + wMacroV * 0.6 - wMidU * 1.25 - wFineU,
        1,
        -1,
        phaseSeed + 0.63,
        0.15
      );
      const secondaryCrack = clamp01(Math.max(splinterA * zoneMask * 0.88, splinterB * (1 - zoneMask * 0.45) * 0.72));

      // 3) High-contrast fractured rock shelves, angular chips & crisp mineral grain
      const macroBody = stretch(tileableRockFbm(u, v, 2, 3, cfg.seed + 853), 0.22, 0.78);
      const ridgedPlanes = stretch(tileableRidgedFbm(wu, wv, 3, 4, cfg.seed + 911), 0.12, 0.82);
      const flakyChip = stretch(tileableRidgedFbm(u + wMidU, v + wMidV, 7, 3, cfg.seed + 977), 0.16, 0.84);
      const microNoise = stretch(tileableRockFbm(u, v, 18, 3, cfg.seed + 1049), 0.26, 0.74);
      const fineSpeck = periodicValueNoise(u, v, 40, cfg.seed + 1151) - 0.5;
      const grain = hashPeriodic(x, y, size, cfg.seed + 1231) - 0.5;

      // Smooth shelf step based on low-freq macro rock body (never a sharp hard-line stripe!)
      const faultShelf = (macroBody - 0.5) * 0.14;

      // Pitted wind-erosion dimples / crystalline rock pores
      const pitSignal = stretch(periodicValueNoise(u + wFineU, v + wFineV, 20, cfg.seed + 1319), 0.22, 0.86);
      const pits = Math.pow(smoothstep(0.62, 0.95, pitSignal), 1.8) * (cfg.pitStrength * 0.72);

      // Broken geological bedding strata (irregularly warped & modulated)
      const strataWarp = wMacroU * 2.1 + wMidV * 1.1;
      const strataCoord = v * cfg.strataFreq + u * cfg.strataTilt + strataWarp;
      const strataRaw = Math.sin(strataCoord * Math.PI * 2);
      const strataMask = 0.3 + 0.7 * macroBody;
      const strataNotch = Math.pow(Math.max(0, -strataRaw), 3.8) * cfg.strataWeight * strataMask;
      const strataStep = strataRaw * 0.32 * cfg.strataWeight * strataMask;

      // Raised bevel lip right alongside deep fissures so sunlight catches crisp torn edges
      const lipHighlight =
        smoothstep(0.03, 0.18, primaryFault) * (1 - smoothstep(0.28, 0.72, primaryFault)) * 0.12;

      const combinedCrack = clamp01(
        Math.max(primaryFault, secondaryCrack * 0.84, strataNotch * 0.7)
      );
      crackMask[idx] = combinedCrack;

      const rawH =
        0.58 +
        faultShelf +
        (macroBody - 0.5) * 0.24 +
        (ridgedPlanes - 0.5) * 0.34 +
        (flakyChip - 0.5) * 0.22 +
        (microNoise - 0.5) * 0.14 +
        fineSpeck * 0.085 +
        grain * 0.055 +
        strataStep +
        lipHighlight -
        pits -
        primaryFault * 0.56 -
        secondaryCrack * 0.28 -
        strataNotch * 0.28;

      heights[idx] = clamp01(rawH);

      // Albedo: rich organic weathered patches + exposed ridges + natural warm/cool rock tone
      const mottle = clamp01(macroBody * 0.56 + flakyChip * 0.44);
      let r = cfg.baseRgb[0] + (cfg.altRgb[0] - cfg.baseRgb[0]) * mottle;
      let g = cfg.baseRgb[1] + (cfg.altRgb[1] - cfg.baseRgb[1]) * mottle;
      let b = cfg.baseRgb[2] + (cfg.altRgb[2] - cfg.baseRgb[2]) * mottle;

      const ridgeMix = clamp01(
        smoothstep(0.46, 0.86, ridgedPlanes) * 0.52 +
          smoothstep(0.54, 0.9, flakyChip) * 0.28 +
          lipHighlight * 2.5
      );
      r += (cfg.ridgeRgb[0] - r) * ridgeMix;
      g += (cfg.ridgeRgb[1] - g) * ridgeMix;
      b += (cfg.ridgeRgb[2] - b) * ridgeMix;

      const gritShade =
        1 + (microNoise - 0.5) * 0.18 + fineSpeck * 0.12 + grain * 0.08 - pits * 0.65 + strataStep * 0.36;
      r *= gritShade;
      g *= gritShade;
      b *= gritShade;

      // Deep crevice occlusion inside torn rock fractures (natural warm-dark shadow depth)
      const cavBlend = smoothstep(0.08, 0.92, combinedCrack);
      r += (cfg.creviceRgb[0] - r) * cavBlend * 0.9;
      g += (cfg.creviceRgb[1] - g) * cavBlend * 0.9;
      b += (cfg.creviceRgb[2] - b) * cavBlend * 0.9;

      const o4 = idx * 4;
      albedoRgba[o4] = Math.max(0, Math.min(255, Math.round(r)));
      albedoRgba[o4 + 1] = Math.max(0, Math.min(255, Math.round(g)));
      albedoRgba[o4 + 2] = Math.max(0, Math.min(255, Math.round(b)));
      albedoRgba[o4 + 3] = 255;

      // Matte cavity-aware roughness: fractures & pores stay ultra-matte, exposed edges catch soft sun
      const roughVal = clamp01(
        cfg.baseRoughness +
          (microNoise - 0.5) * 0.14 +
          fineSpeck * 0.08 -
          ridgeMix * 0.12 +
          pits * 0.32 +
          (cfg.crackRoughness - cfg.baseRoughness) * combinedCrack
      );
      const rByte = Math.round(roughVal * 255);
      roughnessRgba[o4] = rByte;
      roughnessRgba[o4 + 1] = rByte;
      roughnessRgba[o4 + 2] = rByte;
      roughnessRgba[o4 + 3] = 255;
    }
  }

  const normalRgba = buildSobelNormalRgba(heights, size, cfg.normalStrength);

  return {
    size,
    variant,
    heights,
    crackMask,
    albedoRgba,
    normalRgba,
    roughnessRgba,
  };
}

function makeRockDataTex(
  rgba: Uint8Array,
  size: number,
  anisotropy: number,
  isColor: boolean,
  repeat: number
): THREE.DataTexture {
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a GPU-ready seamless cracked-rock PBR texture set for boulders,
 * cliffs, stone monuments, and rocky outcrops.
 */
export function createCrackedRockPbrSet(
  anisotropy: number,
  variant: RockMaterialVariant = 'sandstone',
  repeat = 1.0,
  size = 512
): RockPbrTextureSet {
  const bufs = synthesizeRockPbrBuffers(size, variant);
  const map = makeRockDataTex(bufs.albedoRgba, size, anisotropy, true, repeat);
  const normalMap = makeRockDataTex(bufs.normalRgba, size, anisotropy, false, repeat);
  const roughnessMap = makeRockDataTex(bufs.roughnessRgba, size, anisotropy, false, repeat);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/** Deterministic angular fracture-plane carving so boulders look quarried/broken, not potato-round. */
function rockCleavageRadius(nx: number, ny: number, nz: number, seed: number): number {
  const s = seed * 0.173;
  // Subtle organic displacement
  const a = Math.sin(nx * 2.1 + ny * 1.4 + s) * Math.cos(nz * 1.9 - nx * 1.1 + s * 0.6);
  const b = Math.sin(ny * 3.6 - nz * 2.8 - s * 1.2) * Math.cos(nx * 3.1 + ny * 2.2 + s * 0.5);
  let r = 1.0 + a * 0.18 + (1 - Math.abs(b)) * 0.15 - 0.08;

  // Clip against 5 deterministic cleavage planes for authentic angular sandstone/slate facets
  const planes: [number, number, number, number][] = [
    [0.82, 0.42, 0.38, 0.84],
    [-0.74, 0.56, -0.37, 0.82],
    [0.24, 0.92, -0.31, 0.78],
    [-0.36, -0.18, 0.91, 0.85],
    [0.41, -0.22, -0.88, 0.86],
  ];
  for (let p = 0; p < planes.length; p++) {
    const [px, py, pz, dist] = planes[p];
    const dot = nx * px + ny * py + nz * pz;
    if (dot > dist * 0.75) {
      const target = dist / Math.max(0.35, dot);
      // Softly bevel into the flat cleavage plane
      r = Math.min(r, r * 0.35 + target * 0.65);
    }
  }

  return Math.max(0.62, Math.min(1.24, r));
}

/**
 * Creates an angular, fractured boulder geometry with blended facet/smooth normals
 * and large-scale distortion-free box-projected UVs (no pole pinching, no tile clutter!).
 */
export function createSculptedBoulderGeometry(
  radius = 2.6,
  detail = 2,
  seed = 17,
  uvMetersPerTile = 6.2
): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(radius, detail);
  const pos = base.getAttribute('position');

  for (let i = 0; i < pos.count; i++) {
    const ox = pos.getX(i);
    const oy = pos.getY(i);
    const oz = pos.getZ(i);
    const len = Math.hypot(ox, oy, oz) || 1;
    const nx = ox / len;
    const ny = oy / len;
    const nz = oz / len;

    const rScale = rockCleavageRadius(nx, ny, nz, seed);
    let vx = ox * rScale;
    let vy = oy * rScale * (ny < -0.2 ? 0.68 : 0.88);
    let vz = oz * rScale;

    // Subtle stratified shelf step across rock waist
    vy += Math.sin(ny * 4.4 + nx * 1.9 + seed) * radius * 0.025;
    if (vy < -radius * 0.56) {
      vy = -radius * 0.56 + (vy + radius * 0.56) * 0.25;
    }

    pos.setXYZ(i, vx, vy, vz);
  }

  base.computeVertexNormals();

  const geo = base.index ? base.toNonIndexed() : base;
  if (geo !== base) base.dispose();

  const gPos = geo.getAttribute('position');
  const gNorm = geo.getAttribute('normal');

  // Weld smooth vertex normals across shared corners, blended 52% smooth + 48% facet
  // so cleavage planes catch sharp sunlit rock edges without flat-triangle artifacts.
  const accNormals = new Map<string, [number, number, number]>();
  for (let i = 0; i < gPos.count; i++) {
    const key = `${Math.round(gPos.getX(i) * 500)},${Math.round(gPos.getY(i) * 500)},${Math.round(gPos.getZ(i) * 500)}`;
    const prev = accNormals.get(key);
    if (prev) {
      prev[0] += gNorm.getX(i);
      prev[1] += gNorm.getY(i);
      prev[2] += gNorm.getZ(i);
    } else {
      accNormals.set(key, [gNorm.getX(i), gNorm.getY(i), gNorm.getZ(i)]);
    }
  }
  for (let i = 0; i < gPos.count; i++) {
    const key = `${Math.round(gPos.getX(i) * 500)},${Math.round(gPos.getY(i) * 500)},${Math.round(gPos.getZ(i) * 500)}`;
    const acc = accNormals.get(key)!;
    const al = Math.hypot(acc[0], acc[1], acc[2]) || 1;
    const bx = (acc[0] / al) * 0.52 + gNorm.getX(i) * 0.48;
    const by = (acc[1] / al) * 0.52 + gNorm.getY(i) * 0.48;
    const bz = (acc[2] / al) * 0.52 + gNorm.getZ(i) * 0.48;
    const bl = Math.hypot(bx, by, bz) || 1;
    gNorm.setXYZ(i, bx / bl, by / bl, bz / bl);
  }
  gNorm.needsUpdate = true;

  const uvArr = new Float32Array((gPos.count / 3) * 3 * 2);
  const uvScale = 1 / Math.max(1.0, uvMetersPerTile);

  for (let i = 0; i < gPos.count; i += 3) {
    const fnx = Math.abs(gNorm.getX(i) + gNorm.getX(i + 1) + gNorm.getX(i + 2));
    const fny = Math.abs(gNorm.getY(i) + gNorm.getY(i + 1) + gNorm.getY(i + 2));
    const fnz = Math.abs(gNorm.getZ(i) + gNorm.getZ(i + 1) + gNorm.getZ(i + 2));

    for (let k = 0; k < 3; k++) {
      const vi = i + k;
      const vx = gPos.getX(vi);
      const vy = gPos.getY(vi);
      const vz = gPos.getZ(vi);
      if (fny >= fnx && fny >= fnz) {
        uvArr[vi * 2] = vx * uvScale;
        uvArr[vi * 2 + 1] = vz * uvScale;
      } else if (fnx >= fnz) {
        uvArr[vi * 2] = vz * uvScale;
        uvArr[vi * 2 + 1] = vy * uvScale;
      } else {
        uvArr[vi * 2] = vx * uvScale;
        uvArr[vi * 2 + 1] = vy * uvScale;
      }
    }
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.computeBoundingSphere();
  return geo;
}
