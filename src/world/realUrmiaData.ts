import type { SpatialAABB } from '../engine/spatialGrid';

export type BuildingHeightSource = 'osm_height' | 'osm_levels' | 'estimated';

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

export interface UrmiaRoad {
  id: number;
  kind:
    | 'motorway'
    | 'trunk'
    | 'primary'
    | 'secondary'
    | 'tertiary'
    | 'unclassified'
    | 'residential'
    | 'living_street'
    | 'service'
    | 'pedestrian'
    | 'track';
  name: string;
  oneway: boolean;
  lanes: number;
  width: number;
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

export interface UrmiaCityMeta {
  city: string;
  source: string;
  originLat: number;
  originLon: number;
  metersPerDegLat: number;
  metersPerDegLon: number;
  bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  widthMeters: number;
  depthMeters: number;
  stats: {
    roads: number;
    uniqueNamedStreets: number;
    narrowAlleys: number;
    onewayRoads: number;
    roundabouts: number;
    culDeSacs: number;
    buildings: number;
    buildingsSkippedRoadOverlap: number;
    buildingsOsmHeight: number;
    buildingsOsmLevels: number;
    buildingsEstimatedHeight: number;
    parks: number;
    parkings: number;
    waterways: number;
    trafficSignals: number;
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
  parkings: UrmiaPolygonFeature[];
  waterways: UrmiaWaterway[];
  signals: [number, number][];
  pois: UrmiaPoi[];
}

let _cachedData: UrmiaCityData | null = null;
let _loadingPromise: Promise<UrmiaCityData> | null = null;

export async function loadUrmiaCityData(): Promise<UrmiaCityData> {
  if (_cachedData) return _cachedData;
  if (_loadingPromise) return _loadingPromise;
  _loadingPromise = fetch('/data/urmia_city.json')
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to load Urmia city GIS data (HTTP ${res.status})`);
      return res.json() as Promise<UrmiaCityData>;
    })
    .then((data) => {
      _cachedData = data;
      return data;
    });
  return _loadingPromise;
}

export function getCachedUrmiaCityData(): UrmiaCityData | null {
  return _cachedData;
}

/**
 * Default player vehicle spawn right on real OpenStreetMap Resalat Blvd
 * approaching Mafi Crossroad (چهارراه مافی), facing north-east along the boulevard.
 */
export function getUrmiaDefaultSpawn(): { x: number; z: number; yaw: number; label: string } {
  return {
    x: 224.2,
    z: 310.0,
    yaw: 0.34, // Right-hand driving lane on real Resalat Blvd approaching Mafi Crossroad
    label: 'چهارراه مافی — بلوار رسالت (ارومیه واقعی)',
  };
}

export function getUrmiaFastTravelSpots(_data: UrmiaCityData): {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  yaw: number;
  color: string;
}[] {
  return [
    {
      id: 'mafi_cross',
      name: 'چهارراه مافی (بلوار رسالت)',
      subtitle: 'تقاطع واقعی رسالت و شهید دستغیب',
      x: 224.2,
      z: 310.0,
      yaw: 0.34,
      color: '#14b8a6',
    },
    {
      id: 'se_gonbad',
      name: 'سه گنبد ارومیه',
      subtitle: 'بنای تاریخی سلجوقی (موقعیت واقعی OSM)',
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
      id: 'niayesh_park',
      name: 'پارک نیایش',
      subtitle: 'فضای سبز واقعی ثبت‌شده در OSM',
      x: 112.0,
      z: 180.0,
      yaw: 0,
      color: '#4ade80',
    },
  ];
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

export function findNearestUrmiaRoad(
  data: UrmiaCityData,
  x: number,
  z: number
): {
  road: UrmiaRoad;
  distance: number;
  snappedX: number;
  snappedZ: number;
} | null {
  let bestDist = Infinity;
  let bestRoad: UrmiaRoad | null = null;
  let bestX = x;
  let bestZ = z;
  for (let i = 0; i < data.roads.length; i++) {
    const r = data.roads[i];
    const pts = r.pts;
    for (let j = 0; j < pts.length - 1; j++) {
      const res = pointToSegmentDist2D(x, z, pts[j][0], pts[j][1], pts[j + 1][0], pts[j + 1][1]);
      if (res.dist < bestDist) {
        bestDist = res.dist;
        bestRoad = r;
        bestX = res.cx;
        bestZ = res.cz;
      }
    }
  }
  if (!bestRoad) return null;
  return { road: bestRoad, distance: bestDist, snappedX: bestX, snappedZ: bestZ };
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
 * Large irregular footprints are inset slightly so narrow alleys stay drivable.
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
    // Slight inset on diagonal/irregular bounding boxes so adjacent streets remain cleanly drivable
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
      // Subdivide irregular L/U footprints into 3x3 occupied interior cells for accurate wall physics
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
 * Extracts real-world continuous traffic routes from OpenStreetMap primary, secondary,
 * and tertiary streets, respecting oneway tags when traversing back-and-forth.
 */
export function buildUrmiaTrafficRoutes(data: UrmiaCityData): [number, number][][] {
  const candidates = data.roads.filter(
    (r) =>
      r.pts.length >= 3 &&
      (r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'tertiary')
  );

  // Measure polyline lengths and pick the longest real arterial routes
  const scored = candidates
    .map((r) => {
      let len = 0;
      for (let i = 0; i < r.pts.length - 1; i++) {
        len += Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]);
      }
      return { r, len };
    })
    .filter((s) => s.len >= 110)
    .sort((a, b) => b.len - a.len)
    .slice(0, 14);

  const routes: [number, number][][] = [];
  for (const { r } of scored) {
    if (r.oneway) {
      // Closed ping-pong is avoided on oneway: wrap smoothly to start offscreen or loop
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
 * Extracts real sidewalk-offset walking paths along named Urmia boulevards & parks.
 */
export function buildUrmiaSidewalkRoutes(data: UrmiaCityData): [number, number][][] {
  const routes: [number, number][][] = [];
  const mainBoulevards = data.roads
    .filter((r) => (r.kind === 'primary' || r.kind === 'secondary') && r.pts.length >= 4)
    .slice(0, 8);

  for (const r of mainBoulevards) {
    const offset = r.width * 0.5 + 1.1;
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

  for (const p of data.parks.slice(0, 4)) {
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
  landmarkCount: number;
}

export function computeUrmiaValidationReport(data: UrmiaCityData): UrmiaValidationReport {
  let overlaps = 0;
  for (const b of data.buildings) {
    const nearest = findNearestUrmiaRoad(data, b.cx, b.cz);
    if (nearest && nearest.distance < Math.max(1.8, nearest.road.width * 0.5 - 0.8)) {
      overlaps++;
    }
  }
  const osmHeightTotal = data.buildings.filter((b) => b.heightSource !== 'estimated').length;
  const ratio =
    data.buildings.length > 0 ? Number(((osmHeightTotal / data.buildings.length) * 100).toFixed(2)) : 0;
  return {
    valid: data.roads.length >= 100 && data.buildings.length >= 100 && overlaps === 0,
    roadCount: data.roads.length,
    namedStreetCount: data.meta.stats.uniqueNamedStreets,
    buildingCount: data.buildings.length,
    buildingsInsideRoadCorridor: overlaps,
    heightOsmRatioPct: ratio,
    estimatedHeightCount: data.buildings.length - osmHeightTotal,
    landmarkCount: data.landmarks.length,
  };
}
