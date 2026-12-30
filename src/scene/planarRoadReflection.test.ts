import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  applyObliqueNearPlane,
  computePlanarReflectionParams,
  computeReflectedCameraState,
} from './planarRoadReflection';

test('computeReflectedCameraState mirrors position and preserves right-handed basis (det = +1)', () => {
  const planeY = 12.5;
  const cases = [
    { pos: new THREE.Vector3(0, planeY + 2.4, 7.2), euler: new THREE.Euler(-0.22, 0.0, 0.0, 'YXZ') },
    { pos: new THREE.Vector3(14, planeY + 3.1, -9.5), euler: new THREE.Euler(-0.35, 1.15, 0.08, 'YXZ') },
    { pos: new THREE.Vector3(-8, planeY + 1.8, 4.0), euler: new THREE.Euler(-0.12, -2.4, -0.05, 'YXZ') },
  ];

  for (const c of cases) {
    const quat = new THREE.Quaternion().setFromEuler(c.euler);
    const ref = computeReflectedCameraState(c.pos, quat, planeY);

    // Position mirrored exactly across y = planeY
    assert.ok(Math.abs(ref.position.x - c.pos.x) < 1e-6);
    assert.ok(Math.abs(ref.position.y - (2 * planeY - c.pos.y)) < 1e-6);
    assert.ok(Math.abs(ref.position.z - c.pos.z) < 1e-6);

    // Right-handed basis determinant must remain +1 (prevents inverted backface culling)
    const basis = new THREE.Matrix4().makeRotationFromQuaternion(ref.quaternion);
    assert.ok(Math.abs(basis.determinant() - 1) < 1e-5, `Expected det=+1, got ${basis.determinant()}`);

    // Forward direction must match mirrored main forward direction
    const mainFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
    const refFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(ref.quaternion);
    assert.ok(Math.abs(refFwd.x - mainFwd.x) < 1e-5);
    assert.ok(Math.abs(refFwd.y + mainFwd.y) < 1e-5);
    assert.ok(Math.abs(refFwd.z - mainFwd.z) < 1e-5);
  }
});

test('reflected camera achieves exact mirror coincidence between road plane hit and elevated car point', () => {
  const planeY = 4.0;
  const mainCam = new THREE.PerspectiveCamera(58, 16 / 9, 0.2, 500);
  mainCam.position.set(1.2, planeY + 2.2, 6.5);
  mainCam.lookAt(0, planeY + 0.8, 0);
  mainCam.updateMatrixWorld(true);
  mainCam.updateProjectionMatrix();

  const refState = computeReflectedCameraState(mainCam.position, mainCam.quaternion, planeY);
  const refCam = mainCam.clone();
  refCam.position.copy(refState.position);
  refCam.quaternion.copy(refState.quaternion);
  refCam.updateMatrixWorld(true);
  refCam.updateProjectionMatrix();

  // Pick a point on the car roof (Q) and its exact mirror point below the road (Q')
  const qCar = new THREE.Vector3(-0.6, planeY + 1.35, 0.4);
  const qMirror = new THREE.Vector3(qCar.x, 2 * planeY - qCar.y, qCar.z);

  // Intersect ray from mainCam to qMirror with the road plane y = planeY
  const t = (planeY - mainCam.position.y) / (qMirror.y - mainCam.position.y);
  const roadHit = new THREE.Vector3().lerpVectors(mainCam.position, qMirror, t);

  const ndcRoadInRef = roadHit.clone().project(refCam);
  const ndcCarInRef = qCar.clone().project(refCam);

  // The pixel sampled at roadHit in refCam must coincide EXACTLY with qCar in refCam
  assert.ok(Math.abs(ndcRoadInRef.x - ndcCarInRef.x) < 1e-5, `X mismatch: ${ndcRoadInRef.x} vs ${ndcCarInRef.x}`);
  assert.ok(Math.abs(ndcRoadInRef.y - ndcCarInRef.y) < 1e-5, `Y mismatch: ${ndcRoadInRef.y} vs ${ndcCarInRef.y}`);
});

test('applyObliqueNearPlane keeps geometry above the road and clips geometry below it', () => {
  const planeY = 2.0;
  const mainCam = new THREE.PerspectiveCamera(58, 16 / 9, 0.2, 500);
  mainCam.position.set(0, planeY + 2.2, 7.0);
  mainCam.lookAt(0, planeY + 0.6, 0);
  mainCam.updateMatrixWorld(true);

  const refState = computeReflectedCameraState(mainCam.position, mainCam.quaternion, planeY);
  const refCam = mainCam.clone();
  refCam.position.copy(refState.position);
  refCam.quaternion.copy(refState.quaternion);
  refCam.updateMatrixWorld(true);
  refCam.updateProjectionMatrix();

  const clipWorld = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(planeY - 0.025));
  clipWorld.applyMatrix4(refCam.matrixWorldInverse);
  const clipView = new THREE.Vector4(
    clipWorld.normal.x,
    clipWorld.normal.y,
    clipWorld.normal.z,
    clipWorld.constant
  );
  applyObliqueNearPlane(refCam.projectionMatrix, clipView);

  const above = new THREE.Vector3(0, planeY + 0.8, 0).project(refCam);
  const below = new THREE.Vector3(0, planeY - 0.8, 0).project(refCam);

  assert.ok(above.z > -1.0 && above.z < 1.0, `Expected car above road inside frustum, got ndcZ=${above.z}`);
  assert.ok(below.z < -1.0, `Expected point below road clipped behind near plane, got ndcZ=${below.z}`);
});

test('computePlanarReflectionParams scales monotonically from clear to heavy_rain', () => {
  const clear = computePlanarReflectionParams('clear');
  const cloudy = computePlanarReflectionParams('cloudy');
  const rain = computePlanarReflectionParams('rain');
  const heavy = computePlanarReflectionParams('heavy_rain');

  assert.ok(clear.strength >= 0.65 && clear.strength <= cloudy.strength);
  assert.ok(cloudy.strength < rain.strength);
  assert.ok(rain.strength <= heavy.strength && heavy.strength <= 1.0);
  assert.ok(clear.rippleAmp < rain.rippleAmp && rain.rippleAmp < heavy.rippleAmp);
});
