import * as THREE from 'three';

export type VehicleAOVariant = 'car' | 'suv' | 'bus' | 'moto';

export interface CornerAOOptions {
  /** Minimum brightness multiplier right inside the tightest corner/seam (0.25..0.95). */
  minAo?: number;
  /** Vertical UV span over which base-to-ground AO fades to 1.0 (in UV units). */
  baseFadeUv?: number;
  /** Optional subtle upper overhang / cornice AO strength (0 = off, 0.25 = noticeable crease). */
  topCreaseStrength?: number;
  /** Top UV span over which cornice AO fades in (in UV units). */
  topFadeUv?: number;
  /** Subtle ambient darkening at horizontal vertical-edge corners/seams (0..0.35). */
  edgeCreaseStrength?: number;
  /** Unique shader cache key suffix. */
  variantId?: string;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Signed distance to a 2D rounded rectangle centered at origin with half-extents (hx, hy) and corner radius r.
 * Negative inside, 0 on border, positive outside.
 */
function sdRoundedBox2D(px: number, py: number, hx: number, hy: number, r: number): number {
  const qx = Math.abs(px) - hx + r;
  const qy = Math.abs(py) - hy + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Pure helper: computes smooth wall-base ambient occlusion factor [minAo..1.0].
 * Returns darkest value right at the floor/sidewalk seam (heightFrac = 0) and 1.0 above fadeHeight.
 */
export function computeWallBaseAO(heightAboveBase: number, fadeHeight = 1.45, minAo = 0.44): number {
  if (fadeHeight <= 0) return 1.0;
  const t = smoothstep(0, fadeHeight, Math.max(0, heightAboveBase));
  return minAo + (1.0 - minAo) * t;
}

/**
 * Pure helper: computes concave corner crevice occlusion from normalized distances to two meeting surfaces.
 */
export function computeCornerCreviceAO(
  distA: number,
  distB: number,
  radius = 0.85,
  minAo = 0.46
): number {
  if (radius <= 0) return 1.0;
  const fa = smoothstep(0, radius, Math.max(0, distA));
  const fb = smoothstep(0, radius, Math.max(0, distB));
  // Strongest occlusion right at the crease where BOTH distances approach zero
  const cornerMask = (1 - fa) * (1 - fb);
  return 1.0 - (1.0 - minAo) * cornerMask;
}

/**
 * Pure helper: synthesizes a seamless RGBA linear-alpha contact AO buffer under a vehicle:
 * - Rounded-rectangular underbody chassis cavity (matching real rocker panels, splitter, diffuser)
 * - Soft ambient penumbra feathering outward beyond bumpers and tires
 * - 4 tight deep tire contact-patch occlusion wells (or 2 inline wells for motorcycles)
 * Borders are guaranteed transparent (alpha = 0) so no square decal edge ever appears.
 */
export function synthesizeVehicleContactAOBuffer(
  size = 256,
  variant: VehicleAOVariant = 'car'
): { size: number; rgba: Uint8Array; alpha: Float32Array } {
  const n = size * size;
  const rgba = new Uint8Array(n * 4);
  const alpha = new Float32Array(n);

  // Half-extents inside normalized [-1..1] plane space (leaving crisp feather margin on all 4 sides)
  const bodyHx = variant === 'moto' ? 0.14 : variant === 'bus' ? 0.56 : 0.52;
  const bodyHy = variant === 'moto' ? 0.56 : variant === 'bus' ? 0.72 : 0.68;
  const cornerR = variant === 'bus' ? 0.11 : variant === 'suv' ? 0.16 : 0.19;

  // Tire contact well positions (normalized [-1..1] coords)
  const wheels: Array<{ x: number; y: number; rx: number; ry: number; strength: number }> =
    variant === 'moto'
      ? [
          { x: 0, y: -0.44, rx: 0.12, ry: 0.21, strength: 0.94 },
          { x: 0, y: 0.44, rx: 0.13, ry: 0.22, strength: 0.95 },
        ]
      : variant === 'bus'
        ? [
            { x: -0.48, y: -0.47, rx: 0.13, ry: 0.13, strength: 0.94 },
            { x: 0.48, y: -0.47, rx: 0.13, ry: 0.13, strength: 0.94 },
            { x: -0.48, y: 0.42, rx: 0.14, ry: 0.15, strength: 0.95 },
            { x: 0.48, y: 0.42, rx: 0.14, ry: 0.15, strength: 0.95 },
          ]
        : [
            { x: -0.45, y: -0.44, rx: 0.14, ry: 0.15, strength: 0.95 },
            { x: 0.45, y: -0.44, rx: 0.14, ry: 0.15, strength: 0.95 },
            { x: -0.45, y: 0.44, rx: 0.15, ry: 0.16, strength: 0.96 },
            { x: 0.45, y: 0.44, rx: 0.15, ry: 0.16, strength: 0.96 },
          ];

  for (let py = 0; py < size; py++) {
    const ny = (py + 0.5) / size * 2 - 1;
    for (let px = 0; px < size; px++) {
      const nx = (px + 0.5) / size * 2 - 1;
      const i = py * size + px;

      const sd = sdRoundedBox2D(nx, ny, bodyHx, bodyHy, cornerR);

      // 1) Wide soft sky-occlusion penumbra extending outside footprint
      const penumbra = (1 - smoothstep(-0.08, 0.34, sd)) * 0.46;

      // 2) Deep underbody chassis cavity right inside sills, front splitter, and rear diffuser
      const cavity = (1 - smoothstep(-0.14, 0.08, sd)) * 0.72;

      // 3) Tight inner core darkening right beneath the center floorpan
      const coreSd = sdRoundedBox2D(nx, ny, bodyHx * 0.74, bodyHy * 0.74, cornerR * 0.7);
      const core = (1 - smoothstep(-0.1, 0.16, coreSd)) * 0.42;

      // 4) Combine layers multiplicatively in transmittance space (physical AO stacking!)
      let transmit = (1 - penumbra) * (1 - cavity) * (1 - core);

      // Slightly stronger darkening beneath low side sills / bumpers
      const tireHeight = variant === 'suv' ? 0.88 : variant === 'bus' ? 0.92 : 1.0;
      for (let w = 0; w < wheels.length; w++) {
        const wh = wheels[w];
        const dx = (nx - wh.x) / wh.rx;
        const dy = (ny - wh.y) / wh.ry;
        const d2 = dx * dx + dy * dy;
        if (d2 < 2.2) {
          const patch = Math.exp(-d2 * 2.15) * wh.strength * tireHeight;
          transmit *= 1 - patch * 0.9;
        }
      }

      // Soft outer circular-box vignette guarantees exact alpha=0 at all 4 canvas edges
      const edgeDist = Math.max(Math.abs(nx), Math.abs(ny));
      const edgeFade = 1 - smoothstep(0.84, 0.99, edgeDist);
      const a = clamp01((1 - transmit) * edgeFade);

      alpha[i] = a;
      const idx = i * 4;
      // Cool deep charcoal shadow tint (matches real outdoor sky-bounce shadows)
      rgba[idx] = 6;
      rgba[idx + 1] = 8;
      rgba[idx + 2] = 12;
      rgba[idx + 3] = Math.round(a * 255);
    }
  }

  return { size, rgba, alpha };
}

/**
 * Pure helper: synthesizes a soft linear corner/gutter gradient AO texture.
 * - V = 0 (bottom edge) sits flush against the wall/curb seam (darkest)
 * - V = 1 (top edge) feathers smoothly out to alpha = 0 across the floor/asphalt
 */
export function synthesizeCornerGradientAOBuffer(size = 128): {
  size: number;
  rgba: Uint8Array;
  alpha: Float32Array;
} {
  const n = size * size;
  const rgba = new Uint8Array(n * 4);
  const alpha = new Float32Array(n);

  for (let y = 0; y < size; y++) {
    // V = 0 at row 0 (flush seam), V = 1 at row size-1 (feathered outer edge)
    const v = y / (size - 1);
    const inv = 1 - v;
    const falloff = inv * inv * (0.45 + 0.55 * inv);
    const a = clamp01(falloff * 0.88);
    const aByte = Math.round(a * 255);
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      alpha[i] = a;
      const idx = i * 4;
      rgba[idx] = 8;
      rgba[idx + 1] = 10;
      rgba[idx + 2] = 14;
      rgba[idx + 3] = aByte;
    }
  }

  return { size, rgba, alpha };
}

const cachedVehicleAOTex = new Map<VehicleAOVariant, THREE.DataTexture>();
let cachedCornerGradientTex: THREE.DataTexture | null = null;

/**
 * Returns a shared, cached high-detail chassis + 4-tire contact AO texture.
 */
export function createVehicleContactAOTexture(
  variant: VehicleAOVariant = 'car',
  anisotropy = 4
): THREE.DataTexture {
  const existing = cachedVehicleAOTex.get(variant);
  if (existing) {
    existing.anisotropy = Math.max(existing.anisotropy, anisotropy);
    return existing;
  }
  const buf = synthesizeVehicleContactAOBuffer(256, variant);
  const tex = new THREE.DataTexture(buf.rgba, buf.size, buf.size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  cachedVehicleAOTex.set(variant, tex);
  return tex;
}

/**
 * Returns a shared, cached soft linear gradient AO texture for wall-floor seams,
 * vertical 90-degree interior wall corners, and road-curb gutters.
 */
export function createCornerGradientAOTexture(anisotropy = 4): THREE.DataTexture {
  if (cachedCornerGradientTex) {
    cachedCornerGradientTex.anisotropy = Math.max(cachedCornerGradientTex.anisotropy, anisotropy);
    return cachedCornerGradientTex;
  }
  const buf = synthesizeCornerGradientAOBuffer(128);
  const tex = new THREE.DataTexture(buf.rgba, buf.size, buf.size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  cachedCornerGradientTex = tex;
  return tex;
}

/**
 * Creates a reusable transparent gradient AO material for wall-to-floor seams,
 * vertical interior corners, and road-curb gutter ribbons (zero Z-fighting).
 */
export function createCornerGradientAOMaterial(
  opacity = 0.52,
  anisotropy = 4
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: createCornerGradientAOTexture(anisotropy),
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
  });
}

/**
 * Creates a fitted contact-AO ground mesh beneath any vehicle (player, AI traffic, or parked).
 * Sets polygonOffset + renderOrder so AO renders cleanly above asphalt & wet puddles without Z-fighting.
 */
export function createVehicleContactAOMesh(
  width: number,
  length: number,
  options?: {
    variant?: VehicleAOVariant;
    opacity?: number;
    yOffset?: number;
    zOffset?: number;
    texture?: THREE.Texture;
  }
): THREE.Mesh {
  const variant = options?.variant ?? 'car';
  const tex = options?.texture ?? createVehicleContactAOTexture(variant);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: options?.opacity ?? 0.86,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, options?.yOffset ?? 0.022, options?.zOffset ?? 0);
  mesh.renderOrder = 2;
  mesh.name = 'vehicle-contact-ao';
  return mesh;
}

