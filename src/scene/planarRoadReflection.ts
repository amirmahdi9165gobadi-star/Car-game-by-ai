import * as THREE from 'three';

export interface PlanarReflectionWeatherParams {
  /** Overall planar mirror blend multiplier inside puddles (0..1). */
  strength: number;
  /** Subtle UV wave/ripple perturbation amplitude for living water reflections. */
  rippleAmp: number;
}

export interface PlanarReflectionState {
  texture: THREE.Texture;
  textureMatrix: THREE.Matrix4;
  planeY: number;
  strength: number;
  rippleAmp: number;
  time: number;
}

export interface PlanarRoadReflectionController {
  render: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
    planeY: number,
    roadMaterialsToHide: readonly THREE.Material[],
    weather: string,
    elapsed: number
  ) => PlanarReflectionState | null;
  resize: (width: number, height: number) => void;
  getRenderTargetSize: () => { width: number; height: number };
  dispose: () => void;
}

/**
 * Pure helper mapping game weather mode to wet-road planar reflection intensity
 * and water-ripple distortion amplitude.
 */
export function computePlanarReflectionParams(weather: string): PlanarReflectionWeatherParams {
  if (weather === 'heavy_rain') {
    return { strength: 1.0, rippleAmp: 0.0095 };
  }
  if (weather === 'rain') {
    return { strength: 0.96, rippleAmp: 0.0068 };
  }
  if (weather === 'cloudy' || weather === 'fog') {
    return { strength: 0.82, rippleAmp: 0.0032 };
  }
  // Clear mode still exposes realistic residual street-wash puddles mirroring the car
  return { strength: 0.68, rippleAmp: 0.0014 };
}

/**
 * Pure helper computing the exact right-handed planar reflection camera pose
 * mirrored across the horizontal world plane `y = planeY`.
 * Uses mirrored forward/right basis construction (det = +1) so triangle winding
 * order and backface culling stay completely normal without gimbal lock.
 */
export function computeReflectedCameraState(
  camPos: THREE.Vector3,
  camQuat: THREE.Quaternion,
  planeY: number,
  outPos: THREE.Vector3 = new THREE.Vector3(),
  outQuat: THREE.Quaternion = new THREE.Quaternion()
): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
  outPos.set(camPos.x, 2 * planeY - camPos.y, camPos.z);

  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camQuat);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camQuat);

  // Mirror both basis directions across the horizontal plane y = planeY
  fwd.y = -fwd.y;
  right.y = -right.y;

  // Enforce exact orthonormal right-handed camera basis: (X=right, Y=up, Z=back=-fwd)
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  const back = fwd.clone().negate().normalize();
  const orthoRight = new THREE.Vector3().crossVectors(up, back).normalize();

  const basis = new THREE.Matrix4().makeBasis(orthoRight, up, back);
  outQuat.setFromRotationMatrix(basis);

  return { position: outPos, quaternion: outQuat };
}

/**
 * Pure helper modifying a perspective projection matrix in-place (Lengyel's
 * oblique near-plane clipping) so geometry below `y = planeY` is cleanly
 * clipped without altering projective X/Y/W texture coordinates.
 *
 * `clipPlaneView` must be expressed in the reflection camera's view space with
 * its normal pointing into the kept half-space (dot(plane, p) >= 0 kept).
 */
export function applyObliqueNearPlane(
  projectionMatrix: THREE.Matrix4,
  clipPlaneView: THREE.Vector4
): THREE.Matrix4 {
  const e = projectionMatrix.elements;
  const qx = (Math.sign(clipPlaneView.x) + e[8]) / e[0];
  const qy = (Math.sign(clipPlaneView.y) + e[9]) / e[5];
  const qz = -1.0;
  const qw = (1.0 + e[10]) / e[14];

  const denom =
    clipPlaneView.x * qx +
    clipPlaneView.y * qy +
    clipPlaneView.z * qz +
    clipPlaneView.w * qw;

  if (!Number.isFinite(denom) || Math.abs(denom) < 1e-6) {
    return projectionMatrix;
  }

  const scale = 2.0 / denom;
  e[2] = clipPlaneView.x * scale;
  e[6] = clipPlaneView.y * scale;
  e[10] = clipPlaneView.z * scale + 1.0;
  e[14] = clipPlaneView.w * scale;
  return projectionMatrix;
}

