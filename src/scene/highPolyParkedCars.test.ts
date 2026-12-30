import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildHighPolyParkedCarMesh,
  PARKED_CAR_COLOR_HEXES,
  selectParkedCarModel,
} from './highPolyParkedCars';

function assertFiniteBuffer(arr: ArrayLike<number>, label: string): void {
  for (let i = 0; i < arr.length; i++) {
    assert.ok(Number.isFinite(arr[i]), `Non-finite value in ${label} at index ${i}`);
  }
}

test('high-poly Peugeot 405 GLX parked car has dense smooth curved geometry and real sedan proportions', () => {
  const bundle = buildHighPolyParkedCarMesh('peugeot_405');
  try {
    assert.ok(
      bundle.meta.triangleCount >= 4500,
      `Expected high-poly triangle count >= 4500, got ${bundle.meta.triangleCount}`
    );
    assert.ok(bundle.meta.width >= 1.65 && bundle.meta.width <= 2.02, `Unexpected width ${bundle.meta.width}`);
    assert.ok(bundle.meta.length >= 4.25 && bundle.meta.length <= 4.72, `Unexpected length ${bundle.meta.length}`);
    assert.ok(bundle.meta.height >= 1.32 && bundle.meta.height <= 1.52, `Unexpected height ${bundle.meta.height}`);
    assert.ok(
      Math.abs(bundle.meta.minY) <= 0.025,
      `Expected tires grounded near y=0, got minY=${bundle.meta.minY}`
    );

    for (const g of bundle.allGeos) {
      const pos = g.getAttribute('position');
      const nrm = g.getAttribute('normal');
      assert.ok(pos && pos.count > 0, 'Empty geometry buffer');
      assert.ok(nrm && nrm.count === pos.count, 'Missing or mismatched vertex normals');
      assertFiniteBuffer(pos.array as Float32Array, 'position');
      assertFiniteBuffer(nrm.array as Float32Array, 'normal');
    }
  } finally {
    bundle.allGeos.forEach((g) => g.dispose());
  }
});

test('high-poly Paykan 1600 parked car is distinct, chrome-trimmed, grounded, and high-poly', () => {
  const paykan = buildHighPolyParkedCarMesh('paykan');
  const peugeot = buildHighPolyParkedCarMesh('peugeot_405');
  try {
    assert.ok(
      paykan.meta.triangleCount >= 4500,
      `Expected Paykan high-poly triangle count >= 4500, got ${paykan.meta.triangleCount}`
    );
    assert.ok(paykan.meta.width >= 1.55 && paykan.meta.width <= 1.92, `Unexpected width ${paykan.meta.width}`);
    assert.ok(paykan.meta.length >= 4.10 && paykan.meta.length <= 4.60, `Unexpected length ${paykan.meta.length}`);
    assert.ok(paykan.meta.height >= 1.36 && paykan.meta.height <= 1.56, `Unexpected height ${paykan.meta.height}`);
    assert.ok(
      Math.abs(paykan.meta.minY) <= 0.025,
      `Expected Paykan tires grounded near y=0, got minY=${paykan.meta.minY}`
    );

    // Classic Paykan carries substantially more chrome trim geometry (bumpers, grille bezel, spears)
    const paykanChromeVerts = paykan.chromeGeo.getAttribute('position').count;
    const peugeotChromeVerts = peugeot.chromeGeo.getAttribute('position').count;
    assert.ok(
      paykanChromeVerts > peugeotChromeVerts,
      `Expected Paykan chrome verts (${paykanChromeVerts}) > Peugeot 405 (${peugeotChromeVerts})`
    );
    assert.ok(paykan.meta.wheelbase < peugeot.meta.wheelbase, 'Paykan wheelbase should be shorter than 405');
  } finally {
    paykan.allGeos.forEach((g) => g.dispose());
    peugeot.allGeos.forEach((g) => g.dispose());
  }
});

test('selectParkedCarModel deterministically mixes Peugeot 405 and Paykan sedans', () => {
  let count405 = 0;
  let countPaykan = 0;
  for (let i = 0; i < 100; i++) {
    const m = selectParkedCarModel((i + 0.5) / 100);
    if (m === 'peugeot_405') count405++;
    else countPaykan++;
  }
  assert.ok(count405 >= 45 && count405 <= 65, `Expected balanced 405 mix, got ${count405}`);
  assert.ok(countPaykan >= 35 && countPaykan <= 55, `Expected balanced Paykan mix, got ${countPaykan}`);
  assert.ok(PARKED_CAR_COLOR_HEXES.length >= 5);
});
