import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  ASPHALT_MASK_TEXTURE_URL,
  ASPHALT_TILE_METERS,
  ASPHALT_UTILITY_TEXTURE_URL,
  ASPHALT_UV_SCALE,
  applyWorldSpaceAsphaltUVs,
  computeEdgeSeamScore,
  computeWorldSpaceAsphaltUV,
  makeSeamlessLuma,
  synthesizeAsphaltBuffersFromSources,
} from './asphaltSystem';

test('world-space asphalt UVs maintain exact metric texel density across road widths and curves', () => {
  assert.equal(ASPHALT_UV_SCALE, 1 / ASPHALT_TILE_METERS);
  const [u0, v0] = computeWorldSpaceAsphaltUV(100, 200);
  const [u1, v1] = computeWorldSpaceAsphaltUV(100 + ASPHALT_TILE_METERS, 200 + ASPHALT_TILE_METERS * 2);
  assert.ok(Math.abs(u1 - u0 - 1) < 1e-6, '1 tile meter span in X must advance U by exactly 1');
  assert.ok(Math.abs(v1 - v0 - 2) < 1e-6, '2 tile meter spans in Z must advance V by exactly 2');

  // Verify narrow alley (2.5m) vs wide boulevard (18m) share identical UV/meter ratio
  const geo = new THREE.PlaneGeometry(18, 12);
  geo.rotateX(-Math.PI / 2);
  geo.translate(250, 0, 310);
  applyWorldSpaceAsphaltUVs(geo);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Math.abs(uv.getX(i) - pos.getX(i) * ASPHALT_UV_SCALE) < 1e-5);
    assert.ok(Math.abs(uv.getY(i) - pos.getZ(i) * ASPHALT_UV_SCALE) < 1e-5);
  }
  geo.dispose();
});

test('seam detector and cosine cross-blend eliminate border discontinuity', () => {
  const size = 32;
  // Already seamless constant ramp wrapped sinusoidally
  const smooth = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      smooth[y * size + x] = 0.5 + 0.2 * Math.sin((x / size) * Math.PI * 2) * Math.cos((y / size) * Math.PI * 2);
    }
  }
  assert.ok(computeEdgeSeamScore(smooth, size) < 0.05, 'Periodic map should pass seam threshold');
  assert.equal(makeSeamlessLuma(smooth, size), smooth, 'Already-seamless map must return untouched reference');

  // Deliberate hard seam left-to-right gradient
  const seamed = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seamed[y * size + x] = x / (size - 1);
    }
  }
  const before = computeEdgeSeamScore(seamed, size);
  const fixed = makeSeamlessLuma(seamed, size, 0.25);
  const after = computeEdgeSeamScore(fixed, size);
  assert.ok(before > 0.4, `Expected strong initial seam, got ${before}`);
  assert.ok(after < before * 0.35, `Expected seam reduction: before=${before.toFixed(3)}, after=${after.toFixed(3)}`);
});

test('synthesized asphalt PBR buffers produce valid warm albedo, matte roughness, and unit-length normals', () => {
  const size = 16;
  const util = new Float32Array(size * size);
  const mask = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    util[i] = 0.42 + ((i * 37) % 17) / 85;
    mask[i] = 0.35 + ((i * 53) % 23) / 60;
  }

  const { albedoRgba, roughnessRgba, normalRgba } = synthesizeAsphaltBuffersFromSources(util, mask, size);
  assert.equal(albedoRgba.length, size * size * 4);
  assert.equal(roughnessRgba.length, size * size * 4);
  assert.equal(normalRgba.length, size * size * 4);

  let sumR = 0;
  let sumB = 0;
  let sumRough = 0;
  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    assert.equal(albedoRgba[idx + 3], 255);
    assert.ok(albedoRgba[idx] >= 58 && albedoRgba[idx] <= 168);
    sumR += albedoRgba[idx];
    sumB += albedoRgba[idx + 2];

    // Matte asphalt roughness stays physically bounded in 0.68..0.97 (173..248)
    assert.ok(roughnessRgba[idx] >= 170 && roughnessRgba[idx] <= 249, `Roughness byte out of range: ${roughnessRgba[idx]}`);
    sumRough += roughnessRgba[idx] / 255;

    const nx = (normalRgba[idx] / 255) * 2 - 1;
    const ny = (normalRgba[idx + 1] / 255) * 2 - 1;
    const nz = (normalRgba[idx + 2] / 255) * 2 - 1;
    const len = Math.hypot(nx, ny, nz);
    assert.ok(Math.abs(len - 1) < 0.04, `Normal not unit length: ${len}`);
    assert.ok(nz > 0.4, `Asphalt normal should remain predominantly upward (+Z), got ${nz}`);
  }
  assert.ok(sumR > sumB, 'Asphalt albedo should retain subtle warm dusty balance');
  const avgRough = sumRough / (size * size);
  assert.ok(avgRough >= 0.78 && avgRough <= 0.94, `Unexpected mean roughness: ${avgRough}`);
});

