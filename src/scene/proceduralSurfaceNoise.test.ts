import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ASPHALT_NOISE_CONFIG,
  DEFAULT_TERRAIN_NOISE_CONFIG,
  DIRT_ROAD_NOISE_CONFIG,
  MOUNTAIN_TERRAIN_NOISE_CONFIG,
  PARK_GRASS_NOISE_CONFIG,
  RIVER_BANK_NOISE_CONFIG,
  URBAN_GROUND_NOISE_CONFIG,
  normalizeTerrainNoiseConfig,
  procFbm2,
  procHash2,
  procValueNoise2,
  sampleAsphaltProceduralNoise,
  sampleTerrainProceduralNoise,
} from './proceduralSurfaceNoise';

test('procHash2, procValueNoise2, and procFbm2 are deterministic, bounded, and continuous', () => {
  for (let i = -20; i <= 20; i++) {
    const h = procHash2(i * 13.7, i * -7.3);
    assert.ok(Number.isFinite(h) && h >= 0 && h < 1, `procHash2 out of range: ${h}`);
  }

  // Determinism & range across km-scale coordinates (e.g. outer Zagros terrain)
  const samples: number[] = [];
  for (const x of [-9500, -120.4, 0, 223.5, 4850.25, 11200]) {
    for (const z of [-8400, -14.2, 0, 305.5, 3190.8, 9900]) {
      const v = procValueNoise2(x * 0.25, z * 0.25);
      const f = procFbm2(x * 0.05, z * 0.05, 3);
      assert.equal(v, procValueNoise2(x * 0.25, z * 0.25));
      assert.ok(v >= 0 && v <= 1, `valueNoise out of [0,1]: ${v}`);
      assert.ok(f >= 0 && f <= 1, `fbm out of [0,1]: ${f}`);
      samples.push(f);
    }
  }
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const variance = samples.reduce((a, b) => a + (b - mean) ** 2, 0) / samples.length;
  assert.ok(mean > 0.3 && mean < 0.7, `fBM mean should stay centered, got ${mean}`);
  assert.ok(variance > 0.004, `fBM variance should be meaningfully non-flat, got ${variance}`);

  // Continuity across integer cell boundaries
  const left = procValueNoise2(10.9999, 4.3);
  const right = procValueNoise2(11.0001, 4.3);
  assert.ok(Math.abs(left - right) < 0.01, `Cell seam discontinuity: ${left} vs ${right}`);
});

test('asphalt procedural noise adds tactile grain without darkening or clipping road colors', () => {
  const albedos: number[] = [];
  const roughs: number[] = [];
  let maxGrad = 0;

  for (let i = 0; i < 64; i++) {
    const wx = 200 + i * 0.43;
    const wz = 300 + Math.sin(i * 0.7) * 3.5;
    const s = sampleAsphaltProceduralNoise(wx, wz, DEFAULT_ASPHALT_NOISE_CONFIG, 12);
    assert.ok(Number.isFinite(s.albedoMult) && s.albedoMult >= 0.78 && s.albedoMult <= 1.22);
    assert.ok(Number.isFinite(s.roughMult) && s.roughMult >= 0.72 && s.roughMult <= 1.28);
    assert.ok(Number.isFinite(s.warmShift) && Math.abs(s.warmShift) <= 0.12);
    assert.ok(Number.isFinite(s.gradX) && Number.isFinite(s.gradZ));
    albedos.push(s.albedoMult);
    roughs.push(s.roughMult);
    maxGrad = Math.max(maxGrad, Math.hypot(s.gradX, s.gradZ));
  }

  const mean = albedos.reduce((a, b) => a + b, 0) / albedos.length;
  const variance = albedos.reduce((a, b) => a + (b - mean) ** 2, 0) / albedos.length;
  assert.ok(mean > 0.94 && mean < 1.06, `Asphalt noise mean should stay near 1.0, got ${mean}`);
  assert.ok(variance > 0.0008, `Asphalt noise must visibly break up flat color, variance=${variance}`);
  assert.ok(maxGrad > 0.05, `Asphalt bump gradient should provide subtle relief, maxGrad=${maxGrad}`);

  // Fine gradient fades smoothly at far camera distance to avoid aliasing/shimmer
  const near = sampleAsphaltProceduralNoise(223.5, 305.5, DEFAULT_ASPHALT_NOISE_CONFIG, 8);
  const far = sampleAsphaltProceduralNoise(223.5, 305.5, DEFAULT_ASPHALT_NOISE_CONFIG, 500);
  assert.ok(Math.hypot(far.gradX, far.gradZ) < Math.hypot(near.gradX, near.gradZ) * 0.2);
});

test('terrain and dirt procedural noise presets stay physically bounded and meaningfully varied', () => {
  const presets = [
    DEFAULT_TERRAIN_NOISE_CONFIG,
    MOUNTAIN_TERRAIN_NOISE_CONFIG,
    DIRT_ROAD_NOISE_CONFIG,
    URBAN_GROUND_NOISE_CONFIG,
    PARK_GRASS_NOISE_CONFIG,
    RIVER_BANK_NOISE_CONFIG,
  ];

  for (const preset of presets) {
    const vals: number[] = [];
    for (let i = 0; i < 48; i++) {
      const wx = -50 + i * 1.15;
      const wz = 120 + (i % 7) * 0.85;
      const s = sampleTerrainProceduralNoise(wx, wz, preset, 15);
      assert.ok(s.albedoMult >= 0.68 && s.albedoMult <= 1.32, `${preset.variantId} albedo out of range`);
      assert.ok(s.roughMult >= 0.72 && s.roughMult <= 1.28, `${preset.variantId} roughness out of range`);
      assert.ok(Number.isFinite(s.gradX) && Number.isFinite(s.gradZ));
      vals.push(s.albedoMult);
    }
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
    assert.ok(mean > 0.9 && mean < 1.1, `${preset.variantId} mean drift too high: ${mean}`);
    assert.ok(variance > 0.001, `${preset.variantId} variance too flat: ${variance}`);
  }
});

test('normalizeTerrainNoiseConfig safely clamps extreme or invalid values', () => {
  const clamped = normalizeTerrainNoiseConfig({
    variantId: 'bad id!@#',
    gritStrength: 99,
    gritScale: -4,
    clumpStrength: Number.NaN,
    gritFadeStart: 500,
    gritFadeEnd: 100,
    bumpStrength: 10,
  });
  assert.equal(clamped.variantId, 'badid');
  assert.equal(clamped.gritStrength, 0.55);
  assert.equal(clamped.gritScale, 0.05);
  assert.equal(clamped.clumpStrength, 0);
  assert.ok(clamped.gritFadeEnd > clamped.gritFadeStart);
  assert.equal(clamped.bumpStrength, 0.9);
});
