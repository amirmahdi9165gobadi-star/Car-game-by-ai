import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyAcesFilmicToneMapCpu,
  computeAcesFilmicParams,
  createAcesFilmicShaderPass,
  linearToSrgbChannel,
  syncAcesUniforms,
} from './acesToneMapping';

test('ACES filmic tone mapping smoothly rolls off HDR highlights and stays strictly monotonic', () => {
  const p = computeAcesFilmicParams('sunset', 'clear', 0);
  const samples = [0, 0.05, 0.18, 0.5, 1.0, 2.5, 6.0, 16.0];
  let prev = -1;
  for (const x of samples) {
    const [r, g, b] = applyAcesFilmicToneMapCpu(x, x, x, p);
    assert.ok(r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1);
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    assert.ok(luma >= prev, `Expected monotonic rolloff at x=${x}: ${luma} < ${prev}`);
    prev = luma;
  }

  // Intense HDR input (16.0) still preserves shoulder headroom below pure flat white
  const [hiR] = applyAcesFilmicToneMapCpu(16.0, 16.0, 16.0, p);
  assert.ok(hiR > 0.85 && hiR <= 1.0);

  // Colored HDR flame (strong red/orange) stays warm instead of clipping straight to white
  const [fr, fg, fb] = applyAcesFilmicToneMapCpu(4.5, 1.4, 0.18, p);
  assert.ok(fr > fg && fg > fb, `Expected warm hue preservation, got [${fr}, ${fg}, ${fb}]`);
});

test('ACES filmic sanitizer neutralizes NaN, Infinity, and negative HDR spikes cleanly', () => {
  const p = computeAcesFilmicParams('day', 'clear', 0);
  const [r, g, b] = applyAcesFilmicToneMapCpu(NaN, Infinity, -5.0, p);
  assert.ok(Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b));
  assert.ok(r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1);
  assert.ok(g > 0.85, 'Positive Infinity highlight should roll off near white, not black');
  // ACES matrix gracefully desaturates intense green instead of clipping neon
  assert.ok(r > 0.25 && b > 0.25, 'ACES shoulder should desaturate intense single-channel highlight');

  const [nr, ng, nb] = applyAcesFilmicToneMapCpu(-5.0, -2.0, NaN, p);
  assert.ok(nr < 0.08 && ng < 0.08 && nb < 0.08, 'Negative/NaN darks should clamp safely near shadow toe');
});

test('computeAcesFilmicParams balances light and color distinctly across times of day', () => {
  const day = computeAcesFilmicParams('day', 'clear', 0);
  const sunset = computeAcesFilmicParams('sunset', 'clear', 0);
  const night = computeAcesFilmicParams('night', 'clear', 0);
  const rainSunset = computeAcesFilmicParams('sunset', 'rain', 0);

  assert.ok(night.exposure > sunset.exposure && sunset.exposure > day.exposure);
  assert.ok(night.shadowLift > sunset.shadowLift && sunset.shadowLift > day.shadowLift);
  assert.ok(sunset.highlightTint[0] > sunset.highlightTint[2], 'Sunset highlights lean warm');
  assert.ok(sunset.shadowTint[2] > sunset.shadowTint[0], 'Sunset shadows lean cool');
  assert.ok(rainSunset.exposure < sunset.exposure, 'Wet rain pulls exposure slightly down for puddle gloss');
});

test('linearToSrgbChannel follows IEC 61966-2-1 accurately', () => {
  assert.equal(linearToSrgbChannel(0), 0);
  assert.ok(Math.abs(linearToSrgbChannel(1) - 1) < 1e-6);
  const mid = linearToSrgbChannel(0.214041);
  assert.ok(Math.abs(mid - 0.5) < 0.005, `Expected ~0.5 for 0.214 linear, got ${mid}`);
});

test('createAcesFilmicShaderPass creates un-double-tonemapped pass and syncs uniforms cleanly', () => {
  const pass = createAcesFilmicShaderPass();
  assert.equal(pass.material.toneMapped, false);
  const night = computeAcesFilmicParams('night', 'clear', 0.8);
  syncAcesUniforms(pass.uniforms, night);
  assert.equal(pass.uniforms.uAcesExposure.value, night.exposure);
  assert.equal(pass.uniforms.uAcesContrast.value, night.contrast);
  assert.equal(pass.uniforms.uAcesShadowLift.value, night.shadowLift);
  pass.dispose();
});
