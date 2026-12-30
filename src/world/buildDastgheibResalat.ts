import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SpatialAABB } from '../engine/spatialGrid';
import {
  findNearestUrmiaRoad,
  getUrmiaRoadHalfWidth,
  type UrmiaCityData,
  type UrmiaRoad,
} from './realUrmiaData';

export interface CorridorMedianIsland {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  width: number;
  length: number;
  yaw: number;
  corridor: 'dastgheib' | 'resalat';
  hasStartNose: boolean;
  hasEndNose: boolean;
}

export interface CorridorBreakPoint {
  x: number;
  z: number;
  radius: number;
}

export interface DastgheibResalatOptions {
  data: UrmiaCityData;
  demY: (x: number, z: number) => number;
  anisotropy: number;
  registerTex: (t: THREE.Texture) => THREE.Texture;
  registerMat: <T extends THREE.Material>(m: T) => T;
  addGeo: (g: THREE.BufferGeometry) => THREE.BufferGeometry;
  addCollider: (aabb: SpatialAABB) => void;
  isExcluded: (x: number, z: number) => boolean;
  hasRealBuildingNear: (x: number, z: number, r: number) => boolean;
  sharedMats: {
    brickWarm: THREE.Material;
    brickOchre: THREE.Material;
    travertine: THREE.Material;
    stuccoBeige: THREE.Material;
    commercialGlass: THREE.Material;
    civic: THREE.Material;
    groundShop: THREE.Material;
    plinthStone: THREE.Material;
    roofBitumen: THREE.Material;
    trunk: THREE.Material;
    leafBroad: THREE.Material;
    leafPine: THREE.Material;
  };
  trunkGeo: THREE.BufferGeometry;
  broadGeo: THREE.BufferGeometry;
  pineGeo: THREE.BufferGeometry;
}

/** Exact real OSM way IDs for Shahid Dastgheib Blvd & Resalat Blvd in Urmia. */
export const DASTGHEIB_DUAL_PAIRS: ReadonlyArray<{ a: string; b: string; label: string }> = [
  { a: '195984385', b: '195984386', label: 'dastgheib_se_inner' },
  { a: '195984381', b: '195986895', label: 'dastgheib_se_outer' },
];
export const DASTGHEIB_TWO_WAY_IDS: ReadonlyArray<string> = ['273451129'];

export const RESALAT_DUAL_PAIRS: ReadonlyArray<{ a: string; b: string; label: string }> = [
  { a: '273734429', b: '273734438', label: 'resalat_sw' },
  { a: '33840379', b: '269534379', label: 'resalat_ne' },
];

export const COURTHOUSE_POS = { x: 724.8, z: 676.1, radius: 22 };
export const GOLDIS_JUNCTION_POS = { x: 485.0, z: 2.5 };

/** Pure helper: closest point and distance from (px, pz) onto polyline pts. */
export function closestPointOnPolyline(
  px: number,
  pz: number,
  pts: ReadonlyArray<[number, number]>
): { x: number; z: number; dist: number } {
  let bestDist = Infinity;
  let bestX = px;
  let bestZ = pz;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
    const cx = ax + dx * t;
    const cz = az + dz * t;
    const d = Math.hypot(px - cx, pz - cz);
    if (d < bestDist) {
      bestDist = d;
      bestX = cx;
      bestZ = cz;
    }
  }
  return { x: bestX, z: bestZ, dist: bestDist };
}

/**
 * Pure helper: computes continuous real-world boulevard median islands centered
 * accurately between paired one-way OSM carriageways, clamped clear of asphalt
 * and automatically broken open at cross-streets and U-turns.
 */
