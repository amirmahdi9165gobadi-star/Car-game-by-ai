#!/usr/bin/env node
/**
 * Repeatable OpenStreetMap -> Project Titan Full Real Urmia City GIS Pipeline
 *
 * Fetches ALL drivable asphalt roads, alleys, link ramps, roundabouts, bridges,
 * waterways (including Shahr Chay river), water polygons, building footprints,
 * parks, surface parkings, landuse zones, traffic signals, zebra crossings,
 * bus stops, and POIs across urban Urmia directly from the official
 * OpenStreetMap API v0.6 (ODbL 1.0, © OpenStreetMap contributors).
 *
 * Uses per-tile disk caching under scripts/data/tiles/ so large fetches are
 * fast, gentle on OSM servers, and cleanly resumable.
 *
 * Usage:
 *   node scripts/fetch-urmia-osm.mjs [--force]
 */

import fs from 'node:fs';
import path from 'node:path';

const CONFIG_PATH = path.resolve('scripts/urmia-config.json');
const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));

const ORIGIN_LAT = config.originLat;
const ORIGIN_LON = config.originLon;

// Configurable urban Urmia bbox loaded from scripts/urmia-config.json
// Expand or shift the city by editing scripts/urmia-config.json and re-running
// both `node scripts/fetch-urmia-osm.mjs` and `node scripts/fetch-urmia-dem.mjs`.
const BBOX = config.bbox;

const COLS = config.osmTiles?.cols ?? 7;
const ROWS = config.osmTiles?.rows ?? 6;

// Exact WGS84 / UTM Zone 38N (EPSG:32638) Transverse Mercator projection
// Identical to src/world/geoProjection.ts — sub-millimeter precision across Urmia!
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
const UTM_K0 = 0.9996;
const UTM_LON0_RAD = (45.0 * Math.PI) / 180;
const UTM_FALSE_EASTING = 500000.0;

function wgs84ToUtm38N(latDeg, lonDeg) {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const tanLat = Math.tan(lat);
  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = WGS84_EP2 * cosLat * cosLat;
  const A = cosLat * (lon - UTM_LON0_RAD);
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
  return { easting, northing };
}

const ORIGIN_UTM = wgs84ToUtm38N(ORIGIN_LAT, ORIGIN_LON);
const METERS_PER_DEG_LAT = 110990;
const METERS_PER_DEG_LON = 111320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

function round1(v) {
  return Math.round(v * 10) / 10;
}

function project(lat, lon) {
  const utm = wgs84ToUtm38N(lat, lon);
  return [
    round1(utm.easting - ORIGIN_UTM.easting),
    round1(-(utm.northing - ORIGIN_UTM.northing)),
  ];
}

// Clip range in exact UTM 38N local projected meters
const nwLocal = project(BBOX.maxLat, BBOX.minLon);
const seLocal = project(BBOX.minLat, BBOX.maxLon);
const BOUND_MIN_X = nwLocal[0];
const BOUND_MAX_X = seLocal[0];
const BOUND_MIN_Z = nwLocal[1];
const BOUND_MAX_Z = seLocal[1];

const TILE_CACHE_DIR = path.resolve('scripts/data/tiles');
const OUT_FILE = path.resolve('public/data/urmia_city.json');

const ROAD_WIDTHS = {
  motorway: 18,
  motorway_link: 9.0,
  trunk: 16,
  trunk_link: 8.5,
  primary: 15,
  primary_link: 8.0,
  secondary: 13,
  secondary_link: 7.5,
  tertiary: 10.5,
  tertiary_link: 6.5,
  unclassified: 8.5,
  residential: 7.5,
  living_street: 6.0,
  service: 5.0,
  pedestrian: 5.5,
  track: 4.5,
  road: 7.0,
};

const ALLOWED_HIGHWAYS = new Set(Object.keys(ROAD_WIDTHS));

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchTile(minLon, minLat, maxLon, maxLat, attempt = 1) {
  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${minLon.toFixed(5)},${minLat.toFixed(5)},${maxLon.toFixed(5)},${maxLat.toFixed(5)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'ProjectTitanUrmiaCityBuilder/2.0 (https://car.t-site.ir)',
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    if (attempt < 4) {
      await sleep(1600 * attempt);
      return fetchTile(minLon, minLat, maxLon, maxLat, attempt + 1);
    }
    throw new Error(`OSM API HTTP ${res.status} for bbox ${url}`);
  }
  return res.json();
}

