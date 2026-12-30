import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampMotionBlurFocusUv,
  computeCameraMotionBlurParams,
} from './cameraMotionBlur';

test('camera motion blur stays disabled when stationary, paused, or in the garage', () => {
  const parked = computeCameraMotionBlurParams({
    speedMs: 0,
    cameraAngularRate: 0,
    cameraMode: 'chase',
    inCar: true,
    isPausedOrGarage: false,
  });
  assert.equal(parked.enabled, false);
  assert.equal(parked.radialAmount, 0);

  const garage = computeCameraMotionBlurParams({
    speedMs: 42,
    cameraAngularRate: 2.1,
    cameraMode: 'orbit',
    inCar: true,
    isPausedOrGarage: true,
  });
  assert.equal(garage.enabled, false);
  assert.equal(garage.strength, 0);

  // Startup camera settle while parked at 0 km/h in chase cam must stay crisp
  const parkedChaseSettle = computeCameraMotionBlurParams({
    speedMs: 0,
    cameraAngularRate: 2.2,
    cameraMode: 'chase',
    inCar: true,
    isPausedOrGarage: false,
    panRateX: 1.0,
  });
  assert.equal(parkedChaseSettle.enabled, false);

  // Deliberate fast orbit pan while stopped still adds gentle cinematic whip
  const parkedOrbitPan = computeCameraMotionBlurParams({
    speedMs: 0,
    cameraAngularRate: 2.0,
    cameraMode: 'orbit',
    inCar: true,
    isPausedOrGarage: false,
    panRateX: 1.0,
  });
  assert.equal(parkedOrbitPan.enabled, true);
});

test('camera motion blur ramps smoothly with vehicle speed and caps cleanly below extreme mush', () => {
  const cruise = computeCameraMotionBlurParams({
    speedMs: 12, // ~43 km/h
    cameraAngularRate: 0,
    cameraMode: 'chase',
    inCar: true,
    isPausedOrGarage: false,
  });
  const highway = computeCameraMotionBlurParams({
    speedMs: 36, // ~130 km/h
    cameraAngularRate: 0,
    cameraMode: 'chase',
    inCar: true,
    isPausedOrGarage: false,
  });
  const topSpeed = computeCameraMotionBlurParams({
    speedMs: 85, // ~306 km/h
    cameraAngularRate: 0,
    cameraMode: 'chase',
    inCar: true,
    isPausedOrGarage: false,
  });

  assert.equal(cruise.enabled, true);
  assert.ok(highway.radialAmount > cruise.radialAmount * 2);
  assert.ok(topSpeed.radialAmount >= highway.radialAmount);
  assert.ok(topSpeed.radialAmount <= 0.055);
});

test('camera angular whip adds bounded lateral/vertical streak velocity and respects camera mode scale', () => {
  const turnChase = computeCameraMotionBlurParams({
    speedMs: 24,
    cameraAngularRate: 1.8,
    cameraMode: 'chase',
    inCar: true,
    isPausedOrGarage: false,
    panRateX: 1.0,
    panRateY: -0.5,
  });
  const turnCockpit = computeCameraMotionBlurParams({
    speedMs: 24,
    cameraAngularRate: 1.8,
    cameraMode: 'cockpit',
    inCar: true,
    isPausedOrGarage: false,
    panRateX: 1.0,
    panRateY: -0.5,
  });

  assert.ok(turnChase.enabled && turnChase.panX > 0 && turnChase.panY < 0);
  assert.ok(Math.abs(turnChase.panX) <= 0.026);
  assert.ok(Math.abs(turnChase.panY) <= 0.018);
  assert.ok(turnCockpit.radialAmount < turnChase.radialAmount);
});

test('clampMotionBlurFocusUv keeps the projected vanishing point inside safe screen bounds', () => {
  const extreme = clampMotionBlurFocusUv(-2.5, 4.2);
  assert.ok(extreme.u >= 0.24 && extreme.u <= 0.76);
  assert.ok(extreme.v >= 0.28 && extreme.v <= 0.72);

  const nanCase = clampMotionBlurFocusUv(Number.NaN, Number.POSITIVE_INFINITY);
  assert.equal(nanCase.u, 0.5);
  assert.equal(nanCase.v, 0.54);
});
