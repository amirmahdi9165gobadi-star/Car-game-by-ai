import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  getUrmiaRoadElevationOffset,
  getUrmiaRoadHalfWidth,
  type UrmiaCityData,
  type UrmiaRoad,
} from './realUrmiaData';

export interface RoadArm {
  roadId: number | string;
  kind: string;
  /** Unit vector pointing OUTWARD away from the intersection along this arm. */
  dirX: number;
  dirZ: number;
  angle: number;
  halfWidth: number;
  elevation: number;
  oneway: boolean;
  /** True when traffic enters the intersection along this arm (for stop lines / signals). */
  hasInboundLane: boolean;
  isMajor: boolean;
  isCollector: boolean;
}

export interface RoadIntersection {
  id: string;
  x: number;
  z: number;
  /** Approximate throat clearance radius from center to corner curb tangent start. */
  throatRadius: number;
  elevation: number;
  arms: RoadArm[];
  isSignalized: boolean;
  /** True when at least one arm is primary/secondary/trunk/motorway. */
  hasMajorArm: boolean;
}

export interface UnblockedSpan {
  d0: number;
  d1: number;
}

export interface CornerReturnArc {
  /** World-space polyline points tracing the curved curb return between armA and armB. */
  points: Array<[number, number]>;
  /** Corner apex / sidewalk fillet center backing the curb return. */
  filletCenter: [number, number];
  /** Whether this corner warrants Iranian green-and-white painted municipal curbing. */
  striped: boolean;
  elevation: number;
}

export interface RoadSpatialSegment {
  roadId: number | string;
  kind: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  dirX: number;
  dirZ: number;
  segLen: number;
  halfWidth: number;
  elevation: number;
  bridge: boolean;
  roundabout: boolean;
}

function isRoadMajor(kind: string): boolean {
  return (
    kind === 'motorway' ||
    kind === 'trunk' ||
    kind === 'primary' ||
    kind === 'secondary' ||
    kind.endsWith('_link')
  );
}

function isRoadCollector(kind: string): boolean {
  return kind === 'tertiary' || kind === 'unclassified';
}

function isRoadDrivableForCurbs(kind: string): boolean {
  return (
    kind === 'motorway' ||
    kind === 'trunk' ||
    kind === 'primary' ||
    kind === 'secondary' ||
    kind === 'tertiary' ||
    kind === 'unclassified' ||
    kind === 'residential' ||
    kind === 'road' ||
    kind.endsWith('_link')
  );
}

/**
 * Spatial hash grid over all road segments for fast intersection & curb-cut queries.
 */
export class RoadSegmentSpatialIndex {
  private readonly cellSize: number;
  private readonly cells = new Map<string, RoadSpatialSegment[]>();
  public readonly segments: RoadSpatialSegment[] = [];

  constructor(roads: readonly UrmiaRoad[], cellSize = 42) {
    this.cellSize = cellSize;
    for (const r of roads) {
      if (r.bridge || r.pts.length < 2) continue;
      if (!isRoadDrivableForCurbs(r.kind) && !r.roundabout) continue;
      const hw = getUrmiaRoadHalfWidth(r);
      const elev = getUrmiaRoadElevationOffset(r);
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i];
        const [bx, bz] = r.pts[i + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.25) continue;
        const seg: RoadSpatialSegment = {
          roadId: r.id,
          kind: r.kind,
          ax,
          az,
          bx,
          bz,
          dirX: dx / segLen,
          dirZ: dz / segLen,
          segLen,
          halfWidth: hw,
          elevation: elev,
          bridge: Boolean(r.bridge),
          roundabout: Boolean(r.roundabout),
        };
        this.segments.push(seg);
        const pad = hw + 3.0;
        const minCx = Math.floor((Math.min(ax, bx) - pad) / cellSize);
        const maxCx = Math.floor((Math.max(ax, bx) + pad) / cellSize);
        const minCz = Math.floor((Math.min(az, bz) - pad) / cellSize);
        const maxCz = Math.floor((Math.max(az, bz) + pad) / cellSize);
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const key = `${cx},${cz}`;
            let list = this.cells.get(key);
            if (!list) {
              list = [];
              this.cells.set(key, list);
            }
            list.push(seg);
          }
        }
      }
    }
  }

  queryNear(x: number, z: number, radius: number): RoadSpatialSegment[] {
    const out: RoadSpatialSegment[] = [];
    const seen = new Set<RoadSpatialSegment>();
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCz = Math.floor((z - radius) / this.cellSize);
    const maxCz = Math.floor((z + radius) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const list = this.cells.get(`${cx},${cz}`);
        if (!list) continue;
        for (const s of list) {
          if (!seen.has(s)) {
            seen.add(s);
            out.push(s);
          }
        }
      }
    }
    return out;
  }

  /**
   * Computes exact distance from point (px, pz) to segment s and returns unit tangent + dist.
   */
  static distToSegment(px: number, pz: number, s: RoadSpatialSegment): number {
    const tx = px - s.ax;
    const tz = pz - s.az;
    const proj = Math.max(0, Math.min(s.segLen, tx * s.dirX + tz * s.dirZ));
    const cx = s.ax + s.dirX * proj;
    const cz = s.az + s.dirZ * proj;
    return Math.hypot(px - cx, pz - cz);
  }
}

