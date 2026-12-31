import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { TimeOfDayPreset, WeatherMode } from '../types/game';

export interface AcesFilmicParams {
  /** Linear exposure multiplier fed into the ACES middle-gray pivot (1 / 0.6). */
  exposure: number;
  /** Midtone contrast pivot around linear 0.18 middle gray (0.85..1.30). */
  contrast: number;
  /** Rec.709 luminance-preserving saturation multiplier (0.75..1.30). */
  saturation: number;
  /** Subtle black-point toe lift preserving shadow detail without washing out darks (0..0.04). */
  shadowLift: number;
  /** RGB balance applied gently in shadows (cool slate vs neutral). */
  shadowTint: [number, number, number];
  /** RGB balance applied gently in highlights (warm golden vs crisp neutral). */
  highlightTint: [number, number, number];
  /** Extra highlight rolloff desaturation for filmic shoulder realism (0..0.35). */
  highlightDesat: number;
  /** Subtle edge vignette darkening for photographic framing (0..0.28). */
  vignette: number;
}

/**
 * Pure helper returning balanced ACES filmic exposure and color grading parameters
 * tailored to time of day, weather, and active HDR exhaust flame energy.
 */
export function computeAcesFilmicParams(
  timeOfDay: TimeOfDayPreset,
  weather: WeatherMode,
  flameIntensity = 0
): AcesFilmicParams {
  const isOvercast = weather === 'cloudy' || weather === 'fog' || weather === 'rain' || weather === 'heavy_rain';
  const isWet = weather === 'rain' || weather === 'heavy_rain';
  const flameTrim = Math.max(0, Math.min(1.5, flameIntensity)) * 0.02;

  if (timeOfDay === 'night') {
    return {
      exposure: (isWet ? 1.18 : 1.24) - flameTrim * 0.35,
      contrast: isOvercast ? 1.08 : 1.11,
      saturation: 1.10,
      // Minimal linear toe keeps night sky deep midnight navy while lifting midtone body detail
      shadowLift: 0.0018,
      shadowTint: [0.92, 0.96, 1.08],
      highlightTint: [1.05, 1.0, 0.94],
      highlightDesat: 0.14,
      vignette: 0.16,
    };
  }

  if (timeOfDay === 'sunset') {
    return {
      // ACES shoulder cleanly compresses bright sunset horizon, allowing richer midtone exposure
      exposure: (isWet ? 0.98 : isOvercast ? 1.01 : 1.05) - flameTrim * 0.25,
      contrast: isOvercast ? 1.06 : 1.09,
      saturation: isOvercast ? 1.02 : 1.08,
      shadowLift: 0.0016,
      shadowTint: [0.94, 0.96, 1.06],
      highlightTint: [1.06, 1.0, 0.92],
      highlightDesat: 0.18,
      vignette: 0.12,
    };
  }

  if (timeOfDay === 'sunrise') {
    return {
      exposure: (isWet ? 0.98 : isOvercast ? 1.02 : 1.05) - flameTrim * 0.2,
      contrast: isOvercast ? 1.05 : 1.08,
      saturation: isOvercast ? 1.02 : 1.06,
      shadowLift: 0.0014,
      shadowTint: [0.95, 0.98, 1.06],
      highlightTint: [1.05, 1.01, 0.94],
      highlightDesat: 0.16,
      vignette: 0.1,
    };
  }

  // Balanced daylight: crisp contrast, neutral sky blues, clean sunlight rolloff
  return {
    exposure: isWet ? 0.92 : isOvercast ? 0.95 : 0.97,
    contrast: isOvercast ? 1.04 : 1.07,
    saturation: isOvercast ? 1.01 : 1.05,
    shadowLift: 0.0008,
    shadowTint: [0.97, 0.99, 1.03],
    highlightTint: [1.02, 1.01, 0.98],
    highlightDesat: 0.12,
    vignette: 0.08,
  };
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function sanitizeChannel(v: number): number {
  if (Number.isNaN(v) || v <= 0) return 0;
  return v > 32 ? 32 : v;
}

/**
 * Exact linear-to-sRGB IEC 61966-2-1 transfer function (CPU mirror of GLSL shader).
 */
export function linearToSrgbChannel(v: number): number {
  const c = clamp01(v);
  if (c <= 0.0031308) return c * 12.92;
  return 1.055 * Math.pow(c, 1.0 / 2.4) - 0.055;
}

function rrtAndOdtFitScalar(v: number): number {
  const a = v * (v + 0.0245786) - 0.000090537;
  const b = v * (0.983729 * v + 0.432951) + 0.238081;
  return b > 1e-6 ? a / b : 0;
}

/**
 * Pure CPU mirror of the shared GLSL ACES Filmic RRT+ODT + color-balance curve.
 * Useful for unit testing highlight rolloff, monotonicity, hue preservation, and NaN safety.
 */
export function applyAcesFilmicToneMapCpu(
  rIn: number,
  gIn: number,
  bIn: number,
  params: AcesFilmicParams
): [number, number, number] {
  // 1. Sanitize HDR input (protects against NaN/Inf clearcoat specular spikes turning black)
  let r = sanitizeChannel(rIn);
  let g = sanitizeChannel(gIn);
  let b = sanitizeChannel(bIn);

  // 2. Apply exposure with Three.js ACES middle-gray factor (1 / 0.6)
  const expScale = Math.max(0.05, params.exposure) / 0.6;
  r *= expScale;
  g *= expScale;
  b *= expScale;

  // 3. sRGB -> ACES AP1 (Stephen Hill fitted ACESInputMat)
  const ir = 0.59719 * r + 0.35458 * g + 0.04823 * b;
  const ig = 0.07600 * r + 0.90834 * g + 0.01566 * b;
  const ib = 0.02840 * r + 0.13383 * g + 0.83777 * b;

  // 4. RRT + ODT fit
  const fr = rrtAndOdtFitScalar(ir);
  const fg = rrtAndOdtFitScalar(ig);
  const fb = rrtAndOdtFitScalar(ib);

  // 5. ACES AP1 -> Linear sRGB (Stephen Hill fitted ACESOutputMat)
  r = clamp01(1.60475 * fr - 0.53108 * fg - 0.07367 * fb);
  g = clamp01(-0.10208 * fr + 1.10813 * fg - 0.00605 * fb);
  b = clamp01(-0.00327 * fr - 0.07276 * fg + 1.07602 * fb);

  // 6. Subtle shadow toe lift & warm-highlight / cool-shadow color split
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const shadowW = Math.pow(Math.max(0, 1 - luma), 1.6);
  const hiW = Math.pow(clamp01(luma), 1.35);

  r = r * (1 + (params.shadowTint[0] - 1) * shadowW) * (1 + (params.highlightTint[0] - 1) * hiW) + params.shadowLift * shadowW;
  g = g * (1 + (params.shadowTint[1] - 1) * shadowW) * (1 + (params.highlightTint[1] - 1) * hiW) + params.shadowLift * shadowW;
  b = b * (1 + (params.shadowTint[2] - 1) * shadowW) * (1 + (params.highlightTint[2] - 1) * hiW) + params.shadowLift * shadowW;

  // 7. Gentle filmic contrast around 0.18 display-referred pivot
  const pivot = 0.18;
  const ct = Math.max(0.5, params.contrast);
  r = Math.pow(clamp01(r), 1.0) > 0 ? clamp01(pivot * Math.pow(Math.max(1e-5, r) / pivot, ct)) : 0;
  g = Math.pow(clamp01(g), 1.0) > 0 ? clamp01(pivot * Math.pow(Math.max(1e-5, g) / pivot, ct)) : 0;
  b = Math.pow(clamp01(b), 1.0) > 0 ? clamp01(pivot * Math.pow(Math.max(1e-5, b) / pivot, ct)) : 0;

  // 8. Rec.709 luminance-preserving saturation + gentle shoulder highlight desaturation
  const luma2 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const sat = params.saturation * (1 - params.highlightDesat * Math.pow(clamp01(luma2), 2.4));
  r = clamp01(luma2 + (r - luma2) * sat);
  g = clamp01(luma2 + (g - luma2) * sat);
  b = clamp01(luma2 + (b - luma2) * sat);

  return [r, g, b];
}

/**
 * Shared GLSL helpers implementing Stephen Hill fitted ACES Filmic RRT+ODT,
 * HDR NaN/Inf sanitization, balanced light/color grading, subtle vignette, and sRGB output.
 * Used identically by both GPU EffectComposer and software WebGL direct rendering.
 */
export const ACES_FILMIC_GLSL = /* glsl */ `
  uniform float uAcesExposure;
  uniform float uAcesContrast;
  uniform float uAcesSaturation;
  uniform float uAcesShadowLift;
  uniform vec3 uAcesShadowTint;
  uniform vec3 uAcesHighlightTint;
  uniform float uAcesHighlightDesat;
  uniform float uAcesVignette;

  vec3 sanitizeHdrColor(vec3 c) {
    // Reject NaN/Inf clearcoat specular spikes before bloom or ACES tone mapping
    vec3 safe = vec3(
      (c.r >= 0.0 && c.r < 64.0) ? c.r : ((c.r >= 64.0) ? 32.0 : 0.0),
      (c.g >= 0.0 && c.g < 64.0) ? c.g : ((c.g >= 64.0) ? 32.0 : 0.0),
      (c.b >= 0.0 && c.b < 64.0) ? c.b : ((c.b >= 64.0) ? 32.0 : 0.0)
    );
    return min(safe, vec3(32.0));
  }

  vec3 acesRrtAndOdtFit(vec3 v) {
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.432951) + 0.238081;
    return a / max(b, vec3(1e-6));
  }

  vec3 applyAcesFilmicAndGrade(vec3 hdrColor, vec2 screenUv) {
    const mat3 ACESInputMat = mat3(
      vec3( 0.59719, 0.07600, 0.02840 ),
      vec3( 0.35458, 0.90834, 0.13383 ),
      vec3( 0.04823, 0.01566, 0.83777 )
    );
    const mat3 ACESOutputMat = mat3(
      vec3(  1.60475, -0.10208, -0.00327 ),
      vec3( -0.53108,  1.10813, -0.07276 ),
      vec3( -0.07367, -0.00605,  1.07602 )
    );

    vec3 color = sanitizeHdrColor(hdrColor) * (uAcesExposure / 0.6);
    color = ACESInputMat * color;
    color = acesRrtAndOdtFit(color);
    color = clamp(ACESOutputMat * color, 0.0, 1.0);

    // Subtle shadow toe lift & warm-highlight / cool-shadow split balance
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float shadowW = pow(max(0.0, 1.0 - luma), 1.6);
    float hiW = pow(clamp(luma, 0.0, 1.0), 1.35);
    color *= mix(vec3(1.0), uAcesShadowTint, shadowW);
    color *= mix(vec3(1.0), uAcesHighlightTint, hiW);
    color += vec3(uAcesShadowLift * shadowW);

    // Gentle filmic contrast anchored around 0.18 linear middle gray
    const float pivot = 0.18;
    color = clamp(pivot * pow(max(color, vec3(1e-5)) / pivot, vec3(uAcesContrast)), 0.0, 1.0);

    // Luminance-preserving saturation with gentle highlight shoulder desaturation
    float luma2 = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float sat = uAcesSaturation * (1.0 - uAcesHighlightDesat * pow(clamp(luma2, 0.0, 1.0), 2.4));
    color = clamp(mix(vec3(luma2), color, sat), 0.0, 1.0);

    // Subtle photographic corner vignette keeping center UI and car vibrant
    if (uAcesVignette > 0.001) {
      vec2 d = (screenUv - 0.5) * vec2(1.0, 0.92);
      float vig = 1.0 - smoothstep(0.42, 0.92, length(d)) * uAcesVignette;
      color *= vig;
    }

    return color;
  }

  vec3 encodeLinearToSrgb(vec3 linearColor) {
    vec3 c = clamp(linearColor, 0.0, 1.0);
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }
`;

export function createAcesUniforms(initial: AcesFilmicParams) {
  return {
    uAcesExposure: { value: initial.exposure },
    uAcesContrast: { value: initial.contrast },
    uAcesSaturation: { value: initial.saturation },
    uAcesShadowLift: { value: initial.shadowLift },
    uAcesShadowTint: { value: new THREE.Vector3(...initial.shadowTint) },
    uAcesHighlightTint: { value: new THREE.Vector3(...initial.highlightTint) },
    uAcesHighlightDesat: { value: initial.highlightDesat },
    uAcesVignette: { value: initial.vignette },
  };
}

/**
 * Zero-allocation uniform updater shared between EffectComposer AcesFilmicPass and direct fallback shader.
 */
export function syncAcesUniforms(
  uniforms: Record<string, { value: unknown }>,
  params: AcesFilmicParams
): void {
  if (uniforms.uAcesExposure) uniforms.uAcesExposure.value = params.exposure;
  if (uniforms.uAcesContrast) uniforms.uAcesContrast.value = params.contrast;
  if (uniforms.uAcesSaturation) uniforms.uAcesSaturation.value = params.saturation;
  if (uniforms.uAcesShadowLift) uniforms.uAcesShadowLift.value = params.shadowLift;
  if (uniforms.uAcesShadowTint && uniforms.uAcesShadowTint.value instanceof THREE.Vector3) {
    uniforms.uAcesShadowTint.value.set(params.shadowTint[0], params.shadowTint[1], params.shadowTint[2]);
  }
  if (uniforms.uAcesHighlightTint && uniforms.uAcesHighlightTint.value instanceof THREE.Vector3) {
    uniforms.uAcesHighlightTint.value.set(
      params.highlightTint[0],
      params.highlightTint[1],
      params.highlightTint[2]
    );
  }
  if (uniforms.uAcesHighlightDesat) uniforms.uAcesHighlightDesat.value = params.highlightDesat;
  if (uniforms.uAcesVignette) uniforms.uAcesVignette.value = params.vignette;
}

/**
 * Creates a full-screen EffectComposer output pass applying ACES Filmic tone mapping,
 * balanced light/color grading, subtle vignette, and exact sRGB encoding in a single pass.
 * Replaces default OutputPass so HDR linear scenes are tone-mapped exactly once.
 */
export function createAcesFilmicShaderPass(initial?: AcesFilmicParams): ShaderPass {
  const params = initial ?? computeAcesFilmicParams('sunset', 'clear', 0);
  const shader = {
    uniforms: {
      tDiffuse: { value: null },
      ...createAcesUniforms(params),
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      ${ACES_FILMIC_GLSL}
      void main() {
        vec4 texel = texture2D(tDiffuse, vUv);
        vec3 mapped = applyAcesFilmicAndGrade(texel.rgb, vUv);
        gl_FragColor = vec4(encodeLinearToSrgb(mapped), texel.a);
      }
    `,
  };
  const pass = new ShaderPass(shader);
  // Ensure Three.js never applies a second built-in tone mapping pass over our ACES output
  pass.material.toneMapped = false;
  return pass;
}
