import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export interface FacadePbrSet extends PbrTextureSet {
  emissiveMap: THREE.Texture;
}

// Fast deterministic integer hash for seamless periodic value noise
function hash2(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function smoothstep01(t: number): number {
  return t * t * (3 - 2 * t);
}

function tileableValueNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep01(x - ix);
  const fy = smoothstep01(y - iy);

  const a = hash2(ix, iy, period, seed);
  const b = hash2(ix + 1, iy, period, seed);
  const c = hash2(ix, iy + 1, period, seed);
  const d = hash2(ix + 1, iy + 1, period, seed);

  const ab = a + (b - a) * fx;
  const cd = c + (d - c) * fx;
  return ab + (cd - ab) * fy;
}

export function tileableFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += tileableValueNoise(u, v, period, seed + o * 73) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function makeDataTexture(
  data: Uint8Array,
  w: number,
  h: number,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildNormalDataFromHeight(
  heights: Float32Array,
  w: number,
  h: number,
  strength: number
): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;

      const hL = heights[y * w + xm];
      const hR = heights[y * w + xp];
      const hD = heights[ym * w + x];
      const hU = heights[yp * w + x];

      const nx = (hL - hR) * strength;
      const ny = (hD - hU) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

/**
 * 1. Seamless Asphalt PBR Set (Crushed aggregate stones, tire-lane polish, subtle hairline cracks)
 */
export function createAsphaltPbrSet(anisotropy: number): PbrTextureSet {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Subtle longitudinal tire wear polishing across lane width (u)
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 6, 3, 101);
      const grain = tileableFbm(u, v, 24, 2, 307);
      const fine = hash2(x, y, size, 991);

      // Subtle tar crack line
      const crackSignal = Math.abs(tileableFbm(u, v, 4, 3, 555) - 0.5);
      const isCrack = crackSignal < 0.011 ? 1 - crackSignal / 0.011 : 0;

      // Aggregate sparkle & pebble variation
      const pebble = grain > 0.63 ? (grain - 0.63) * 1.8 : 0;
      const hVal = macro * 0.35 + grain * 0.45 + fine * 0.2 - isCrack * 0.45;
      heights[y * size + x] = hVal;

      const base = 39 + macro * 18 + grain * 14 + fine * 10 + pebble * 26 - isCrack * 20;
      const idx = (y * size + x) * 4;
      color[idx] = Math.max(16, Math.min(92, Math.round(base)));
      color[idx + 1] = Math.max(17, Math.min(94, Math.round(base + 1)));
      color[idx + 2] = Math.max(19, Math.min(98, Math.round(base + 3)));
      color[idx + 3] = 255;

      // Roughness: polished aggregate peaks are smoother (0.72), recessed pores matte (0.94)
      const rVal = Math.round((0.88 - pebble * 0.22 + (1 - macro) * 0.08) * 255);
      rough[idx] = rough[idx + 1] = rough[idx + 2] = Math.max(150, Math.min(248, rVal));
      rough[idx + 3] = 255;
    }
  }

  const normal = buildNormalDataFromHeight(heights, size, size, 2.2);
  return {
    map: makeDataTexture(color, size, size, anisotropy, true, 1, 1),
    normalMap: makeDataTexture(normal, size, size, anisotropy, false, 1, 1),
    roughnessMap: makeDataTexture(rough, size, size, anisotropy, false, 1, 1),
  };
}

/**
 * 2. Airport Concrete Runway PBR Set (Expansion slab joints, brushed surface grain, tire skid streaks)
 */
