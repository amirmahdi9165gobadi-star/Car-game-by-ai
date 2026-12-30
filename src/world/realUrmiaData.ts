import type { SpatialAABB } from '../engine/spatialGrid';

export type BuildingHeightSource = 'osm_height' | 'osm_levels' | 'estimated';
export type RoadWidthSource = 'osm_width' | 'osm_lanes' | 'class_estimate';
export type DataProvenanceTier = 'verified' | 'partial' | 'estimated';

export type UrmiaBuildingArchetype =
  | 'religious'
  | 'education'
  | 'medical'
  | 'commercial'
  | 'public'
  | 'parking'
  | 'apartment'
  | 'house'
  | 'residential';

export type UrmiaRoadKind =
  | 'motorway'
  | 'motorway_link'
  | 'trunk'
  | 'trunk_link'
  | 'primary'
  | 'primary_link'
  | 'secondary'
  | 'secondary_link'
  | 'tertiary'
  | 'tertiary_link'
  | 'unclassified'
  | 'residential'
  | 'living_street'
  | 'service'
  | 'pedestrian'
  | 'track'
  | 'road';

export interface UrmiaRoad {
  id: number;
  kind: UrmiaRoadKind;
  name: string;
  oneway: boolean;
  lanes: number;
  width: number;
  widthSource?: RoadWidthSource;
  dataTier?: DataProvenanceTier;
  roundabout: boolean;
  bridge: boolean;
  surface: string;
  pts: [number, number][];
}

export interface UrmiaBuilding {
  id: number;
  name: string;
  archetype: UrmiaBuildingArchetype;
  buildingTag: string;
  amenity: string;
  height: number;
  levels: number;
  heightSource: BuildingHeightSource;
  dataTier?: DataProvenanceTier;
  roofShape: string;
  area: number;
  cx: number;
  cz: number;
  pts: [number, number][];
}

export interface UrmiaPolygonFeature {
  id: number;
  name: string;
  kind?: string;
  pts: [number, number][];
}

export interface UrmiaWaterway {
  id: number;
  name: string;
  kind: string;
  width: number;
  pts: [number, number][];
}

export interface UrmiaLandmark {
  id: string;
  name: string;
  kind: string;
  lat: number;
  lon: number;
  x: number;
  z: number;
}

export interface UrmiaPoi {
  id: number;
  name: string;
  kind: string;
  x: number;
  z: number;
}

export interface UrmiaBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface UrmiaCityMeta {
  city: string;
  crs?: string;
  source: string;
  originLat: number;
  originLon: number;
  originUtmEasting?: number;
  originUtmNorthing?: number;
  metersPerDegLat: number;
  metersPerDegLon: number;
  bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  bounds?: UrmiaBounds;
  widthMeters: number;
  depthMeters: number;
  stats: {
    roads: number;
    totalRoadLengthKm?: number;
    roadsWidthOsm?: number;
    roadsWidthLanes?: number;
    roadsWidthEstimated?: number;
    uniqueNamedStreets: number;
    narrowAlleys: number;
    linkRoads?: number;
    onewayRoads: number;
    roundabouts: number;
    bridges?: number;
    culDeSacs: number;
    buildings: number;
    buildingsSkippedRoadOverlap: number;
    buildingsOsmHeight: number;
    buildingsOsmLevels: number;
    buildingsEstimatedHeight: number;
    parks: number;
    landuses?: number;
    parkings: number;
    waterways: number;
    waterPolygons?: number;
    trafficSignals: number;
    crossings?: number;
    busStops?: number;
    pois: number;
  };
  sampleNamedStreets: string[];
}

export interface UrmiaCityData {
  meta: UrmiaCityMeta;
  landmarks: UrmiaLandmark[];
  roads: UrmiaRoad[];
  buildings: UrmiaBuilding[];
  parks: UrmiaPolygonFeature[];
  landuses?: UrmiaPolygonFeature[];
  parkings: UrmiaPolygonFeature[];
  waterways: UrmiaWaterway[];
  waterPolygons?: UrmiaPolygonFeature[];
  signals: [number, number][];
  crossings?: [number, number][];
  busStops?: [number, number][];
  pois: UrmiaPoi[];
}

let _cachedData: UrmiaCityData | null = null;
let _loadingPromise: Promise<UrmiaCityData> | null = null;