/**
 * Safely patches any architectural MeshStandardMaterial (building facades, shopfronts,
 * plinths, courtyard walls, curbs) with vertical base-to-ground contact AO, optional
 * upper cornice/overhang AO, and subtle vertical-edge crevice darkening.
 * Chains safely with any existing onBeforeCompile / customProgramCacheKey.
 */
export function attachArchitecturalCornerAO(
  mat: THREE.MeshStandardMaterial,
  opts: CornerAOOptions = {}
): THREE.MeshStandardMaterial {
  const minAo = opts.minAo ?? 0.48;
  const baseFadeUv = opts.baseFadeUv ?? 0.36;
  const topCreaseStrength = opts.topCreaseStrength ?? 0.0;
  const topFadeUv = opts.topFadeUv ?? 0.14;
  const edgeCreaseStrength = opts.edgeCreaseStrength ?? 0.0;
  const variantId = opts.variantId ?? 'std';

  const prevOnBeforeCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;
  const hasCustomKey =
    prevCacheKey && prevCacheKey !== THREE.Material.prototype.customProgramCacheKey;

  mat.customProgramCacheKey = function () {
    const prevKey = hasCustomKey ? prevCacheKey.call(mat) : '';
    return `${prevKey ? prevKey + '-' : ''}arch-corner-ao-v1-${variantId}`;
  };

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) prevOnBeforeCompile.call(mat, shader, renderer);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vArchAoUv;
varying vec3 vArchAoNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vArchAoUv = uv;
vArchAoNormal = normalize( normal );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vArchAoUv;
varying vec3 vArchAoNormal;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  // Apply ambient occlusion strictly on vertical wall faces (never darken flat roofs!)
  float _aoIsWall = 1.0 - smoothstep( 0.45, 0.78, abs( vArchAoNormal.y ) );
  if ( _aoIsWall > 0.01 ) {
    float _aoBase = mix( ${minAo.toFixed(3)}, 1.0, smoothstep( 0.0, ${baseFadeUv.toFixed(3)}, max( 0.0, vArchAoUv.y ) ) );
    float _aoFactor = _aoBase;
    ${
      topCreaseStrength > 0.001
        ? `float _aoTopDist = max( 0.0, 1.0 - vArchAoUv.y );
    float _aoTop = mix( ${(1.0 - topCreaseStrength).toFixed(3)}, 1.0, smoothstep( 0.0, ${topFadeUv.toFixed(3)}, _aoTopDist ) );
    _aoFactor *= _aoTop;`
        : ''
    }
    ${
      edgeCreaseStrength > 0.001
        ? `float _aoEdge = abs( fract( vArchAoUv.x ) - 0.5 ) * 2.0;
    _aoFactor *= 1.0 - ${edgeCreaseStrength.toFixed(3)} * smoothstep( 0.80, 1.0, _aoEdge );`
        : ''
    }
    float _aoApplied = mix( 1.0, _aoFactor, _aoIsWall );
    diffuseColor.rgb *= _aoApplied;
  }
}`
      );
  };
  mat.needsUpdate = true;
  return mat;
}

/**
 * Safely patches a curb or sidewalk edge material so the gutter seam side (uv.x -> 0)
 * darkens smoothly into the asphalt road contact crease.
 */
export function attachGutterEdgeAO(
  mat: THREE.MeshStandardMaterial,
  opts?: { minAo?: number; fadeUv?: number; variantId?: string }
): THREE.MeshStandardMaterial {
  const minAo = opts?.minAo ?? 0.56;
  const fadeUv = opts?.fadeUv ?? 0.45;
  const variantId = opts?.variantId ?? 'curb';

  const prevOnBeforeCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;
  const hasCustomKey =
    prevCacheKey && prevCacheKey !== THREE.Material.prototype.customProgramCacheKey;

  mat.customProgramCacheKey = function () {
    const prevKey = hasCustomKey ? prevCacheKey.call(mat) : '';
    return `${prevKey ? prevKey + '-' : ''}gutter-edge-ao-v1-${variantId}`;
  };

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) prevOnBeforeCompile.call(mat, shader, renderer);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vGutterAoUv;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vGutterAoUv = uv;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vGutterAoUv;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  float _gAo = mix( ${minAo.toFixed(3)}, 1.0, smoothstep( 0.0, ${fadeUv.toFixed(3)}, clamp( vGutterAoUv.x, 0.0, 1.0 ) ) );
  diffuseColor.rgb *= _gAo;
}`
      );
  };
  mat.needsUpdate = true;
  return mat;
}