export function createRunwayConcretePbrSet(anisotropy: number): PbrTextureSet {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const seamY = Math.min(y % 64, 64 - (y % 64));
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const seamX = Math.min(x % 64, 64 - (x % 64));
      const inJoint = seamX < 2 || seamY < 2;

      const macro = tileableFbm(u, v, 5, 3, 211);
      const brush = tileableFbm(u * 0.4, v * 4.0, 12, 2, 419);
      const fine = hash2(x, y, size, 733);

      // Slab-by-slab subtle tonal shift
      const slabX = Math.floor(x / 64);
      const slabY = Math.floor(y / 64);
      const slabTone = (hash2(slabX, slabY, 4, 88) - 0.5) * 14;

      // Rubber touchdown tire tracks near lane center
      const skidNoise = tileableFbm(u, v * 0.25, 8, 2, 601);
      const rubberMark = Math.exp(-Math.pow((u - 0.5) / 0.18, 2)) * Math.max(0, skidNoise - 0.36) * 1.4;

      heights[y * size + x] = (inJoint ? -0.55 : 0) + macro * 0.3 + brush * 0.25 + fine * 0.15;

      const base = 92 + slabTone + macro * 18 + brush * 10 + fine * 6 - (inJoint ? 32 : 0) - rubberMark * 38;
      const idx = (y * size + x) * 4;
      color[idx] = Math.max(24, Math.min(148, Math.round(base)));
      color[idx + 1] = Math.max(26, Math.min(150, Math.round(base + 2)));
      color[idx + 2] = Math.max(28, Math.min(154, Math.round(base + 4)));
      color[idx + 3] = 255;

      const rVal = Math.round((0.82 - rubberMark * 0.26 + (inJoint ? 0.12 : 0)) * 255);
      rough[idx] = rough[idx + 1] = rough[idx + 2] = Math.max(120, Math.min(245, rVal));
      rough[idx + 3] = 255;
    }
  }

  const normal = buildNormalDataFromHeight(heights, size, size, 2.4);
  return {
    map: makeDataTexture(color, size, size, anisotropy, true, 1, 1),
    normalMap: makeDataTexture(normal, size, size, anisotropy, false, 1, 1),
    roughnessMap: makeDataTexture(rough, size, size, anisotropy, false, 1, 1),
  };
}

/**
 * 3. Dirt & Gravel Off-Road Trail PBR Set (Tire ruts, compacted soil, pebbles)
 */
export function createDirtRoadPbrSet(anisotropy: number): PbrTextureSet {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 5, 3, 331);
      const gravel = tileableFbm(u, v, 20, 3, 719);
      const fine = hash2(x, y, size, 809);

      // Dual compacted wheel ruts along v
      const rutL = Math.exp(-Math.pow((u - 0.32) / 0.1, 2));
      const rutR = Math.exp(-Math.pow((u - 0.68) / 0.1, 2));
      const rut = Math.max(rutL, rutR);

      const pebble = gravel > 0.66 ? (gravel - 0.66) * 2.1 : 0;
      heights[y * size + x] = macro * 0.45 + gravel * 0.4 + pebble * 0.3 - rut * 0.28 + fine * 0.12;

      const lum = 108 + macro * 34 + gravel * 22 + pebble * 26 - rut * 16 + fine * 10;
      const idx = (y * size + x) * 4;
      color[idx] = Math.min(185, Math.round(lum * 1.12));
      color[idx + 1] = Math.min(165, Math.round(lum * 0.94));
      color[idx + 2] = Math.min(135, Math.round(lum * 0.74));
      color[idx + 3] = 255;

      const rVal = Math.round((0.94 - rut * 0.12) * 255);
      rough[idx] = rough[idx + 1] = rough[idx + 2] = Math.max(190, Math.min(252, rVal));
      rough[idx + 3] = 255;
    }
  }

  const normal = buildNormalDataFromHeight(heights, size, size, 3.0);
  return {
    map: makeDataTexture(color, size, size, anisotropy, true, 1, 1),
    normalMap: makeDataTexture(normal, size, size, anisotropy, false, 1, 1),
    roughnessMap: makeDataTexture(rough, size, size, anisotropy, false, 1, 1),
  };
}

/**
 * 4. Neutral Multi-Biome Terrain Micro-Detail PBR Set
 * Tinted cleanly by vertexColors (beach sand, desert dunes, forest moss, mountain slate, lush grass)
 * so every square meter has organic ground variation and normal relief.
 */
export function createTerrainDetailPbrSet(anisotropy: number, repeat = 260): PbrTextureSet {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 4, 3, 443);
      const mid = tileableFbm(u, v, 14, 3, 617);
      const fine = hash2(x, y, size, 919);

      heights[y * size + x] = macro * 0.45 + mid * 0.35 + fine * 0.2;

      // White-centered modulation (168..255) so vertexColors retain exact biome hue while gaining crisp ground texture
      const val = Math.round(168 + macro * 44 + mid * 28 + fine * 15);
      const idx = (y * size + x) * 4;
      color[idx] = Math.min(255, val);
      color[idx + 1] = Math.min(255, val);
      color[idx + 2] = Math.min(255, Math.max(158, val - 5));
      color[idx + 3] = 255;

      const rVal = Math.round((0.86 + (1 - mid) * 0.12) * 255);
      rough[idx] = rough[idx + 1] = rough[idx + 2] = Math.min(252, rVal);
      rough[idx + 3] = 255;
    }
  }

  const normal = buildNormalDataFromHeight(heights, size, size, 3.2);
  return {
    map: makeDataTexture(color, size, size, anisotropy, true, repeat, repeat),
    normalMap: makeDataTexture(normal, size, size, anisotropy, false, repeat, repeat),
    roughnessMap: makeDataTexture(rough, size, size, anisotropy, false, repeat, repeat),
  };
}