test('asphalt reference texture URLs point to actual local workspace assets', () => {
  assert.equal(ASPHALT_UTILITY_TEXTURE_URL, '/assets/aistudio/cMesh_TexturePack01_Utility_0024_ba95b880.jpg');
  assert.equal(ASPHALT_MASK_TEXTURE_URL, '/assets/aistudio/cMesh_TexturePack01_Mask_0027_f1d7e645.jpg');
});

test('synthesizePuddleRoughnessBuffers cleanly splits mirror-gloss puddles from matte dry asphalt', async () => {
  const { synthesizePuddleRoughnessBuffers, computeEdgeSeamScore } = await import('./asphaltSystem');
  const size = 128;
  const buf = synthesizePuddleRoughnessBuffers(size);
  assert.equal(buf.rgba.length, size * size * 4);
  assert.equal(buf.basin.length, size * size);
  assert.equal(buf.roughness.length, size * size);

  let puddleCount = 0;
  let dampCount = 0;
  let dryCount = 0;
  let puddleRoughSum = 0;
  let dryRoughSum = 0;

  for (let i = 0; i < size * size; i++) {
    const r = buf.roughness[i];
    assert.ok(Number.isFinite(r) && r >= 0.02 && r <= 0.98);
    assert.equal(buf.rgba[i * 4 + 3], 255);
    if (r < 0.09) {
      puddleCount++;
      puddleRoughSum += r;
    } else if (r > 0.78) {
      dryCount++;
      dryRoughSum += r;
    } else {
      dampCount++;
    }
  }

  assert.ok(puddleCount > size * size * 0.08, `Expected meaningful wet puddle area, got ${puddleCount}`);
  assert.ok(dryCount > size * size * 0.2, `Expected substantial dry asphalt area, got ${dryCount}`);
  assert.ok(dampCount > size * size * 0.04, `Expected damp halo border between puddles and dry tarmac, got ${dampCount}`);

  const puddleMean = puddleRoughSum / puddleCount;
  const dryMean = dryRoughSum / dryCount;
  assert.ok(puddleMean < 0.07, `Puddles must be mirror-smooth (mean=${puddleMean.toFixed(3)})`);
  assert.ok(dryMean > 0.82, `Dry asphalt must remain matte (mean=${dryMean.toFixed(3)})`);
  assert.ok(dryMean - puddleMean > 0.75, 'Roughness map must produce crisp wet/dry separation');

  const seamScore = computeEdgeSeamScore(buf.basin, size);
  assert.ok(seamScore < 0.06, `Puddle basin map must wrap seamlessly, got seamScore=${seamScore.toFixed(4)}`);
});

test('computePuddleWeatherParams expands puddles monotonically across weather while keeping scalar roughness at 1.0', async () => {
  const { computePuddleWeatherParams } = await import('./asphaltSystem');
  const clear = computePuddleWeatherParams('clear');
  const cloudy = computePuddleWeatherParams('cloudy');
  const rain = computePuddleWeatherParams('rain');
  const heavy = computePuddleWeatherParams('heavy_rain');

  assert.equal(clear.roadRoughness, 1.0);
  assert.equal(cloudy.roadRoughness, 1.0);
  assert.equal(rain.roadRoughness, 1.0);
  assert.equal(heavy.roadRoughness, 1.0);

  assert.ok(clear.puddleCoverage > 0.2 && clear.puddleCoverage < cloudy.puddleCoverage);
  assert.ok(cloudy.puddleCoverage < rain.puddleCoverage);
  assert.ok(rain.puddleCoverage < heavy.puddleCoverage);
  assert.ok(heavy.puddleCoverage <= 1.0);
  assert.ok(clear.envMapIntensity < heavy.envMapIntensity);
});