async function fetchUrmiaJsonWithRetry(url: string, attempts = 3): Promise<UrmiaCityData> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        if (res.status >= 500 && i < attempts - 1) {
          await new Promise((r) => setTimeout(r, 350 * (i + 1)));
          continue;
        }
        throw new Error(`Failed to load Urmia city GIS data (HTTP ${res.status})`);
      }
      return (await res.json()) as UrmiaCityData;
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 350 * (i + 1)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Failed to load Urmia city GIS data');
}

export async function loadUrmiaCityData(): Promise<UrmiaCityData> {
  if (_cachedData) return _cachedData;
  if (_loadingPromise) return _loadingPromise;
  _loadingPromise = fetchUrmiaJsonWithRetry('/data/urmia_city.json')
    .then((data) => {
      _cachedData = data;
      // Pre-warm O(1) road spatial hash index immediately after parse
      getRoadSpatialIndex(data);
      return data;
    })
    .catch((err) => {
      // Allow future retries instead of permanently caching a rejected promise
      _loadingPromise = null;
      throw err;
    });
  return _loadingPromise;
}

export function getCachedUrmiaCityData(): UrmiaCityData | null {
  return _cachedData;
}

/**
 * Returns exact playable world bounds derived dynamically from the loaded OSM dataset.
 */
export function getUrmiaWorldBounds(data?: UrmiaCityData | null): UrmiaBounds {
  if (data?.meta.bounds) {
    return {
      minX: data.meta.bounds.minX + 18,
      maxX: data.meta.bounds.maxX - 18,
      minZ: data.meta.bounds.minZ + 18,
      maxZ: data.meta.bounds.maxZ - 18,
    };
  }
  if (data?.meta.bbox) {
    const { minLat, maxLat, minLon, maxLon } = data.meta.bbox;
    const { originLat, originLon, metersPerDegLat, metersPerDegLon } = data.meta;
    return {
      minX: (minLon - originLon) * metersPerDegLon + 18,
      maxX: (maxLon - originLon) * metersPerDegLon - 18,
      minZ: -(maxLat - originLat) * metersPerDegLat + 18,
      maxZ: -(minLat - originLat) * metersPerDegLat - 18,
    };
  }
  return { minX: -6020, maxX: 2410, minZ: -3310, maxZ: 4085 };
}

/**
 * Default player vehicle spawn on real OpenStreetMap Shahid Dastgheib Blvd
 * arriving from the Saheli side toward Chaharrah Mafi (چهارراه مافی), facing NW
 * so پایتخت ورزش (Paytakht-e Varzesh) stands straight ahead on the left corner.
 */
export function getUrmiaDefaultSpawn(): { x: number; z: number; yaw: number; label: string } {
  return {
    x: 262.0,
    z: 352.0,
    yaw: Math.atan2(227.1 - 262.0, 310.4 - 352.0),
    label: 'چهارراه مافی — بلوار شهید دستغیب (از سمت ساحلی)',
  };
}

export interface UrmiaFastTravelSpot {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  yaw: number;
  color: string;
}