export function computePairedMedianIslands(
  ptsA: ReadonlyArray<[number, number]>,
  ptsB: ReadonlyArray<[number, number]>,
  halfWidthA: number,
  halfWidthB: number,
  breakPoints: ReadonlyArray<CorridorBreakPoint>,
  corridor: 'dastgheib' | 'resalat',
  stepMeters = 10
): CorridorMedianIsland[] {
  // Resample polyline A at uniform arc-length steps
  const samples: Array<{ mx: number; mz: number; width: number; blocked: boolean }> = [];
  let accum = 0;
  for (let i = 0; i < ptsA.length - 1; i++) {
    const [ax, az] = ptsA[i];
    const [bx, bz] = ptsA[i + 1];
    const segLen = Math.hypot(bx - ax, bz - az);
    if (segLen < 0.5) continue;
    const count = Math.max(1, Math.ceil(segLen / stepMeters));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      const sx = ax + (bx - ax) * t;
      const sz = az + (bz - az) * t;
      const proj = closestPointOnPolyline(sx, sz, ptsB);
      const clearGap = proj.dist - halfWidthA - halfWidthB;
      const mx = (sx + proj.x) * 0.5;
      const mz = (sz + proj.z) * 0.5;

      // Require clear breathing space on BOTH sides so median never touches asphalt!
      const blockedByGap = clearGap < 2.2 || proj.dist > 28;
      const blockedByCross = breakPoints.some(
        (bp) => Math.hypot(mx - bp.x, mz - bp.z) < bp.radius
      );
      samples.push({
        mx,
        mz,
        width: Math.max(1.25, Math.min(3.4, clearGap - 1.1)),
        blocked: blockedByGap || blockedByCross,
      });
      accum += segLen / count;
    }
  }
  void accum;

  // Group contiguous unblocked runs into smooth median island sub-segments
  const islands: CorridorMedianIsland[] = [];
  let runStart = -1;
  const flushRun = (startIdx: number, endIdx: number) => {
    const count = endIdx - startIdx + 1;
    if (count < 2) return;
    // Split gently around bends so median tracks curved OSM carriageways cleanly
    let segStart = startIdx;
    for (let idx = startIdx + 1; idx <= endIdx; idx++) {
      const segDx = samples[idx].mx - samples[segStart].mx;
      const segDz = samples[idx].mz - samples[segStart].mz;
      const segLen = Math.hypot(segDx, segDz);
      let bend = false;
      if (idx < endIdx && segLen >= 10) {
        const vx1 = samples[idx].mx - samples[idx - 1].mx;
        const vz1 = samples[idx].mz - samples[idx - 1].mz;
        const vx2 = samples[idx + 1].mx - samples[idx].mx;
        const vz2 = samples[idx + 1].mz - samples[idx].mz;
        const l1 = Math.hypot(vx1, vz1) || 1;
        const l2 = Math.hypot(vx2, vz2) || 1;
        const dot = (vx1 * vx2 + vz1 * vz2) / (l1 * l2);
        if (dot < 0.9985) bend = true;
      }
      if (idx === endIdx || bend || segLen >= 22) {
        const a = samples[segStart];
        const b = samples[idx];
        const dx = b.mx - a.mx;
        const dz = b.mz - a.mz;
        const len = Math.hypot(dx, dz);
        if (len >= 6.5) {
          let wSum = 0;
          for (let j = segStart; j <= idx; j++) wSum += samples[j].width;
          const midX = (a.mx + b.mx) * 0.5;
          const midZ = (a.mz + b.mz) * 0.5;
          const dA = closestPointOnPolyline(midX, midZ, ptsA).dist;
          const dB = closestPointOnPolyline(midX, midZ, ptsB).dist;
          const maxSafeHalf = Math.min(dA - halfWidthA - 0.35, dB - halfWidthB - 0.35);
          if (maxSafeHalf >= 0.55) {
            const safeWidth = Math.max(1.1, Math.min(wSum / (idx - segStart + 1), maxSafeHalf * 2));
            islands.push({
              ax: a.mx,
              az: a.mz,
              bx: b.mx,
              bz: b.mz,
              width: safeWidth,
              length: len,
              yaw: Math.atan2(dx, dz),
              corridor,
              hasStartNose: segStart === startIdx,
              hasEndNose: idx === endIdx,
            });
          }
        }
        segStart = idx;
      }
    }
  };

  for (let i = 0; i < samples.length; i++) {
    if (!samples[i].blocked && runStart < 0) {
      runStart = i;
    } else if (samples[i].blocked && runStart >= 0) {
      flushRun(runStart, i - 1);
      runStart = -1;
    }
  }
  if (runStart >= 0) flushRun(runStart, samples.length - 1);

  return islands;
}

/** Deterministic pseudo-random helper for consistent corridor architecture. */
function hash2(x: number, z: number, seed: number): number {
  let h =
    Math.imul(Math.floor(x * 3.17), 374761393) ^
    Math.imul(Math.floor(z * 5.23), 668265263) ^
    Math.imul(seed + 19, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

function makeCanvasTex(
  w: number,
  h: number,
  anisotropy: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

function prepGeo(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const cnt = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
  }
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }
  raw.dispose();
  return g;
}

function addMergedBucket(
  buckets: Map<THREE.Material, THREE.BufferGeometry[]>,
  mat: THREE.Material,
  geo: THREE.BufferGeometry
) {
  let list = buckets.get(mat);
  if (!list) {
    list = [];
    buckets.set(mat, list);
  }
  list.push(prepGeo(geo));
}

function buildCurbStripeTexture(anisotropy: number): THREE.CanvasTexture {
  const t = makeCanvasTex(256, 32, anisotropy, (ctx, w, h) => {
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = (x / 64) % 2 === 0 ? '#1e6b3f' : '#ebe9e1';
      ctx.fillRect(x, 0, 64, h);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, h - 6, w, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, 0, w, 3);
  });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function buildVerticalBannerTex(
  anisotropy: number,
  topCol: string,
  botCol: string,
  title: string,
  sub: string,
  textCol: string
): THREE.CanvasTexture {
  return makeCanvasTex(128, 384, anisotropy, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, topCol);
    g.addColorStop(1, botCol);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(8, 12, w - 16, 6);
    ctx.fillRect(8, h - 18, w - 16, 6);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 22, w - 16, h - 44);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textCol;
    ctx.font = 'bold 32px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText(title, 0, -16);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText(sub, 0, 22);
    ctx.restore();
  });
}

function buildDirectionalPlaqueTex(
  anisotropy: number,
  bgHex: string,
  title: string,
  subtitle: string
): THREE.CanvasTexture {
  return makeCanvasTex(512, 160, anisotropy, (ctx, w, h) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText(title, w * 0.5, 62);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 24px Tahoma, "Vazirmatn", sans-serif';
    ctx.fillText(subtitle, w * 0.5, 114);
  });
}

/**
 * Rebuilds the entire real-world Shahid Dastgheib Blvd (بلوار شهید دستغیب)
 * and Resalat Blvd (بلوار رسالت) corridors from real OSM coordinates:
 * - Continuous green-and-white striped boulevard medians centered between paired carriageways
 * - Automatic openings at every real cross-street & U-turn
 * - Twin-arm boulevard streetlights, shrub planters, flowers & municipal banners along medians
 * - Green-and-white painted outer curb edges unifying both boulevards
 * - Dense sidewalk-aligned authentic Iranian brick/travertine/stucco shop-over-apartment strips
 * - Colored ground-floor fabric awnings, mature plane trees (چنار), and utility poles
 * - Real landmarks: دادگاه حقوقی ارومیه, شعبه بانک ملی بلوار دستغیب, جایگاه سوخت گلدیس,
 *   and authentic directional signs toward ساحلی, مدیریت, پیروزی, میدان راهنمایی & میدان دفاع مقدس.
 */
