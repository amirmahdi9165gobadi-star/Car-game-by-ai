/**
 * Exact WGS84 / UTM Zone 38N (EPSG:32638) Projection & Geodesic Math
 *
 * Pure TypeScript, zero external dependencies. Used identically across:
 *  - GIS ingestion scripts (OSM vectors & DEM elevation grids)
 *  - Three.js 3D rendering & chunk streaming
 *  - Vehicle physics & collision meshes
 *  - In-game GIS Inspector & Geodesic Measurement Tool
 *  - Automated `node:test` accuracy verification
 *
 * Urmia, Iran lies at ~45.08° E (central meridian of UTM Zone 38N is 45.00° E),
 * giving sub-millimeter projection accuracy across the entire 25×21 km basin.
 *
 * Local world frame convention:
 *   +X = UTM Easting offset (meters East of origin)
 *   +Y = Elevation offset (meters above originElevM)
 *   -Z = UTM Northing offset (+Z is South, matching Three.js right-handed +X/+Y/+Z)
 *   1 world unit = 1.000 true meter
 */

export const WGS84_A = 6378137.0; // semi-major axis (m)
export const WGS84_F = 1 / 298.257223563; // flattening
export const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F; // eccentricity squared
export const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2); // second eccentricity squared

export const UTM_ZONE_38N_EPSG = 'EPSG:32638';
export const UTM_ZONE_38N_NUMBER = 38;
export const UTM_ZONE_38N_LON0 = 45.0; // central meridian in degrees
export const UTM_K0 = 0.9996;
export const UTM_FALSE_EASTING = 500000.0;

export interface UtmCoord {
  easting: number;
  northing: number;
  epsg: string;
}

export interface Wgs84Coord {
  lat: number;
  lon: number;
}

export interface GeoOrigin {
  lat: number;
  lon: number;
  utmEasting: number;
  utmNorthing: number;
  epsg: string;
}

export function wgs84ToUtm38N(latDeg: number, lonDeg: number): UtmCoord {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const lon0 = (UTM_ZONE_38N_LON0 * Math.PI) / 180;

  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const tanLat = Math.tan(lat);

  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = WGS84_EP2 * cosLat * cosLat;
  const A = cosLat * (lon - lon0);

  const e4 = WGS84_E2 * WGS84_E2;
  const e6 = e4 * WGS84_E2;
  const M =
    WGS84_A *
    ((1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * lat -
      ((3 * WGS84_E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * lat) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * lat) -
      ((35 * e6) / 3072) * Math.sin(6 * lat));

  const easting =
    UTM_FALSE_EASTING +
    UTM_K0 *
      N *
      (A +
        ((1 - T + C) * A * A * A) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * WGS84_EP2) * Math.pow(A, 5)) / 120);

  const northing =
    UTM_K0 *
    (M +
      N *
        tanLat *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * WGS84_EP2) * Math.pow(A, 6)) / 720));

  return { easting, northing, epsg: UTM_ZONE_38N_EPSG };
}

export function utm38NToWgs84(easting: number, northing: number): Wgs84Coord {
  const x = easting - UTM_FALSE_EASTING;
  const y = northing;

  const e4 = WGS84_E2 * WGS84_E2;
  const e6 = e4 * WGS84_E2;
  const e1 = (1 - Math.sqrt(1 - WGS84_E2)) / (1 + Math.sqrt(1 - WGS84_E2));

  const M = y / UTM_K0;
  const mu = M / (WGS84_A * (1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256));

  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
    ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
    ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu);

  const sinPhi1 = Math.sin(phi1);
  const cosPhi1 = Math.cos(phi1);
  const tanPhi1 = Math.tan(phi1);

  const N1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi1 * sinPhi1);
  const T1 = tanPhi1 * tanPhi1;
  const C1 = WGS84_EP2 * cosPhi1 * cosPhi1;
  const R1 = (WGS84_A * (1 - WGS84_E2)) / Math.pow(1 - WGS84_E2 * sinPhi1 * sinPhi1, 1.5);
  const D = x / (N1 * UTM_K0);

  const latRad =
    phi1 -
    ((N1 * tanPhi1) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * WGS84_EP2) * Math.pow(D, 4)) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * WGS84_EP2 - 3 * C1 * C1) * Math.pow(D, 6)) /
          720);

  const lon0 = (UTM_ZONE_38N_LON0 * Math.PI) / 180;
  const lonRad =
    lon0 +
    (D -
      ((1 + 2 * T1 + C1) * Math.pow(D, 3)) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * WGS84_EP2 + 24 * T1 * T1) * Math.pow(D, 5)) / 120) /
      cosPhi1;

  return {
    lat: (latRad * 180) / Math.PI,
    lon: (lonRad * 180) / Math.PI,
  };
}

export function createGeoOrigin(lat: number, lon: number): GeoOrigin {
  const utm = wgs84ToUtm38N(lat, lon);
  return {
    lat,
    lon,
    utmEasting: utm.easting,
    utmNorthing: utm.northing,
    epsg: UTM_ZONE_38N_EPSG,
  };
}

export const DEFAULT_URMIA_ORIGIN: GeoOrigin = createGeoOrigin(37.545, 45.0805);

export function latLonToLocalUtm38N(
  lat: number,
  lon: number,
  origin: GeoOrigin = DEFAULT_URMIA_ORIGIN
): { x: number; z: number } {
  const utm = wgs84ToUtm38N(lat, lon);
  return {
    x: utm.easting - origin.utmEasting,
    z: -(utm.northing - origin.utmNorthing),
  };
}

export function localUtm38NToLatLon(
  x: number,
  z: number,
  origin: GeoOrigin = DEFAULT_URMIA_ORIGIN
): Wgs84Coord {
  return utm38NToWgs84(origin.utmEasting + x, origin.utmNorthing - z);
}

export function localToUtm38N(
  x: number,
  z: number,
  origin: GeoOrigin = DEFAULT_URMIA_ORIGIN
): UtmCoord {
  return {
    easting: origin.utmEasting + x,
    northing: origin.utmNorthing - z,
    epsg: UTM_ZONE_38N_EPSG,
  };
}

/**
 * Great-circle Haversine geodesic distance in meters on WGS84 mean sphere (6371008.8m).
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371008.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/**
 * Forward azimuth bearing (0 = North, 90 = East, 180 = South, 270 = West).
 */
export function geodesicBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLon);
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}