export function getUrmiaFastTravelSpots(data: UrmiaCityData): UrmiaFastTravelSpot[] {
  const b = getUrmiaWorldBounds(data);
  const candidates: UrmiaFastTravelSpot[] = [
    {
      id: 'mafi_cross',
      name: 'چهارراه مافی (بلوار شهید دستغیب)',
      subtitle: 'ورودی از سمت ساحلی — پایتخت ورزش سمت چپ نبش',
      x: 262.0,
      z: 352.0,
      yaw: Math.atan2(227.1 - 262.0, 310.4 - 352.0),
      color: '#14b8a6',
    },
    {
      id: 'se_gonbad',
      name: 'سه گنبد ارومیه',
      subtitle: 'بنای تاریخی سلجوقی (OSM)',
      x: -355.0,
      z: 226.0,
      yaw: Math.atan2(-362.65 - -355.0, 196.72 - 226.0),
      color: '#f59e0b',
    },
    {
      id: 'jameh_mosque',
      name: 'مسجد جامع ارومیه',
      subtitle: 'بافت مرکزی و تاریخی ارومیه',
      x: -425.3,
      z: -622.0,
      yaw: Math.PI,
      color: '#10b981',
    },
    {
      id: 'velayat_sq',
      name: 'میدان ولایت فقیه',
      subtitle: 'میدان مرکزی ارومیه (خیابان امام)',
      x: -355.0,
      z: -855.0,
      yaw: Math.atan2(-385.4 - -355.0, -879.31 - -855.0),
      color: '#38bdf8',
    },
    {
      id: 'enghelab_sq',
      name: 'میدان انقلاب (ایالت)',
      subtitle: 'قلب اداری و میدان اصلی شهر',
      x: -1392.2,
      z: 103.4,
      yaw: Math.atan2(-1389.4 - -1392.2, 125.2 - 103.4),
      color: '#6366f1',
    },
    {
      id: 'khayyam_sq',
      name: 'فلکه خیام',
      subtitle: 'تقاطع پرتردد مرکز شهر',
      x: -873.9,
      z: 271.1,
      yaw: Math.atan2(-889.3 - -873.9, 282.7 - 271.1),
      color: '#ec4899',
    },
    {
      id: 'emam_hossein_sq',
      name: 'میدان امام حسین',
      subtitle: 'میدان شمالی مرکز ارومیه',
      x: -1255.7,
      z: -439.5,
      yaw: Math.atan2(-1259.1 - -1255.7, -460.5 - -439.5),
      color: '#0ea5e9',
    },
    {
      id: 'beheshti_sq',
      name: 'میدان بهشتی',
      subtitle: 'بلوار همافر و شمال شهر',
      x: -1356.2,
      z: -1772.5,
      yaw: -0.39,
      color: '#a855f7',
    },
    {
      id: 'ghoyoun_bridge',
      name: 'پل قویون (رودخانه شهرچای)',
      subtitle: 'پل اصلی روی رودخانه شهرچای',
      x: -4107.8,
      z: 2557.7,
      yaw: 0.94,
      color: '#06b6d4',
    },
    {
      id: 'daneshkadeh',
      name: 'بلوار دانشکده',
      subtitle: 'بلوار معروف جنوب غرب ارومیه',
      x: -3423.9,
      z: 1207.4,
      yaw: 3.03,
      color: '#f97316',
    },
    {
      id: 'ellar_baghi',
      name: 'پارک ائللر باغی',
      subtitle: 'دریاچه مصنوعی و بلوار والفجر',
      x: 1553.4,
      z: 1035.8,
      yaw: Math.atan2(1470 - 1553.4, 960 - 1035.8),
      color: '#22c55e',
    },
    {
      id: 'egg_park',
      name: 'پارک تخم مرغی (گلستان)',
      subtitle: 'غرب ارومیه · بلوار کمال قاسمی',
      x: -5447.8,
      z: -1275.1,
      yaw: 2.52,
      color: '#84cc16',
    },
    {
      id: 'molavi',
      name: 'خیابان مولوی',
      subtitle: 'محله جنوب ارومیه',
      x: -1899.6,
      z: 2210.5,
      yaw: -1.54,
      color: '#eab308',
    },
  ];
  return candidates.filter((s) => s.x >= b.minX && s.x <= b.maxX && s.z >= b.minZ && s.z <= b.maxZ);
}

export function pointToSegmentDist2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { dist: number; cx: number; cz: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    return { dist: Math.hypot(px - ax, pz - az), cx: ax, cz: az };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return { dist: Math.hypot(px - cx, pz - cz), cx, cz };
}

