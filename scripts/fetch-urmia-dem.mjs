#!/usr/bin/env node
/**
 * Repeatable Real Elevation DEM Pipeline for Urmia, Iran
 *
 * Downloads REAL Terrain-RGB/Terrarium elevation tiles from AWS Open Data
 * (`s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` —
 * derived from SRTM, GMTED, NED, and ETOPO global elevation models),
 * decodes PNGs using pure Node `zlib.inflateSync` (zero extra deps!),
 * caches raw PNG tiles under `scripts/data/dem_tiles/`, and exports
 * TWO metric elevation grids aligned with `scripts/urmia-config.json`:
 *   1. `inner`: high-res playable city DEM (~106m spacing, z13 ~19m source)
 *   2. `outer`: regional Zagros mountains + Urmia plain DEM (~25x21 km)
 *
 * Terrarium encoding: elevation_meters = (R * 256 + G + B / 256) - 32768
 *
 * Usage:
 *   node scripts/fetch-urmia-dem.mjs [--force]
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CONFIG_PATH = path.resolve('scripts/urmia-config.json');
const TILE_DIR = path.resolve('scripts/data/dem_tiles');
const OUT_FILE = path.resolve('public/data/urmia_dem.json');

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
const ORIGIN_LAT = config.originLat;
const ORIGIN_LON = config.originLon;
// Exact WGS84 / UTM Zone 38N (EPSG:32638) Transverse Mercator projection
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

function lonLatToFracTile(lat, lon, z) {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

/**
 * Pure zero-dependency PNG decoder for 8-bit RGB/RGBA non-interlaced tiles.
 */
function decodePngRgb(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== sig[i]) throw new Error('Invalid PNG signature');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const out = Buffer.alloc(height * stride);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };

  let src = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[src++];
    const rowStart = y * stride;
    const prevStart = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[src++];
      const a = x >= bpp ? out[rowStart + x - bpp] : 0;
      const b = y > 0 ? out[prevStart + x] : 0;
      const c = x >= bpp && y > 0 ? out[prevStart + x - bpp] : 0;
      let res = val;
      if (filter === 1) res = (val + a) & 255;
      else if (filter === 2) res = (val + b) & 255;
      else if (filter === 3) res = (val + ((a + b) >> 1)) & 255;
      else if (filter === 4) res = (val + paeth(a, b, c)) & 255;
      out[rowStart + x] = res;
    }
  }
  return { width, height, bpp, data: out };
}

function terrariumElevation(img, px, py) {
  const x = Math.max(0, Math.min(img.width - 1, Math.round(px)));
  const y = Math.max(0, Math.min(img.height - 1, Math.round(py)));
  const idx = (y * img.width + x) * img.bpp;
  const r = img.data[idx];
  const g = img.data[idx + 1];
  const b = img.data[idx + 2];
  return r * 256 + g + b / 256 - 32768;
}

const tileCache = new Map();

async function getDecodedTile(z, tx, ty, force) {
  const key = `${z}/${tx}/${ty}`;
  if (tileCache.has(key)) return tileCache.get(key);
  fs.mkdirSync(TILE_DIR, { recursive: true });
  const cachePath = path.join(TILE_DIR, `terrarium_${z}_${tx}_${ty}.png`);
  let buf;
  if (!force && fs.existsSync(cachePath)) {
    buf = fs.readFileSync(cachePath);
  } else {
    const url = config.dem.tileUrl
      .replace('{z}', String(z))
      .replace('{x}', String(tx))
      .replace('{y}', String(ty));
    const res = await fetch(url, {
      headers: { 'User-Agent': 'ProjectTitanUrmiaGIS/2.0 (https://car.t-site.ir)' },
    });
    if (!res.ok) throw new Error(`DEM tile HTTP ${res.status}: ${url}`);
    buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(cachePath, buf);
  }
  const img = decodePngRgb(buf);
  tileCache.set(key, img);
  return img;
}

async function sampleElevAtLatLon(lat, lon, z, force) {
  const f = lonLatToFracTile(lat, lon, z);
  const tx = Math.floor(f.x);
  const ty = Math.floor(f.y);
  const img = await getDecodedTile(z, tx, ty, force);
  const px = (f.x - tx) * (img.width - 1);
  const py = (f.y - ty) * (img.height - 1);
  return terrariumElevation(img, px, py);
}