/**
 * Pure helper: computes unblocked lateral curb/sidewalk spans along a road segment side
 * so curbs and sidewalks cleanly terminate at cross-streets, driveways, and intersections
 * instead of slicing through asphalt!
 */
export function computeUnblockedCurbSpans(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfWidth: number,
  side: -1 | 1,
  roadId: number | string,
  index: RoadSegmentSpatialIndex,
  minSpanLen = 1.4,
  clearancePad = 0.85,
  cornerSetback = 0
): UnblockedSpan[] {
  const dx = bx - ax;
  const dz = bz - az;
  const segLen = Math.hypot(dx, dz);
  if (segLen < minSpanLen) return [];
  const dirX = dx / segLen;
  const dirZ = dz / segLen;
  const nx = -dirZ * side;
  const nz = dirX * side;
  const edgeOffset = halfWidth + 0.14;

  const midX = (ax + bx) * 0.5 + nx * edgeOffset;
  const midZ = (az + bz) * 0.5 + nz * edgeOffset;
  const nearby = index.queryNear(midX, midZ, segLen * 0.5 + 16);

  // Sample densely along curb line (~1.25m step) to accurately detect overlapping asphalt / junctions
  const step = Math.min(1.4, Math.max(0.75, segLen / Math.max(2, Math.ceil(segLen / 1.25))));
  const sampleCount = Math.max(2, Math.ceil(segLen / step));
  const blocked = new Uint8Array(sampleCount + 1);

  for (let i = 0; i <= sampleCount; i++) {
    const t = i / sampleCount;
    const d = t * segLen;
    if (d < cornerSetback || d > segLen - cornerSetback) {
      blocked[i] = 1;
      continue;
    }
    const px = ax + dirX * d + nx * edgeOffset;
    const pz = az + dirZ * d + nz * edgeOffset;

    for (const s of nearby) {
      if (s.roadId === roadId) continue;
      // Ignore nearly parallel self-duplicate carriageways unless asphalt actually touches the curb line
      const dist = RoadSegmentSpatialIndex.distToSegment(px, pz, s);
      const dot = Math.abs(dirX * s.dirX + dirZ * s.dirZ);
      const pad = dot > 0.88 ? 0.18 : clearancePad;
      if (dist < s.halfWidth + pad) {
        blocked[i] = 1;
        break;
      }
    }
  }

  const spans: UnblockedSpan[] = [];
  let startIdx = -1;
  for (let i = 0; i <= sampleCount; i++) {
    if (!blocked[i] && startIdx === -1) {
      startIdx = i;
    } else if ((blocked[i] || i === sampleCount) && startIdx !== -1) {
      const endIdx = blocked[i] ? i - 1 : i;
      const d0 = (startIdx / sampleCount) * segLen;
      const d1 = (endIdx / sampleCount) * segLen;
      if (d1 - d0 >= minSpanLen) {
        spans.push({ d0, d1 });
      }
      startIdx = -1;
    }
  }
  return spans;
}

/**
 * Pure helper: computes exact local unit tangent along a road polyline nearest to (px, pz).
 * Fixes slanted zebra crosswalks caused by reading pts[1] - pts[0] on curved avenues!
 */