interface RoadSegmentEntry {
  road: UrmiaRoad;
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

interface RoadSpatialIndex {
  cellSize: number;
  buckets: Map<number, RoadSegmentEntry[]>;
}

const _roadIndexCache = new WeakMap<UrmiaCityData, RoadSpatialIndex>();

function hashCell(gx: number, gz: number): number {
  // Fast collision-free key for grid coordinates within [-16384..16384]
  return ((gx + 16384) << 15) ^ (gz + 16384);
}

function getRoadSpatialIndex(data: UrmiaCityData): RoadSpatialIndex {
  const cached = _roadIndexCache.get(data);
  if (cached) return cached;

  const cellSize = 60;
  const buckets = new Map<number, RoadSegmentEntry[]>();

  for (let i = 0; i < data.roads.length; i++) {
    const road = data.roads[i];
    const pts = road.pts;
    for (let j = 0; j < pts.length - 1; j++) {
      const ax = pts[j][0];
      const az = pts[j][1];
      const bx = pts[j + 1][0];
      const bz = pts[j + 1][1];
      const minGX = Math.floor(Math.min(ax, bx) / cellSize);
      const maxGX = Math.floor(Math.max(ax, bx) / cellSize);
      const minGZ = Math.floor(Math.min(az, bz) / cellSize);
      const maxGZ = Math.floor(Math.max(az, bz) / cellSize);
      const entry: RoadSegmentEntry = { road, ax, az, bx, bz };
      for (let gx = minGX; gx <= maxGX; gx++) {
        for (let gz = minGZ; gz <= maxGZ; gz++) {
          const key = hashCell(gx, gz);
          let arr = buckets.get(key);
          if (!arr) {
            arr = [];
            buckets.set(key, arr);
          }
          arr.push(entry);
        }
      }
    }
  }

  const idx: RoadSpatialIndex = { cellSize, buckets };
  _roadIndexCache.set(data, idx);
  return idx;
}

/**
 * O(1) spatially indexed nearest-road lookup — scales smoothly past 10,000+ roads!
 */
export function findNearestUrmiaRoad(
  data: UrmiaCityData,
  x: number,
  z: number,
  maxSearchRadius = 180
): {
  road: UrmiaRoad;
  distance: number;
  snappedX: number;
  snappedZ: number;
} | null {
  const index = getRoadSpatialIndex(data);
  const { cellSize, buckets } = index;
  const baseGX = Math.floor(x / cellSize);
  const baseGZ = Math.floor(z / cellSize);
  const maxRing = Math.max(1, Math.ceil(maxSearchRadius / cellSize));

  let bestDist = Infinity;
  let bestRoad: UrmiaRoad | null = null;
  let bestX = x;
  let bestZ = z;

  for (let ring = 0; ring <= maxRing; ring++) {
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dz = -ring; dz <= ring; dz++) {
        if (ring > 0 && Math.abs(dx) !== ring && Math.abs(dz) !== ring) continue;
        const bucket = buckets.get(hashCell(baseGX + dx, baseGZ + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const e = bucket[i];
          const res = pointToSegmentDist2D(x, z, e.ax, e.az, e.bx, e.bz);
          if (res.dist < bestDist) {
            bestDist = res.dist;
            bestRoad = e.road;
            bestX = res.cx;
            bestZ = res.cz;
          }
        }
      }
    }
    // Early exit once best hit is guaranteed strictly closer than any outer ring
    if (bestRoad && bestDist <= (ring - 0.05) * cellSize) break;
  }

  if (!bestRoad) return null;
  return { road: bestRoad, distance: bestDist, snappedX: bestX, snappedZ: bestZ };
}

/**
 * Single source of truth for road surface vertical offset above DEM (meters).
 * Shared by 3D mesh generation (`buildRealUrmiaCity.ts`), physics (`worldPhysics.ts`),
 * and unit tests so tires NEVER sink into asphalt or bridges!
 */
export function getUrmiaRoadElevationOffset(road: Pick<UrmiaRoad, 'kind' | 'bridge'>): number {
  let base = 0.068;
  switch (road.kind) {
    case 'motorway':
    case 'trunk':
      base = 0.122;
      break;
    case 'motorway_link':
    case 'trunk_link':
      base = 0.116;
      break;
    case 'primary':
      base = 0.110;
      break;
    case 'primary_link':
      base = 0.104;
      break;
    case 'secondary':
      base = 0.098;
      break;
    case 'secondary_link':
      base = 0.092;
      break;
    case 'tertiary':
    case 'tertiary_link':
    case 'unclassified':
      base = 0.088;
      break;
    case 'residential':
    case 'road':
      base = 0.078;
      break;
    default:
      base = 0.068;
      break;
  }
  return road.bridge ? base + 0.18 : base;
}

export function getUrmiaRoadHalfWidth(road: Pick<UrmiaRoad, 'kind' | 'width' | 'oneway'>): number {
  let w = road.width;
  if (road.oneway) {
    if (road.kind === 'motorway') w = Math.min(w, 12.5);
    else if (road.kind === 'trunk') w = Math.min(w, 10.5);
    else if (road.kind === 'primary') w = Math.min(w, 9.8);
    else if (road.kind === 'secondary') w = Math.min(w, 8.6);
    else if (road.kind.endsWith('_link')) w = Math.min(w, 6.2);
  } else {
    if (road.kind === 'trunk') w = Math.min(w, 13.5);
    else if (road.kind === 'primary') w = Math.min(w, 12.5);
    else if (road.kind === 'secondary') w = Math.min(w, 11.0);
  }
  return w * 0.5;
}

/**
 * Shared sidewalk width (meters beyond asphalt curb on each side) for Urmia road classes.
 * Single source of truth for both 3D sidewalk geometry, building setbacks, pedestrian paths,
 * and vehicle/player surface height physics.
 */
