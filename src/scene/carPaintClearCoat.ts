import * as THREE from 'three';
import type { PaintFinishStyle, VehicleCustomization } from '../types/game';

export interface CarClearCoatParams {
  clearcoat: number;
  clearcoatRoughness: number;
  clearcoatNormalScale: number;
  ior: number;
  reflectivity: number;
  specularIntensity: number;
  envMapIntensity: number;
  baseRoughness: number;
  baseMetalness: number;
}

const TAU = Math.PI * 2;

/**
 * Pure CPU generator for a seamless tileable subtle automotive clearcoat
 * micro-texture ("factory orange-peel" lacquer ripple).
 * Tangent-space normals stay very close to (0, 0, 1) so sky/sun reflections
 * remain mirror-sharp with realistic physical depth rather than wavy bumps.
 */
export function synthesizeClearCoatNormalBuffer(size = 128): {
  size: number;
  rgba: Uint8Array;
  maxSlope: number;
} {
  const n = size * size;
  const h = new Float32Array(n);

  // Seamless periodic multi-harmonic lacquer heightfield
  for (let y = 0; y < size; y++) {
    const v = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;
      const w1 = Math.sin(u * 4 + v * 2) * Math.cos(v * 5 - u * 1) * 0.45;
      const w2 = Math.sin(u * 9 - v * 6 + 1.3) * 0.25;
      const w3 = Math.cos(u * 15 + v * 11 + 2.4) * 0.14;
      const w4 = Math.sin(u * 23 - v * 19 + 0.7) * 0.08;
      h[y * size + x] = w1 + w2 + w3 + w4;
    }
  }

  const rgba = new Uint8Array(n * 4);
  const strength = 0.042;
  let maxSlope = 0;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (h[y * size + xp] - h[y * size + xm]) * 0.5 * strength;
      const dy = (h[yp * size + x] - h[ym * size + x]) * 0.5 * strength;
      const slope = Math.hypot(dx, dy);
      if (slope > maxSlope) maxSlope = slope;

      const invLen = 1 / Math.hypot(dx, dy, 1);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      rgba[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      rgba[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      rgba[idx + 3] = 255;
    }
  }

  return { size, rgba, maxSlope };
}

/**
 * Pure physically grounded two-stage OEM basecoat + polyurethane clearcoat solver.
 * Separates the sharper mirror-gloss clearcoat top lobe (clearcoatRoughness ~0.04..0.06)
 * from the softer colored metallic/pearl basecoat beneath (roughness ~0.22..0.38).
 */
