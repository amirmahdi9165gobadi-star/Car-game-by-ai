import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { UrmiaCityData } from './realUrmiaData';
import {
  RoadSegmentSpatialIndex,
  buildCornerCurbReturnGeometry,
  buildIntersectionCrosswalkAndStopLine,
  buildRaisedCurbstoneSegment,
  computeIntersectionCornerReturns,
  computeUnblockedCurbSpans,
  detectRoadIntersections,
  getLocalRoadTangent,
} from './roadIntersectionSystem';

const cityPath = path.resolve(process.cwd(), 'public/data/urmia_city.json');
const cityData = JSON.parse(fs.readFileSync(cityPath, 'utf8')) as UrmiaCityData;

test('detectRoadIntersections finds real 4-way and T-junctions across Urmia OSM graph', () => {
  const junctions = detectRoadIntersections(cityData);
  assert.ok(junctions.length >= 40, `Expected >= 40 real road intersections, got ${junctions.length}`);

  const signalized = junctions.filter((j) => j.isSignalized);
  assert.ok(signalized.length >= 10, `Expected >= 10 signalized intersections, got ${signalized.length}`);

  // Chaharrah Mafi area (223.5, 305.5) must contain real detected junction(s)
  const nearMafi = junctions.filter((j) => Math.hypot(j.x - 223.5, j.z - 305.5) < 42);
  assert.ok(nearMafi.length >= 1, 'Expected real detected intersection near Chaharrah Mafi');

  for (const j of junctions) {
    assert.ok(j.arms.length >= 3);
    assert.ok(j.throatRadius >= 5.0);
  }
});

test('computeUnblockedCurbSpans cleanly cuts openings wherever a cross-street intersects', () => {
  const mockRoads = [
    {
      id: 1,
      kind: 'primary' as const,
      name: 'Main',
      width: 10,
      oneway: false,
      bridge: false,
      roundabout: false,
      lanes: 2,
      surface: 'asphalt',
      pts: [[0, 0], [80, 0]] as [number, number][],
    },
    {
      id: 2,
      kind: 'secondary' as const,
      name: 'Cross',
      width: 8,
      oneway: false,
      bridge: false,
      roundabout: false,
      lanes: 2,
      surface: 'asphalt',
      pts: [[40, -30], [40, 30]] as [number, number][],
    },
  ];
  const index = new RoadSegmentSpatialIndex(mockRoads);
  const spans = computeUnblockedCurbSpans(0, 0, 80, 0, 5, 1, 1, index);

  assert.equal(spans.length, 2, `Expected curb split into 2 spans around cross-street, got ${spans.length}`);
  assert.ok(spans[0].d1 < 37, `Left curb should stop before cross-street asphalt (got ${spans[0].d1})`);
  assert.ok(spans[1].d0 > 43, `Right curb should resume after cross-street asphalt (got ${spans[1].d0})`);
});

test('computeIntersectionCornerReturns builds smooth convex corner arcs with 3D curbstone geometry', () => {
  const ix = {
    id: 'test-4way',
    x: 0,
    z: 0,
    throatRadius: 9,
    elevation: 0.11,
    hasMajorArm: true,
    isSignalized: true,
    arms: [
      { roadId: 'a', kind: 'primary', dirX: 0, dirZ: 1, angle: 0, halfWidth: 6, elevation: 0.11, oneway: false, hasInboundLane: true, isMajor: true, isCollector: false },
      { roadId: 'b', kind: 'secondary', dirX: 1, dirZ: 0, angle: Math.PI / 2, halfWidth: 5, elevation: 0.1, oneway: false, hasInboundLane: true, isMajor: true, isCollector: false },
      { roadId: 'a', kind: 'primary', dirX: 0, dirZ: -1, angle: Math.PI, halfWidth: 6, elevation: 0.11, oneway: false, hasInboundLane: true, isMajor: true, isCollector: false },
      { roadId: 'b', kind: 'secondary', dirX: -1, dirZ: 0, angle: Math.PI * 1.5, halfWidth: 5, elevation: 0.1, oneway: false, hasInboundLane: true, isMajor: true, isCollector: false },
    ],
  };

  const arcs = computeIntersectionCornerReturns(ix, 6);
  assert.equal(arcs.length, 4, 'Expected 4 curved corner returns on a 4-way intersection');
  for (const arc of arcs) {
    assert.equal(arc.points.length, 7);
    assert.equal(arc.striped, true);
    const geom = buildCornerCurbReturnGeometry(arc, ix.x, ix.z, () => 0.11);
    assert.ok(geom.sideGeo && geom.topGeo && geom.apronGeo);
    geom.sideGeo!.dispose();
    geom.topGeo!.dispose();
    geom.apronGeo!.dispose();
  }

  const xw = buildIntersectionCrosswalkAndStopLine(ix, ix.arms[0], () => 0.11, true);
  assert.ok(xw.zebraGeo.getAttribute('position').count > 0);
  assert.ok(xw.stopGeo && xw.stopGeo.getAttribute('position').count === 6);
  xw.zebraGeo.dispose();
  xw.stopGeo!.dispose();
});

test('buildRaisedCurbstoneSegment creates true 3D height above asphalt sunk cleanly below grade', () => {
  const seg = buildRaisedCurbstoneSegment(0, 0, 10, 0, 0, 1, 0.28, 0.165, () => 0.11, 0.08);
  assert.ok(seg);
  seg!.sideGeo.computeBoundingBox();
  const bb = seg!.sideGeo.boundingBox!;
  assert.ok(bb.max.y > 0.26, `Expected raised top above road (0.11 + 0.165 = 0.275), got ${bb.max.y}`);
  assert.ok(bb.min.y < 0.05, `Expected bottom sunk below road (0.11 - 0.08 = 0.03), got ${bb.min.y}`);
  seg!.sideGeo.dispose();
  seg!.topGeo.dispose();
});

test('getLocalRoadTangent tracks curved road segments accurately instead of using start segment', () => {
  const curve: [number, number][] = [
    [0, 0],
    [0, 20],
    [20, 20], // 90° turn!
  ];
  const nearEnd = getLocalRoadTangent(curve, 12, 20.5);
  assert.ok(Math.abs(nearEnd.dirX - 1) < 0.01, `Expected dirX ~ 1 on second segment, got ${nearEnd.dirX}`);
  assert.ok(Math.abs(nearEnd.dirZ) < 0.01, `Expected dirZ ~ 0 on second segment, got ${nearEnd.dirZ}`);
});
