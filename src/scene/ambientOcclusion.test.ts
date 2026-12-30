import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCornerCreviceAO,
  computeWallBaseAO,
  synthesizeCornerGradientAOBuffer,
  synthesizeVehicleContactAOBuffer,
} from './ambientOcclusion';

test('synthesizeVehicleContactAOBuffer creates shaped chassis cavity, 4 dark tire wells, and transparent borders', () => {
  const size = 128;
  const car = synthesizeVehicleContactAOBuffer(size, 'car');
  assert.equal(car.rgba.length, size * size * 4);
  assert.equal(car.alpha.length, size * size);

  // All 4 extreme corners must be fully transparent (zero square decal border!)
  assert.equal(car.alpha[0], 0);
  assert.equal(car.alpha[size - 1], 0);
  assert.equal(car.alpha[(size - 1) * size], 0);
  assert.equal(car.alpha[(size - 1) * size + (size - 1)], 0);

  // Center underbody cavity must be solidly dark
  const centerIdx = Math.floor(size / 2) * size + Math.floor(size / 2);
  assert.ok(car.alpha[centerIdx] > 0.72, `Center chassis AO too weak: ${car.alpha[centerIdx]}`);

  // Tire contact well must be even darker than open edge penumbra
  const wheelPx = Math.floor((( -0.45 + 1 ) * 0.5) * size);
  const wheelPy = Math.floor((( 0.44 + 1 ) * 0.5) * size);
  const penPx = Math.floor((( 0.72 + 1 ) * 0.5) * size);
  const wheelAlpha = car.alpha[wheelPy * size + wheelPx];
  const penAlpha = car.alpha[Math.floor(size / 2) * size + penPx];
  assert.ok(wheelAlpha > 0.9, `Tire patch AO should be deeply grounded, got ${wheelAlpha}`);
  assert.ok(wheelAlpha > penAlpha + 0.45, 'Tire contact patch must strongly exceed soft outer penumbra');

  // Motorcycle variant should stay narrow along X compared to wide bus variant
  const moto = synthesizeVehicleContactAOBuffer(size, 'moto');
  const bus = synthesizeVehicleContactAOBuffer(size, 'bus');
  const sideIdx = Math.floor(size / 2) * size + Math.floor(((0.45 + 1) * 0.5) * size);
  assert.ok(
    bus.alpha[sideIdx] > moto.alpha[sideIdx] + 0.4,
    `Bus side AO (${bus.alpha[sideIdx]}) should exceed narrow moto (${moto.alpha[sideIdx]})`
  );
});

test('synthesizeCornerGradientAOBuffer feathers monotonically from dark seam to transparent edge', () => {
  const size = 64;
  const buf = synthesizeCornerGradientAOBuffer(size);
  assert.equal(buf.rgba.length, size * size * 4);

  const seamA = buf.alpha[0];
  const midA = buf.alpha[Math.floor(size / 2) * size];
  const farA = buf.alpha[(size - 1) * size];

  assert.ok(seamA > 0.8, `Flush seam edge must be dark, got ${seamA}`);
  assert.ok(midA > 0.1 && midA < seamA, `Mid gradient must taper smoothly, got ${midA}`);
  assert.equal(farA, 0, 'Outer edge of corner AO strip must feather cleanly to 0');
});

test('computeWallBaseAO and computeCornerCreviceAO remain physically bounded and monotonic', () => {
  const base0 = computeWallBaseAO(0, 1.4, 0.45);
  const baseMid = computeWallBaseAO(0.7, 1.4, 0.45);
  const baseTop = computeWallBaseAO(2.0, 1.4, 0.45);
  assert.equal(base0, 0.45);
  assert.ok(baseMid > base0 && baseMid < 1.0);
  assert.equal(baseTop, 1.0);

  const deepCorner = computeCornerCreviceAO(0, 0, 0.9, 0.48);
  const singleWall = computeCornerCreviceAO(0, 1.5, 0.9, 0.48);
  const openAir = computeCornerCreviceAO(2.0, 2.0, 0.9, 0.48);
  assert.equal(deepCorner, 0.48);
  assert.equal(singleWall, 1.0);
  assert.equal(openAir, 1.0);
});
