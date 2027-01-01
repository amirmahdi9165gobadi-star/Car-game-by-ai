import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { CameraMode } from '../types/game';
import {
  ACES_FILMIC_GLSL,
  computeAcesFilmicParams,
  createAcesUniforms,
  syncAcesUniforms,
  type AcesFilmicParams,
} from './acesToneMapping';

/** Dedicated Three.js render layer reserved for isolating the active player car mask. */
export const PLAYER_CAR_LAYER = 3;

export interface MotionBlurInput {
  /** Signed or unsigned vehicle/player linear speed in m/s (1 m/s = 3.6 km/h). */
  speedMs: number;
  /** Camera angular turn/pan rate in rad/s (cornering, drifting, fast look). */
  cameraAngularRate: number;
  /** Active camera mode ('chase' | 'close' | 'hood' | 'cockpit' | 'cinematic' | 'orbit' | 'free'). */
  cameraMode: CameraMode;
  /** True when the player is driving the car; false on foot. */
  inCar: boolean;
  /** True when paused, in garage, or world map modal is open. */
  isPausedOrGarage: boolean;
  /** Optional lateral turn velocity component projected into screen-space (-1..1 scale). */
  panRateX?: number;
  /** Optional vertical pitch velocity component projected into screen-space (-1..1 scale). */
  panRateY?: number;
  /** Optional user strength multiplier (0..1.5, default 1.0). */
  strengthScale?: number;
}

export interface MotionBlurParams {
  /** Normalized overall blur intensity (0..1). */
  strength: number;
  /** Radial speed-line blur length in UV space. */
  radialAmount: number;
  /** Screen-space lateral blur offset from camera pan/yaw rate. */
  panX: number;
  /** Screen-space vertical blur offset from camera pitch rate. */
  panY: number;
  /** False when parked/stationary so zero offscreen render passes execute. */
  enabled: boolean;
}

export interface FocusUv {
  u: number;
  v: number;
}