export function buildDastgheibAndResalatCorridors(opts: DastgheibResalatOptions): THREE.Group {
  const {
    data,
    demY,
    anisotropy,
    registerTex,
    registerMat,
    addGeo,
    addCollider,
    isExcluded,
    hasRealBuildingNear,
    sharedMats,
    trunkGeo,
    broadGeo,
    pineGeo,
  } = opts;

  const root = new THREE.Group();
  root.name = 'dastgheib_resalat_corridors_real';

  const roadById = new Map<string, UrmiaRoad>();
  for (const r of data.roads) roadById.set(String(r.id), r);

  // Collect all break points (Chaharrah Mafi, named cross-streets, U-turn intersections)
  const breakPoints: CorridorBreakPoint[] = [
    // Major junctions
    { x: 223.5, z: 305.5, radius: 29.0 }, // چهارراه مافی (Chaharrah Mafi open box)
    { x: 496.0, z: 631.0, radius: 18.0 }, // تقاطع مدیریت / تغییر زاویه بلوار دستغیب
    { x: 670.4, z: 691.8, radius: 14.5 }, // تقاطع پیروزی
    { x: 1033.3, z: 918.6, radius: 20.0 }, // تقاطع دفاع مقدس / خیابان ساحلی
    { x: 1058.0, z: 980.0, radius: 18.0 }, // دوربرگردان جنوبی بلوار دستغیب
    { x: -219.4, z: 651.5, radius: 22.0 }, // میدان راهنمایی
    { x: 489.5, z: 10.0, radius: 16.0 }, // تقاطع گلدیس / محراب
    { x: 480.6, z: -473.2, radius: 14.5 }, // تقاطع پزشکیان
    { x: 465.5, z: -577.0, radius: 24.0 }, // میدان دفاع مقدس
  ];

  const corridorIdSet = new Set<string>([
    ...DASTGHEIB_DUAL_PAIRS.flatMap((p) => [p.a, p.b]),
    ...DASTGHEIB_TWO_WAY_IDS,
    ...RESALAT_DUAL_PAIRS.flatMap((p) => [p.a, p.b]),
    '195986896',
    '195986897',
    '195986898',
    '195983023',
  ]);

  const corridorRoads = [...corridorIdSet]
    .map((id) => roadById.get(id))
    .filter((r): r is UrmiaRoad => Boolean(r));

  // Automatically detect smaller real OSM cross-street junctions inside the divided corridors
  for (const r of data.roads) {
    if (corridorIdSet.has(String(r.id))) continue;
    if (r.kind === 'pedestrian' || r.kind === 'service' || r.kind === 'track') continue;
    if (r.pts.length < 2) continue;
    for (const [px, pz] of [r.pts[0], r.pts[r.pts.length - 1]]) {
      for (const cor of corridorRoads) {
        const hit = closestPointOnPolyline(px, pz, cor.pts);
        if (hit.dist < 4.5) {
          // Only open median breaks for real streets (tertiary/secondary/primary or longer residential)
          const rLen = r.pts.reduce((s, p, idx) => {
            if (idx === 0) return 0;
            return s + Math.hypot(p[0] - r.pts[idx - 1][0], p[1] - r.pts[idx - 1][1]);
          }, 0);
          if (
            r.kind === 'primary' ||
            r.kind === 'secondary' ||
            r.kind === 'tertiary' ||
            (r.kind === 'residential' && rLen >= 70)
          ) {
            breakPoints.push({
              x: px,
              z: pz,
              radius: r.kind === 'residential' ? 8.5 : 13.5,
            });
          }
          break;
        }
      }
    }
  }

  // Materials (shared across merged corridor geometry — minimal draw calls!)
  const curbStripeTex = registerTex(buildCurbStripeTexture(anisotropy));
  curbStripeTex.repeat.set(6, 1);
  const curbStripeMat = registerMat(
    new THREE.MeshStandardMaterial({ map: curbStripeTex, roughness: 0.86, metalness: 0.0 })
  );
  const curbSideMat = registerMat(
    new THREE.MeshStandardMaterial({
      map: curbStripeTex,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  const medianTopMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x6b6a5e, roughness: 0.94, metalness: 0.0 })
  );
  const shrubMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x456b32, roughness: 0.92 })
  );
  const flowerMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xd17e2a, roughness: 0.9 })
  );
  const poleWhiteMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xd8dbe0, roughness: 0.44, metalness: 0.52 })
  );
  const lampHeadMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff7dc,
      emissive: 0xffe4a0,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    })
  );
  const steelMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x5f6670, roughness: 0.48, metalness: 0.65 })
  );
  const concreteTrimMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.8 })
  );
  const awningRedMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.86 })
  );
  const awningGreenMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.86 })
  );
  const awningNavyMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.86 })
  );
  const awningOchreMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.86 })
  );
  const awningMats = [awningRedMat, awningGreenMat, awningNavyMat, awningOchreMat];

  const bannerTexA = registerTex(
    buildVerticalBannerTex(anisotropy, '#fde047', '#dc2626', 'بلوار دستغیب', 'چهارراه مافی · ارومیه', '#450a0a')
  );
  const bannerTexB = registerTex(
    buildVerticalBannerTex(anisotropy, '#0f766e', '#2563eb', 'بلوار رسالت', 'ارومیه · شهر فرهنگ', '#fef08a')
  );
  const bannerMatA = registerMat(
    new THREE.MeshStandardMaterial({ map: bannerTexA, roughness: 0.7 })
  );
  const bannerMatB = registerMat(
    new THREE.MeshStandardMaterial({ map: bannerTexB, roughness: 0.7 })
  );

  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const push = (mat: THREE.Material, geo: THREE.BufferGeometry) => addMergedBucket(buckets, mat, geo);

  // =========================================================================
  // 1. CONTINUOUS GREEN-AND-WHITE BOULEVARD MEDIANS (Dastgheib SE, Resalat SW, Resalat NE)
  // =========================================================================
  const allIslands: CorridorMedianIsland[] = [];
  for (const pair of DASTGHEIB_DUAL_PAIRS) {
    const rA = roadById.get(pair.a);
    const rB = roadById.get(pair.b);
    if (!rA || !rB) continue;
    allIslands.push(
      ...computePairedMedianIslands(
        rA.pts,
        rB.pts,
        getUrmiaRoadHalfWidth(rA),
        getUrmiaRoadHalfWidth(rB),
        breakPoints,
        'dastgheib',
        10
      )
    );
  }
  for (const pair of RESALAT_DUAL_PAIRS) {
    const rA = roadById.get(pair.a);
    const rB = roadById.get(pair.b);
    if (!rA || !rB) continue;
    allIslands.push(
      ...computePairedMedianIslands(
        rA.pts,
        rB.pts,
        getUrmiaRoadHalfWidth(rA),
        getUrmiaRoadHalfWidth(rB),
        breakPoints,
        'resalat',
        10
      )
    );
  }

  let bannerCounter = 0;
  let lampCounter = 0;
  const medianTreeSpots: Array<{ x: number; z: number; scale: number; rot: number; pine: boolean }> = [];

  for (const m of allIslands) {
    const mx = (m.ax + m.bx) * 0.5;
    const mz = (m.az + m.bz) * 0.5;
    const ya = demY(m.ax, m.az);
    const yb = demY(m.bx, m.bz);
    const my = (ya + yb) * 0.5;
    const dx = m.bx - m.ax;
    const dz = m.bz - m.az;
    const slopePitch = -Math.atan2(yb - ya, m.length);

    // Build vertical striped curb walls + matte top deck separately so stripes NEVER appear on top!
    const sideHeight = 0.34;
    const halfW = m.width * 0.5;
    const topGeo = new THREE.BoxGeometry(m.width - 0.04, 0.06, m.length);
    topGeo.rotateX(slopePitch);
    topGeo.rotateY(m.yaw);
    topGeo.translate(mx, my + sideHeight + 0.03, mz);
    push(medianTopMat, topGeo);

    for (const side of [-1, 1]) {
      const sideGeo = new THREE.PlaneGeometry(m.length, sideHeight);
      const uv = sideGeo.getAttribute('uv');
      const rep = Math.max(1, Math.round(m.length / 4.2));
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * rep);
      uv.needsUpdate = true;
      sideGeo.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
      sideGeo.translate(side * halfW, sideHeight * 0.5, 0);
      sideGeo.rotateX(slopePitch);
      sideGeo.rotateY(m.yaw);
      sideGeo.translate(mx, my + 0.04, mz);
      push(curbSideMat, sideGeo);
    }

    // Rounded green-white curb planter noses at break openings
    const addNose = (nx: number, nz: number, ny: number, alongSign: number) => {
      const cylSide = new THREE.CylinderGeometry(halfW, halfW + 0.03, sideHeight, 10, 1, true);
      cylSide.translate(nx, ny + sideHeight * 0.5 + 0.04, nz);
      push(curbStripeMat, cylSide);
      const cylCap = new THREE.CylinderGeometry(halfW - 0.02, halfW - 0.02, 0.06, 10);
      cylCap.translate(nx, ny + sideHeight + 0.04, nz);
      push(medianTopMat, cylCap);

      const shrub = new THREE.DodecahedronGeometry(Math.min(1.05, halfW * 0.62), 0);
      shrub.scale(1.0, 0.55, 1.3);
      const sx = nx + (dx / m.length) * alongSign * 1.1;
      const sz = nz + (dz / m.length) * alongSign * 1.1;
      shrub.translate(sx, ny + 0.52, sz);
      push(shrubMat, shrub);

      const fl = new THREE.SphereGeometry(0.24, 6, 5);
      fl.translate(nx, ny + 0.5, nz);
      push(flowerMat, fl);
    };
    if (m.hasStartNose) addNose(m.ax, m.az, ya, 1);
    if (m.hasEndNose) addNose(m.bx, m.bz, yb, -1);

    // Repeating rhythmic shrub beds along wider medians
    const shrubStep = 14;
    const shrubCount = Math.floor(m.length / shrubStep);
    for (let s = 1; s < shrubCount; s++) {
      const t = s / shrubCount;
      const px = m.ax + dx * t;
      const pz = m.az + dz * t;
      const py = demY(px, pz);
      const sh = new THREE.DodecahedronGeometry(Math.min(0.85, halfW * 0.5), 0);
      sh.scale(1.0, 0.48, 1.45);
      sh.translate(px, py + 0.49, pz);
      push(shrubMat, sh);
    }

    // Tall central twin-arm boulevard streetlamp every ~2nd median sub-segment
    if (m.length >= 16 && lampCounter % 2 === 0) {
      const lx = mx;
      const lz = mz;
      const ly = demY(lx, lz) + sideHeight;
      const pole = new THREE.CylinderGeometry(0.085, 0.14, 8.6, 6);
      pole.translate(lx, ly + 4.3, lz);
      push(poleWhiteMat, pole);

      const arm = new THREE.BoxGeometry(3.4, 0.14, 0.14);
      arm.rotateY(m.yaw);
      arm.translate(lx, ly + 8.5, lz);
      push(poleWhiteMat, arm);

      for (const side of [-1, 1]) {
        const axP = Math.cos(m.yaw) * side * 1.55;
        const azP = -Math.sin(m.yaw) * side * 1.55;
        const head = new THREE.BoxGeometry(0.42, 0.1, 0.24);
        head.rotateY(m.yaw);
        head.translate(lx + axP, ly + 8.42, lz + azP);
        push(lampHeadMat, head);
      }
    }
    lampCounter++;

    // Signature twin vertical advertising banner poles matching real Neshan views
    // (back-to-back non-mirrored planes at graceful 7.2m height)
    if (m.length >= 22 && bannerCounter % 3 === 1 && Math.hypot(mx - 223.5, mz - 305.5) > 55) {
      const px = m.ax + dx * 0.32;
      const pz = m.az + dz * 0.32;
      const py = demY(px, pz) + sideHeight;
      const bPole = new THREE.CylinderGeometry(0.09, 0.12, 7.2, 6);
      bPole.translate(px, py + 3.6, pz);
      push(poleWhiteMat, bPole);
      for (const hBar of [3.1, 6.85]) {
        const bar = new THREE.BoxGeometry(2.3, 0.08, 0.08);
        bar.rotateY(m.yaw);
        bar.translate(px, py + hBar, pz);
        push(steelMat, bar);
      }
      for (const side of [-1, 1]) {
        const ox = Math.cos(m.yaw) * side * 0.6;
        const oz = -Math.sin(m.yaw) * side * 0.6;
        const mat =
          m.corridor === 'dastgheib'
            ? side < 0 ? bannerMatA : bannerMatB
            : side < 0 ? bannerMatB : bannerMatA;
        const front = new THREE.PlaneGeometry(0.98, 3.5);
        front.rotateY(m.yaw);
        front.translate(px + ox + Math.sin(m.yaw) * 0.025, py + 4.98, pz + oz + Math.cos(m.yaw) * 0.025);
        push(mat, front);
        const back = new THREE.PlaneGeometry(0.98, 3.5);
        back.rotateY(m.yaw + Math.PI);
        back.translate(px + ox - Math.sin(m.yaw) * 0.025, py + 4.98, pz + oz - Math.cos(m.yaw) * 0.025);
        push(mat, back);
      }
    }
    bannerCounter++;

    // Occasional mature plane tree in wider boulevard median pockets (clear of Chaharrah Mafi)
    if (m.width >= 2.75 && m.length >= 26 && Math.hypot(mx - 223.5, mz - 305.5) > 78) {
      medianTreeSpots.push({
        x: m.ax + dx * 0.68,
        z: m.az + dz * 0.68,
        scale: 0.95 + hash2(mx, mz, 3) * 0.25,
        rot: hash2(mx, mz, 8) * Math.PI * 2,
        pine: hash2(mx, mz, 14) > 0.72,
      });
    }
  }

  // =========================================================================
  // 2. OUTER GREEN-AND-WHITE CURBS + SIDEWALK-ALIGNED REALISTIC SHOP-OVER-APARTMENT STRIPS
  //    + MATURE ORIENTAL PLANE TREES (چنار) ALONG BOTH CORRIDORS
  // =========================================================================
  const placedBuildings: Array<{ x: number; z: number; r: number }> = [];
  const treeSpots: Array<{ x: number; z: number; scale: number; rot: number; pine: boolean }> = [
    ...medianTreeSpots,
  ];
  const facadeMats = [
    sharedMats.brickWarm,
    sharedMats.brickOchre,
    sharedMats.travertine,
    sharedMats.stuccoBeige,
  ];

  // Clear zone for hero buildings so generic corridor strip never collides with them
  const isHeroBlocked = (x: number, z: number, pad = 0): boolean => {
    if (Math.hypot(x - 223.5, z - 305.5) < 58 + pad) return true; // Mafi hero 4 corners
    if (Math.hypot(x - COURTHOUSE_POS.x, z - COURTHOUSE_POS.z) < COURTHOUSE_POS.radius + pad) return true;
    return false;
  };

  for (const r of corridorRoads) {
    const hw = getUrmiaRoadHalfWidth(r);
    const isTwoWay = !r.oneway;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i];
      const [bx, bz] = r.pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 6) continue;
      const dirX = dx / segLen;
      const dirZ = dz / segLen;
      const nx = -dirZ;
      const nz = dirX;
      const yaw = Math.atan2(dirX, dirZ);

      // Green-and-white outer curb borders on sidewalk edge (skip median side on one-way pairs!)
      for (const side of [-1, 1]) {
        const curbOut = hw + 0.12;
        const midTestX = (ax + bx) * 0.5 + nx * side * (hw + 2.2);
        const midTestZ = (az + bz) * 0.5 + nz * side * (hw + 2.2);
        const nearCheck = findNearestUrmiaRoad(data, midTestX, midTestZ, 28);
        // Only paint outer curb on the true sidewalk edge (not facing opposite carriageway!)
        if (nearCheck && nearCheck.road.id !== r.id && nearCheck.distance < getUrmiaRoadHalfWidth(nearCheck.road) + 2.5) {
          continue;
        }
        const curbStrip = new THREE.BoxGeometry(0.26, 0.16, segLen);
        curbStrip.translate(0, 0.08, 0);
        const ya = demY(ax + nx * side * curbOut, az + nz * side * curbOut);
        const yb = demY(bx + nx * side * curbOut, bz + nz * side * curbOut);
        const pitch = -Math.atan2(yb - ya, segLen);
        curbStrip.rotateX(pitch);
        curbStrip.rotateY(yaw);
        curbStrip.translate(
          (ax + bx) * 0.5 + nx * side * curbOut,
          (ya + yb) * 0.5 + 0.03,
          (az + bz) * 0.5 + nz * side * curbOut
        );
        push(curbStripeMat, curbStrip);

        // Sidewalk plane trees (چنار) + utility poles spaced cleanly along sidewalk strip
        const treeStep = 24;
        for (let d = 10; d < segLen - 8; d += treeStep) {
          const tx = ax + dirX * d + nx * side * (hw + 2.1);
          const tz = az + dirZ * d + nz * side * (hw + 2.1);
          if (Math.hypot(tx - 223.5, tz - 305.5) < 42) continue;
          const nt = findNearestUrmiaRoad(data, tx, tz, 28);
          if (nt && nt.distance < getUrmiaRoadHalfWidth(nt.road) + 1.35) continue;
          if (isExcluded(tx, tz)) continue;
          treeSpots.push({
            x: tx,
            z: tz,
            scale: 0.92 + hash2(tx, tz, 41) * 0.36,
            rot: hash2(tx, tz, 59) * Math.PI * 2,
            pine: hash2(tx, tz, 71) > 0.86,
          });
        }

        // Dense, authentic Iranian 2-to-5 story brick/travertine/stucco commercial frontage
        const lotStep = 14.5;
        for (let d = 7; d < segLen - 5; d += lotStep) {
          const r1 = hash2(ax + dirX * d, az + dirZ * d, side * 17 + 5);
          const r2 = hash2(az + dirZ * d, ax + dirX * d, side * 31 + 9);
          const bw = 11.2 + r1 * 4.8; // Frontage length along boulevard
          const bd = 10.2 + r2 * 3.8; // Building depth
          const setback = hw + (isTwoWay ? 4.4 : 4.8) + bd * 0.5;
          const cx = ax + dirX * d + nx * side * setback;
          const cz = az + dirZ * d + nz * side * setback;
          const plotR = Math.hypot(bw, bd) * 0.42;

          if (isHeroBlocked(cx, cz, plotR * 0.5)) continue;
          if (isExcluded(cx, cz)) continue;
          if (hasRealBuildingNear(cx, cz, plotR + 1.5)) continue;
          if (placedBuildings.some((p) => Math.hypot(p.x - cx, p.z - cz) < p.r + plotR - 1.5)) {
            continue;
          }

          // Strict 4-corner + center road/sidewalk clearance check
          const hx = dirX * (bw * 0.48);
          const hz = dirZ * (bw * 0.48);
          const hdx = nx * side * (bd * 0.48);
          const hdz = nz * side * (bd * 0.48);
          const probes: Array<[number, number]> = [
            [cx, cz],
            [cx - hx - hdx, cz - hz - hdz],
            [cx + hx - hdx, cz + hz - hdz],
            [cx - hx + hdx, cz - hz + hdz],
            [cx + hx + hdx, cz + hz + hdz],
          ];
          let clear = true;
          for (const [px, pz] of probes) {
            const near = findNearestUrmiaRoad(data, px, pz, 32);
            if (near && near.distance < getUrmiaRoadHalfWidth(near.road) + 3.8) {
              clear = false;
              break;
            }
          }
          if (!clear) continue;

          // Compute hillside-safe base skirt
          let minY = Infinity;
          let maxY = -Infinity;
          for (const [px, pz] of probes) {
            const py = demY(px, pz);
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
          const skirtH = Math.max(1.8, maxY - minY + 1.4);
          const gfBaseY = maxY;
          const groundH = 3.8;
          const floors = r.kind === 'primary' ? 3 + Math.floor(r1 * 3) : 2 + Math.floor(r1 * 3);
          const upperH = floors * 3.15;

          // 1) Dark granite foundation skirt
          const skirt = new THREE.BoxGeometry(bd + 0.12, skirtH + 0.35, bw + 0.12);
          skirt.rotateY(yaw);
          skirt.translate(cx, gfBaseY + 0.35 - (skirtH + 0.35) * 0.5, cz);
          push(sharedMats.plinthStone, skirt);

          // 2) Illuminated Persian ground-floor shopfront strip
          const gf = new THREE.BoxGeometry(bd, groundH, bw);
          gf.rotateY(yaw);
          gf.translate(cx, gfBaseY + groundH * 0.5, cz);
          push(sharedMats.groundShop, gf);

          // 3) Sloped street-facing fabric awning (matches real Urmia retail frontages!)
          if (r2 > 0.32) {
            const awGeo = new THREE.BoxGeometry(1.5, 0.12, bw * 0.86);
            awGeo.rotateZ(side > 0 ? 0.25 : -0.25);
            awGeo.rotateY(yaw);
            const awX = cx - nx * side * (bd * 0.5 + 0.68);
            const awZ = cz - nz * side * (bd * 0.5 + 0.68);
            awGeo.translate(awX, gfBaseY + 3.05, awZ);
            push(awningMats[Math.floor(r1 * awningMats.length) % awningMats.length], awGeo);
          }

          // 4) Authentic upper residential/commercial floors (brick/travertine/stucco/glass)
          const upperGeo = new THREE.BoxGeometry(bd, upperH, bw);
          const uv = upperGeo.getAttribute('uv');
          const pos = upperGeo.getAttribute('position');
          const norm = upperGeo.getAttribute('normal');
          for (let k = 0; k < pos.count; k++) {
            const nyAbs = Math.abs(norm.getY(k));
            if (nyAbs > 0.5) continue;
            const nxAbs = Math.abs(norm.getX(k));
            const horiz = nxAbs > 0.5 ? pos.getZ(k) : pos.getX(k);
            uv.setXY(k, horiz / 14.4, (pos.getY(k) + upperH * 0.5) / 12.6);
          }
          uv.needsUpdate = true;
          upperGeo.rotateY(yaw);
          upperGeo.translate(cx, gfBaseY + groundH + upperH * 0.5, cz);
          const chosenMat =
            r.kind === 'primary' && r2 > 0.8
              ? sharedMats.commercialGlass
              : facadeMats[Math.floor(r1 * facadeMats.length) % facadeMats.length];
          push(chosenMat, upperGeo);

          // 5) Clean roof parapet trim + bitumen deck
          const roofY = gfBaseY + groundH + upperH;
          const cap = new THREE.BoxGeometry(bd + 0.35, 0.36, bw + 0.35);
          cap.rotateY(yaw);
          cap.translate(cx, roofY + 0.18, cz);
          push(concreteTrimMat, cap);

          const deck = new THREE.BoxGeometry(bd - 0.5, 0.14, bw - 0.5);
          deck.rotateY(yaw);
          deck.translate(cx, roofY + 0.28, cz);
          push(sharedMats.roofBitumen, deck);

          placedBuildings.push({ x: cx, z: cz, r: plotR });
          addCollider({
            id: `corridor-bld-${placedBuildings.length}`,
            minX: cx - Math.max(Math.abs(hx), Math.abs(hdx)),
            maxX: cx + Math.max(Math.abs(hx), Math.abs(hdx)),
            minZ: cz - Math.max(Math.abs(hz), Math.abs(hdz)),
            maxZ: cz + Math.max(Math.abs(hz), Math.abs(hdz)),
          });
        }
      }
    }
  }

  // Merge all batched corridor geometries into minimal draw calls!
  for (const [mat, list] of buckets.entries()) {
    if (list.length === 0) continue;
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (!merged) {
      list.forEach((g) => g.dispose());
      continue;
    }
    if (list.length > 1) list.forEach((g) => g.dispose());
    addGeo(merged);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = mat !== curbStripeMat && mat !== curbSideMat && mat !== medianTopMat;
    root.add(mesh);
  }

  // Instanced corridor plane trees (چنار) & pines
  const broadTrees = treeSpots.filter((t) => !t.pine);
  const pineTrees = treeSpots.filter((t) => t.pine);
  const dummy = new THREE.Object3D();

  const mountSpecies = (
    list: typeof treeSpots,
    crownGeo: THREE.BufferGeometry,
    crownMat: THREE.Material,
    trunkScale: number
  ) => {
    if (list.length === 0) return;
    const trInst = new THREE.InstancedMesh(trunkGeo, sharedMats.trunk, list.length);
    const crInst = new THREE.InstancedMesh(crownGeo, crownMat, list.length);
    trInst.receiveShadow = true;
    crInst.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const ty = demY(t.x, t.z) + 0.04;
      dummy.position.set(t.x, ty, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.setScalar(t.scale * trunkScale);
      dummy.updateMatrix();
      trInst.setMatrixAt(i, dummy.matrix);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      crInst.setMatrixAt(i, dummy.matrix);
    }
    trInst.instanceMatrix.needsUpdate = true;
    crInst.instanceMatrix.needsUpdate = true;
    trInst.computeBoundingSphere();
    crInst.computeBoundingSphere();
    root.add(trInst, crInst);
  };
  mountSpecies(broadTrees, broadGeo, sharedMats.leafBroad, 1.0);
  mountSpecies(pineTrees, pineGeo, sharedMats.leafPine, 0.88);

  // =========================================================================
  // 3. REAL NAMED LANDMARKS ALONG DASTGHEIB & RESALAT
  // =========================================================================

  // 3A. دادگاه حقوقی ارومیه (Civil Courthouse — REAL OSM footprint at 724.8, 676.1!)
  {
    const g = new THREE.Group();
    const { x, z } = COURTHOUSE_POS;
    const y = demY(x, z);
    g.position.set(x, y, z);
    // Face directly south toward Shahid Dastgheib Blvd
    const faceTarget = closestPointOnPolyline(x, z, roadById.get('195986895')?.pts ?? [[720, 710]]);
    g.rotation.y = Math.atan2(faceTarget.x - x, faceTarget.z - z);

    const plinth = new THREE.Mesh(addGeo(new THREE.BoxGeometry(26, 2.0, 17)), sharedMats.plinthStone);
    plinth.position.y = -0.6;
    g.add(plinth);

    const body = new THREE.Mesh(addGeo(new THREE.BoxGeometry(24, 13.4, 14.5)), sharedMats.civic);
    body.position.y = 6.7;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Formal stone entrance portico + colonnade
    const porticoRoof = new THREE.Mesh(addGeo(new THREE.BoxGeometry(10.5, 0.8, 3.2)), concreteTrimMat);
    porticoRoof.position.set(0, 5.2, 8.2);
    g.add(porticoRoof);
    for (const cx of [-4.2, -1.4, 1.4, 4.2]) {
      const col = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.32, 0.36, 5.0, 10)), concreteTrimMat);
      col.position.set(cx, 2.5, 9.2);
      g.add(col);
    }

    // Blue-and-gold civic signboard
    const courtSignTex = registerTex(
      buildDirectionalPlaqueTex(anisotropy, '#1e3a8a', 'دادگاه حقوقی ارومیه', 'مجتمع قضایی بلوار شهید دستغیب')
    );
    const courtSignMat = registerMat(new THREE.MeshStandardMaterial({ map: courtSignTex, roughness: 0.55 }));
    const sign = new THREE.Mesh(addGeo(new THREE.BoxGeometry(10.0, 2.2, 0.25)), courtSignMat);
    sign.position.set(0, 6.9, 7.45);
    g.add(sign);

    // Cornice crown
    const crown = new THREE.Mesh(addGeo(new THREE.BoxGeometry(24.8, 0.65, 15.3)), concreteTrimMat);
    crown.position.y = 13.55;
    g.add(crown);

    root.add(g);
    addCollider({ id: 'landmark-dadgah-hoghooghi', minX: x - 12, maxX: x + 12, minZ: z - 8, maxZ: z + 8 });
  }

  // 3B. جایگاه سوخت گلدیس (Goldis Gas/CNG Station — safely set off Resalat NE near Goldis junction!)
  {
    const resNe = roadById.get('33840379');
    if (resNe) {
      const basePt = closestPointOnPolyline(GOLDIS_JUNCTION_POS.x, GOLDIS_JUNCTION_POS.z, resNe.pts);
      // Probe safe side setback clear of every road in OSM
      let placed = false;
      for (const offsetDist of [24, 28, 32, 20]) {
        for (const angle of [0.25, Math.PI + 0.25, -0.35, Math.PI - 0.35]) {
          const sx = basePt.x + Math.cos(angle) * offsetDist;
          const sz = basePt.z + Math.sin(angle) * offsetDist;
          const near = findNearestUrmiaRoad(data, sx, sz, 35);
          if (near && near.distance < getUrmiaRoadHalfWidth(near.road) + 10.5) continue;
          if (hasRealBuildingNear(sx, sz, 11)) continue;

          const sy = demY(sx, sz);
          const g = new THREE.Group();
          g.position.set(sx, sy, sz);
          g.rotation.y = Math.atan2(basePt.x - sx, basePt.z - sz);

          const padMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.9 }));
          const canopyMat = registerMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42, metalness: 0.2 }));
          const pad = new THREE.Mesh(addGeo(new THREE.BoxGeometry(18, 0.24, 13)), padMat);
          pad.position.y = 0.08;
          g.add(pad);

          const roof = new THREE.Mesh(addGeo(new THREE.BoxGeometry(17.2, 1.0, 11.4)), canopyMat);
          roof.position.y = 5.6;
          roof.castShadow = true;
          g.add(roof);

          const gasSignTex = registerTex(
            buildDirectionalPlaqueTex(anisotropy, '#0369a1', 'جایگاه سوخت گلدیس', 'بنزین · CNG · بلوار رسالت')
          );
          const gasSignMat = registerMat(new THREE.MeshStandardMaterial({ map: gasSignTex, roughness: 0.48 }));
          const fascia = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(14.0, 1.8)), gasSignMat);
          fascia.position.set(0, 5.6, 5.74);
          g.add(fascia);
          const fasciaBack = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(14.0, 1.8)), gasSignMat);
          fasciaBack.rotation.y = Math.PI;
          fasciaBack.position.set(0, 5.6, -5.74);
          g.add(fasciaBack);

          for (const px of [-5.5, 0, 5.5]) {
            const col = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.28, 0.34, 5.2, 8)), poleWhiteMat);
            col.position.set(px, 2.7, 0);
            g.add(col);
            const pump = new THREE.Mesh(addGeo(new THREE.BoxGeometry(1.1, 1.9, 0.7)), concreteTrimMat);
            pump.position.set(px + 1.5, 1.05, 0);
            g.add(pump);
          }

          root.add(g);
          placed = true;
          break;
        }
        if (placed) break;
      }
    }
  }

  // 3C. Authentic Iranian Roadside Directional Signage along BOTH boulevards (never inside asphalt!)
  const addCorridorSign = (
    x: number,
    z: number,
    faceYaw: number,
    bgHex: string,
    title: string,
    sub: string
  ) => {
    const near = findNearestUrmiaRoad(data, x, z, 28);
    let sx = x;
    let sz = z;
    if (near && near.distance < getUrmiaRoadHalfWidth(near.road) + 1.6) {
      const push = getUrmiaRoadHalfWidth(near.road) + 2.0 - near.distance;
      const vx = x - near.snappedX;
      const vz = z - near.snappedZ;
      const vl = Math.hypot(vx, vz) || 1;
      sx += (vx / vl) * push;
      sz += (vz / vl) * push;
    }
    const sy = demY(sx, sz);
    const sg = new THREE.Group();
    sg.position.set(sx, sy + 0.04, sz);
    sg.rotation.y = faceYaw;

    const pole = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.11, 0.14, 4.9, 8)), steelMat);
    pole.position.y = 2.45;
    const tex = registerTex(buildDirectionalPlaqueTex(anisotropy, bgHex, title, sub));
    const mat = registerMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, side: THREE.DoubleSide }));
    const panel = new THREE.Mesh(addGeo(new THREE.BoxGeometry(4.4, 1.4, 0.14)), mat);
    panel.position.y = 4.5;
    sg.add(pole, panel);
    root.add(sg);
  };

  // Placed strictly along real corridor approaches
  addCorridorSign(472, 588, Math.atan2(227 - 472, 310 - 588), '#0f5c4d', 'بلوار شهید دستغیب', 'تقاطع مدیریت · چهارراه مافی');
  addCorridorSign(690, 725, Math.atan2(492 - 690, 637 - 725), '#1d4ed8', 'تقاطع پیروزی · دادگاه', 'خیابان ساحلی ←');
  addCorridorSign(985, 845, Math.atan2(670 - 985, 692 - 845), '#0f5c4d', 'خیابان ساحلی · دفاع مقدس', 'پارک ائللر باغی');
  addCorridorSign(42, 466, Math.atan2(218 - 42, 300 - 466), '#1d4ed8', 'بلوار رسالت', 'چهارراه مافی · میدان راهنمایی');
  addCorridorSign(498, 22, Math.atan2(227 - 498, 310 - 22), '#0f5c4d', 'تقاطع گلدیس · محراب', 'میدان دفاع مقدس ←');
  addCorridorSign(488, -518, Math.atan2(476 - 488, -579 - -518), '#1d4ed8', 'میدان دفاع مقدس', 'پارک گلستان · بلوار رسالت');

  return root;
}
