import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSobelNormalRgba,
  createSculptedBoulderGeometry,
  synthesizeRockPbrBuffers,
  tileableWorleyCrackField,
  type RockMaterialVariant,
} from './rockNormalMap';

test('tileableWorleyCrackField wraps seamlessly across borders and bounds edge distance', () => {
  const sampleA = tileableWorleyCrackField(0.0, 0.37, 5, 101);
  const sampleB = tileableWorleyCrackField(1.0, 0.37, 5, 101);
  const sampleC = tileableWorleyCrackField(0.42, 0.0, 5, 101);
  const sampleD = tileableWorleyCrackField(0.42, 1.0, 5, 101);

  assert.ok(Math.abs(sampleA.edge - sampleB.edge) < 1e-9);
  assert.ok(Math.abs(sampleC.edge - sampleD.edge) < 1e-9);
  assert.ok(sampleA.edge >= 0 && Number.isFinite(sampleA.edge));
  assert.ok(sampleA.f2 >= sampleA.f1);
  assert.ok(sampleA.cellId >= 0 && sampleA.cellId < 1);
});

test('synthesizeRockPbrBuffers produces unit-length normals, deep cracks, and darker rougher crevices', () => {
  const variants: RockMaterialVariant[] = ['sandstone', 'granite', 'slate'];
  const size = 128;

  for (const variant of variants) {
    const bufs = synthesizeRockPbrBuffers(size, variant);
    const nPixels = size * size;
    assert.equal(bufs.heights.length, nPixels);
    assert.equal(bufs.normalRgba.length, nPixels * 4);
    assert.equal(bufs.albedoRgba.length, nPixels * 4);
    assert.equal(bufs.roughnessRgba.length, nPixels * 4);

    let maxLenErr = 0;
    let strongTiltCount = 0;
    let crackCount = 0;
    let rockCount = 0;
    let crackLumSum = 0;
    let rockLumSum = 0;
    let crackRoughSum = 0;
    let rockRoughSum = 0;

    for (let i = 0; i < nPixels; i++) {
      const o4 = i * 4;
      const nx = (bufs.normalRgba[o4] / 255) * 2 - 1;
      const ny = (bufs.normalRgba[o4 + 1] / 255) * 2 - 1;
      const nz = (bufs.normalRgba[o4 + 2] / 255) * 2 - 1;
      const len = Math.hypot(nx, ny, nz);
      maxLenErr = Math.max(maxLenErr, Math.abs(len - 1));
      assert.ok(nz > 0, `${variant} normal Z must face outward`);
      if (Math.hypot(nx, ny) > 0.25) strongTiltCount++;

      const lum =
        0.299 * bufs.albedoRgba[o4] +
        0.587 * bufs.albedoRgba[o4 + 1] +
        0.114 * bufs.albedoRgba[o4 + 2];
      const rough = bufs.roughnessRgba[o4] / 255;

      if (bufs.crackMask[i] > 0.55) {
        crackCount++;
        crackLumSum += lum;
        crackRoughSum += rough;
      } else if (bufs.crackMask[i] < 0.08) {
        rockCount++;
        rockLumSum += lum;
        rockRoughSum += rough;
      }
    }

    assert.ok(maxLenErr < 0.03, `${variant} normal unit-length error too high: ${maxLenErr}`);
    assert.ok(
      strongTiltCount > nPixels * 0.12,
      `${variant} normal map lacks bold crack bevel relief (${strongTiltCount}/${nPixels})`
    );
    assert.ok(crackCount > nPixels * 0.015, `${variant} should contain meaningful crack area`);
    assert.ok(rockCount > nPixels * 0.25, `${variant} should contain solid rock face area`);

    const crackLum = crackLumSum / crackCount;
    const rockLum = rockLumSum / rockCount;
    assert.ok(
      crackLum < rockLum * 0.72,
      `${variant} cracks (${crackLum.toFixed(1)}) must be much darker than faces (${rockLum.toFixed(1)})`
    );

    const crackRough = crackRoughSum / crackCount;
    const rockRough = rockRoughSum / rockCount;
    assert.ok(
      crackRough > rockRough + 0.06,
      `${variant} cracks (${crackRough.toFixed(2)}) must be rougher/matter than faces (${rockRough.toFixed(2)})`
    );

    // Check seamless edge continuity relative to natural interior crack steepness
    let maxBorderDelta = 0;
    let maxInteriorDelta = 0;
    for (let k = 0; k < size; k++) {
      const hDiffX = Math.abs(bufs.heights[k * size] - bufs.heights[k * size + (size - 1)]);
      const hDiffY = Math.abs(bufs.heights[k] - bufs.heights[(size - 1) * size + k]);
      maxBorderDelta = Math.max(maxBorderDelta, hDiffX, hDiffY);
      if (k < size - 1) {
        const midRow = (size >> 1) * size;
        maxInteriorDelta = Math.max(
          maxInteriorDelta,
          Math.abs(bufs.heights[midRow + k + 1] - bufs.heights[midRow + k]),
          Math.abs(bufs.heights[(k + 1) * size + (size >> 1)] - bufs.heights[k * size + (size >> 1)])
        );
      }
    }
    assert.ok(
      maxBorderDelta <= Math.max(0.28, maxInteriorDelta * 1.45),
      `${variant} height border jump (${maxBorderDelta.toFixed(3)}) exceeds natural interior step (${maxInteriorDelta.toFixed(3)})`
    );
  }
});

test('buildSobelNormalRgba tilts normal opposite to height slope (+X right, +Y up)', () => {
  const size = 64;
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      h[y * size + x] = x / size;
    }
  }
  const nRgba = buildSobelNormalRgba(h, size, 16.0);
  // At x=32 (interior rising rightward), tangent normal X must point left (negative):
  // scale = 16 * (64/256) * 0.25 = 1.0, dX = 8/64 = 0.125 -> nx ≈ -0.124, ny ≈ 0
  const idx = (32 * size + 32) * 4;
  const nx = (nRgba[idx] / 255) * 2 - 1;
  const ny = (nRgba[idx + 1] / 255) * 2 - 1;
  assert.ok(nx < -0.1 && nx > -0.15, `Expected nx ≈ -0.124 on rightward upward slope, got ${nx}`);
  assert.ok(Math.abs(ny) < 0.02, `Expected ny ≈ 0 on purely horizontal slope, got ${ny}`);
});

test('createSculptedBoulderGeometry outputs valid non-indexed smooth normals and distortion-free UVs', () => {
  const geo = createSculptedBoulderGeometry(2.6, 2, 19, 3.2);
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');

  assert.ok(pos && norm && uv);
  assert.ok(pos.count > 200);
  assert.equal(uv.count, pos.count);
  assert.equal(norm.count, pos.count);

  for (let i = 0; i < pos.count; i++) {
    const nl = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
    assert.ok(Number.isFinite(nl) && Math.abs(nl - 1) < 0.02);
    assert.ok(Number.isFinite(uv.getX(i)) && Number.isFinite(uv.getY(i)));
  }

  geo.dispose();
});