export function getUrmiaSidewalkWidth(road: Pick<UrmiaRoad, 'kind' | 'bridge'>): number {
  if (road.bridge) return 0;
  switch (road.kind) {
    case 'motorway':
    case 'trunk':
    case 'primary':
      return 4.8;
    case 'secondary':
      return 4.0;
    case 'motorway_link':
    case 'trunk_link':
    case 'primary_link':
    case 'secondary_link':
      return 2.2;
    case 'tertiary':
    case 'tertiary_link':
    case 'unclassified':
      return 2.8;
    case 'residential':
    case 'road':
      return 1.6;
    default:
      return 0;
  }
}

let _activeCityData: UrmiaCityData | null = null;

export function setActiveUrmiaCityData(data: UrmiaCityData | null): void {
  _activeCityData = data;
}

export function getActiveUrmiaCityData(): UrmiaCityData | null {
  return _activeCityData;
}

/**
 * Fast O(1) vertical surface offset above raw DEM terrain at `(x, z)` from overlapping
 * real OSM roads, sidewalks, and bridges (returns highest overlapping deck offset so cars
 * ride cleanly ON TOP of bridges & intersections without sinking!).
 */
export function getUrmiaRoadSurfaceOffset(
  x: number,
  z: number,
  data: UrmiaCityData | null = _activeCityData
): number {
  if (!data) return 0;
  const index = getRoadSpatialIndex(data);
  const { cellSize, buckets } = index;
  const baseGX = Math.floor(x / cellSize);
  const baseGZ = Math.floor(z / cellSize);
  let bestOff = 0;

  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const bucket = buckets.get(hashCell(baseGX + dx, baseGZ + dz));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const e = bucket[i];
        const res = pointToSegmentDist2D(x, z, e.ax, e.az, e.bx, e.bz);
        const halfW = getUrmiaRoadHalfWidth(e.road);
        const swAdd = getUrmiaSidewalkWidth(e.road);
        if (res.dist <= halfW + 0.35) {
          const off = getUrmiaRoadElevationOffset(e.road);
          if (off > bestOff) bestOff = off;
        } else if (swAdd > 0 && res.dist <= halfW + swAdd) {
          const off = 0.048;
          if (off > bestOff) bestOff = off;
        }
      }
    }
  }
  return bestOff;
}

export function isPointInsidePolygon2D(px: number, pz: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Generates tight, street-safe AABB colliders for real OSM building polygons.
 */
export function getUrmiaBuildingColliders(data: UrmiaCityData): SpatialAABB[] {
  const out: SpatialAABB[] = [];
  for (const b of data.buildings) {
    if (b.pts.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [px, pz] of b.pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    const w = maxX - minX;
    const d = maxZ - minZ;
    const bboxArea = Math.max(1, w * d);
    const fillRatio = b.area / bboxArea;
    if (fillRatio >= 0.62) {
      const inset = Math.min(0.45, Math.min(w, d) * 0.06);
      out.push({
        id: `urmia-bld-${b.id}`,
        minX: minX + inset,
        maxX: maxX - inset,
        minZ: minZ + inset,
        maxZ: maxZ - inset,
        maxY: b.height,
      });
    } else {
      const cols = 3;
      const rows = 3;
      const cw = w / cols;
      const cz = d / rows;
      for (let gx = 0; gx < cols; gx++) {
        for (let gz = 0; gz < rows; gz++) {
          const cx = minX + (gx + 0.5) * cw;
          const cy = minZ + (gz + 0.5) * cz;
          if (!isPointInsidePolygon2D(cx, cy, b.pts)) continue;
          out.push({
            id: `urmia-bld-${b.id}-${gx}-${gz}`,
            minX: minX + gx * cw + 0.15,
            maxX: minX + (gx + 1) * cw - 0.15,
            minZ: minZ + gz * cz + 0.15,
            maxZ: minZ + (gz + 1) * cz - 0.15,
            maxY: b.height,
          });
        }
      }
    }
  }
  return out;
}

/**
 * Extracts real-world continuous traffic routes distributed across Urmia's major boulevards
 * (Resalat, Imam, Modares, Daneshkadeh, Valfajr, Enghelab, Homafar, etc.).
 */
export function buildUrmiaTrafficRoutes(data: UrmiaCityData): [number, number][][] {
  const candidates = data.roads.filter(
    (r) =>
      r.pts.length >= 3 &&
      (r.kind === 'trunk' || r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'tertiary') &&
      !r.roundabout
  );

  // Sort by length, then select spatially diverse corridors across the city
  const scored = candidates
    .map((r) => {
      let len = 0;
      for (let i = 0; i < r.pts.length - 1; i++) {
        len += Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]);
      }
      const mid = r.pts[Math.floor(r.pts.length / 2)];
      return { r, len, mx: mid[0], mz: mid[1] };
    })
    .filter((s) => s.len >= 160)
    .sort((a, b) => b.len - a.len);

  const selected: typeof scored = [];
  const nearCenter = scored.filter((s) => Math.hypot(s.mx - 100, s.mz - 100) < 1600);
  const outer = scored.filter((s) => Math.hypot(s.mx - 100, s.mz - 100) >= 1600);
  selected.push(...nearCenter.slice(0, 32));
  selected.push(...outer.slice(0, 48));

  const routes: [number, number][][] = [];
  for (const { r } of selected) {
    if (r.oneway) {
      routes.push(r.pts.map(([x, z]) => [x, z] as [number, number]));
    } else {
      const fwd = r.pts.map(([x, z]) => [x, z] as [number, number]);
      const rev = [...r.pts].reverse().slice(1).map(([x, z]) => [x, z] as [number, number]);
      routes.push([...fwd, ...rev]);
    }
  }
  return routes;
}