async function buildGrid(name, bbox, cols, rows, zoom, force) {
  const tNW = lonLatToFracTile(bbox.maxLat, bbox.minLon, zoom);
  const tSE = lonLatToFracTile(bbox.minLat, bbox.maxLon, zoom);
  const minTX = Math.floor(tNW.x);
  const maxTX = Math.floor(tSE.x);
  const minTY = Math.floor(tNW.y);
  const maxTY = Math.floor(tSE.y);
  const totalTiles = (maxTX - minTX + 1) * (maxTY - minTY + 1);
  console.log(`Downloading/loading ${totalTiles} Terrarium DEM tiles (z${zoom}) for "${name}"...`);

  const jobs = [];
  for (let ty = minTY; ty <= maxTY; ty++) {
    for (let tx = minTX; tx <= maxTX; tx++) {
      jobs.push(getDecodedTile(zoom, tx, ty, force));
    }
  }
  await Promise.all(jobs);

  const elevs = [];
  let minElevM = Infinity;
  let maxElevM = -Infinity;
  for (let r = 0; r < rows; r++) {
    const tLat = rows > 1 ? r / (rows - 1) : 0;
    const lat = bbox.maxLat - tLat * (bbox.maxLat - bbox.minLat);
    for (let c = 0; c < cols; c++) {
      const tLon = cols > 1 ? c / (cols - 1) : 0;
      const lon = bbox.minLon + tLon * (bbox.maxLon - bbox.minLon);
      // Tile already cached in memory; average tiny 3x3 smoothing kernel? No — pure bilinear read from real raster!
      const f = lonLatToFracTile(lat, lon, zoom);
      const tx = Math.floor(f.x);
      const ty = Math.floor(f.y);
      const img = tileCache.get(`${zoom}/${tx}/${ty}`);
      const fx = (f.x - tx) * img.width;
      const fy = (f.y - ty) * img.height;
      const x0 = Math.max(0, Math.min(img.width - 1, Math.floor(fx)));
      const y0 = Math.max(0, Math.min(img.height - 1, Math.floor(fy)));
      const x1 = Math.min(img.width - 1, x0 + 1);
      const y1 = Math.min(img.height - 1, y0 + 1);
      const wx = fx - x0;
      const wy = fy - y0;
      const h00 = terrariumElevation(img, x0, y0);
      const h10 = terrariumElevation(img, x1, y0);
      const h01 = terrariumElevation(img, x0, y1);
      const h11 = terrariumElevation(img, x1, y1);
      const h = (h00 * (1 - wx) + h10 * wx) * (1 - wy) + (h01 * (1 - wx) + h11 * wx) * wy;
      elevs.push(h);
    }
  }

  // Gentle separable Gaussian smoothing ONLY for inner city grid to remove artificial SRTM/DSM
  // building/tree noise spikes (~3-6m chatter) while preserving real valley & foothill relief.
  let finalElevs = elevs;
  if (name === 'inner' && cols >= 5 && rows >= 5) {
    const smoothPass = (src) => {
      const tmp = new Array(cols * rows);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cL = Math.max(0, c - 1);
          const cR = Math.min(cols - 1, c + 1);
          tmp[r * cols + c] =
            src[r * cols + cL] * 0.25 + src[r * cols + c] * 0.5 + src[r * cols + cR] * 0.25;
        }
      }
      const out = new Array(cols * rows);
      for (let r = 0; r < rows; r++) {
        const rU = Math.max(0, r - 1);
        const rD = Math.min(rows - 1, r + 1);
        for (let c = 0; c < cols; c++) {
          out[r * cols + c] =
            tmp[rU * cols + c] * 0.25 + tmp[r * cols + c] * 0.5 + tmp[rD * cols + c] * 0.25;
        }
      }
      return out;
    };
    finalElevs = smoothPass(smoothPass(elevs));
  }

  const rounded = [];
  for (let i = 0; i < finalElevs.length; i++) {
    const hr = round1(finalElevs[i]);
    rounded.push(hr);
    if (hr < minElevM) minElevM = hr;
    if (hr > maxElevM) maxElevM = hr;
  }
  elevs.length = 0;
  elevs.push(...rounded);

  const [minX, minZ] = project(bbox.maxLat, bbox.minLon);
  const [maxX, maxZ] = project(bbox.minLat, bbox.maxLon);

  return {
    bbox,
    bounds: { minX, maxX, minZ, maxZ },
    widthMeters: Math.round(maxX - minX),
    depthMeters: Math.round(maxZ - minZ),
    cols,
    rows,
    stepXMeters: Number(((maxX - minX) / Math.max(1, cols - 1)).toFixed(1)),
    stepZMeters: Number(((maxZ - minZ) / Math.max(1, rows - 1)).toFixed(1)),
    minElevM: round1(minElevM),
    maxElevM: round1(maxElevM),
    elevationsM: elevs,
  };
}

async function main() {
  const force = process.argv.includes('--force');
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });

  const inner = await buildGrid(
    'inner',
    config.bbox,
    config.dem.innerCols,
    config.dem.innerRows,
    config.dem.innerZoom,
    force
  );
  const outer = await buildGrid(
    'outer',
    config.outerBbox,
    config.dem.outerCols,
    config.dem.outerRows,
    config.dem.outerZoom,
    force
  );

  const originElevM = round1(await sampleElevAtLatLon(ORIGIN_LAT, ORIGIN_LON, config.dem.innerZoom, force));

  const payload = {
    meta: {
      city: config.city,
      crs: 'EPSG:32638',
      source: config.dem.source,
      attribution: 'Terrain Tiles courtesy of Mapzen / AWS Open Data (SRTM, GMTED, ETOPO)',
      fetchedAt: new Date().toISOString(),
      originLat: ORIGIN_LAT,
      originLon: ORIGIN_LON,
      originUtmEasting: Number(ORIGIN_UTM.easting.toFixed(3)),
      originUtmNorthing: Number(ORIGIN_UTM.northing.toFixed(3)),
      originElevM,
      metersPerDegLat: METERS_PER_DEG_LAT,
      metersPerDegLon: Number(METERS_PER_DEG_LON.toFixed(2)),
      zoomInner: config.dem.innerZoom,
      zoomOuter: config.dem.outerZoom,
    },
    inner,
    outer,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(payload));
  const kb = (fs.statSync(OUT_FILE).size / 1024).toFixed(1);
  console.log('\n=== REAL URMIA DEM PIPELINE COMPLETE ===');
  console.log(`Output: ${OUT_FILE} (${kb} KB)`);
  console.log(`Origin Elevation: ${originElevM}m ASL`);
  console.log(`Inner city (${inner.widthMeters}m x ${inner.depthMeters}m, ~${inner.stepXMeters}m step): ${inner.minElevM}m .. ${inner.maxElevM}m ASL (relief ${(inner.maxElevM - inner.minElevM).toFixed(1)}m)`);
  console.log(`Outer region (${outer.widthMeters}m x ${outer.depthMeters}m, ~${outer.stepXMeters}m step): ${outer.minElevM}m .. ${outer.maxElevM}m ASL (relief ${(outer.maxElevM - outer.minElevM).toFixed(1)}m)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
