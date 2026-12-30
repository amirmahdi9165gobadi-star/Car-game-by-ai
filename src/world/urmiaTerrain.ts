/**
 * Shared Isomorphic Real DEM Terrain & Projection Module for Urmia, Iran
 *
 * Pure TypeScript (zero Three.js dependency) so vehicle physics (`worldPhysics.ts`),
 * AI traffic/pedestrians (`livingWorldAI.ts`), 3D city geometry (`buildRealUrmiaCity.ts`),
 * UI HUD/Map components, and `node:test` unit tests ALL read the EXACT same
 * real-world elevation surface and metric projection!
 *
 * Data source: AWS Open Data / Mapzen Terrarium Elevation Tiles
 * (derived from SRTM, GMTED, and ETOPO global elevation models).
 */

import {
  createGeoOrigin,
  DEFAULT_URMIA_ORIGIN,
  latLonToLocalUtm38N,
  localUtm38NToLatLon,
  UTM_ZONE_38N_EPSG,
  type GeoOrigin,
} from './geoProjection';

export interface UrmiaDemGrid {
  bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  widthMeters: number;
  depthMeters: number;
  cols: number;
  rows: number;
  stepXMeters: number;
  stepZMeters: number;
  minElevM: number;
  maxElevM: number;
  elevationsM: number[];
}

export interface UrmiaDemData {
  meta: {
    city: string;
    crs?: string;
    source: string;
    attribution: string;
    fetchedAt: string;
    originLat: number;
    originLon: number;
    originUtmEasting?: number;
    originUtmNorthing?: number;
    originElevM: number;
    metersPerDegLat: number;
    metersPerDegLon: number;
    zoomInner?: number;
    zoomOuter?: number;
  };
  inner: UrmiaDemGrid;
  outer: UrmiaDemGrid;
}

export type SatelliteImageryMode = 'off' | 'sentinel2' | 'esri';

export const SATELLITE_IMAGERY_PROVIDERS: Record<
  Exclude<SatelliteImageryMode, 'off'>,
  { label: string; attribution: string; license: string; tileUrl: string }
> = {
  sentinel2: {
    label: 'Sentinel-2 (EOX)',
    attribution: 'Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2023)',
    license: 'CC BY 4.0',
    tileUrl: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg',
  },
  esri: {
    label: 'Esri World Imagery',
    attribution: 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics',
    license: 'Esri online attribution-only',
    tileUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  },
};

let _demData: UrmiaDemData | null = null;
let _loadingPromise: Promise<UrmiaDemData | null> | null = null;

export function setUrmiaDemData(data: UrmiaDemData | null): void {
  _demData = data;
}

export function getUrmiaDemData(): UrmiaDemData | null {
  return _demData;
}

export async function loadUrmiaDemData(): Promise<UrmiaDemData | null> {
  if (_demData) return _demData;
  if (_loadingPromise) return _loadingPromise;
  _loadingPromise = (async () => {
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch('/data/urmia_dem.json');
        if (!res.ok) {
          if (res.status >= 500 && i < 2) {
            await new Promise((r) => setTimeout(r, 350 * (i + 1)));
            continue;
          }
          _loadingPromise = null;
          return null;
        }
        const data = (await res.json()) as UrmiaDemData;
        if (data && data.inner?.elevationsM?.length > 0) {
          _demData = data;
          return data;
        }
        _loadingPromise = null;
        return null;
      } catch {
        if (i < 2) {
          await new Promise((r) => setTimeout(r, 350 * (i + 1)));
        }
      }
    }
    _loadingPromise = null;
    return null;
  })();
  return _loadingPromise;
}

/**
 * Exact piecewise-linear height sampling matching Three.js PlaneGeometry triangulation
 * (after rotateX(-Math.PI/2): tri1=(00,01,10) for wx+wz<=1, tri2=(01,11,10) for wx+wz>1).
 * Guarantees 0.000m vertical mismatch between physics, roads, buildings, and rendered DEM mesh!
 */
