import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  applyCarClearCoat,
  computeCarClearCoatParams,
  synthesizeClearCoatNormalBuffer,
} from './carPaintClearCoat';

test('clearcoat gloss, metallic, and pearlescent finishes produce sharp dual-lobe optics over basecoat', () => {
  const gloss = computeCarClearCoatParams({
    finishStyle: 'gloss',
    clearcoat: 1.0,
    metalness: 0.55,
    roughness: 0.22,
  });
  const metallic = computeCarClearCoatParams({
    finishStyle: 'metallic',
    clearcoat: 0.95,
    metalness: 0.72,
    roughness: 0.20,
  });
  const pearl = computeCarClearCoatParams({
    finishStyle: 'pearlescent',
    clearcoat: 1.0,
    metalness: 0.58,
    roughness: 0.16,
  });

  for (const [label, p] of [
    ['gloss', gloss],
    ['metallic', metallic],
    ['pearl', pearl],
  ] as const) {
    assert.ok(p.clearcoat >= 0.85, `${label} clearcoat too weak: ${p.clearcoat}`);
    assert.ok(
      p.clearcoatRoughness <= 0.06,
      `${label} clearcoatRoughness should be mirror-sharp (<=0.06), got ${p.clearcoatRoughness}`
    );
    assert.ok(
      p.clearcoatRoughness < p.baseRoughness * 0.35,
      `${label} should preserve two-lobe separation between clearcoat (${p.clearcoatRoughness}) and basecoat (${p.baseRoughness})`
    );
    assert.ok(p.ior >= 1.5 && p.ior <= 1.58, `${label} unexpected clearcoat IOR ${p.ior}`);
    assert.ok(p.reflectivity >= 0.88, `${label} unexpected reflectivity ${p.reflectivity}`);
    assert.ok(p.envMapIntensity >= 0.9, `${label} unexpected envMapIntensity ${p.envMapIntensity}`);
  }
});

test('software WebGL preserves visible clearcoat layer instead of disabling it', () => {
  const sw = computeCarClearCoatParams(
    { finishStyle: 'gloss', clearcoat: 1.0, metalness: 0.5, roughness: 0.2 },
    true
  );
  assert.ok(sw.clearcoat >= 0.85, `Expected visible clearcoat on software GL, got ${sw.clearcoat}`);
  assert.ok(sw.clearcoatRoughness <= 0.06);
});

test('matte finish and collision damage appropriately soften the clearcoat layer', () => {
  const matte = computeCarClearCoatParams({
    finishStyle: 'matte',
    clearcoat: 0.15,
    metalness: 0.25,
    roughness: 0.6,
  });
  assert.ok(matte.clearcoat <= 0.14);
  assert.ok(matte.clearcoatRoughness >= 0.35);
  assert.ok(matte.baseRoughness >= 0.5);

  const pristine = computeCarClearCoatParams({ finishStyle: 'gloss', clearcoat: 1.0 }, false, 100);
  const wrecked = computeCarClearCoatParams({ finishStyle: 'gloss', clearcoat: 1.0 }, false, 15);
  assert.ok(wrecked.clearcoat < pristine.clearcoat);
  assert.ok(wrecked.clearcoatRoughness > pristine.clearcoatRoughness);
  assert.ok(wrecked.baseRoughness > pristine.baseRoughness);
});

test('synthesizeClearCoatNormalBuffer builds seamless subtle unit-length normals', () => {
  const { size, rgba, maxSlope } = synthesizeClearCoatNormalBuffer(64);
  assert.equal(rgba.length, size * size * 4);
  assert.ok(maxSlope > 0.005 && maxSlope < 0.12, `Expected subtle lacquer slope, got ${maxSlope}`);

  for (let i = 0; i < size * size; i++) {
    const nx = (rgba[i * 4] / 255) * 2 - 1;
    const ny = (rgba[i * 4 + 1] / 255) * 2 - 1;
    const nz = (rgba[i * 4 + 2] / 255) * 2 - 1;
    const len = Math.hypot(nx, ny, nz);
    assert.ok(Math.abs(len - 1) < 0.025, `Non-unit normal at ${i}: len=${len}`);
    assert.ok(nz > 0.98, `Expected near-flat lacquer normal nz > 0.98, got ${nz}`);
  }

  // Verify seamless border continuity across x=0 and x=size-1
  let maxEdgeDelta = 0;
  for (let y = 0; y < size; y++) {
    const a = (y * size + 0) * 4;
    const b = (y * size + (size - 1)) * 4;
    maxEdgeDelta = Math.max(maxEdgeDelta, Math.abs(rgba[a] - rgba[b]), Math.abs(rgba[a + 1] - rgba[b + 1]));
  }
  assert.ok(maxEdgeDelta <= 18, `Expected smooth periodic wrap, got edge delta ${maxEdgeDelta}`);
});

test('applyCarClearCoat configures Three.js MeshPhysicalMaterial cleanly', () => {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xc81414 });
  const { rgba, size } = synthesizeClearCoatNormalBuffer(32);
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  try {
    applyCarClearCoat(
      mat,
      { finishStyle: 'gloss', clearcoat: 1.0, metalness: 0.62, roughness: 0.16 },
      false,
      100,
      tex
    );
    assert.ok(mat.clearcoat >= 0.95);
    assert.ok(mat.clearcoatRoughness <= 0.05);
    assert.equal(mat.clearcoatNormalMap, tex);
    assert.ok(mat.ior >= 1.5);
  } finally {
    tex.dispose();
    mat.dispose();
  }
});