/**
 * 5. Concrete Sidewalk / Courtyard Apron Paver PBR Set
 */
export function createSidewalkPaverPbrSet(anisotropy: number): PbrTextureSet {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const gy = y % 64;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const gx = x % 64;
      const isGrout = gx < 2 || gy < 2;
      const tileTone = (hash2(Math.floor(x / 64), Math.floor(y / 64), 4, 521) - 0.5) * 16;
      const grit = tileableFbm(u, v, 16, 2, 137);
      const fine = hash2(x, y, size, 293);

      heights[y * size + x] = (isGrout ? -0.45 : 0.1) + grit * 0.25 + fine * 0.12;

      const base = 136 + tileTone + grit * 18 + fine * 8 - (isGrout ? 38 : 0);
      const idx = (y * size + x) * 4;
      color[idx] = Math.round(base + 2);
      color[idx + 1] = Math.round(base);
      color[idx + 2] = Math.round(base - 3);
      color[idx + 3] = 255;

      const rVal = isGrout ? 242 : Math.round((0.85 + grit * 0.1) * 255);
      rough[idx] = rough[idx + 1] = rough[idx + 2] = rVal;
      rough[idx + 3] = 255;
    }
  }

  const normal = buildNormalDataFromHeight(heights, size, size, 2.2);
  return {
    map: makeDataTexture(color, size, size, anisotropy, true, 2, 2),
    normalMap: makeDataTexture(normal, size, size, anisotropy, false, 2, 2),
    roughnessMap: makeDataTexture(rough, size, size, anisotropy, false, 2, 2),
  };
}

/**
 * 6. Architectural Skyscraper / City Building PBR Facade Set
 * Generates realistic recessed glass panes with interior blind gradients, aluminum/stone mullions,
 * roughnessMap (mirror glass vs matte concrete spandrels), normalMap depth, and night window lights!
 */
export function createArchitecturalFacadePbrSet(
  anisotropy: number,
  cols: number,
  rows: number,
  seed: number,
  glassTower: boolean
): FacadePbrSet {
  const w = 512;
  const h = 1024;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const cctx = colCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ectx = emCanvas.getContext('2d')!;

  const normHeight = new Float32Array(w * h);
  normHeight.fill(0.8);

  // Base architectural concrete / brushed cladding
  cctx.fillStyle = glassTower ? '#5b6673' : '#a8a095';
  cctx.fillRect(0, 0, w, h);
  rctx.fillStyle = glassTower ? '#909090' : '#dcdcdc';
  rctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  let rng = seed * 1103515245 + 12345;
  const nextRand = () => {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    return (rng & 0xffff) / 0xffff;
  };

  // Concrete horizontal grain & spandrel shadow bands
  for (let i = 0; i < 6000; i++) {
    const px = nextRand() * w;
    const py = nextRand() * h;
    cctx.fillStyle = nextRand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(20,24,28,0.055)';
    cctx.fillRect(px, py, 3, 2);
  }

  const cellW = w / cols;
  const cellH = h / rows;
  const padX = cellW * (glassTower ? 0.1 : 0.18);
  const padY = cellH * (glassTower ? 0.14 : 0.22);

  for (let r = 0; r < rows; r++) {
    const floorY = r * cellH;
    // Architectural concrete cornice / spandrel ledge
    cctx.fillStyle = glassTower ? 'rgba(34,40,48,0.65)' : 'rgba(72,66,58,0.45)';
    cctx.fillRect(0, floorY, w, 5);
    cctx.fillStyle = 'rgba(255,255,255,0.16)';
    cctx.fillRect(0, floorY + 5, w, 2);

    for (let c = 0; c < cols; c++) {
      const wx = Math.round(c * cellW + padX);
      const wy = Math.round(floorY + padY);
      const ww = Math.round(cellW - padX * 2);
      const wh = Math.round(cellH - padY * 2);

      // Recessed window sill & aluminum frame
      cctx.fillStyle = '#20262e';
      cctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);

      // Sky-reflection & interior depth gradient inside glass pane
      const roll = nextRand();
      const glassGrad = cctx.createLinearGradient(wx, wy, wx, wy + wh);
      if (glassTower) {
        glassGrad.addColorStop(0, roll > 0.5 ? '#5b7fa1' : '#4a6b8a');
        glassGrad.addColorStop(0.55, '#2b4359');
        glassGrad.addColorStop(1, '#1a2a38');
      } else {
        glassGrad.addColorStop(0, roll > 0.5 ? '#4e677a' : '#3a4e5e');
        glassGrad.addColorStop(1, '#1d2730');
      }
      cctx.fillStyle = glassGrad;
      cctx.fillRect(wx, wy, ww, wh);

      // Subtle interior Venetian blinds on upper half of some windows
      if (roll > 0.45) {
        cctx.fillStyle = 'rgba(215, 224, 232, 0.24)';
        cctx.fillRect(wx + 2, wy + 2, ww - 4, Math.round(wh * (0.25 + (roll - 0.45) * 0.6)));
      }

      // Specular glass highlight diagonal reflection
      cctx.fillStyle = 'rgba(220, 238, 255, 0.14)';
      cctx.beginPath();
      cctx.moveTo(wx, wy);
      cctx.lineTo(wx + ww * 0.65, wy);
      cctx.lineTo(wx, wy + wh * 0.55);
      cctx.closePath();
      cctx.fill();

      // Roughness: glass panes are shiny (low roughness #1e1e1e ~0.12)
      rctx.fillStyle = '#202020';
      rctx.fillRect(wx, wy, ww, wh);

      // Depress glass panes in height buffer for normal map bevel around mullions!
      const xEnd = Math.min(w - 1, wx + ww);
      const yEnd = Math.min(h - 1, wy + wh);
      for (let py = Math.max(0, wy); py < yEnd; py++) {
        for (let px = Math.max(0, wx); px < xEnd; px++) {
          normHeight[py * w + px] = 0.25;
        }
      }

      // Warm & cool lit windows at night
      if (roll > 0.38) {
        ectx.fillStyle = roll > 0.72 ? '#ffd28e' : roll > 0.54 ? '#ffe9be' : '#b7d7ff';
        ectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      }
    }
  }

  const normalData = buildNormalDataFromHeight(normHeight, w, h, 3.2);

  const finalizeCanvas = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: finalizeCanvas(colCanvas, true),
    roughnessMap: finalizeCanvas(roughCanvas, false),
    emissiveMap: finalizeCanvas(emCanvas, true),
    normalMap: makeDataTexture(normalData, w, h, anisotropy, false, 1, 1),
  };
}