function sampleGridASL(grid: UrmiaDemGrid, x: number, z: number): number {
  const { minX, maxX, minZ, maxZ } = grid.bounds;
  const tx = Math.max(0, Math.min(1, (x - minX) / Math.max(1e-6, maxX - minX)));
  const tz = Math.max(0, Math.min(1, (z - minZ) / Math.max(1e-6, maxZ - minZ)));

  const fx = tx * (grid.cols - 1);
  const fz = tz * (grid.rows - 1);
  const c0 = Math.min(grid.cols - 1, Math.floor(fx));
  const r0 = Math.min(grid.rows - 1, Math.floor(fz));
  const c1 = Math.min(grid.cols - 1, c0 + 1);
  const r1 = Math.min(grid.rows - 1, r0 + 1);
  const wx = fx - c0;
  const wz = fz - r0;

  const h00 = grid.elevationsM[r0 * grid.cols + c0];
  const h10 = grid.elevationsM[r0 * grid.cols + c1];
  const h01 = grid.elevationsM[r1 * grid.cols + c0];
  const h11 = grid.elevationsM[r1 * grid.cols + c1];

  if (wx + wz <= 1) {
    return h00 + (h10 - h00) * wx + (h01 - h00) * wz;
  }
  return h11 + (h01 - h11) * (1 - wx) + (h10 - h11) * (1 - wz);
}

/**
 * True real-world elevation in meters above sea level (ASL) at local metric `(x, z)`.
 * Seamlessly blends the high-resolution inner city DEM into the outer Zagros DEM
 * near the city boundary so there is zero cliff step!
 */
export function getUrmiaElevationASL(x: number, z: number, dem: UrmiaDemData | null = _demData): number {
  if (!dem) return 0;
  const ib = dem.inner.bounds;
  const outerVal = sampleGridASL(dem.outer, x, z);

  // Distance inside inner bbox (>= 0 inside, negative outside)
  const dx = Math.min(x - ib.minX, ib.maxX - x);
  const dz = Math.min(z - ib.minZ, ib.maxZ - z);
  const margin = Math.min(dx, dz);

  if (margin <= 0) return outerVal;
  const innerVal = sampleGridASL(dem.inner, x, z);
  const BLEND_M = 280;
  if (margin >= BLEND_M) return innerVal;
  const t = margin / BLEND_M;
  const smooth = t * t * (3 - 2 * t);
  return outerVal + (innerVal - outerVal) * smooth;
}

/**
 * Local metric world Y coordinate relative to `originElevM` (central Urmia ≈ 1337m ASL -> y = 0).
 * Keeps Float32 precision high for rendering, physics, and cameras.
 */
export function getUrmiaTerrainHeight(x: number, z: number, dem: UrmiaDemData | null = _demData): number {
  if (!dem) return 0;
  return getUrmiaElevationASL(x, z, dem) - dem.meta.originElevM;
}

/**
 * Accurate unit surface normal via central finite differences (4m baseline).
 */
export function getUrmiaTerrainNormal(
  x: number,
  z: number,
  dem: UrmiaDemData | null = _demData
): { nx: number; ny: number; nz: number } {
  if (!dem) return { nx: 0, ny: 1, nz: 0 };
  const eps = 4.0;
  const hL = getUrmiaTerrainHeight(x - eps, z, dem);
  const hR = getUrmiaTerrainHeight(x + eps, z, dem);
  const hD = getUrmiaTerrainHeight(x, z - eps, dem);
  const hU = getUrmiaTerrainHeight(x, z + eps, dem);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { nx: nx / len, ny: ny / len, nz: nz / len };
}

function getOriginFromDem(dem: UrmiaDemData | null = _demData): GeoOrigin {
  if (!dem) return DEFAULT_URMIA_ORIGIN;
  if (dem.meta.originUtmEasting !== undefined && dem.meta.originUtmNorthing !== undefined) {
    return {
      lat: dem.meta.originLat,
      lon: dem.meta.originLon,
      utmEasting: dem.meta.originUtmEasting,
      utmNorthing: dem.meta.originUtmNorthing,
      epsg: dem.meta.crs ?? UTM_ZONE_38N_EPSG,
    };
  }
  return createGeoOrigin(dem.meta.originLat, dem.meta.originLon);
}

/**
 * Exact WGS84 / UTM Zone 38N (EPSG:32638) metric local projection.
 */
export function latLonToUrmiaLocal(
  lat: number,
  lon: number,
  dem: UrmiaDemData | null = _demData
): { x: number; z: number } {
  return latLonToLocalUtm38N(lat, lon, getOriginFromDem(dem));
}

export function urmiaLocalToLatLon(
  x: number,
  z: number,
  dem: UrmiaDemData | null = _demData
): { lat: number; lon: number } {
  return localUtm38NToLatLon(x, z, getOriginFromDem(dem));
}