function polygonArea2D(pts) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    area += x1 * z2 - x2 * z1;
  }
  return area * 0.5;
}

function pointToSegmentDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function dedupePolyline(pts, minStep = 0.4) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) >= minStep) {
      out.push(pts[i]);
    }
  }
  const last = pts[pts.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last[0] - tail[0], last[1] - tail[1]) >= 0.1 || out.length < 2) {
    out.push(last);
  }
  return out;
}

function simplifyPolyline(pts, tolerance = 0.25) {
  if (pts.length <= 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1];
    const p = pts[i];
    const b = pts[i + 1];
    const d = pointToSegmentDist(p[0], p[1], a[0], a[1], b[0], b[1]);
    if (d >= tolerance) out.push(p);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Liang-Barsky segment clip against the playable bbox rectangle.
 */
function clipSegment(ax, az, bx, bz, minX, maxX, minZ, maxZ) {
  const dx = bx - ax;
  const dz = bz - az;
  let t0 = 0;
  let t1 = 1;
  const checks = [
    [-dx, ax - minX],
    [dx, maxX - ax],
    [-dz, az - minZ],
    [dz, maxZ - az],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  return [
    [round1(ax + t0 * dx), round1(az + t0 * dz)],
    [round1(ax + t1 * dx), round1(az + t1 * dz)],
  ];
}

/**
 * Clips a polyline into contiguous inside-bbox sub-polylines.
 */
function clipPolylineToBbox(pts, minX, maxX, minZ, maxZ) {
  const chains = [];
  let current = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const clipped = clipSegment(ax, az, bx, bz, minX, maxX, minZ, maxZ);
    if (!clipped) {
      if (current && current.length >= 2) chains.push(current);
      current = null;
      continue;
    }
    const [s, e] = clipped;
    if (!current) {
      current = [s, e];
    } else {
      const tail = current[current.length - 1];
      if (Math.hypot(tail[0] - s[0], tail[1] - s[1]) < 0.8) {
        current.push(e);
      } else {
        if (current.length >= 2) chains.push(current);
        current = [s, e];
      }
    }
  }
  if (current && current.length >= 2) chains.push(current);
  return chains;
}

function insideBbox(x, z, margin = 0) {
  return (
    x >= BOUND_MIN_X - margin &&
    x <= BOUND_MAX_X + margin &&
    z >= BOUND_MIN_Z - margin &&
    z <= BOUND_MAX_Z + margin
  );
}

function parseNumberTag(val) {
  if (!val) return null;
  const m = String(val).match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function hashId(num) {
  let h = Math.abs(Math.trunc(num)) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

function classifyBuildingArchetype(tags, areaM2, levels) {
  const b = (tags.building || 'yes').toLowerCase();
  const amenity = (tags.amenity || '').toLowerCase();
  const shop = tags.shop || '';
  if (amenity === 'place_of_worship' || b === 'mosque' || b === 'church') return 'religious';
  if (b === 'school' || b === 'university' || amenity === 'school' || amenity === 'university') return 'education';
  if (b === 'hospital' || amenity === 'hospital' || amenity === 'clinic') return 'medical';
  if (b === 'commercial' || b === 'retail' || b === 'office' || shop) return 'commercial';
  if (b === 'public' || b === 'civic' || b === 'government' || amenity === 'townhall' || amenity === 'bank') return 'public';
  if (b === 'garage' || b === 'parking' || amenity === 'parking') return 'parking';
  if (b === 'apartments' || levels >= 4) return 'apartment';
  if (b === 'house' || b === 'detached' || areaM2 < 140) return 'house';
  if (areaM2 > 420) return 'commercial';
  return 'residential';
}

function estimateBuildingHeight(archetype, areaM2, osmId, tags) {
  const hTag = parseNumberTag(tags.height);
  if (hTag && hTag >= 2.2 && hTag <= 160) {
    const lv = parseNumberTag(tags['building:levels']) ?? Math.max(1, Math.round(hTag / 3.2));
    return { height: round1(hTag), levels: Math.round(lv), source: 'osm_height' };
  }
  const lvTag = parseNumberTag(tags['building:levels']);
  if (lvTag && lvTag >= 1 && lvTag <= 45) {
    const levels = Math.round(lvTag);
    return { height: round1(levels * 3.15 + 0.5), levels, source: 'osm_levels' };
  }
  const r = hashId(osmId);
  let levels = 2;
  switch (archetype) {
    case 'religious':
      return { height: 11.5, levels: 2, source: 'estimated' };
    case 'education':
    case 'medical':
    case 'public':
      levels = r > 0.5 ? 3 : 2;
      break;
    case 'parking':
      levels = 1;
      break;
    case 'apartment':
      levels = 4 + Math.floor(r * 3);
      break;
    case 'commercial':
      levels = areaM2 > 500 ? 4 + Math.floor(r * 3) : 2 + Math.floor(r * 3);
      break;
    case 'house':
      levels = r > 0.62 ? 2 : 1;
      break;
    default:
      levels = areaM2 > 220 ? 3 + Math.floor(r * 2) : 2 + Math.floor(r * 2);
      break;
  }
  return { height: round1(levels * 3.1 + 0.4), levels, source: 'estimated' };
}

async function fetchOrLoadTiles(force) {
  fs.mkdirSync(TILE_CACHE_DIR, { recursive: true });
  const dLat = (BBOX.maxLat - BBOX.minLat) / ROWS;
  const dLon = (BBOX.maxLon - BBOX.minLon) / COLS;

  const jobs = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      jobs.push({ r, c, minLat: BBOX.minLat + r * dLat, maxLat: BBOX.minLat + (r + 1) * dLat, minLon: BBOX.minLon + c * dLon, maxLon: BBOX.minLon + (c + 1) * dLon });
    }
  }

  console.log(`Preparing ${jobs.length} real OSM tiles (${COLS}x${ROWS}) for FULL urban Urmia...`);
  const nodesMap = new Map();
  const waysMap = new Map();

  let done = 0;
  const CONCURRENCY = 2;
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < jobs.length) {
      const job = jobs[nextIdx++];
      const cachePath = path.join(TILE_CACHE_DIR, `urmia_full_r${job.r}_c${job.c}.json`);
      let tileData;
      if (!force && fs.existsSync(cachePath)) {
        tileData = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      } else {
        tileData = await fetchTile(job.minLon, job.minLat, job.maxLon, job.maxLat);
        fs.writeFileSync(cachePath, JSON.stringify({ elements: tileData.elements || [] }));
        await sleep(220);
      }
      const els = tileData.elements || [];
      for (const el of els) {
        if (el.type === 'node') nodesMap.set(el.id, el);
        else if (el.type === 'way') waysMap.set(el.id, el);
      }
      done++;
      if (done % 6 === 0 || done === jobs.length) {
        console.log(`  Progress: ${done}/${jobs.length} tiles (${nodesMap.size} unique nodes, ${waysMap.size} unique ways)`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  return { nodesMap, waysMap };
}

async function main() {
  const force = process.argv.includes('--force');
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });

  const { nodesMap, waysMap } = await fetchOrLoadTiles(force);

  const nodeRoadDegree = new Map();
  const roads = [];
  const parks = [];
  const landuses = [];
  const waterways = [];
  const waterPolygons = [];
  const parkings = [];
  const buildings = [];
  const pois = [];
  const signals = [];
  const crossings = [];
  const busStops = [];

  for (const w of waysMap.values()) {
    const tags = w.tags || {};
    if (!Array.isArray(w.nodes) || w.nodes.length < 2) continue;

    const rawPts = [];
    for (const nid of w.nodes) {
      const n = nodesMap.get(nid);
      if (!n) continue;
      rawPts.push(project(n.lat, n.lon));
    }
    if (rawPts.length < 2) continue;

    // 1. ALL asphalt roads, alleys, link ramps, roundabouts, bridges
    if (tags.highway && ALLOWED_HIGHWAYS.has(tags.highway)) {
      const kind = tags.highway;
      const isBridge = tags.bridge === 'yes' || Number(tags.layer || 0) > 0;
      const isRoundabout = tags.junction === 'roundabout';
      const oneway = tags.oneway === 'yes' || tags.oneway === '1' || isRoundabout;
      const rawWidthTag = parseNumberTag(tags.width);
      const rawLanesTag = parseNumberTag(tags.lanes);
      const lanes =
        rawLanesTag ??
        (kind === 'primary' || kind === 'trunk' || kind === 'motorway'
          ? 4
          : kind === 'secondary'
          ? 3
          : kind === 'tertiary'
          ? 2
          : 1);
      let widthSource = 'class_estimate';
      let width = ROAD_WIDTHS[kind];
      if (rawWidthTag && rawWidthTag >= 2.5 && rawWidthTag <= 60) {
        width = Math.max(4.0, rawWidthTag);
        widthSource = 'osm_width';
      } else if (rawLanesTag && rawLanesTag >= 1 && rawLanesTag <= 10) {
        width = Math.max(4.2, Math.round(rawLanesTag) * 3.35 + (isBridge ? 0.6 : 0.8));
        widthSource = 'osm_lanes';
      }
      const dataTier = widthSource === 'osm_width' ? 'verified' : 'partial';

      const chains = clipPolylineToBbox(rawPts, BOUND_MIN_X, BOUND_MAX_X, BOUND_MIN_Z, BOUND_MAX_Z);
      chains.forEach((chain, cIdx) => {
        const cleaned = simplifyPolyline(dedupePolyline(chain, 0.3), 0.10);
        if (cleaned.length < 2) return;
        roads.push({
          id: cIdx === 0 ? w.id : w.id * 10 + cIdx,
          kind,
          name: tags.name || tags['name:fa'] || '',
          oneway,
          lanes: Math.min(6, Math.round(lanes)),
          width: round1(width),
          widthSource,
          dataTier,
          roundabout: isRoundabout,
          bridge: isBridge,
          surface: tags.surface || (kind === 'track' ? 'dirt' : 'asphalt'),
          pts: cleaned,
          nodeIds: cIdx === 0 ? w.nodes : [],
        });
      });
      for (const nid of w.nodes) {
        nodeRoadDegree.set(nid, (nodeRoadDegree.get(nid) || 0) + 1);
      }
      continue;
    }

    const isClosed = w.nodes[0] === w.nodes[w.nodes.length - 1] && rawPts.length >= 4;

    // 2. Buildings
    if (tags.building && isClosed) {
      const ring = rawPts.slice(0, -1);
      const areaAbs = Math.abs(polygonArea2D(ring));
      if (areaAbs < 14 || areaAbs > 40000) continue;
      const ordered = polygonArea2D(ring) < 0 ? [...ring].reverse() : ring;
      let cx = 0;
      let cz = 0;
      for (const [px, pz] of ordered) {
        cx += px;
        cz += pz;
      }
      cx /= ordered.length;
      cz /= ordered.length;
      if (!insideBbox(cx, cz, 40)) continue;

      const tempLevels = parseNumberTag(tags['building:levels']) ?? 2;
      const archetype = classifyBuildingArchetype(tags, areaAbs, tempLevels);
      const { height, levels, source } = estimateBuildingHeight(archetype, areaAbs, w.id, tags);
      buildings.push({
        id: w.id,
        name: tags.name || tags['name:fa'] || '',
        archetype,
        buildingTag: tags.building,
        amenity: tags.amenity || '',
        height,
        levels,
        heightSource: source,
        dataTier: source === 'estimated' ? 'partial' : 'verified',
        roofShape: tags['roof:shape'] || 'flat',
        area: Math.round(areaAbs),
        cx: round1(cx),
        cz: round1(cz),
        pts: ordered,
      });
      continue;
    }

    // 3. Parks & Green Spaces
    if (
      isClosed &&
      (tags.leisure === 'park' ||
        tags.leisure === 'garden' ||
        tags.landuse === 'grass' ||
        tags.landuse === 'forest' ||
        tags.landuse === 'recreation_ground')
    ) {
      const ring = rawPts.slice(0, -1);
      if (Math.abs(polygonArea2D(ring)) > 40) {
        const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
        const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
        if (insideBbox(cx, cz, 120)) {
          parks.push({
            id: w.id,
            name: tags.name || '',
            kind: tags.leisure || tags.landuse,
            pts: simplifyPolyline(polygonArea2D(ring) < 0 ? [...ring].reverse() : ring, 0.35),
          });
        }
      }
      continue;
    }

    // 4. Water Polygons (Riverbanks, park lakes, ponds, reservoirs)
    if (
      isClosed &&
      (tags.natural === 'water' ||
        tags.waterway === 'riverbank' ||
        tags.landuse === 'reservoir' ||
        tags.landuse === 'basin')
    ) {
      const ring = rawPts.slice(0, -1);
      if (Math.abs(polygonArea2D(ring)) > 35) {
        const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
        const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
        if (insideBbox(cx, cz, 150)) {
          waterPolygons.push({
            id: w.id,
            name: tags.name || '',
            kind: tags.water || tags.waterway || tags.natural || 'water',
            pts: simplifyPolyline(polygonArea2D(ring) < 0 ? [...ring].reverse() : ring, 0.35),
          });
        }
      }
      continue;
    }

    // 5. Surface Parking Lots
    if (isClosed && tags.amenity === 'parking') {
      const ring = rawPts.slice(0, -1);
      if (Math.abs(polygonArea2D(ring)) > 40) {
        const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
        const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
        if (insideBbox(cx, cz, 80)) {
          parkings.push({
            id: w.id,
            name: tags.name || '',
            pts: simplifyPolyline(polygonArea2D(ring) < 0 ? [...ring].reverse() : ring, 0.35),
          });
        }
      }
      continue;
    }

    // 6. Waterways (Shahr Chay river, canals, streams, drains)
    if (
      tags.waterway === 'river' ||
      tags.waterway === 'stream' ||
      tags.waterway === 'canal' ||
      tags.waterway === 'drain'
    ) {
      const chains = clipPolylineToBbox(rawPts, BOUND_MIN_X, BOUND_MAX_X, BOUND_MIN_Z, BOUND_MAX_Z);
      const wwWidth =
        tags.waterway === 'river'
          ? 24
          : tags.waterway === 'canal'
          ? 6.5
          : tags.waterway === 'drain'
          ? 4.0
          : 4.5;
      chains.forEach((chain, cIdx) => {
        const cleaned = simplifyPolyline(dedupePolyline(chain, 0.8), 0.3);
        if (cleaned.length < 2) return;
        waterways.push({
          id: cIdx === 0 ? w.id : w.id * 10 + cIdx,
          name: tags.name || tags['name:fa'] || '',
          kind: tags.waterway,
          width: wwWidth,
          pts: cleaned,
        });
      });
      continue;
    }

    // 7. Urban Landuse zones for subtle realistic district ground coloring
    if (
      isClosed &&
      (tags.landuse === 'commercial' ||
        tags.landuse === 'retail' ||
        tags.landuse === 'industrial' ||
        tags.landuse === 'cemetery' ||
        tags.landuse === 'military')
    ) {
      const ring = rawPts.slice(0, -1);
      if (Math.abs(polygonArea2D(ring)) > 400) {
        const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
        const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
        if (insideBbox(cx, cz, 120)) {
          landuses.push({
            id: w.id,
            name: tags.name || '',
            kind: tags.landuse,
            pts: simplifyPolyline(polygonArea2D(ring) < 0 ? [...ring].reverse() : ring, 0.6),
          });
        }
      }
    }
  }

  // Extract node features: Signals, Zebra Crossings, Bus Stops, POIs
  for (const n of nodesMap.values()) {
    const tags = n.tags || {};
    const [x, z] = project(n.lat, n.lon);
    if (!insideBbox(x, z, 20)) continue;

    if (tags.highway === 'traffic_signals') {
      signals.push([x, z]);
    } else if (tags.highway === 'crossing') {
      crossings.push([x, z]);
    } else if (tags.highway === 'bus_stop' || tags.public_transport === 'platform') {
      busStops.push([x, z]);
    }

    if (
      tags.name &&
      (tags.amenity === 'place_of_worship' ||
        tags.amenity === 'fuel' ||
        tags.amenity === 'school' ||
        tags.amenity === 'university' ||
        tags.amenity === 'hospital' ||
        tags.amenity === 'marketplace' ||
        tags.historic ||
        tags.tourism === 'attraction' ||
        tags.place === 'neighbourhood' ||
        tags.place === 'suburb' ||
        tags.place === 'square')
    ) {
      pois.push({
        id: n.id,
        name: tags.name,
        kind: tags.historic || tags.tourism || tags.amenity || tags.place || 'poi',
        x,
        z,
      });
    }
  }

  // Cul-de-sac detection
  let culDeSacs = 0;
  for (const r of roads) {
    if (r.nodeIds.length >= 2) {
      const first = r.nodeIds[0];
      const last = r.nodeIds[r.nodeIds.length - 1];
      if (nodeRoadDegree.get(first) === 1 || nodeRoadDegree.get(last) === 1) culDeSacs++;
    }
    delete r.nodeIds;
  }

  // Fast spatial-bucket road overlap validation for buildings
  const CELL = 40;
  const roadGrid = new Map();
  for (const r of roads) {
    const halfW = r.width * 0.5;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i];
      const [bx, bz] = r.pts[i + 1];
      const minGX = Math.floor((Math.min(ax, bx) - halfW - 2) / CELL);
      const maxGX = Math.floor((Math.max(ax, bx) + halfW + 2) / CELL);
      const minGZ = Math.floor((Math.min(az, bz) - halfW - 2) / CELL);
      const maxGZ = Math.floor((Math.max(az, bz) + halfW + 2) / CELL);
      const seg = [ax, az, bx, bz, halfW];
      for (let gx = minGX; gx <= maxGX; gx++) {
        for (let gz = minGZ; gz <= maxGZ; gz++) {
          const k = `${gx},${gz}`;
          let arr = roadGrid.get(k);
          if (!arr) {
            arr = [];
            roadGrid.set(k, arr);
          }
          arr.push(seg);
        }
      }
    }
  }

  const validBuildings = [];
  let roadOverlapSkipped = 0;
  for (const b of buildings) {
    const gx = Math.floor(b.cx / CELL);
    const gz = Math.floor(b.cz / CELL);
    const segs = roadGrid.get(`${gx},${gz}`);
    let overlaps = false;
    if (segs) {
      for (let i = 0; i < segs.length; i++) {
        const [ax, az, bx, bz, halfW] = segs[i];
        const d = pointToSegmentDist(b.cx, b.cz, ax, az, bx, bz);
        if (d < Math.max(1.8, halfW - 0.8)) {
          overlaps = true;
          break;
        }
      }
    }
    if (overlaps) roadOverlapSkipped++;
    else validBuildings.push(b);
  }

  // Real verified iconic Urmia landmarks inside the full bbox
  const landmarkDefs = [
    { id: 'mafi_center', name: 'محله مافی ارومیه', kind: 'neighbourhood', lat: 37.5422566, lon: 45.0828606 },
    { id: 'se_gonbad', name: 'سه گنبد ارومیه', kind: 'monument', lat: 37.5432276, lon: 45.0763912 },
    { id: 'jameh_mosque', name: 'مسجد جامع ارومیه', kind: 'mosque', lat: 37.5509359, lon: 45.0756813 },
    { id: 'velayat_square', name: 'میدان ولایت فقیه', kind: 'square', lat: 37.5529224, lon: 45.0761335 },
    { id: 'enghelab_square', name: 'میدان انقلاب (ایالت)', kind: 'square', lat: 37.5438721, lon: 45.0647586 },
    { id: 'khayyam_square', name: 'فلکه خیام ارومیه', kind: 'square', lat: 37.5424531, lon: 45.0704241 },
    { id: 'emam_hossein_square', name: 'میدان امام حسین', kind: 'square', lat: 37.5491492, lon: 45.0662345 },
    { id: 'beheshti_square', name: 'میدان بهشتی', kind: 'square', lat: 37.5611771, lon: 45.0644995 },
    { id: 'egg_park', name: 'پارک تخم مرغی ارومیه', kind: 'park', lat: 37.5557409, lon: 45.0200921 },
    { id: 'ellar_baghi_park', name: 'پارک ائللر باغی', kind: 'park', lat: 37.5364412, lon: 45.0977982 },
    { id: 'daneshkadeh_blvd', name: 'بلوار دانشکده', kind: 'boulevard', lat: 37.5341213, lon: 45.0417085 },
    { id: 'molavi_st', name: 'خیابان مولوی', kind: 'street', lat: 37.5258405, lon: 45.0589460 },
  ];
  const landmarks = landmarkDefs.map((lm) => {
    const [x, z] = project(lm.lat, lm.lon);
    return { id: lm.id, name: lm.name, kind: lm.kind, lat: lm.lat, lon: lm.lon, x, z };
  });

  // Compute honest stats breakdown
  const withOsmHeight = validBuildings.filter((b) => b.heightSource === 'osm_height').length;
  const withOsmLevels = validBuildings.filter((b) => b.heightSource === 'osm_levels').length;
  const withEstimated = validBuildings.filter((b) => b.heightSource === 'estimated').length;
  const roadsWidthOsm = roads.filter((r) => r.widthSource === 'osm_width').length;
  const roadsWidthLanes = roads.filter((r) => r.widthSource === 'osm_lanes').length;
  const roadsWidthEst = roads.filter((r) => r.widthSource === 'class_estimate').length;
  let totalRoadLengthM = 0;
  for (const r of roads) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      totalRoadLengthM += Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]);
    }
  }
  const uniqueStreetNames = [...new Set(roads.map((r) => r.name).filter(Boolean))];
  const roundabouts = roads.filter((r) => r.roundabout).length;
  const bridges = roads.filter((r) => r.bridge).length;
  const onewayCount = roads.filter((r) => r.oneway).length;
  const narrowAlleys = roads.filter((r) => r.kind === 'living_street' || r.kind === 'service' || r.width <= 7.0).length;
  const linkRoads = roads.filter((r) => r.kind.endsWith('_link')).length;

  const output = {
    meta: {
      city: 'Urmia, Iran (ارومیه کامل)',
      crs: 'EPSG:32638',
      source: 'OpenStreetMap API v0.6 — ODbL 1.0 © OpenStreetMap contributors',
      originLat: ORIGIN_LAT,
      originLon: ORIGIN_LON,
      originUtmEasting: Number(ORIGIN_UTM.easting.toFixed(3)),
      originUtmNorthing: Number(ORIGIN_UTM.northing.toFixed(3)),
      metersPerDegLat: METERS_PER_DEG_LAT,
      metersPerDegLon: Number(METERS_PER_DEG_LON.toFixed(2)),
      bbox: BBOX,
      bounds: {
        minX: BOUND_MIN_X,
        maxX: BOUND_MAX_X,
        minZ: BOUND_MIN_Z,
        maxZ: BOUND_MAX_Z,
      },
      widthMeters: Math.round(BOUND_MAX_X - BOUND_MIN_X),
      depthMeters: Math.round(BOUND_MAX_Z - BOUND_MIN_Z),
      stats: {
        roads: roads.length,
        totalRoadLengthKm: Number((totalRoadLengthM / 1000).toFixed(2)),
        roadsWidthOsm,
        roadsWidthLanes,
        roadsWidthEstimated: roadsWidthEst,
        uniqueNamedStreets: uniqueStreetNames.length,
        narrowAlleys,
        linkRoads,
        onewayRoads: onewayCount,
        roundabouts,
        bridges,
        culDeSacs,
        buildings: validBuildings.length,
        buildingsSkippedRoadOverlap: roadOverlapSkipped,
        buildingsOsmHeight: withOsmHeight,
        buildingsOsmLevels: withOsmLevels,
        buildingsEstimatedHeight: withEstimated,
        parks: parks.length,
        landuses: landuses.length,
        parkings: parkings.length,
        waterways: waterways.length,
        waterPolygons: waterPolygons.length,
        trafficSignals: signals.length,
        crossings: crossings.length,
        busStops: busStops.length,
        pois: pois.length,
      },
      sampleNamedStreets: uniqueStreetNames.slice(0, 45),
    },
    landmarks,
    roads,
    buildings: validBuildings,
    parks,
    landuses,
    parkings,
    waterways,
    waterPolygons,
    signals,
    crossings,
    busStops,
    pois,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(output));
  const mb = (fs.statSync(OUT_FILE).size / (1024 * 1024)).toFixed(2);
  console.log('\n=== FULL REAL URMIA CITY GIS BUILD COMPLETE ===');
  console.log(`Output: ${OUT_FILE} (${mb} MB)`);
  console.log('Span:', `${output.meta.widthMeters}m x ${output.meta.depthMeters}m`);
  console.log('Bounds:', JSON.stringify(output.meta.bounds));
  console.log('Stats:', JSON.stringify(output.meta.stats, null, 2));
  console.log('Landmarks:', landmarks.map((l) => `${l.name} (${l.x}, ${l.z})`).join(' | '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