const MODE_SCALE: Record<CameraMode, { radial: number; pan: number }> = {
  chase: { radial: 1.0, pan: 0.78 },
  close: { radial: 1.08, pan: 0.85 },
  hood: { radial: 0.96, pan: 0.82 },
  cockpit: { radial: 0.72, pan: 0.62 },
  cinematic: { radial: 0.92, pan: 0.75 },
  orbit: { radial: 0.68, pan: 0.56 },
  free: { radial: 0.65, pan: 0.54 },
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

/**
 * Pure helper solving per-frame radial + directional camera motion blur parameters
 * while avoiding any blur cost when stationary, paused, or in the garage.
 */
export function computeCameraMotionBlurParams(input: MotionBlurInput): MotionBlurParams {
  if (input.isPausedOrGarage) {
    return { strength: 0, radialAmount: 0, panX: 0, panY: 0, enabled: false };
  }

  const scale = Math.max(0, Math.min(1.5, input.strengthScale ?? 1.0));
  if (scale <= 0.001) {
    return { strength: 0, radialAmount: 0, panX: 0, panY: 0, enabled: false };
  }

  const absSpeed = Math.abs(Number.isFinite(input.speedMs) ? input.speedMs : 0);
  const absAng = Math.abs(Number.isFinite(input.cameraAngularRate) ? input.cameraAngularRate : 0);

  // Subtle onset around 14 km/h (3.9 m/s), rich cinematic streaks around 110 km/h (31 m/s)
  const speedNorm = input.inCar
    ? smoothstep(3.8, 31.0, absSpeed)
    : smoothstep(4.5, 11.0, absSpeed) * 0.25;

  // Allow angular camera-whip blur when actually driving OR when deliberately panning in orbit/free modes
  // (suppresses startup/loading-swoop camera settle blur while parked at 0 km/h in chase cam!)
  const allowAngularBlur =
    absSpeed >= 2.8 || input.cameraMode === 'orbit' || input.cameraMode === 'free';
  const angNorm = allowAngularBlur ? smoothstep(0.38, 2.9, absAng) * 0.48 : 0;

  const modeCfg = MODE_SCALE[input.cameraMode] ?? MODE_SCALE.chase;
  const rawRadial = Math.min(1.0, speedNorm * 0.96 + angNorm * 0.24) * modeCfg.radial * scale;
  const rawStrength = Math.min(1.0, Math.max(rawRadial, angNorm * modeCfg.pan * scale));

  // Keep maximum UV streak length refined & readable (cinematic streaks without mush)
  const radialAmount = Math.min(0.044, rawRadial * 0.036);

  const rawPanX = Math.max(-1, Math.min(1, (input.panRateX ?? 0) * 0.44));
  const rawPanY = Math.max(-1, Math.min(1, (input.panRateY ?? 0) * 0.30));
  const panScale = allowAngularBlur
    ? modeCfg.pan * scale * 0.024 * smoothstep(0.24, 1.9, absAng)
    : 0;
  const panX = Math.max(-0.022, Math.min(0.022, rawPanX * panScale));
  const panY = Math.max(-0.015, Math.min(0.015, rawPanY * panScale));

  const enabled = rawStrength > 0.004 && (radialAmount > 0.0005 || Math.hypot(panX, panY) > 0.0005);
  return {
    strength: enabled ? rawStrength : 0,
    radialAmount: enabled ? radialAmount : 0,
    panX: enabled ? panX : 0,
    panY: enabled ? panY : 0,
    enabled,
  };
}

/**
 * Clamps the projected road vanishing-point UV to a safe interior window so radial
 * streaks always originate naturally ahead of the car even on steep turns or hills.
 */
export function clampMotionBlurFocusUv(u: number, v: number): FocusUv {
  const safeU = Number.isFinite(u) ? Math.max(0.24, Math.min(0.76, u)) : 0.5;
  const safeV = Number.isFinite(v) ? Math.max(0.28, Math.min(0.72, v)) : 0.54;
  return { u: safeU, v: safeV };
}

/**
 * Shared masked radial + directional camera motion blur GLSL body.
 * Suppresses neighbor samples landing on the player car silhouette mask so bright
 * car paint & highlights NEVER smear outward into the asphalt or road edges.
 */
const MOTION_BLUR_FRAG_CORE = `
  uniform sampler2D tDiffuse;
  uniform sampler2D tCarMask;
  uniform vec2 uFocusUv;
  uniform float uRadialAmount;
  uniform vec2 uPanVelocity;
  uniform vec2 uTexelSize;
  uniform float uProtectCar;
  varying vec2 vUv;

  vec3 sampleMaskedMotionBlur(out float outCarSharp) {
    vec2 toPixel = vUv - uFocusUv;
    float dist = length(toPixel);
    // Keep the distant vanishing point calm while building clean speed streaks outward
    float edgeRamp = smoothstep(0.08, 0.48, dist);
    vec2 vel = toPixel * (uRadialAmount * (0.28 + 1.28 * edgeRamp)) + uPanVelocity;
    float vLen = length(vel);
    if (vLen > 0.058) {
      vel *= 0.058 / vLen;
    }

    vec4 centerCol = texture2D(tDiffuse, vUv);
    float centerMask = 0.0;
    if (uProtectCar > 0.5) {
      float m0 = texture2D(tCarMask, vUv).r;
      // 1-texel cross dilation eliminates crisp red/chrome halo fringes around edges
      float m1 = texture2D(tCarMask, clamp(vUv + vec2(uTexelSize.x, 0.0), 0.0, 1.0)).r;
      float m2 = texture2D(tCarMask, clamp(vUv - vec2(uTexelSize.x, 0.0), 0.0, 1.0)).r;
      float m3 = texture2D(tCarMask, clamp(vUv + vec2(0.0, uTexelSize.y), 0.0, 1.0)).r;
      float m4 = texture2D(tCarMask, clamp(vUv - vec2(0.0, uTexelSize.y), 0.0, 1.0)).r;
      centerMask = max(m0, max(max(m1, m2), max(m3, m4)) * 0.85);
    }

    outCarSharp = uProtectCar > 0.5 ? smoothstep(0.14, 0.72, centerMask) : 0.0;
    // Fast early exit: interior player-car pixels stay 100% razor sharp!
    if (outCarSharp > 0.995 || vLen < 0.0004) {
      return centerCol.rgb;
    }

    vec3 accum = centerCol.rgb * (1.0 - outCarSharp) * 1.15;
    float wSum = (1.0 - outCarSharp) * 1.15;

    for (int i = -6; i <= 6; i++) {
      if (i == 0) continue;
      float t = float(i) / 6.0;
      vec2 suv = clamp(vUv + vel * t, vec2(0.002), vec2(0.998));
      float bgWeight = 1.0;
      if (uProtectCar > 0.5) {
        float sMask = texture2D(tCarMask, suv).r;
        // Reject samples landing on the sharp player car so paint never bleeds onto the road
        bgWeight = 1.0 - smoothstep(0.06, 0.48, sMask);
      }
      float bell = 1.0 - abs(t) * 0.42;
      float w = bgWeight * bell;
      accum += texture2D(tDiffuse, suv).rgb * w;
      wSum += w;
    }

    vec3 blurred = wSum > 0.001 ? accum / wSum : centerCol.rgb;
    return mix(blurred, centerCol.rgb, outCarSharp);
  }
`;

export const CameraMotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tCarMask: { value: null as THREE.Texture | null },
    uFocusUv: { value: new THREE.Vector2(0.5, 0.54) },
    uRadialAmount: { value: 0 },
    uPanVelocity: { value: new THREE.Vector2(0, 0) },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uProtectCar: { value: 1.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    ${MOTION_BLUR_FRAG_CORE}
    void main() {
      float sharp = 0.0;
      vec3 col = sampleMaskedMotionBlur(sharp);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export interface CameraMotionBlurController {
  /** ShaderPass mounted inside EffectComposer (before OutputPass) for GPU post-processing. */
  readonly composerPass: ShaderPass;
  /** True when the current frame has active visible camera motion blur. */
  readonly isActive: boolean;
  /** Updates smoothed speed/turn blur intensity & vanishing point each frame. */
  update: (
    dt: number,
    camera: THREE.PerspectiveCamera,
    speedMs: number,
    cameraMode: CameraMode,
    inCar: boolean,
    isPausedOrGarage: boolean,
    carWorldX: number,
    carWorldY: number,
    carWorldZ: number,
    carYaw: number
  ) => MotionBlurParams;
  /** Updates the pixel-exact player-car silhouette mask (call right before composer.render). */
  prepareMask: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    activeCarRoot: THREE.Object3D | null
  ) => void;
  /** Direct render path with HDR emissive bloom and masked motion blur (used on software WebGL or when Bloom composer is off). */
  renderDirect: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    activeCarRoot: THREE.Object3D | null
  ) => void;
  /** Syncs direct HDR emissive bloom parameters with time of day, weather, and flame surge. */
  setBloomParams: (strength: number, radius: number, threshold: number) => void;
  /** Syncs ACES filmic exposure and color balance parameters identically with the GPU EffectComposer pass. */
  setAcesParams: (params: AcesFilmicParams) => void;
  /** Returns true main-scene draw calls and triangles captured before post-process quads reset renderer.info. */
  getMainRenderStats: () => { calls: number; triangles: number };
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

function setSubtreeLayer(root: THREE.Object3D, enable: boolean): void {
  root.traverse((obj) => {
    if (enable) {
      obj.layers.enable(PLAYER_CAR_LAYER);
    } else {
      obj.layers.disable(PLAYER_CAR_LAYER);
    }
  });
}

/**
 * Creates a masked camera motion blur controller that keeps the active player car
 * razor sharp on every camera angle via a lightweight dedicated silhouette mask pass.
 *
 * Works seamlessly on both desktop GPUs (EffectComposer linear HDR pass before OutputPass)
 * and software WebGL / direct rendering (skipped at zero cost whenever stationary).
 */
export function createCameraMotionBlurController(
  isSoftwareGl: boolean,
  width: number,
  height: number
): CameraMotionBlurController {
  const safeW = Math.max(64, Math.floor(width || 1280));
  const safeH = Math.max(64, Math.floor(height || 720));

  const maskScale = isSoftwareGl ? 0.25 : 0.45;
  const maxMaskW = isSoftwareGl ? 320 : 640;
  const maxMaskH = isSoftwareGl ? 180 : 360;
  const maskW = Math.max(64, Math.min(maxMaskW, Math.round(safeW * maskScale)));
  const maskH = Math.max(64, Math.min(maxMaskH, Math.round(safeH * maskScale)));

  const carMaskRT = new THREE.WebGLRenderTarget(maskW, maskH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
  });

  // Direct-render fallback offscreen target (capped to keep 4K/HiDPI & software WebGL fluid)
  const directW = isSoftwareGl ? Math.min(800, safeW) : Math.min(1920, safeW);
  const directH = isSoftwareGl ? Math.min(450, safeH) : Math.min(1080, safeH);
  const directSceneRT = new THREE.WebGLRenderTarget(directW, directH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const maskWhiteMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
    toneMapped: false,
    fog: false,
  });

  // Fullscreen EffectComposer pass (linear HDR -> feeds directly into OutputPass)
  const composerPass = new ShaderPass(CameraMotionBlurShader);
  composerPass.enabled = false;
  composerPass.uniforms.tCarMask.value = carMaskRT.texture;
  composerPass.uniforms.uTexelSize.value.set(1 / safeW, 1 / safeH);

  // Quarter-resolution separable Gaussian HDR bloom targets (emissive flames, lamps, sunset highlights)
  const bloomW = Math.max(64, Math.min(isSoftwareGl ? 280 : 480, Math.round(directW * 0.3)));
  const bloomH = Math.max(36, Math.min(isSoftwareGl ? 158 : 270, Math.round(directH * 0.3)));
  const bloomRT_A = new THREE.WebGLRenderTarget(bloomW, bloomH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
  });
  const bloomRT_B = new THREE.WebGLRenderTarget(bloomW, bloomH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const uBloomStrength = { value: 0.52 };
  const uBloomRadius = { value: 0.62 };
  const uBloomThreshold = { value: 0.78 };
  const uBloomTexel = { value: new THREE.Vector2(1 / bloomW, 1 / bloomH) };

  const bloomExtractScene = new THREE.Scene();
  const bloomBlurVScene = new THREE.Scene();
  const bloomBlurHScene = new THREE.Scene();

  const bloomExtractMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: directSceneRT.texture },
      uThreshold: uBloomThreshold,
      uTexel: uBloomTexel,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uThreshold;
      uniform vec2 uTexel;
      varying vec2 vUv;

      vec3 extractBright(vec3 c) {
        // Reject NaN/Inf/negative specular spikes before extracting bloom glow
        vec3 safe = vec3(
          (c.r >= 0.0 && c.r < 64.0) ? c.r : ((c.r >= 64.0) ? 32.0 : 0.0),
          (c.g >= 0.0 && c.g < 64.0) ? c.g : ((c.g >= 64.0) ? 32.0 : 0.0),
          (c.b >= 0.0 && c.b < 64.0) ? c.b : ((c.b >= 64.0) ? 32.0 : 0.0)
        );
        float lum = max(safe.r, max(safe.g, safe.b));
        float knee = max(0.08, uThreshold * 0.28);
        float soft = clamp((lum - uThreshold + knee) / (2.0 * knee), 0.0, 1.0);
        soft = soft * soft;
        float weight = max(soft * 0.22, max(0.0, lum - uThreshold) / max(0.001, lum));
        // Softly compress ultra-extreme peaks so bloom stays creamy rather than clipped
        return min(safe * weight, vec3(5.0));
      }

      void main() {
        // 4-tap box prefilter prevents single-pixel specular/edge aliasing before Gaussian blur!
        vec2 h = uTexel * 0.65;
        vec3 sum = extractBright(texture2D(tDiffuse, clamp(vUv + vec2(-h.x, -h.y), 0.0, 1.0)).rgb);
        sum += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( h.x, -h.y), 0.0, 1.0)).rgb);
        sum += extractBright(texture2D(tDiffuse, clamp(vUv + vec2(-h.x,  h.y), 0.0, 1.0)).rgb);
        sum += extractBright(texture2D(tDiffuse, clamp(vUv + vec2( h.x,  h.y), 0.0, 1.0)).rgb);
        gl_FragColor = vec4(sum * 0.25, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });

  const makeGaussianBlurMat = (dirX: number, dirY: number, texUniformName: string, tex: THREE.Texture) =>
    new THREE.ShaderMaterial({
      uniforms: {
        [texUniformName]: { value: tex },
        uRadius: uBloomRadius,
        uTexel: uBloomTexel,
        uDir: { value: new THREE.Vector2(dirX, dirY) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D ${texUniformName};
        uniform float uRadius;
        uniform vec2 uTexel;
        uniform vec2 uDir;
        varying vec2 vUv;
        void main() {
          // Contiguous bilinear Gaussian offsets (zero sparse plaid/dot grid artifacts!)
          vec2 stepUv = uDir * uTexel * (0.95 + uRadius * 0.85);
          vec3 sum = texture2D(${texUniformName}, vUv).rgb * 0.227027;
          sum += texture2D(${texUniformName}, clamp(vUv + stepUv * 1.384615, 0.0, 1.0)).rgb * 0.316216;
          sum += texture2D(${texUniformName}, clamp(vUv - stepUv * 1.384615, 0.0, 1.0)).rgb * 0.316216;
          sum += texture2D(${texUniformName}, clamp(vUv + stepUv * 3.230769, 0.0, 1.0)).rgb * 0.070270;
          sum += texture2D(${texUniformName}, clamp(vUv - stepUv * 3.230769, 0.0, 1.0)).rgb * 0.070270;
          gl_FragColor = vec4(sum, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

  const bloomBlurVMat = makeGaussianBlurMat(0, 1, 'tBloomIn', bloomRT_A.texture);
  const bloomBlurHMat = makeGaussianBlurMat(1, 0, 'tBloomIn', bloomRT_B.texture);

  // Fullscreen direct-path display quad (masked motion blur + additive HDR bloom + ACES sRGB output)
  const directScene = new THREE.Scene();
  const directCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const directGeo = new THREE.PlaneGeometry(2, 2);
  bloomExtractScene.add(new THREE.Mesh(directGeo, bloomExtractMat));
  bloomBlurVScene.add(new THREE.Mesh(directGeo, bloomBlurVMat));
  bloomBlurHScene.add(new THREE.Mesh(directGeo, bloomBlurHMat));

  const acesUniforms = createAcesUniforms(computeAcesFilmicParams('sunset', 'clear', 0));
  const directMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: directSceneRT.texture },
      tBloom: { value: bloomRT_A.texture },
      tCarMask: { value: carMaskRT.texture },
      uFocusUv: { value: new THREE.Vector2(0.5, 0.54) },
      uRadialAmount: { value: 0 },
      uPanVelocity: { value: new THREE.Vector2(0, 0) },
      uTexelSize: { value: new THREE.Vector2(1 / directW, 1 / directH) },
      uProtectCar: { value: 1.0 },
      uBloomStrength,
      ...acesUniforms,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      ${MOTION_BLUR_FRAG_CORE}
      ${ACES_FILMIC_GLSL}
      uniform sampler2D tBloom;
      uniform float uBloomStrength;
      void main() {
        float sharp = 0.0;
        vec3 col = sanitizeHdrColor(sampleMaskedMotionBlur(sharp));
        col += sanitizeHdrColor(texture2D(tBloom, vUv).rgb) * uBloomStrength;
        vec3 mapped = applyAcesFilmicAndGrade(col, vUv);
        gl_FragColor = vec4(encodeLinearToSrgb(mapped), 1.0);
      }
    `,
    toneMapped: false, // ACES Filmic RRT+ODT + sRGB encoding applied explicitly above (zero double tone mapping)
    depthTest: false,
    depthWrite: false,
  });
  const directQuad = new THREE.Mesh(directGeo, directMat);
  directQuad.frustumCulled = false;
  directScene.add(directQuad);

  // Reusable per-frame scratch math (zero GC in hot loop)
  const _prevForward = new THREE.Vector3(0, 0, -1);
  const _curForward = new THREE.Vector3();
  const _camRight = new THREE.Vector3();
  const _camUp = new THREE.Vector3();
  const _deltaFwd = new THREE.Vector3();
  const _focusWorld = new THREE.Vector3();
  const _prevClearColor = new THREE.Color();

  let hasPrevForward = false;
  let warmupFrames = 0;
  let smoothedRadial = 0;
  let smoothedPanX = 0;
  let smoothedPanY = 0;
  let smoothedStrength = 0;
  let protectCarActive = true;
  let currentActiveRoot: THREE.Object3D | null = null;
  let currentActiveChildCount = -1;
  let isActive = false;
  let directSupportsHalfFloat = true;
  let lastMainDrawCalls = 0;
  let lastMainTriangles = 0;

  const ensureCarLayerTagged = (root: THREE.Object3D | null) => {
    if (!root) {
      if (currentActiveRoot) {
        setSubtreeLayer(currentActiveRoot, false);
        currentActiveRoot = null;
        currentActiveChildCount = -1;
      }
      return;
    }
    const childCount = root.children.length;
    if (root !== currentActiveRoot || childCount !== currentActiveChildCount) {
      if (currentActiveRoot && currentActiveRoot !== root) {
        setSubtreeLayer(currentActiveRoot, false);
      }
      setSubtreeLayer(root, true);
      currentActiveRoot = root;
      currentActiveChildCount = childCount;
    }
  };

  const renderCarMask = (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    activeCarRoot: THREE.Object3D | null
  ) => {
    if (!activeCarRoot || !protectCarActive) return;
    ensureCarLayerTagged(activeCarRoot);

    const prevTarget = renderer.getRenderTarget();
    const prevBg = scene.background;
    const prevFog = scene.fog;
    const prevOverride = scene.overrideMaterial;
    const prevAutoClear = renderer.autoClear;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevToneMapping = renderer.toneMapping;
    const prevClearAlpha = renderer.getClearAlpha();
    const prevLayerMask = camera.layers.mask;
    renderer.getClearColor(_prevClearColor);

    try {
      renderer.shadowMap.autoUpdate = false;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.autoClear = true;
      renderer.setClearColor(0x000000, 0);
      scene.background = null;
      scene.fog = null;
      scene.overrideMaterial = maskWhiteMat;
      camera.layers.set(PLAYER_CAR_LAYER);

      renderer.setRenderTarget(carMaskRT);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
    } finally {
      camera.layers.mask = prevLayerMask;
      scene.overrideMaterial = prevOverride;
      scene.fog = prevFog;
      scene.background = prevBg;
      renderer.setClearColor(_prevClearColor, prevClearAlpha);
      renderer.toneMapping = prevToneMapping;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.autoClear = prevAutoClear;
      renderer.setRenderTarget(prevTarget);
    }
  };

  const update = (
    dt: number,
    camera: THREE.PerspectiveCamera,
    speedMs: number,
    cameraMode: CameraMode,
    inCar: boolean,
    isPausedOrGarage: boolean,
    carWorldX: number,
    carWorldY: number,
    carWorldZ: number,
    carYaw: number
  ): MotionBlurParams => {
    const safeDt = Math.max(0.001, Math.min(0.05, dt));
    camera.getWorldDirection(_curForward);

    let angularRate = 0;
    let panRateX = 0;
    let panRateY = 0;

    if (hasPrevForward && !isPausedOrGarage && warmupFrames >= 6) {
      const cosAng = Math.max(-1, Math.min(1, _prevForward.dot(_curForward)));
      const deltaRad = Math.acos(cosAng);
      // Guard teleport/camera-cut snaps (> ~12 deg in a single frame) from triggering a flash
      if (deltaRad > 0.21) {
        angularRate = 0;
      } else {
        angularRate = deltaRad / safeDt;
        _deltaFwd.copy(_curForward).sub(_prevForward).divideScalar(safeDt);
        _camRight.crossVectors(_curForward, camera.up).normalize();
        _camUp.crossVectors(_camRight, _curForward).normalize();
        // Opposite sign so screen smears smoothly against camera pan direction
        panRateX = -_deltaFwd.dot(_camRight);
        panRateY = -_deltaFwd.dot(_camUp);
      }
    }
    if (!isPausedOrGarage) warmupFrames = Math.min(100, warmupFrames + 1);
    else warmupFrames = 0;
    _prevForward.copy(_curForward);
    hasPrevForward = true;

    const raw = computeCameraMotionBlurParams({
      speedMs,
      cameraAngularRate: angularRate,
      cameraMode,
      inCar,
      isPausedOrGarage,
      panRateX,
      panRateY,
    });

    const damp = isPausedOrGarage ? 1.0 : 1 - Math.exp(-8.5 * safeDt);
    smoothedRadial += (raw.radialAmount - smoothedRadial) * damp;
    smoothedPanX += (raw.panX - smoothedPanX) * damp;
    smoothedPanY += (raw.panY - smoothedPanY) * damp;
    smoothedStrength += (raw.strength - smoothedStrength) * damp;

    // Project road vanishing point ahead of the player car into UV space
    _focusWorld.set(
      carWorldX + Math.sin(carYaw) * 95,
      carWorldY + 1.8,
      carWorldZ + Math.cos(carYaw) * 95
    );
    _focusWorld.project(camera);
    const focus = clampMotionBlurFocusUv(
      _focusWorld.z > 1 ? 0.5 : _focusWorld.x * 0.5 + 0.5,
      _focusWorld.z > 1 ? 0.54 : _focusWorld.y * 0.5 + 0.5
    );

    protectCarActive = inCar && !isPausedOrGarage;
    const enabled =
      !isPausedOrGarage &&
      smoothedStrength > 0.004 &&
      (smoothedRadial > 0.0006 || Math.hypot(smoothedPanX, smoothedPanY) > 0.0006);

    isActive = enabled;

    // Sync composer pass uniforms
    composerPass.enabled = enabled;
    composerPass.uniforms.uFocusUv.value.set(focus.u, focus.v);
    composerPass.uniforms.uRadialAmount.value = enabled ? smoothedRadial : 0;
    composerPass.uniforms.uPanVelocity.value.set(
      enabled ? smoothedPanX : 0,
      enabled ? smoothedPanY : 0
    );
    composerPass.uniforms.uProtectCar.value = protectCarActive ? 1.0 : 0.0;

    // Sync direct display shader uniforms
    directMat.uniforms.uFocusUv.value.set(focus.u, focus.v);
    directMat.uniforms.uRadialAmount.value = enabled ? smoothedRadial : 0;
    directMat.uniforms.uPanVelocity.value.set(
      enabled ? smoothedPanX : 0,
      enabled ? smoothedPanY : 0
    );
    directMat.uniforms.uProtectCar.value = protectCarActive ? 1.0 : 0.0;

    return {
      strength: enabled ? smoothedStrength : 0,
      radialAmount: enabled ? smoothedRadial : 0,
      panX: enabled ? smoothedPanX : 0,
      panY: enabled ? smoothedPanY : 0,
      enabled,
    };
  };

  const prepareMask = (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    activeCarRoot: THREE.Object3D | null
  ) => {
    if (!isActive) return;
    renderCarMask(renderer, scene, camera, activeCarRoot);
  };

  const setBloomParams = (strength: number, radius: number, threshold: number) => {
    uBloomStrength.value = Math.max(0, Math.min(1.5, strength));
    uBloomRadius.value = Math.max(0.1, Math.min(1.2, radius));
    uBloomThreshold.value = Math.max(0.2, Math.min(2.0, threshold));
  };

  const setAcesParams = (params: AcesFilmicParams) => {
    syncAcesUniforms(directMat.uniforms, params);
  };

  const renderDirect = (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    activeCarRoot: THREE.Object3D | null
  ) => {
    const wantBloom = uBloomStrength.value > 0.01;
    if (!isActive && !wantBloom) {
      renderer.render(scene, camera);
      return;
    }

    // Fallback gracefully to UnsignedByteType if HalfFloat color buffer isn't supported
    if (directSupportsHalfFloat) {
      const gl = renderer.getContext();
      if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
        directSupportsHalfFloat = false;
        directSceneRT.texture.type = THREE.UnsignedByteType;
        bloomRT_A.texture.type = THREE.UnsignedByteType;
        bloomRT_B.texture.type = THREE.UnsignedByteType;
        directSceneRT.dispose();
        bloomRT_A.dispose();
        bloomRT_B.dispose();
      }
    }

    // Only run the player-car mask pass when motion blur is actively streaking
    if (isActive) {
      renderCarMask(renderer, scene, camera, activeCarRoot);
    }

    const prevTarget = renderer.getRenderTarget();
    const prevToneMapping = renderer.toneMapping;
    const prevAutoClear = renderer.autoClear;
    try {
      // Capture linear HDR scene once; displayMat composites bloom + ACES + sRGB once on output
      if (directSupportsHalfFloat) {
        renderer.toneMapping = THREE.NoToneMapping;
      }
      renderer.autoClear = true;
      renderer.setRenderTarget(directSceneRT);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
      lastMainDrawCalls = renderer.info.render.calls;
      lastMainTriangles = renderer.info.render.triangles;

      if (wantBloom) {
        // 4-tap prefilter extract -> symmetric V/H/V/H bilinear Gaussian blur iterations (ends in bloomRT_A)
        renderer.setRenderTarget(bloomRT_A);
        renderer.render(bloomExtractScene, directCam);
        bloomBlurVMat.uniforms.tBloomIn.value = bloomRT_A.texture;
        renderer.setRenderTarget(bloomRT_B);
        renderer.render(bloomBlurVScene, directCam);
        bloomBlurHMat.uniforms.tBloomIn.value = bloomRT_B.texture;
        renderer.setRenderTarget(bloomRT_A);
        renderer.render(bloomBlurHScene, directCam);
        bloomBlurVMat.uniforms.tBloomIn.value = bloomRT_A.texture;
        renderer.setRenderTarget(bloomRT_B);
        renderer.render(bloomBlurVScene, directCam);
        bloomBlurHMat.uniforms.tBloomIn.value = bloomRT_B.texture;
        renderer.setRenderTarget(bloomRT_A);
        renderer.render(bloomBlurHScene, directCam);
      }

      renderer.toneMapping = prevToneMapping;
      renderer.setRenderTarget(null);
      renderer.render(directScene, directCam);
    } finally {
      renderer.autoClear = prevAutoClear;
      renderer.toneMapping = prevToneMapping;
      renderer.setRenderTarget(prevTarget);
    }
  };

  const resize = (w: number, h: number) => {
    const rw = Math.max(64, Math.floor(w));
    const rh = Math.max(64, Math.floor(h));
    const mw = Math.max(64, Math.min(maxMaskW, Math.round(rw * maskScale)));
    const mh = Math.max(64, Math.min(maxMaskH, Math.round(rh * maskScale)));
    carMaskRT.setSize(mw, mh);

    const dw = isSoftwareGl ? Math.min(800, rw) : Math.min(1920, rw);
    const dh = isSoftwareGl ? Math.min(450, rh) : Math.min(1080, rh);
    directSceneRT.setSize(dw, dh);

    const bw = Math.max(64, Math.min(isSoftwareGl ? 256 : 320, Math.round(dw * 0.22)));
    const bh = Math.max(36, Math.min(isSoftwareGl ? 144 : 180, Math.round(dh * 0.22)));
    bloomRT_A.setSize(bw, bh);
    bloomRT_B.setSize(bw, bh);
    uBloomTexel.value.set(1 / bw, 1 / bh);

    composerPass.uniforms.uTexelSize.value.set(1 / rw, 1 / rh);
    directMat.uniforms.uTexelSize.value.set(1 / dw, 1 / dh);
  };

  const dispose = () => {
    if (currentActiveRoot) {
      setSubtreeLayer(currentActiveRoot, false);
      currentActiveRoot = null;
    }
    carMaskRT.dispose();
    directSceneRT.dispose();
    bloomRT_A.dispose();
    bloomRT_B.dispose();
    maskWhiteMat.dispose();
    directGeo.dispose();
    bloomExtractMat.dispose();
    bloomBlurVMat.dispose();
    bloomBlurHMat.dispose();
    directMat.dispose();
    composerPass.dispose();
  };

  return {
    composerPass,
    get isActive() {
      return isActive;
    },
    update,
    prepareMask,
    renderDirect,
    setBloomParams,
    setAcesParams,
    getMainRenderStats: () => ({ calls: lastMainDrawCalls, triangles: lastMainTriangles }),
    resize,
    dispose,
  };
}
