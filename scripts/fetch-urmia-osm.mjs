#!/usr/bin/env node
/**
 * Repeatable OpenStreetMap -> Project Titan Real Urmia City GIS Pipeline
 *
 * Fetches real street, alley, building footprint, park, waterway, parking,
 * and landmark data directly from the official OpenStreetMap API v0.6
 * (ODbL 1.0, © OpenStreetMap contributors), projects lat/lon to exact
 * 1:1 metric Three.js coordinates (meters), validates road/building integrity,
 * and writes compact runtime data to public/data/urmia_city.json.
 *
 * Usage:
 *   node scripts/fetch-urmia-osm.mjs [--force]
 */

import fs from 'node:fs';
import path from 'node:path';

const ORIGIN_LAT = 37.5450;
const ORIGIN_LON = 45.0805;

// Real Urmia coverage bbox (covers Mafi neighborhood, Se Gonbad, Jameh Mosque,
// Velayat-e Faqih Sq, Resalat Blvd, Dastgheib Blvd, Imam/Modares east corridor,
// and adjacent residential alleys — approx 1.56km N-S x 1.50km E-W at 1:1 metric scale)
const BBOX = {
  minLat: 37.5390,
  maxLat: 37.5535,
  minLon: 45.0725,
  maxLon: 45.0905,
};

const COLS = 4; // 0.0045 deg lon each (~397m)
const ROWS = 3; // 0.00483 deg lat each (~536m)

const METERS_PER_DEG_LAT = 110990;
const METERS_PER_DEG_LON = 111320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

