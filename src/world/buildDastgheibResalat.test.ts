import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DASTGHEIB_DUAL_PAIRS,
  RESALAT_DUAL_PAIRS,
  closestPointOnPolyline,
  computePairedMedianIslands,
  type CorridorBreakPoint,
} from './buildDastgheibResalat';
import { getUrmiaRoadHalfWidth, type UrmiaCityData, type UrmiaRoad } from './realUrmiaData';

const cityPath = path.resolve(process.cwd(), 'public/data/urmia_city.json');
const cityData = JSON.parse(fs.readFileSync(cityPath, 'utf8')) as UrmiaCityData;
const roadById = new Map<string, UrmiaRoad>();
for (const r of cityData.roads) roadById.set(String(r.id), r);

const MAJOR_BREAKS: CorridorBreakPoint[] = [
  { x: 223.5, z: 305.5, radius: 29.0 }, // Chaharrah Mafi
  { x: 496.0, z: 631.0, radius: 18.0 }, // Modiriat
  { x: 670.4, z: 691.8, radius: 14.5 }, // Piroozi
  { x: 1033.3, z: 918.6, radius: 20.0 }, // Saheli / Defa-ye Moqaddas
  { x: 1058.0, z: 980.0, radius: 18.0 }, // Dastgheib southern U-turn
  { x: -219.4, z: 651.5, radius: 22.0 }, // Rahnamayi Sq
  { x: 489.5, z: 10.0, radius: 16.0 }, // Goldis / Mehrab
  { x: 480.6, z: -473.2, radius: 14.5 }, // Pezeshkian
  { x: 465.5, z: -577.0, radius: 24.0 }, // Defa-ye Moqaddas Sq
];

describe('Dastgheib & Resalat rebuilt boulevard medians (real OSM data)', () => {
  it('contains all paired real OSM carriageways for Dastgheib SE, Resalat SW, and Resalat NE', () => {
    for (const pair of [...DASTGHEIB_DUAL_PAIRS, ...RESALAT_DUAL_PAIRS]) {
      assert.ok(roadById.has(pair.a), `Missing OSM road ${pair.a} (${pair.label})`);
      assert.ok(roadById.has(pair.b), `Missing OSM road ${pair.b} (${pair.label})`);
    }
  });

  it('produces continuous median islands on all dual-carriageway pairs', () => {
    const allPairs = [
      ...DASTGHEIB_DUAL_PAIRS.map((p) => ({ ...p, corridor: 'dastgheib' as const })),
      ...RESALAT_DUAL_PAIRS.map((p) => ({ ...p, corridor: 'resalat' as const })),
    ];
    for (const pair of allPairs) {
      const rA = roadById.get(pair.a)!;
      const rB = roadById.get(pair.b)!;
      const islands = computePairedMedianIslands(
        rA.pts,
        rB.pts,
        getUrmiaRoadHalfWidth(rA),
        getUrmiaRoadHalfWidth(rB),
        MAJOR_BREAKS,
        pair.corridor,
        10
      );
      assert.ok(islands.length >= 2, `Expected continuous median islands for ${pair.label}, got ${islands.length}`);
      const totalLen = islands.reduce((s, m) => s + m.length, 0);
      assert.ok(totalLen >= 100, `Expected substantial median coverage (>=100m) for ${pair.label}, got ${totalLen.toFixed(1)}m`);
    }
  });

  it('keeps every median island edge strictly clear of both carriageways', () => {
    const allPairs = [
      ...DASTGHEIB_DUAL_PAIRS.map((p) => ({ ...p, corridor: 'dastgheib' as const })),
      ...RESALAT_DUAL_PAIRS.map((p) => ({ ...p, corridor: 'resalat' as const })),
    ];
    for (const pair of allPairs) {
      const rA = roadById.get(pair.a)!;
      const rB = roadById.get(pair.b)!;
      const hwA = getUrmiaRoadHalfWidth(rA);
      const hwB = getUrmiaRoadHalfWidth(rB);
      const islands = computePairedMedianIslands(rA.pts, rB.pts, hwA, hwB, MAJOR_BREAKS, pair.corridor, 10);
      for (const m of islands) {
        const mx = (m.ax + m.bx) * 0.5;
        const mz = (m.az + m.bz) * 0.5;
        const dA = closestPointOnPolyline(mx, mz, rA.pts).dist;
        const dB = closestPointOnPolyline(mx, mz, rB.pts).dist;
        const halfM = m.width * 0.5;
        assert.ok(
          dA >= hwA + halfM + 0.15,
          `${pair.label} median center (${mx.toFixed(1)}, ${mz.toFixed(1)}) too close to road A: d=${dA.toFixed(2)}, req=${(hwA + halfM + 0.15).toFixed(2)}`
        );
        assert.ok(
          dB >= hwB + halfM + 0.15,
          `${pair.label} median center (${mx.toFixed(1)}, ${mz.toFixed(1)}) too close to road B: d=${dB.toFixed(2)}, req=${(hwB + halfM + 0.15).toFixed(2)}`
        );
      }
    }
  });

  it('leaves open break gaps at every major cross-street and square', () => {
    const allIslands = [
      ...DASTGHEIB_DUAL_PAIRS.flatMap((p) =>
        computePairedMedianIslands(
          roadById.get(p.a)!.pts,
          roadById.get(p.b)!.pts,
          getUrmiaRoadHalfWidth(roadById.get(p.a)!),
          getUrmiaRoadHalfWidth(roadById.get(p.b)!),
          MAJOR_BREAKS,
          'dastgheib',
          10
        )
      ),
      ...RESALAT_DUAL_PAIRS.flatMap((p) =>
        computePairedMedianIslands(
          roadById.get(p.a)!.pts,
          roadById.get(p.b)!.pts,
          getUrmiaRoadHalfWidth(roadById.get(p.a)!),
          getUrmiaRoadHalfWidth(roadById.get(p.b)!),
          MAJOR_BREAKS,
          'resalat',
          10
        )
      ),
    ];

    for (const bp of MAJOR_BREAKS) {
      for (const m of allIslands) {
        const hit = closestPointOnPolyline(bp.x, bp.z, [
          [m.ax, m.az],
          [m.bx, m.bz],
        ]);
        assert.ok(
          hit.dist >= bp.radius - 4.0,
          `Median segment encroaches inside junction (${bp.x}, ${bp.z}) r=${bp.radius}: dist=${hit.dist.toFixed(2)}`
        );
      }
    }
  });
});
