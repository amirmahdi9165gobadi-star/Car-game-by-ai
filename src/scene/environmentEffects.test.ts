import assert from 'node:assert/strict';
import test from 'node:test';
import { computeLightingPreset, computeSunDirection } from './environmentEffects';

function unpackRgb(hex: number): { r: number; g: number; b: number } {
  return {
    r: (hex >> 16) & 0xff,
    g: (hex >> 8) & 0xff,
    b: hex & 0xff,
  };
}

test('computeSunDirection returns a unit-length vector matching spherical coords', () => {
  const cases: Array<[number, number]> = [
    [8.5, -102],
    [46, 142],
    [0, 0],
    [90, 45],
  ];
  for (const [elev, azim] of cases) {
    const v = computeSunDirection(elev, azim);
    const len = Math.hypot(v.x, v.y, v.z);
    assert.ok(Math.abs(len - 1) < 1e-6, `Expected unit length for (${elev}, ${azim}), got ${len}`);
  }

  const horizon = computeSunDirection(0, 0);
  assert.ok(Math.abs(horizon.y) < 1e-6);
  assert.ok(Math.abs(horizon.z - 1) < 1e-6);

  const zenith = computeSunDirection(90, 45);
  assert.ok(Math.abs(zenith.y - 1) < 1e-6);
});

test('sunset clear preset uses a low warm golden-hour sun with soft wide directional shadows', () => {
  const p = computeLightingPreset('sunset', 'clear');

  assert.ok(p.elevDeg >= 5 && p.elevDeg <= 14, `Expected low sunset elevation, got ${p.elevDeg}`);
  assert.ok(p.sunDir.y > 0.08 && p.sunDir.y < 0.25, `Expected low positive sun y, got ${p.sunDir.y}`);

  const sun = unpackRgb(p.sunColorHex);
  assert.ok(sun.r > sun.g && sun.g > sun.b, `Expected warm amber sun RGB, got ${JSON.stringify(sun)}`);

  // Soft directional shadows with wide low-angle frustum to prevent clipped long shadows
  assert.ok(p.shadowRadius >= 4.0, `Expected soft shadow radius >= 4.0, got ${p.shadowRadius}`);
  assert.ok(p.shadowFrustumHalf >= 42, `Expected expanded sunset shadow frustum >= 42, got ${p.shadowFrustumHalf}`);
  assert.ok(p.shadowFar >= 160, `Expected long shadow far plane >= 160, got ${p.shadowFar}`);
  assert.ok(p.shadowNormalBias >= 0.035, `Expected grazing-angle normalBias >= 0.035, got ${p.shadowNormalBias}`);
  assert.ok(p.shadowBias < 0 && p.shadowBias >= -0.001);

  assert.equal(p.skyVisible, true);
  assert.ok(p.windowGlow > 0.8 && p.lampGlow > 1.5, 'Expected glowing windows & streetlamps at sunset');
});

test('time-of-day presets remain visually distinct across elevation, shadows, and warmth', () => {
  const sunset = computeLightingPreset('sunset', 'clear');
  const day = computeLightingPreset('day', 'clear');
  const sunrise = computeLightingPreset('sunrise', 'clear');
  const night = computeLightingPreset('night', 'clear');

  assert.ok(day.sunDir.y > 0.6, `Expected high midday sun y > 0.6, got ${day.sunDir.y}`);
  assert.ok(sunset.sunDir.y < day.sunDir.y * 0.35, 'Sunset sun must be much lower than day sun');
  assert.ok(sunset.shadowRadius > day.shadowRadius, 'Sunset shadows should be softer than crisp midday');
  assert.ok(sunset.shadowFrustumHalf > day.shadowFrustumHalf, 'Sunset frustum should be wider than midday');
  assert.ok(sunset.sunDistance > day.sunDistance, 'Sunset sun offset should be farther for clean low shadows');

  assert.ok(sunrise.sunDir.x * sunset.sunDir.x < 0, 'Sunrise and sunset should illuminate opposite sides');
  assert.ok(night.skySunDir.y < 0 && night.sunDir.y > 0.25, 'Night keeps sun below horizon and moon above');
  assert.ok(night.windowGlow > sunset.windowGlow && sunset.windowGlow > day.windowGlow);
});

test('overcast rain sunset dims direct sun while softening shadows and preserving sky scattering', () => {
  const clearSunset = computeLightingPreset('sunset', 'clear');
  const rainSunset = computeLightingPreset('sunset', 'rain');
  const heavySunset = computeLightingPreset('sunset', 'heavy_rain');

  assert.ok(rainSunset.sunIntensity < clearSunset.sunIntensity);
  assert.ok(heavySunset.sunIntensity < rainSunset.sunIntensity);
  assert.ok(rainSunset.skyTurbidity > clearSunset.skyTurbidity);
  assert.ok(rainSunset.shadowRadius >= 4.5);
});
