import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCrepuscularRaySpecs,
  computeHenyeyGreenstein,
  computeMountainFogAnchors,
  computeVolumetricAtmosphereParams,
} from './volumetricMountainAtmosphere';

test('Henyey-Greenstein forward scattering peaks strongly toward the sun', () => {
  const forward = computeHenyeyGreenstein(1.0, 0.78);
  const side = computeHenyeyGreenstein(0.0, 0.78);
  const backward = computeHenyeyGreenstein(-1.0, 0.78);

  assert.ok(Number.isFinite(forward) && forward > side * 12);
  assert.ok(side > backward);
});

test('volumetric atmosphere params produce strongest golden sun rays at sunset and sunrise and denser mist in fog/rain', () => {
  const sunsetClear = computeVolumetricAtmosphereParams('sunset', 'clear');
  const sunriseClear = computeVolumetricAtmosphereParams('sunrise', 'clear');
  const dayClear = computeVolumetricAtmosphereParams('day', 'clear');
  const sunsetFog = computeVolumetricAtmosphereParams('sunset', 'fog');
  const sunsetRain = computeVolumetricAtmosphereParams('sunset', 'heavy_rain');
  const nightClear = computeVolumetricAtmosphereParams('night', 'clear');

  assert.ok(sunsetClear.rayIntensity >= 0.85);
  assert.ok(sunriseClear.rayIntensity >= 0.8);
  assert.ok(sunsetClear.rayIntensity > dayClear.rayIntensity);
  assert.ok(sunsetClear.rayIntensity > sunsetRain.rayIntensity);
  assert.ok(sunsetFog.fogDensity > sunsetClear.fogDensity);
  assert.ok(sunsetRain.fogDensity > sunsetClear.fogDensity);
  assert.ok(nightClear.rayIntensity < dayClear.rayIntensity);
});

test('computeMountainFogAnchors hugs outer Zagros and Titan mountain rings clear of downtown streets', () => {
  const urmia = computeMountainFogAnchors('urmia', 44);
  assert.equal(urmia.length, 44);
  for (const a of urmia) {
    const dist = Math.hypot(a.x, a.z);
    assert.ok(dist >= 3200, `Urmia mountain mist leaked into downtown: dist=${dist}`);
    assert.ok(a.width > 1000 && a.height > 150);
    assert.ok(a.x < 4500, `Expected mist wrapping W/SW/NW/S Zagros arc, got x=${a.x}`);
  }

  const titan = computeMountainFogAnchors('titan', 32);
  assert.equal(titan.length, 32);
  for (const a of titan) {
    const dist = Math.hypot(a.x, a.z);
    assert.ok(dist >= 180, `Titan mountain mist leaked into town: dist=${dist}`);
    assert.ok(a.width > 80 && a.height > 15);
  }
});

test('computeCrepuscularRaySpecs builds varied symmetric fan of valid shafts', () => {
  const rays = computeCrepuscularRaySpecs(18);
  assert.equal(rays.length, 18);

  const minYaw = Math.min(...rays.map((r) => r.yawOffsetRad));
  const maxYaw = Math.max(...rays.map((r) => r.yawOffsetRad));
  assert.ok(minYaw < -0.3 && maxYaw > 0.3, `Expected wide sun-ray fan, got [${minYaw}, ${maxYaw}]`);

  for (const r of rays) {
    assert.ok(r.widthRatio > 0.02 && r.widthRatio < 0.14);
    assert.ok(r.lengthRatio > 0.7 && r.lengthRatio < 1.3);
    assert.ok(r.strength >= 0.4 && r.strength <= 1.0);
  }
});