export function computeCarClearCoatParams(
  cust: Partial<VehicleCustomization>,
  isSoftwareGl = false,
  damageHealth = 100
): CarClearCoatParams {
  const finish: PaintFinishStyle = cust.finishStyle ?? 'gloss';
  const rawCoat = THREE.MathUtils.clamp(cust.clearcoat ?? 1.0, 0, 1);
  const rawMetal = THREE.MathUtils.clamp(cust.metalness ?? 0.48, 0, 1);
  const rawRough = THREE.MathUtils.clamp(cust.roughness ?? 0.24, 0.08, 0.85);
  const scuff = THREE.MathUtils.clamp((100 - damageHealth) / 100, 0, 1);

  if (finish === 'matte') {
    return {
      clearcoat: THREE.MathUtils.clamp(rawCoat * 0.25, 0, 0.14),
      clearcoatRoughness: THREE.MathUtils.clamp(0.42 + scuff * 0.25, 0.35, 0.72),
      clearcoatNormalScale: 0.015,
      ior: 1.48,
      reflectivity: 0.35,
      specularIntensity: 0.55,
      envMapIntensity: 0.52,
      baseRoughness: THREE.MathUtils.clamp(rawRough + scuff * 0.22, 0.50, 0.88),
      baseMetalness: THREE.MathUtils.clamp(rawMetal, 0.12, 0.45),
    };
  }

  let coatPeak = 1.0;
  let coatRough = 0.042;
  let ior = 1.52;
  let reflectivity = 0.92;
  let envInt = 0.96;
  let baseMinRough = 0.22;
  let baseMaxRough = 0.44;
  let baseMinMetal = 0.28;
  let baseMaxMetal = 0.78;

  if (finish === 'metallic') {
    coatPeak = 0.96;
    coatRough = 0.046;
    ior = 1.52;
    reflectivity = 0.91;
    envInt = 0.95;
    baseMinRough = 0.24;
    baseMaxRough = 0.42;
    baseMinMetal = 0.48;
    baseMaxMetal = 0.82;
  } else if (finish === 'pearlescent') {
    coatPeak = 1.0;
    coatRough = 0.036;
    ior = 1.54;
    reflectivity = 0.94;
    envInt = 1.0;
    baseMinRough = 0.20;
    baseMaxRough = 0.38;
    baseMinMetal = 0.36;
    baseMaxMetal = 0.72;
  }

  // Keep clearcoat visibly rich on both GPU and software WebGL
  const swFactor = isSoftwareGl ? 0.94 : 1.0;
  const effectiveCoat = THREE.MathUtils.clamp(
    rawCoat * coatPeak * swFactor * (1 - scuff * 0.32),
    0,
    1
  );
  const effectiveCoatRough = THREE.MathUtils.clamp(
    coatRough + (1 - rawCoat) * 0.06 + scuff * 0.24,
    0.032,
    0.45
  );

  return {
    clearcoat: effectiveCoat,
    clearcoatRoughness: effectiveCoatRough,
    clearcoatNormalScale: isSoftwareGl ? 0.025 : 0.038,
    ior,
    reflectivity,
    specularIntensity: 1.0,
    envMapIntensity: envInt,
    baseRoughness: THREE.MathUtils.clamp(
      Math.max(rawRough, baseMinRough) + scuff * 0.26,
      baseMinRough,
      Math.min(0.88, baseMaxRough + scuff * 0.44)
    ),
    baseMetalness: THREE.MathUtils.clamp(rawMetal, baseMinMetal, baseMaxMetal),
  };
}

let cachedSharedCoatNormalTex: THREE.DataTexture | null = null;

/**
 * Creates a fresh seamless clearcoat normal DataTexture (safe for independent disposal).
 */
export function createClearCoatNormalTexture(anisotropy = 4, size = 128): THREE.DataTexture {
  const { rgba } = synthesizeClearCoatNormalBuffer(size);
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Returns a shared cached seamless clearcoat normal DataTexture (never dispose per-vehicle).
 */
export function getSharedClearCoatNormalMap(anisotropy = 4): THREE.DataTexture {
  if (!cachedSharedCoatNormalTex) {
    cachedSharedCoatNormalTex = createClearCoatNormalTexture(anisotropy, 128);
  }
  return cachedSharedCoatNormalTex;
}

/**
 * Applies full two-stage automotive clearcoat optics to a MeshPhysicalMaterial.
 */
export function applyCarClearCoat(
  mat: THREE.MeshPhysicalMaterial,
  cust: Partial<VehicleCustomization>,
  isSoftwareGl = false,
  damageHealth = 100,
  coatNormalTex?: THREE.DataTexture | null
): CarClearCoatParams {
  const p = computeCarClearCoatParams(cust, isSoftwareGl, damageHealth);
  mat.clearcoat = p.clearcoat;
  mat.clearcoatRoughness = p.clearcoatRoughness;
  mat.ior = p.ior;
  mat.reflectivity = p.reflectivity;
  mat.specularIntensity = p.specularIntensity;
  mat.specularColor.setHex(0xffffff);
  mat.envMapIntensity = p.envMapIntensity;
  mat.roughness = p.baseRoughness;
  mat.metalness = p.baseMetalness;

  if (coatNormalTex !== null) {
    const tex = coatNormalTex ?? getSharedClearCoatNormalMap();
    mat.clearcoatNormalMap = tex;
    mat.clearcoatNormalScale.set(p.clearcoatNormalScale, p.clearcoatNormalScale);
  }
  mat.needsUpdate = true;
  return p;
}
