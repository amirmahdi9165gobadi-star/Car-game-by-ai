import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  computeBloomParams,
  computeExhaustFlameState,
  computeLocalChassisBounds,
  getVehicleExhaustAnchors,
} from './exhaustFlames';

test('getVehicleExhaustAnchors places Ferrari 458 triple central exhausts accurately behind rear bumper', () => {
  const ferrari = getVehicleExhaustAnchors('ferrari_458', -2.26, 0, 0.96);
  assert.equal(ferrari.length, 3);
  assert.ok(Math.abs(ferrari[1].x) < 0.001, 'center pipe must sit at x=0');
  assert.ok(ferrari[0].x < 0 && ferrari[2].x > 0, 'outer pipes must flank center symmetrically');
  for (const p of ferrari) {
    assert.ok(p.y > 0.25 && p.y < 0.45);
    assert.ok(p.z <= -2.1 && p.z >= -2.35);
    assert.ok(p.radius > 0.03);
  }

  const peugeot = getVehicleExhaustAnchors('boxy_sedan', -2.2, 0, 0.88);
  assert.equal(peugeot.length, 1);
  assert.ok(peugeot[0].x > 0.2);

  const bike = getVehicleExhaustAnchors('superbike_r', -1.05, 0, 0.36);
  assert.equal(bike.length, 2);
  assert.ok(bike[0].y > 0.6);
});

test('computeExhaustFlameState produces living idle emissive glow and surges brightly under throttle/boost', () => {
  const idle = computeExhaustFlameState({
    speedMs: 0,
    throttle: 0,
    braking: false,
    driftSlip: 0,
    elapsed: 1.2,
  });
  const boost = computeExhaustFlameState({
    speedMs: 42,
    throttle: 1.0,
    braking: false,
    driftSlip: 0.45,
    elapsed: 1.2,
    surge: 0.9,
  });

  assert.ok(idle.intensity >= 0.45 && idle.lightIntensity >= 0.8);
  assert.ok(boost.intensity > idle.intensity * 1.4);
  assert.ok(boost.lengthScale > idle.lengthScale * 1.5);
  assert.ok(boost.blueCoreMix > idle.blueCoreMix);
  assert.equal(boost.showEmbers, true);
});

test('computeBloomParams adapts strength and threshold smoothly across time of day and flame intensity', () => {
  const day = computeBloomParams('day', 'clear', 0.6);
  const sunsetIdle = computeBloomParams('sunset', 'clear', 0.6);
  const sunsetSurge = computeBloomParams('sunset', 'clear', 1.4);
  const nightRain = computeBloomParams('night', 'rain', 0.8);

  assert.ok(sunsetIdle.strength > day.strength);
  assert.ok(sunsetSurge.strength > sunsetIdle.strength);
  assert.ok(nightRain.strength > sunsetIdle.strength);
  assert.ok(nightRain.threshold < day.threshold);
});

test('computeLocalChassisBounds stays yaw-invariant on diagonal streets (45 deg)', () => {
  const root = new THREE.Group();
  root.position.set(120, 0, -85);
  root.rotation.y = Math.PI / 4; // 45° diagonal boulevard (e.g. Dastgheib)

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.1, 4.7));
  body.position.set(0, 0.72, 0);
  root.add(body);

  // Flat ground AO shadow card must be ignored
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 6.2));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.02, 0);
  root.add(shadow);

  const bounds = computeLocalChassisBounds(root);
  assert.ok(Math.abs(bounds.min.z - -2.35) < 0.01, `expected min.z ~ -2.35, got ${bounds.min.z}`);
  assert.ok(Math.abs(bounds.max.z - 2.35) < 0.01, `expected max.z ~ 2.35, got ${bounds.max.z}`);
  assert.ok(Math.abs(bounds.max.x - 1.0) < 0.01, `expected max.x ~ 1.0, got ${bounds.max.x}`);
});