/**
 * Creates a reusable 1×1 black fallback texture so asphalt shaders stay valid
 * before the first planar reflection pass runs (or in headless tests).
 */
export function createDummyPlanarReflectionTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function computeTargetDimensions(isSoftwareGl: boolean, width: number, height: number): { w: number; h: number } {
  if (isSoftwareGl) {
    return { w: 448, h: 252 };
  }
  const safeW = Math.max(320, width);
  const safeH = Math.max(240, height);
  return {
    w: Math.min(768, Math.max(448, Math.round(safeW * 0.5))),
    h: Math.min(432, Math.max(252, Math.round(safeH * 0.5))),
  };
}

/**
 * Real-time planar road reflection renderer for wet asphalt puddles.
 *
 * Uses a right-handed mirrored virtual camera with oblique near-plane clipping
 * and a linear HDR offscreen render target so reflections sample in exact linear
 * space right before ACES Filmic tone mapping (no double tone-mapping or gamma shift).
 */
export function createPlanarRoadReflectionController(
  isSoftwareGl: boolean,
  width: number,
  height: number
): PlanarRoadReflectionController {
  const initialDims = computeTargetDimensions(isSoftwareGl, width, height);
  let rtWidth = initialDims.w;
  let rtHeight = initialDims.h;
  let renderTarget: THREE.WebGLRenderTarget | null = null;
  let formatChecked = false;
  let useHalfFloat = false;

  const ensureTarget = (renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget => {
    if (!formatChecked) {
      formatChecked = true;
      useHalfFloat =
        renderer.extensions.has('EXT_color_buffer_float') ||
        renderer.extensions.has('EXT_color_buffer_half_float');
    }
    if (!renderTarget) {
      renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        depthBuffer: true,
        stencilBuffer: false,
      });
      renderTarget.texture.colorSpace = THREE.NoColorSpace;
      renderTarget.texture.generateMipmaps = false;
    }
    return renderTarget;
  };

  // Pre-allocated scratch math helpers (zero per-frame GC)
  const virtualCamera = new THREE.PerspectiveCamera();
  const biasMatrix = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0
  );
  const textureMatrix = new THREE.Matrix4();
  const clipPlaneWorld = new THREE.Plane();
  const clipPlaneView = new THREE.Vector4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpUp = new THREE.Vector3(0, 1, 0);
  const tmpRight = new THREE.Vector3();
  const tmpFwd = new THREE.Vector3();
  const tmpBack = new THREE.Vector3();
  const tmpOrthoRight = new THREE.Vector3();
  const tmpBasis = new THREE.Matrix4();
  const tmpNormal = new THREE.Vector3(0, 1, 0);
  const savedVis: boolean[] = [];
  const lastCamPos = new THREE.Vector3(NaN, NaN, NaN);
  const lastCamQuat = new THREE.Quaternion();
  let lastPlaneY = NaN;
  let lastWeather = '';
  let framesSinceRender = 999;

  const render = (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
    planeY: number,
    roadMaterialsToHide: readonly THREE.Material[],
    weather: string,
    elapsed: number
  ): PlanarReflectionState | null => {
    mainCamera.updateMatrixWorld();

    // Skip when camera drops below or nearly flush with the road plane
    const camY = mainCamera.position.y;
    if (camY <= planeY + 0.08) {
      return null;
    }

    const rt = ensureTarget(renderer);
    framesSinceRender++;
    const camMoved =
      Number.isNaN(lastCamPos.x) ||
      lastCamPos.distanceToSquared(mainCamera.position) > 0.0036 ||
      Math.abs(lastCamQuat.dot(mainCamera.quaternion)) < 0.9999 ||
      Math.abs(lastPlaneY - planeY) > 0.03 ||
      lastWeather !== weather;

    // Reuse cached reflection target while camera is nearly stationary (refresh every 3rd frame for moving traffic/flames)
    if (!camMoved && framesSinceRender < 3) {
      const params = computePlanarReflectionParams(weather);
      return {
        texture: rt.texture,
        textureMatrix,
        planeY,
        strength: params.strength,
        rippleAmp: params.rippleAmp,
        time: elapsed,
      };
    }

    lastCamPos.copy(mainCamera.position);
    lastCamQuat.copy(mainCamera.quaternion);
    lastPlaneY = planeY;
    lastWeather = weather;
    framesSinceRender = 0;

    // Zero-alloc mirrored right-handed virtual camera basis
    tmpPos.set(mainCamera.position.x, 2 * planeY - camY, mainCamera.position.z);
    tmpFwd.set(0, 0, -1).applyQuaternion(mainCamera.quaternion);
    tmpRight.set(1, 0, 0).applyQuaternion(mainCamera.quaternion);
    tmpFwd.y = -tmpFwd.y;
    tmpRight.y = -tmpRight.y;
    tmpUp.crossVectors(tmpRight, tmpFwd).normalize();
    tmpBack.copy(tmpFwd).negate().normalize();
    tmpOrthoRight.crossVectors(tmpUp, tmpBack).normalize();
    tmpBasis.makeBasis(tmpOrthoRight, tmpUp, tmpBack);
    tmpQuat.setFromRotationMatrix(tmpBasis);

    virtualCamera.fov = mainCamera.fov;
    virtualCamera.aspect = mainCamera.aspect;
    virtualCamera.near = mainCamera.near;
    virtualCamera.far = mainCamera.far;
    virtualCamera.position.copy(tmpPos);
    virtualCamera.quaternion.copy(tmpQuat);
    virtualCamera.updateMatrixWorld(true);
    virtualCamera.updateProjectionMatrix();

    // Build projective UV matrix BEFORE oblique clip modification (X/Y/W match identically)
    textureMatrix.copy(biasMatrix);
    textureMatrix.multiply(virtualCamera.projectionMatrix);
    textureMatrix.multiply(virtualCamera.matrixWorldInverse);

    // Clip everything below `planeY - 0.025` so tires meet the mirror cleanly and terrain never occludes
    const clipBiasWorld = 0.025;
    tmpNormal.set(0, 1, 0);
    clipPlaneWorld.set(tmpNormal, -(planeY - clipBiasWorld));
    clipPlaneWorld.applyMatrix4(virtualCamera.matrixWorldInverse);
    clipPlaneView.set(
      clipPlaneWorld.normal.x,
      clipPlaneWorld.normal.y,
      clipPlaneWorld.normal.z,
      clipPlaneWorld.constant
    );
    applyObliqueNearPlane(virtualCamera.projectionMatrix, clipPlaneView);

    // Save renderer & road material state
    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevXrEnabled = renderer.xr.enabled;
    const prevAutoClear = renderer.autoClear;

    savedVis.length = roadMaterialsToHide.length;
    for (let i = 0; i < roadMaterialsToHide.length; i++) {
      savedVis[i] = roadMaterialsToHide[i].visible;
      roadMaterialsToHide[i].visible = false;
    }

    renderer.shadowMap.autoUpdate = false;
    renderer.xr.enabled = false;
    renderer.autoClear = true;

    renderer.setRenderTarget(rt);
    renderer.clear(true, true, false);
    renderer.render(scene, virtualCamera);

    // Restore everything cleanly
    renderer.setRenderTarget(prevTarget);
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.xr.enabled = prevXrEnabled;
    renderer.autoClear = prevAutoClear;

    for (let i = 0; i < roadMaterialsToHide.length; i++) {
      roadMaterialsToHide[i].visible = savedVis[i];
    }

    const params = computePlanarReflectionParams(weather);
    return {
      texture: rt.texture,
      textureMatrix,
      planeY,
      strength: params.strength,
      rippleAmp: params.rippleAmp,
      time: elapsed,
    };
  };

  const resize = (w: number, h: number) => {
    const dims = computeTargetDimensions(isSoftwareGl, w, h);
    if (dims.w === rtWidth && dims.h === rtHeight) return;
    rtWidth = dims.w;
    rtHeight = dims.h;
    if (renderTarget) {
      renderTarget.setSize(rtWidth, rtHeight);
    }
  };

  const dispose = () => {
    if (renderTarget) {
      renderTarget.dispose();
      renderTarget = null;
    }
  };

  return {
    render,
    resize,
    getRenderTargetSize: () => ({ width: rtWidth, height: rtHeight }),
    dispose,
  };
}