export function getLocalRoadTangent(
  pts: readonly [number, number][],
  px: number,
  pz: number
): { dirX: number; dirZ: number; yaw: number; snappedX: number; snappedZ: number; dist: number } {
  let bestDist = Infinity;
  let bestDirX = 0;
  let bestDirZ = 1;
  let bestX = px;
  let bestZ = pz;

  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const ux = dx / len;
    const uz = dz / len;
    const proj = Math.max(0, Math.min(len, (px - ax) * ux + (pz - az) * uz));
    const sx = ax + ux * proj;
    const sz = az + uz * proj;
    const dist = Math.hypot(px - sx, pz - sz);
    if (dist < bestDist) {
      bestDist = dist;
      bestDirX = ux;
      bestDirZ = uz;
      bestX = sx;
      bestZ = sz;
    }
  }
  return {
    dirX: bestDirX,
    dirZ: bestDirZ,
    yaw: Math.atan2(bestDirX, bestDirZ),
    snappedX: bestX,
    snappedZ: bestZ,
    dist: bestDist,
  };
}

/**
 * Detects real-world road-graph intersections (4-way, T-junctions, Y-junctions)
 * from OSM polylines & signal locations, clustering dual-carriageway crossings cleanly.
 */
export function detectRoadIntersections(
  data: UrmiaCityData,
  maxRadiusFromCenter?: number,
  centerX = 0,
  centerZ = 0
): RoadIntersection[] {
  const roads = data.roads.filter((r) => !r.bridge && !r.roundabout && r.pts.length >= 2 && isRoadDrivableForCurbs(r.kind));
  const VERT_SNAP = 3.0;
  const buckets = new Map<string, Array<{ x: number; z: number; arms: RoadArm[] }>>();

  const addVertexArm = (x: number, z: number, arm: RoadArm) => {
    if (maxRadiusFromCenter !== undefined && Math.hypot(x - centerX, z - centerZ) > maxRadiusFromCenter) return;
    const cx = Math.floor(x / VERT_SNAP);
    const cz = Math.floor(z / VERT_SNAP);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = buckets.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const node of list) {
          if (Math.hypot(node.x - x, node.z - z) <= VERT_SNAP) {
            node.arms.push(arm);
            return;
          }
        }
      }
    }
    const key = `${cx},${cz}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push({ x, z, arms: [arm] });
  };

  for (const r of roads) {
    const hw = getUrmiaRoadHalfWidth(r);
    const elev = getUrmiaRoadElevationOffset(r);
    const major = isRoadMajor(r.kind);
    const collector = isRoadCollector(r.kind);

    for (let i = 0; i < r.pts.length; i++) {
      const [px, pz] = r.pts[i];
      if (i > 0) {
        const [ax, az] = r.pts[i - 1];
        const dx = ax - px;
        const dz = az - pz;
        const len = Math.hypot(dx, dz);
        if (len >= 2.0) {
          addVertexArm(px, pz, {
            roadId: r.id,
            kind: r.kind,
            dirX: dx / len,
            dirZ: dz / len,
            angle: Math.atan2(dx, dz),
            halfWidth: hw,
            elevation: elev,
            oneway: Boolean(r.oneway),
            // Outward arm from prev->curr means traffic was traveling TOWARD node (inbound)!
            hasInboundLane: true,
            isMajor: major,
            isCollector: collector,
          });
        }
      }
      if (i < r.pts.length - 1) {
        const [bx, bz] = r.pts[i + 1];
        const dx = bx - px;
        const dz = bz - pz;
        const len = Math.hypot(dx, dz);
        if (len >= 2.0) {
          addVertexArm(px, pz, {
            roadId: r.id,
            kind: r.kind,
            dirX: dx / len,
            dirZ: dz / len,
            angle: Math.atan2(dx, dz),
            halfWidth: hw,
            elevation: elev,
            oneway: Boolean(r.oneway),
            hasInboundLane: !r.oneway,
            isMajor: major,
            isCollector: collector,
          });
        }
      }
    }
  }

  // Keep only real junctions (>= 3 distinct angular arms or >= 2 distinct road IDs crossing at >= 32°)
  const rawIntersections: RoadIntersection[] = [];
  const signals = data.signals || [];

  for (const list of buckets.values()) {
    for (const node of list) {
      if (node.arms.length < 3) continue;
      const roadIds = new Set(node.arms.map((a) => String(a.roadId)));
      if (roadIds.size < 2) continue;

      // Deduplicate nearly identical arm angles (keep widest road per direction)
      const sorted = [...node.arms].sort((a, b) => a.angle - b.angle);
      const deduped: RoadArm[] = [];
      for (const arm of sorted) {
        const existing = deduped.find((d) => {
          let diff = Math.abs(d.angle - arm.angle);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          return diff < 0.36; // ~20°
        });
        if (!existing) {
          deduped.push(arm);
        } else if (arm.halfWidth > existing.halfWidth) {
          existing.halfWidth = arm.halfWidth;
          existing.isMajor = existing.isMajor || arm.isMajor;
          existing.isCollector = existing.isCollector || arm.isCollector;
          existing.elevation = Math.max(existing.elevation, arm.elevation);
          existing.hasInboundLane = existing.hasInboundLane || arm.hasInboundLane;
        }
      }
      if (deduped.length < 3) continue;
      deduped.sort((a, b) => a.angle - b.angle);

      const hasMajorArm = deduped.some((a) => a.isMajor);
      const majorOrCollectorCount = deduped.filter((a) => a.isMajor || a.isCollector).length;
      const nearSignal = signals.some(([sx, sz]) => Math.hypot(sx - node.x, sz - node.z) < 22);
      const maxHW = Math.max(...deduped.map((a) => a.halfWidth));
      const maxElev = Math.max(...deduped.map((a) => a.elevation));

      rawIntersections.push({
        id: `j-${Math.round(node.x)}-${Math.round(node.z)}`,
        x: node.x,
        z: node.z,
        throatRadius: Math.max(5.4, maxHW + 3.0),
        elevation: maxElev,
        arms: deduped,
        hasMajorArm,
        isSignalized: nearSignal || (hasMajorArm && majorOrCollectorCount >= 3),
      });
    }
  }

  return rawIntersections;
}

/**
 * Computes smooth rounded corner curb-return arcs between every adjacent pair of arms at an intersection.
 */
export function computeIntersectionCornerReturns(
  ix: RoadIntersection,
  arcSegs = 6
): CornerReturnArc[] {
  const arcs: CornerReturnArc[] = [];
  const n = ix.arms.length;
  if (n < 3) return arcs;

  for (let i = 0; i < n; i++) {
    const a = ix.arms[i];
    const b = ix.arms[(i + 1) % n];

    // Angular sweep CCW from arm a to arm b (using angle = atan2(dx, dz))
    let sweep = b.angle - a.angle;
    if (sweep <= 0) sweep += Math.PI * 2;
    // Skip straight-through or ultra-sharp hairpin wedges
    if (sweep < 0.62 || sweep > 2.65) continue;

    // Right-hand outward normal of arm A (pointing toward arm B) and left-hand normal of arm B (toward arm A)
    // With angle = atan2(dx, dz), increasing angle turns from +Z toward +X (clockwise in top-down XZ).
    const aNormX = a.dirZ;
    const aNormZ = -a.dirX;
    const bNormX = -b.dirZ;
    const bNormZ = b.dirX;

    // Ensure normals actually face INTO the corner wedge
    const midDirX = Math.sin(a.angle + sweep * 0.5);
    const midDirZ = Math.cos(a.angle + sweep * 0.5);
    const signA = aNormX * midDirX + aNormZ * midDirZ >= 0 ? 1 : -1;
    const signB = bNormX * midDirX + bNormZ * midDirZ >= 0 ? 1 : -1;

    const pAx = ix.x + aNormX * signA * a.halfWidth;
    const pAz = ix.z + aNormZ * signA * a.halfWidth;
    const pBx = ix.x + bNormX * signB * b.halfWidth;
    const pBz = ix.z + bNormZ * signB * b.halfWidth;

    // Intersect edge line of arm A with edge line of arm B
    const det = a.dirX * b.dirZ - a.dirZ * b.dirX;
    if (Math.abs(det) < 0.12) continue;
    const rhsX = pBx - pAx;
    const rhsZ = pBz - pAz;
    const tA = (rhsX * b.dirZ - rhsZ * b.dirX) / det;
    const cornerX = pAx + a.dirX * tA;
    const cornerZ = pAz + a.dirZ * tA;

    // Pull back along both arm edges to create a real smooth municipal curb fillet radius!
    const filletDist = a.isMajor || b.isMajor ? 3.4 : a.isCollector || b.isCollector ? 2.6 : 1.9;
    const startX = cornerX + a.dirX * filletDist;
    const startZ = cornerZ + a.dirZ * filletDist;
    const endX = cornerX + b.dirX * filletDist;
    const endZ = cornerZ + b.dirZ * filletDist;

    // Sanity check so degenerate obtuse corners don't shoot far away
    if (Math.hypot(cornerX - ix.x, cornerZ - ix.z) > ix.throatRadius + 10) continue;

    // Quadratic Bezier arc anchored by the tangent corner (smooth, always convex, zero flips!)
    const points: Array<[number, number]> = [];
    for (let s = 0; s <= arcSegs; s++) {
      const t = s / arcSegs;
      const omt = 1 - t;
      const qx = omt * omt * startX + 2 * omt * t * cornerX + t * t * endX;
      const qz = omt * omt * startZ + 2 * omt * t * cornerZ + t * t * endZ;
      points.push([qx, qz]);
    }

    arcs.push({
      points,
      filletCenter: [cornerX, cornerZ],
      striped: a.isMajor || b.isMajor || a.isCollector || b.isCollector,
      elevation: ix.elevation,
    });
  }

  return arcs;
}

/**
 * Builds a true raised 3D beveled curbstone segment between (ax, az) and (bx, bz)
 * with separate UV-mapped vertical faces (for crisp green-white striping!) and matte stone top cap.
 */
export function buildRaisedCurbstoneSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  sideOutX: number,
  sideOutZ: number,
  width: number,
  heightAboveRoad: number,
  roadYAt: (x: number, z: number) => number,
  sunkBelowRoad = 0.08
): { sideGeo: THREE.BufferGeometry; topGeo: THREE.BufferGeometry } | null {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.25) return null;

  const outX = sideOutX * width;
  const outZ = sideOutZ * width;

  // Inner (roadside gutter face) & outer (sidewalk back edge) corners
  const iax = ax, iaz = az;
  const ibx = bx, ibz = bz;
  const oax = ax + outX, oaz = az + outZ;
  const obx = bx + outX, obz = bz + outZ;

  const rya = roadYAt(iax, iaz);
  const ryb = roadYAt(ibx, ibz);
  const yaBot = rya - sunkBelowRoad;
  const ybBot = ryb - sunkBelowRoad;
  const yaTop = rya + heightAboveRoad;
  const ybTop = ryb + heightAboveRoad;
  // Subtle bevel chamfer lip facing traffic (~0.025m lower at inner top edge? Keep clean crisp 0.02m step)
  const bevel = 0.016;

  // World-scaled repeating U along curbstone length (~1.4m per stripe cycle)
  const u1 = len / 2.2;

  // Vertical roadside face (facing traffic) + slight top chamfer face + outer back wall
  const sPos: number[] = [];
  const sNrm: number[] = [];
  const sUv: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    nrm: [number, number, number],
    uvLen: number
  ) => {
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    const flip = cx * nrm[0] + cy * nrm[1] + cz * nrm[2] < 0;
    if (!flip) {
      sPos.push(
        p0[0], p0[1], p0[2],
        p1[0], p1[1], p1[2],
        p2[0], p2[1], p2[2],
        p2[0], p2[1], p2[2],
        p1[0], p1[1], p1[2],
        p3[0], p3[1], p3[2]
      );
      sUv.push(0, 0, uvLen, 0, 0, 1, 0, 1, uvLen, 0, uvLen, 1);
    } else {
      sPos.push(
        p0[0], p0[1], p0[2],
        p2[0], p2[1], p2[2],
        p1[0], p1[1], p1[2],
        p2[0], p2[1], p2[2],
        p3[0], p3[1], p3[2],
        p1[0], p1[1], p1[2]
      );
      sUv.push(0, 0, 0, 1, uvLen, 0, 0, 1, uvLen, 1, uvLen, 0);
    }
    for (let k = 0; k < 6; k++) sNrm.push(nrm[0], nrm[1], nrm[2]);
  };

  // Face facing road (-sideOut)
  pushQuad(
    [iax, yaBot, iaz],
    [ibx, ybBot, ibz],
    [iax + sideOutX * bevel, yaTop, iaz + sideOutZ * bevel],
    [ibx + sideOutX * bevel, ybTop, ibz + sideOutZ * bevel],
    [-sideOutX, 0.14, -sideOutZ],
    u1
  );

  // Back face facing sidewalk (+sideOut)
  pushQuad(
    [obx, ybBot, obz],
    [oax, yaBot, oaz],
    [obx, ybTop, obz],
    [oax, yaTop, oaz],
    [sideOutX, 0.0, sideOutZ],
    u1
  );

  const sideGeo = new THREE.BufferGeometry();
  sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
  sideGeo.setAttribute('normal', new THREE.Float32BufferAttribute(sNrm, 3));
  sideGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));

  // Clean horizontal stone cap on top (prevents stretched stripes on the walking lip!)
  const ti0: [number, number, number] = [iax + sideOutX * bevel, yaTop, iaz + sideOutZ * bevel];
  const ti1: [number, number, number] = [ibx + sideOutX * bevel, ybTop, ibz + sideOutZ * bevel];
  const to0: [number, number, number] = [oax, yaTop, oaz];
  const to1: [number, number, number] = [obx, ybTop, obz];
  // Cross product Y of (ti1 - ti0) x (to0 - ti0) must be >= 0 so normal faces +Y
  const topFlip = (ti1[2] - ti0[2]) * (to0[0] - ti0[0]) - (ti1[0] - ti0[0]) * (to0[2] - ti0[2]) < 0;
  const tPos = !topFlip
    ? [...ti0, ...ti1, ...to0, ...to0, ...ti1, ...to1]
    : [...ti0, ...to0, ...ti1, ...to0, ...to1, ...ti1];
  const tNrm = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const tUv = !topFlip
    ? [0, 0, u1, 0, 0, 1, 0, 1, u1, 0, u1, 1]
    : [0, 0, 0, 1, u1, 0, 0, 1, u1, 1, u1, 0];
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  topGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNrm, 3));
  topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));

  return { sideGeo, topGeo };
}

/**
 * Builds crisp rounded 3D curbstone arc geometry + sidewalk corner fillet apron.
 */
export function buildCornerCurbReturnGeometry(
  arc: CornerReturnArc,
  ixCenterX: number,
  ixCenterZ: number,
  roadYAt: (x: number, z: number) => number,
  curbWidth = 0.28,
  curbHeight = 0.165
): { sideGeo: THREE.BufferGeometry | null; topGeo: THREE.BufferGeometry | null; apronGeo: THREE.BufferGeometry | null } {
  const pts = arc.points;
  if (pts.length < 2) return { sideGeo: null, topGeo: null, apronGeo: null };

  const sideGeos: THREE.BufferGeometry[] = [];
  const topGeos: THREE.BufferGeometry[] = [];
  const apronPos: number[] = [];
  const apronNrm: number[] = [];
  const apronUv: number[] = [];
  const [fx, fz] = arc.filletCenter;
  const fy = roadYAt(fx, fz) + curbHeight - 0.012;

  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.08) continue;
    let outX = -dz / len;
    let outZ = dx / len;
    // Point outward AWAY from intersection center (toward the sidewalk corner fillet)
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    if (outX * (mx - ixCenterX) + outZ * (mz - ixCenterZ) < 0) {
      outX = -outX;
      outZ = -outZ;
    }

    const seg = buildRaisedCurbstoneSegment(ax, az, bx, bz, outX, outZ, curbWidth, curbHeight, roadYAt);
    if (seg) {
      sideGeos.push(seg.sideGeo);
      topGeos.push(seg.topGeo);
    }

    // Flush sidewalk corner fan triangle filling behind the curved curbstone out to the tangent corner apex
    const oax = ax + outX * curbWidth;
    const oaz = az + outZ * curbWidth;
    const obx = bx + outX * curbWidth;
    const obz = bz + outZ * curbWidth;
    const ya = roadYAt(oax, oaz) + curbHeight - 0.012;
    const yb = roadYAt(obx, obz) + curbHeight - 0.012;
    const apronCrossY = (oaz - fz) * (obx - fx) - (oax - fx) * (obz - fz);
    if (apronCrossY >= 0) {
      apronPos.push(fx, fy, fz, oax, ya, oaz, obx, yb, obz);
      apronUv.push(fx * 0.25, fz * 0.25, oax * 0.25, oaz * 0.25, obx * 0.25, obz * 0.25);
    } else {
      apronPos.push(fx, fy, fz, obx, yb, obz, oax, ya, oaz);
      apronUv.push(fx * 0.25, fz * 0.25, obx * 0.25, obz * 0.25, oax * 0.25, oaz * 0.25);
    }
    apronNrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }

  let sideGeo: THREE.BufferGeometry | null = null;
  let topGeo: THREE.BufferGeometry | null = null;
  let apronGeo: THREE.BufferGeometry | null = null;

  if (sideGeos.length > 0) {
    sideGeo = mergeGeometries(sideGeos, false);
    sideGeos.forEach((g) => g.dispose());
  }
  if (topGeos.length > 0) {
    topGeo = mergeGeometries(topGeos, false);
    topGeos.forEach((g) => g.dispose());
  }
  if (apronPos.length > 0) {
    apronGeo = new THREE.BufferGeometry();
    apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(apronPos, 3));
    apronGeo.setAttribute('normal', new THREE.Float32BufferAttribute(apronNrm, 3));
    apronGeo.setAttribute('uv', new THREE.Float32BufferAttribute(apronUv, 2));
  }

  return { sideGeo, topGeo, apronGeo };
}

/**
 * Builds crisp flat intersection zebra crosswalk bars + optional Iranian right-hand stop line.
 */
export function buildIntersectionCrosswalkAndStopLine(
  ix: RoadIntersection,
  arm: RoadArm,
  roadYAt: (x: number, z: number) => number,
  includeStopLine: boolean
): { zebraGeo: THREE.BufferGeometry; stopGeo: THREE.BufferGeometry | null } {
  const dirX = arm.dirX;
  const dirZ = arm.dirZ;
  // Iran right-hand traffic: when approaching intersection (heading -dir), RIGHT is (+dirZ, -dirX)!
  const perpX = dirZ;
  const perpZ = -dirX;
  const roadW = arm.halfWidth * 2;

  const crossDist = Math.max(4.6, ix.throatRadius + 0.6);
  const cx = ix.x + dirX * crossDist;
  const cz = ix.z + dirZ * crossDist;
  const cy = roadYAt(cx, cz) + 0.022;

  const stripeCount = Math.max(4, Math.min(12, Math.floor(roadW / 1.05)));
  const span = Math.max(1.8, roadW - 0.85);
  const step = span / stripeCount;
  const stripeW = step * 0.54;
  const stripeHalfLen = 1.45; // 2.9m long realistic pedestrian crosswalk

  const zPos: number[] = [];
  const zNrm: number[] = [];
  const zUv: number[] = [];
  for (let i = 0; i < stripeCount; i++) {
    const off = -span * 0.5 + (i + 0.5) * step;
    const hw = stripeW * 0.5;
    const p0x = cx + perpX * (off - hw) - dirX * stripeHalfLen;
    const p0z = cz + perpZ * (off - hw) - dirZ * stripeHalfLen;
    const p1x = cx + perpX * (off + hw) - dirX * stripeHalfLen;
    const p1z = cz + perpZ * (off + hw) - dirZ * stripeHalfLen;
    const p2x = cx + perpX * (off - hw) + dirX * stripeHalfLen;
    const p2z = cz + perpZ * (off - hw) + dirZ * stripeHalfLen;
    const p3x = cx + perpX * (off + hw) + dirX * stripeHalfLen;
    const p3z = cz + perpZ * (off + hw) + dirZ * stripeHalfLen;
    const zCrossY = (p2z - p0z) * (p1x - p0x) - (p2x - p0x) * (p1z - p0z);
    if (zCrossY >= 0) {
      zPos.push(
        p0x, cy, p0z, p2x, cy, p2z, p1x, cy, p1z,
        p1x, cy, p1z, p2x, cy, p2z, p3x, cy, p3z
      );
      zUv.push(0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1);
    } else {
      zPos.push(
        p0x, cy, p0z, p1x, cy, p1z, p2x, cy, p2z,
        p1x, cy, p1z, p3x, cy, p3z, p2x, cy, p2z
      );
      zUv.push(0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1);
    }
    for (let k = 0; k < 6; k++) zNrm.push(0, 1, 0);
  }
  const zebraGeo = new THREE.BufferGeometry();
  zebraGeo.setAttribute('position', new THREE.Float32BufferAttribute(zPos, 3));
  zebraGeo.setAttribute('normal', new THREE.Float32BufferAttribute(zNrm, 3));
  zebraGeo.setAttribute('uv', new THREE.Float32BufferAttribute(zUv, 2));

  let stopGeo: THREE.BufferGeometry | null = null;
  if (includeStopLine && arm.hasInboundLane) {
    const stopDist = crossDist + stripeHalfLen + 1.45;
    const sx = ix.x + dirX * stopDist;
    const sz = ix.z + dirZ * stopDist;
    const sy = roadYAt(sx, sz) + 0.023;
    // One-way covers full width; two-way covers approaching right-hand side (Iran RHT: +perp when traveling -dir)
    const latMin = arm.oneway ? -(arm.halfWidth - 0.35) : 0.12;
    const latMax = arm.halfWidth - 0.35;
    const barHalf = 0.24; // Crisp 48cm wide stop bar
    const p0x = sx + perpX * latMin - dirX * barHalf;
    const p0z = sz + perpZ * latMin - dirZ * barHalf;
    const p1x = sx + perpX * latMax - dirX * barHalf;
    const p1z = sz + perpZ * latMax - dirZ * barHalf;
    const p2x = sx + perpX * latMin + dirX * barHalf;
    const p2z = sz + perpZ * latMin + dirZ * barHalf;
    const p3x = sx + perpX * latMax + dirX * barHalf;
    const p3z = sz + perpZ * latMax + dirZ * barHalf;
    stopGeo = new THREE.BufferGeometry();
    const sCrossY = (p2z - p0z) * (p1x - p0x) - (p2x - p0x) * (p1z - p0z);
    stopGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        sCrossY >= 0
          ? [
              p0x, sy, p0z, p2x, sy, p2z, p1x, sy, p1z,
              p1x, sy, p1z, p2x, sy, p2z, p3x, sy, p3z,
            ]
          : [
              p0x, sy, p0z, p1x, sy, p1z, p2x, sy, p2z,
              p1x, sy, p1z, p3x, sy, p3z, p2x, sy, p2z,
            ],
        3
      )
    );
    stopGeo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)
    );
    stopGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1], 2));
  }

  return { zebraGeo, stopGeo };
}

/**
 * Generates a realistic green-and-white Iranian municipal painted curbstone texture
 * with subtle weathered stone grain so painted curbs never look like flat plastic!
 */
export function buildMunicipalCurbTexture(anisotropy = 4): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  // Crisp alternating forest green (#1b6b45) and warm off-white (#ece7dd) municipal bands
  ctx.fillStyle = '#ece7dd';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#1b6b45';
  ctx.fillRect(0, 0, 256, 128);

  // Subtle vertical mortar joint seam at band boundaries
  ctx.fillStyle = 'rgba(20, 22, 24, 0.35)';
  ctx.fillRect(0, 0, 4, 128);
  ctx.fillRect(254, 0, 5, 128);
  ctx.fillRect(508, 0, 4, 128);

  // Road-splash weathering darkening along bottom gutter seam
  const grime = ctx.createLinearGradient(0, 68, 0, 128);
  grime.addColorStop(0, 'rgba(22, 20, 18, 0.0)');
  grime.addColorStop(1, 'rgba(22, 20, 18, 0.42)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 68, 512, 60);

  // Subtle weathered concrete micro-speckle
  for (let i = 0; i < 650; i++) {
    const x = (i * 197) % 512;
    const y = (i * 73) % 128;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}