function project(lat, lon) {
  return [
    Number(((lon - ORIGIN_LON) * METERS_PER_DEG_LON).toFixed(2)),
    Number((-(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT).toFixed(2)),
  ];
}

const RAW_CACHE_DIR = path.resolve('scripts/data');
const RAW_CACHE_FILE = path.join(RAW_CACHE_DIR, 'urmia_osm_raw.json');
const OUT_FILE = path.resolve('public/data/urmia_city.json');

const ROAD_WIDTHS = {
  motorway: 18,
  trunk: 16,
  primary: 15,
  secondary: 13,
  tertiary: 10.5,
  unclassified: 8.5,
  residential: 7.5,
  living_street: 6.2,
  service: 5.0,
  pedestrian: 6.0,
  track: 4.5,
};

const ALLOWED_HIGHWAYS = new Set(Object.keys(ROAD_WIDTHS));

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchTile(minLon, minLat, maxLon, maxLat, attempt = 1) {
  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${minLon.toFixed(5)},${minLat.toFixed(5)},${maxLon.toFixed(5)},${maxLat.toFixed(5)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'ProjectTitanUrmiaCityBuilder/1.0 (https://car.t-site.ir)',
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    if (attempt < 3) {
      await sleep(1500 * attempt);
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
    return { height: Number(hTag.toFixed(1)), levels: Math.round(lv), source: 'osm_height' };
  }
  const lvTag = parseNumberTag(tags['building:levels']);
  if (lvTag && lvTag >= 1 && lvTag <= 45) {
    const levels = Math.round(lvTag);
    return { height: Number((levels * 3.15 + 0.5).toFixed(1)), levels, source: 'osm_levels' };
  }
  // Honest deterministic regional estimate (explicitly marked 'estimated')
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
      levels = 4 + Math.floor(r * 3); // 4..6 floors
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
  return { height: Number((levels * 3.1 + 0.4).toFixed(1)), levels, source: 'estimated' };
}

function insideBbox(x, z, halfW, halfH) {
  return Math.abs(x) <= halfW && Math.abs(z) <= halfH;
}

async function main() {
  const force = process.argv.includes('--force');
  fs.mkdirSync(RAW_CACHE_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });

  const nodesMap = new Map();
  const waysMap = new Map();

  if (!force && fs.existsSync(RAW_CACHE_FILE)) {
    console.log('Loading cached OSM raw tiles:', RAW_CACHE_FILE);
    const cached = JSON.parse(fs.readFileSync(RAW_CACHE_FILE, 'utf8'));
    for (const el of cached.elements) {
      if (el.type === 'node') nodesMap.set(el.id, el);
      else if (el.type === 'way') waysMap.set(el.id, el);
    }
  } else {
    console.log(`Fetching ${ROWS * COLS} real OSM tiles for Urmia, Iran...`);
    const dLat = (BBOX.maxLat - BBOX.minLat) / ROWS;
    const dLon = (BBOX.maxLon - BBOX.minLon) / COLS;
    let idx = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        idx++;
        const minLat = BBOX.minLat + r * dLat;
        const maxLat = minLat + dLat;
        const minLon = BBOX.minLon + c * dLon;
        const maxLon = minLon + dLon;
        process.stdout.write(`  Tile ${idx}/${ROWS * COLS} [${minLat.toFixed(4)}..${maxLat.toFixed(4)}, ${minLon.toFixed(4)}..${maxLon.toFixed(4)}] ... `);
        const data = await fetchTile(minLon, minLat, maxLon, maxLat);
        const els = data.elements || [];
        let nAdded = 0;
        let wAdded = 0;
        for (const el of els) {
          if (el.type === 'node') {
            if (!nodesMap.has(el.id)) nAdded++;
            nodesMap.set(el.id, el);
          } else if (el.type === 'way') {
            if (!waysMap.has(el.id)) wAdded++;
            waysMap.set(el.id, el);
          }
        }
        console.log(`+${nAdded} nodes, +${wAdded} ways`);
        await sleep(350);
      }
    }
    const merged = {
      source: 'OpenStreetMap API v0.6 (ODbL 1.0)',
      fetchedAt: new Date().toISOString(),
      bbox: BBOX,
      elements: [...nodesMap.values(), ...waysMap.values()],
    };
    fs.writeFileSync(RAW_CACHE_FILE, JSON.stringify(merged));
    console.log(`Saved raw cache (${(fs.statSync(RAW_CACHE_FILE).size / 1024).toFixed(1)} KB)`);
  }

  const maxHalfX = Math.ceil(((BBOX.maxLon - BBOX.minLon) * 0.5) * METERS_PER_DEG_LON) + 40;
  const maxHalfZ = Math.ceil(((BBOX.maxLat - BBOX.minLat) * 0.5) * METERS_PER_DEG_LAT) + 40;

  // Node degree count for cul-de-sac detection
  const nodeRoadDegree = new Map();
  const roads = [];
  const parks = [];
  const waterways = [];
  const parkings = [];
  const buildings = [];
  const pois = [];
  const signals = [];

  for (const w of waysMap.values()) {
    const tags = w.tags || {};
    if (!Array.isArray(w.nodes) || w.nodes.length < 2) continue;

    // Resolve projected polyline
    const rawPts = [];
    for (const nid of w.nodes) {
      const n = nodesMap.get(nid);
      if (!n) continue;
      rawPts.push(project(n.lat, n.lon));
    }
    if (rawPts.length < 2) continue;

    // 1. Roads & Alleys
    if (tags.highway && ALLOWED_HIGHWAYS.has(tags.highway)) {
      const kind = tags.highway;
      const isBridge = tags.bridge === 'yes' || Number(tags.layer || 0) > 0;
      const isRoundabout = tags.junction === 'roundabout';
      const oneway = tags.oneway === 'yes' || tags.oneway === '1' || isRoundabout;
      const lanes = parseNumberTag(tags.lanes) ?? (kind === 'primary' || kind === 'trunk' ? 4 : kind === 'secondary' ? 3 : kind === 'tertiary' ? 2 : 1);
      const width = Math.max(
        4.2,
        parseNumberTag(tags.width) ?? ROAD_WIDTHS[kind]
      );
      roads.push({
        id: w.id,
        kind,
        name: tags.name || tags['name:fa'] || '',
        oneway,
        lanes: Math.min(6, Math.round(lanes)),
        width: Number(width.toFixed(1)),
        roundabout: isRoundabout,
        bridge: isBridge,
        surface: tags.surface || (kind === 'track' ? 'dirt' : 'asphalt'),
        pts: rawPts,
        nodeIds: w.nodes,
      });
      for (const nid of w.nodes) {
        nodeRoadDegree.set(nid, (nodeRoadDegree.get(nid) || 0) + 1);
      }
      continue;
    }

    // Check closed polygon
    const isClosed = w.nodes[0] === w.nodes[w.nodes.length - 1] && rawPts.length >= 4;

    // 2. Buildings
    if (tags.building && isClosed) {
      const ring = rawPts.slice(0, -1);
      const areaAbs = Math.abs(polygonArea2D(ring));
      if (areaAbs < 12 || areaAbs > 25000) continue;
      // Ensure CCW winding for Three.js Shape extrusion stability
      const ordered = polygonArea2D(ring) < 0 ? [...ring].reverse() : ring;
      // Centroid check
      let cx = 0;
      let cz = 0;
      for (const [px, pz] of ordered) {
        cx += px;
        cz += pz;
      }
      cx /= ordered.length;
      cz /= ordered.length;
      if (!insideBbox(cx, cz, maxHalfX, maxHalfZ)) continue;

      const tempLevels = parseNumberTag(tags['building:levels']) ?? 2;
      const archetype = classifyBuildingArchetype(tags, areaAbs, tempLevels);
      const { height, levels, source } = estimateBuildingHeight(archetype, areaAbs, w.id, tags);
      const roofShape = tags['roof:shape'] || 'flat';

      buildings.push({
        id: w.id,
        name: tags.name || tags['name:fa'] || '',
        archetype,
        buildingTag: tags.building,
        amenity: tags.amenity || '',
        height,
        levels,
        heightSource: source,
        roofShape,
        area: Math.round(areaAbs),
        cx: Number(cx.toFixed(1)),
        cz: Number(cz.toFixed(1)),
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
        parks.push({
          id: w.id,
          name: tags.name || '',
          kind: tags.leisure || tags.landuse,
          pts: polygonArea2D(ring) < 0 ? [...ring].reverse() : ring,
        });
      }
      continue;
    }

    // 4. Surface Parking Lots
    if (isClosed && tags.amenity === 'parking') {
      const ring = rawPts.slice(0, -1);
      if (Math.abs(polygonArea2D(ring)) > 35) {
        parkings.push({
          id: w.id,
          name: tags.name || '',
          pts: polygonArea2D(ring) < 0 ? [...ring].reverse() : ring,
        });
      }
      continue;
    }

    // 5. Waterways
    if (tags.waterway === 'river' || tags.waterway === 'stream' || tags.waterway === 'canal') {
      waterways.push({
        id: w.id,
        name: tags.name || '',
        kind: tags.waterway,
        width: tags.waterway === 'river' ? 12 : tags.waterway === 'canal' ? 4.5 : 3.0,
        pts: rawPts,
      });
      continue;
    }
  }

  // Extract POIs & Traffic Signals from nodes
  for (const n of nodesMap.values()) {
    const tags = n.tags || {};
    const [x, z] = project(n.lat, n.lon);
    if (!insideBbox(x, z, maxHalfX, maxHalfZ)) continue;

    if (tags.highway === 'traffic_signals') {
      signals.push([x, z]);
    }
    if (
      tags.name &&
      (tags.amenity === 'place_of_worship' ||
        tags.amenity === 'fuel' ||
        tags.amenity === 'school' ||
        tags.amenity === 'hospital' ||
        tags.amenity === 'marketplace' ||
        tags.historic ||
        tags.tourism === 'attraction' ||
        tags.place === 'neighbourhood' ||
        tags.place === 'square')
    ) {
      pois.push({
        id: n.id,
        name: tags.name,
        kind:
          tags.historic ||
          tags.tourism ||
          tags.amenity ||
          tags.place ||
          'poi',
        x,
        z,
      });
    }
  }

  // Detect cul-de-sac dead-end road tips
  let culDeSacs = 0;
  for (const r of roads) {
    const first = r.nodeIds[0];
    const last = r.nodeIds[r.nodeIds.length - 1];
    if (nodeRoadDegree.get(first) === 1 || nodeRoadDegree.get(last) === 1) {
      culDeSacs++;
    }
    delete r.nodeIds; // keep output compact
  }

  // Validation: check if any building centroid lies strictly inside a paved road corridor
  const roadSegs = [];
  for (const r of roads) {
    const halfW = r.width * 0.5;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i];
      const [bx, bz] = r.pts[i + 1];
      roadSegs.push([ax, az, bx, bz, halfW]);
    }
  }

  const validBuildings = [];
  let roadOverlapSkipped = 0;
  for (const b of buildings) {
    let overlaps = false;
    for (let i = 0; i < roadSegs.length; i++) {
      const [ax, az, bx, bz, halfW] = roadSegs[i];
      // Fast bbox reject
      if (b.cx < Math.min(ax, bx) - halfW - 1 || b.cx > Math.max(ax, bx) + halfW + 1) continue;
      if (b.cz < Math.min(az, bz) - halfW - 1 || b.cz > Math.max(az, bz) + halfW + 1) continue;
      const d = pointToSegmentDist(b.cx, b.cz, ax, az, bx, bz);
      if (d < Math.max(1.8, halfW - 0.8)) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) {
      roadOverlapSkipped++;
    } else {
      validBuildings.push(b);
    }
  }

  // Identify real iconic Urmia landmarks present inside the bbox
  const landmarkDefs = [
    { id: 'se_gonbad', name: 'سه گنبد ارومیه', kind: 'monument', lat: 37.5432276, lon: 45.0763912 },
    { id: 'jameh_mosque', name: 'مسجد جامع ارومیه', kind: 'mosque', lat: 37.5509359, lon: 45.0756813 },
    { id: 'velayat_square', name: 'میدان ولایت فقیه ارومیه', kind: 'square', lat: 37.5529224, lon: 45.0761335 },
    { id: 'mafi_center', name: 'محله مافی ارومیه', kind: 'neighbourhood', lat: 37.5422566, lon: 45.0828606 },
  ];
  const landmarks = landmarkDefs.map((lm) => {
    const [x, z] = project(lm.lat, lm.lon);
    return { id: lm.id, name: lm.name, kind: lm.kind, lat: lm.lat, lon: lm.lon, x, z };
  });

  // Compute height honesty breakdown
  const withOsmHeight = validBuildings.filter((b) => b.heightSource === 'osm_height').length;
  const withOsmLevels = validBuildings.filter((b) => b.heightSource === 'osm_levels').length;
  const withEstimated = validBuildings.filter((b) => b.heightSource === 'estimated').length;
  const uniqueStreetNames = [...new Set(roads.map((r) => r.name).filter(Boolean))];
  const roundabouts = roads.filter((r) => r.roundabout).length;
  const onewayCount = roads.filter((r) => r.oneway).length;
  const narrowAlleys = roads.filter((r) => r.kind === 'living_street' || r.kind === 'service' || r.width <= 7.0).length;

  const output = {
    meta: {
      city: 'Urmia, Iran (ارومیه)',
      source: 'OpenStreetMap API v0.6 — ODbL 1.0 © OpenStreetMap contributors',
      originLat: ORIGIN_LAT,
      originLon: ORIGIN_LON,
      metersPerDegLat: METERS_PER_DEG_LAT,
      metersPerDegLon: Number(METERS_PER_DEG_LON.toFixed(2)),
      bbox: BBOX,
      widthMeters: Math.round((BBOX.maxLon - BBOX.minLon) * METERS_PER_DEG_LON),
      depthMeters: Math.round((BBOX.maxLat - BBOX.minLat) * METERS_PER_DEG_LAT),
      stats: {
        roads: roads.length,
        uniqueNamedStreets: uniqueStreetNames.length,
        narrowAlleys,
        onewayRoads: onewayCount,
        roundabouts,
        culDeSacs,
        buildings: validBuildings.length,
        buildingsSkippedRoadOverlap: roadOverlapSkipped,
        buildingsOsmHeight: withOsmHeight,
        buildingsOsmLevels: withOsmLevels,
        buildingsEstimatedHeight: withEstimated,
        parks: parks.length,
        parkings: parkings.length,
        waterways: waterways.length,
        trafficSignals: signals.length,
        pois: pois.length,
      },
      sampleNamedStreets: uniqueStreetNames.slice(0, 30),
    },
    landmarks,
    roads,
    buildings: validBuildings,
    parks,
    parkings,
    waterways,
    signals,
    pois,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(output));
  const kb = (fs.statSync(OUT_FILE).size / 1024).toFixed(1);
  console.log('\n=== REAL URMIA CITY GIS BUILD COMPLETE ===');
  console.log(`Output: ${OUT_FILE} (${kb} KB)`);
  console.log('Span:', `${output.meta.widthMeters}m x ${output.meta.depthMeters}m`);
  console.log('Stats:', JSON.stringify(output.meta.stats, null, 2));
  console.log('Sample named streets:', uniqueStreetNames.slice(0, 18).join(' · '));
  console.log('Landmarks:', landmarks.map((l) => `${l.name} (${l.x}, ${l.z})`).join(' | '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