/**
 * Extracts real sidewalk-offset walking paths along Urmia boulevards & major parks across the full city.
 */
export function buildUrmiaSidewalkRoutes(data: UrmiaCityData): [number, number][][] {
  const routes: [number, number][][] = [];
  const mainBoulevards = data.roads
    .filter((r) => (r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'tertiary') && r.pts.length >= 4 && !r.roundabout)
    .sort((a, b) => {
      const am = a.pts[Math.floor(a.pts.length / 2)];
      const bm = b.pts[Math.floor(b.pts.length / 2)];
      return Math.hypot(am[0] - 200, am[1] - 250) - Math.hypot(bm[0] - 200, bm[1] - 250);
    })
    .slice(0, 40);

  for (const r of mainBoulevards) {
    const sw = getUrmiaSidewalkWidth(r);
    const offset = getUrmiaRoadHalfWidth(r) + (sw > 0 ? sw * 0.52 : 1.4);
    const pathPts: [number, number][] = [];
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i];
      const [bx, bz] = r.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      pathPts.push([ax + nx * offset, az + nz * offset]);
    }
    if (pathPts.length >= 3) {
      routes.push([...pathPts, ...[...pathPts].reverse().slice(1)]);
    }
  }

  for (const p of data.parks.slice(0, 14)) {
    if (p.pts.length >= 4) {
      routes.push(p.pts.map(([x, z]) => [x, z] as [number, number]));
    }
  }
  return routes;
}

export interface UrmiaValidationReport {
  valid: boolean;
  roadCount: number;
  namedStreetCount: number;
  buildingCount: number;
  buildingsInsideRoadCorridor: number;
  heightOsmRatioPct: number;
  estimatedHeightCount: number;
  waterwayCount: number;
  crossingCount: number;
  bridgeCount: number;
  landmarkCount: number;
}

export function computeUrmiaValidationReport(data: UrmiaCityData): UrmiaValidationReport {
  let overlaps = 0;
  for (const b of data.buildings) {
    const nearest = findNearestUrmiaRoad(data, b.cx, b.cz, 60);
    if (nearest && nearest.distance < Math.max(1.8, nearest.road.width * 0.5 - 0.8)) {
      overlaps++;
    }
  }
  const osmHeightTotal = data.buildings.filter((b) => b.heightSource !== 'estimated').length;
  const ratio =
    data.buildings.length > 0 ? Number(((osmHeightTotal / data.buildings.length) * 100).toFixed(2)) : 0;
  return {
    valid: data.roads.length >= 5000 && data.buildings.length >= 500 && overlaps === 0,
    roadCount: data.roads.length,
    namedStreetCount: data.meta.stats.uniqueNamedStreets,
    buildingCount: data.buildings.length,
    buildingsInsideRoadCorridor: overlaps,
    heightOsmRatioPct: ratio,
    estimatedHeightCount: data.buildings.length - osmHeightTotal,
    waterwayCount: data.waterways.length,
    crossingCount: data.crossings?.length ?? 0,
    bridgeCount: data.roads.filter((r) => r.bridge).length,
    landmarkCount: data.landmarks.length,
  };
}