/**
 * 7. Authentic Iranian Apartment & Ground-Floor Shop Facade (Urmia Brick & Travertine)
 * Renders warm 3cm clay brick / travertine stone courses, recessed residential windows with
 * metal balustrades/balconies, and corrugated shop shutters (کرکره مغازه) on the ground floor.
 */
export function createIranianFacadePbrSet(
  anisotropy: number,
  seed: number,
  warmBrick = true
): FacadePbrSet {
  const w = 512;
  const h = 1024;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const cctx = colCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ectx = emCanvas.getContext('2d')!;

  const normHeight = new Float32Array(w * h);
  normHeight.fill(0.84);

  // Base Iranian warm travertine or baked-clay brick cladding
  cctx.fillStyle = warmBrick ? '#c89b6e' : '#d8cbb8';
  cctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  let rng = seed * 1103515245 + 54321;
  const nextRand = () => {
    rng = (rng * 1664525 + 1013904223) >>> 0;
    return (rng & 0xffff) / 0xffff;
  };

  // Horizontal stone / brick course mortar joints
  const courseH = 14;
  for (let y = 0; y < h - 180; y += courseH) {
    cctx.fillStyle = warmBrick ? 'rgba(92, 56, 34, 0.22)' : 'rgba(110, 98, 82, 0.16)';
    cctx.fillRect(0, y, w, 2);
    const offset = ((y / courseH) % 2) * 24;
    for (let x = offset; x < w; x += 48) {
      cctx.fillRect(x, y, 2, courseH);
      if (nextRand() > 0.65) {
        cctx.fillStyle = warmBrick ? 'rgba(255, 224, 180, 0.08)' : 'rgba(255, 255, 255, 0.07)';
        cctx.fillRect(x + 2, y + 2, 44, courseH - 3);
      }
    }
  }

  // Travertine horizontal floor slabs & balcony bands (5 residential floors above ground shops)
  const cols = 4;
  const rows = 5;
  const topZoneH = h - 210;
  const cellW = w / cols;
  const cellH = topZoneH / rows;

  for (let r = 0; r < rows; r++) {
    const floorY = r * cellH;
    cctx.fillStyle = '#e4d8c5';
    cctx.fillRect(0, floorY, w, 12);
    cctx.fillStyle = 'rgba(40, 32, 24, 0.32)';
    cctx.fillRect(0, floorY + 12, w, 4);

    for (let c = 0; c < cols; c++) {
      const wx = Math.round(c * cellW + cellW * 0.2);
      const wy = Math.round(floorY + cellH * 0.22);
      const ww = Math.round(cellW * 0.6);
      const wh = Math.round(cellH * 0.56);

      // Stone window surround & brown aluminum frame
      cctx.fillStyle = '#dfd4c2';
      cctx.fillRect(wx - 6, wy - 6, ww + 12, wh + 10);
      cctx.fillStyle = '#2d2722';
      cctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      const roll = nextRand();
      const glassGrad = cctx.createLinearGradient(wx, wy, wx, wy + wh);
      glassGrad.addColorStop(0, '#4d6475');
      glassGrad.addColorStop(1, '#1d2730');
      cctx.fillStyle = glassGrad;
      cctx.fillRect(wx, wy, ww, wh);

      // White lacy / pleated curtains inside apartment windows
      cctx.fillStyle = 'rgba(242, 238, 230, 0.32)';
      cctx.fillRect(wx + 2, wy + 2, Math.round(ww * 0.34), wh - 4);
      cctx.fillRect(wx + ww - Math.round(ww * 0.34) - 2, wy + 2, Math.round(ww * 0.34), wh - 4);

      // Center mullion
      cctx.fillStyle = '#2d2722';
      cctx.fillRect(wx + Math.round(ww * 0.48), wy, 3, wh);

      // Balcony railing bars on alternate columns
      if ((c + r) % 2 === 0) {
        cctx.fillStyle = '#25292e';
        cctx.fillRect(wx - 4, wy + wh - 24, ww + 8, 3);
        for (let bx = wx; bx <= wx + ww; bx += 10) {
          cctx.fillRect(bx, wy + wh - 24, 2, 24);
        }
      }

      rctx.fillStyle = '#242424';
      rctx.fillRect(wx, wy, ww, wh);

      for (let py = Math.max(0, wy); py < Math.min(h - 1, wy + wh); py++) {
        for (let px = Math.max(0, wx); px < Math.min(w - 1, wx + ww); px++) {
          normHeight[py * w + px] = 0.25;
        }
      }

      if (roll > 0.34) {
        ectx.fillStyle = roll > 0.68 ? '#ffd899' : '#ffe9c2';
        ectx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
      }
    }
  }

  // Ground-floor stone shopfronts + corrugated steel roll-up shutters (کرکره برقی)
  cctx.fillStyle = '#383430';
  cctx.fillRect(0, topZoneH, w, h - topZoneH);
  cctx.fillStyle = '#e4d8c5';
  cctx.fillRect(0, topZoneH, w, 14);

  const shopColors = ['#1e3a5f', '#7c2d12', '#14532d', '#475569'];
  for (let s = 0; s < 4; s++) {
    const sx = Math.round(s * (w / 4) + 12);
    const sw = Math.round(w / 4 - 24);
    const sy = topZoneH + 26;
    const sh = h - sy - 8;

    // Shop signboard header
    cctx.fillStyle = shopColors[(s + seed) % shopColors.length];
    cctx.fillRect(sx, sy, sw, 30);
    cctx.fillStyle = '#f8fafc';
    cctx.fillRect(sx + 10, sy + 11, sw - 20, 6);

    // Shop display glass or shutter slats
    const shutterClosed = (s + seed) % 3 === 0;
    if (shutterClosed) {
      cctx.fillStyle = '#6c7580';
      cctx.fillRect(sx, sy + 36, sw, sh - 36);
      for (let ry = sy + 42; ry < sy + sh; ry += 8) {
        cctx.fillStyle = 'rgba(20, 24, 28, 0.35)';
        cctx.fillRect(sx, ry, sw, 2);
      }
    } else {
      cctx.fillStyle = '#1e2c36';
      cctx.fillRect(sx, sy + 36, sw, sh - 36);
      cctx.fillStyle = 'rgba(255, 224, 168, 0.25)';
      cctx.fillRect(sx + 6, sy + 42, sw - 12, sh - 52);
      ectx.fillStyle = '#ffdf9e';
      ectx.fillRect(sx + 6, sy + 42, sw - 12, sh - 52);
      rctx.fillStyle = '#222222';
      rctx.fillRect(sx, sy + 36, sw, sh - 36);
    }
  }

  const normalData = buildNormalDataFromHeight(normHeight, w, h, 3.2);
  const finalizeCanvas = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: finalizeCanvas(colCanvas, true),
    roughnessMap: finalizeCanvas(roughCanvas, false),
    emissiveMap: finalizeCanvas(emCanvas, true),
    normalMap: makeDataTexture(normalData, w, h, anisotropy, false, 1, 1),
  };
}

