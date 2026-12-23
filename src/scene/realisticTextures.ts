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

      const base = 76 + macro * 20 + grain * 16 + fine * 10 + pebble * 22 - isCrack * 24;
      const idx = (y * size + x) * 4;
      color[idx] = Math.max(42, Math.min(138, Math.round(base + 7)));
      color[idx + 1] = Math.max(40, Math.min(132, Math.round(base + 2)));
      color[idx + 2] = Math.max(36, Math.min(122, Math.round(base - 5)));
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
export function createTerrainDetailPbrSet(anisotropy: number, repeat = 520): PbrTextureSet {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 5, 3, 443);
      const mid = tileableFbm(u, v, 14, 3, 617);
      const strata = tileableFbm(u * 0.85, v * 1.9, 10, 2, 733);
      const grit = tileableFbm(u, v, 32, 2, 829);
      const fine = hash2(x, y, size, 919);

      // Combine soil clumps, subtle rock bedding strata, and crisp gravel micro-relief
      const h = macro * 0.34 + mid * 0.28 + strata * 0.16 + grit * 0.14 + fine * 0.08;
      heights[y * size + x] = h;

      // White-centered organic modulation (148..255) so sRGB->linear vertex colors keep rich biome hue with crisp depth
      const mod = 148 + macro * 42 + mid * 32 + strata * 16 + grit * 14 + fine * 10;
      const warmTint = (strata - 0.5) * 14 + (macro - 0.5) * 10;
      const idx = (y * size + x) * 4;
      color[idx] = Math.max(125, Math.min(255, Math.round(mod + warmTint * 0.6)));
      color[idx + 1] = Math.max(125, Math.min(255, Math.round(mod)));
      color[idx + 2] = Math.max(115, Math.min(255, Math.round(mod - warmTint * 0.7 - 6)));
      color[idx + 3] = 255;

      const rVal = Math.round((0.84 + (1 - grit) * 0.14) * 255);
      rough[idx] = rough[idx + 1] = rough[idx + 2] = Math.max(196, Math.min(254, rVal));
      rough[idx + 3] = 255;
    }
  }

  const normal = buildNormalDataFromHeight(heights, size, size, 4.6);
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

export type UrmiaFacadeVariant =
  | 'brick_warm'
  | 'brick_ochre'
  | 'travertine_roman'
  | 'stucco_beige'
  | 'glass_modern'
  | 'civic_limestone';

/**
 * 8. True 1:1 Metric Upper-Floor Facade Generator (Urmia / Iranian Urban Architecture)
 * ZERO ground-floor shopfronts baked in — upper floors strictly tile at:
 *   tileW = 14.40 m (4 architectural bays × 3.60 m)
 *   tileH = 12.60 m (4 typical floors × 3.15 m)
 * Anchored to (pos.y - groundFloorTopY) so windows NEVER drift, stretch, or clip sidewalks.
 */
export function createMetricUpperFacadePbrSet(
  anisotropy: number,
  variant: UrmiaFacadeVariant,
  seed: number
): FacadePbrSet {
  const w = 512;
  const h = 512;
  const cols = 4; // 4 bays × 3.60 m = 14.40 m
  const rows = 4; // 4 floors × 3.15 m = 12.60 m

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

  let rng = (seed * 73856093) ^ 0x9e3779b9;
  const rand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return (rng & 0xffff) / 0xffff;
  };

  const palette = {
    brick_warm: { wall: '#bc8459', mortar: 'rgba(84,48,28,0.28)', slab: '#ddd2c1', frame: '#2a231e', sill: '#dfd4c4', glassTop: '#4c677c', glassBot: '#1c2833', rough: '#dcdcdc' },
    brick_ochre: { wall: '#c69e6d', mortar: 'rgba(98,68,36,0.24)', slab: '#e4dac8', frame: '#302822', sill: '#e8dfd0', glassTop: '#536e82', glassBot: '#1e2a34', rough: '#dadada' },
    travertine_roman: { wall: '#ddd3c0', mortar: 'rgba(130,118,98,0.22)', slab: '#ebe3d4', frame: '#3b3228', sill: '#f0e9db', glassTop: '#567185', glassBot: '#1f2e3b', rough: '#cfcfcf' },
    stucco_beige: { wall: '#d6cdc0', mortar: 'rgba(110,104,95,0.12)', slab: '#e6dfd4', frame: '#3a3c40', sill: '#ebe5db', glassTop: '#5b7282', glassBot: '#212c36', rough: '#e2e2e2' },
    glass_modern: { wall: '#464f5a', mortar: 'rgba(20,24,30,0.42)', slab: '#2d333b', frame: '#1e2329', sill: '#5c6673', glassTop: '#5d84a8', glassBot: '#1b2d3f', rough: '#8a8a8a' },
    civic_limestone: { wall: '#c9c8c2', mortar: 'rgba(85,84,78,0.20)', slab: '#dedcd5', frame: '#2f343a', sill: '#e5e3dc', glassTop: '#536b7d', glassBot: '#202b36', rough: '#d6d6d6' },
  }[variant];

  cctx.fillStyle = palette.wall;
  cctx.fillRect(0, 0, w, h);
  rctx.fillStyle = palette.rough;
  rctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Masonry courses / ashlar stone / aluminum panel seams
  if (variant === 'brick_warm' || variant === 'brick_ochre') {
    const ch = 8;
    for (let y = 0; y < h; y += ch) {
      cctx.fillStyle = palette.mortar;
      cctx.fillRect(0, y, w, 1);
      const off = ((y / ch) % 2) * 16;
      for (let x = off; x < w; x += 32) {
        cctx.fillStyle = palette.mortar;
        cctx.fillRect(x, y, 1, ch);
        const shade = rand();
        if (shade > 0.62) {
          cctx.fillStyle = 'rgba(255,226,184,0.08)';
          cctx.fillRect(x + 1, y + 1, 30, ch - 2);
        } else if (shade < 0.25) {
          cctx.fillStyle = 'rgba(65,35,18,0.08)';
          cctx.fillRect(x + 1, y + 1, 30, ch - 2);
        }
      }
    }
  } else if (variant === 'travertine_roman' || variant === 'civic_limestone') {
    const ch = 32;
    for (let y = 0; y < h; y += ch) {
      cctx.fillStyle = palette.mortar;
      cctx.fillRect(0, y, w, 2);
      const off = ((y / ch) % 2) * 32;
      for (let x = off; x < w; x += 64) {
        cctx.fillRect(x, y, 2, ch);
        if (rand() > 0.5) {
          cctx.fillStyle = 'rgba(255,250,240,0.06)';
          cctx.fillRect(x + 2, y + 2, 60, ch - 4);
        }
      }
    }
    if (variant === 'travertine_roman') {
      // Subtle horizontal travertine pores
      for (let i = 0; i < 1100; i++) {
        cctx.fillStyle = rand() > 0.5 ? 'rgba(130,115,92,0.08)' : 'rgba(255,255,255,0.07)';
        cctx.fillRect(rand() * w, rand() * h, 6 + rand() * 20, 1);
      }
    }
  } else if (variant === 'glass_modern') {
    // Crisp composite aluminum cassette seams
    cctx.fillStyle = palette.mortar;
    for (let x = 0; x < w; x += 32) cctx.fillRect(x, 0, 2, h);
    for (let y = 0; y < h; y += 32) cctx.fillRect(0, y, w, 2);
  } else {
    // Weathering speckle on stucco
    for (let i = 0; i < 4500; i++) {
      cctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(65,60,54,0.045)';
      cctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
  }

  const cellW = w / cols; // 128 px = 3.60 m (35.6 px/m)
  const cellH = h / rows; // 128 px = 3.15 m (40.6 px/m)

  for (let r = 0; r < rows; r++) {
    const floorTop = r * cellH; // top of this floor (canvas Y goes downward)
    const floorBot = floorTop + cellH;

    // Floor slab band & subtle overhang AO shadow
    const slabH = variant === 'glass_modern' ? 14 : 9;
    cctx.fillStyle = palette.slab;
    cctx.fillRect(0, floorTop, w, slabH);
    cctx.fillStyle = 'rgba(20,18,16,0.26)';
    cctx.fillRect(0, floorTop + slabH, w, 4);
    for (let py = Math.floor(floorTop); py < Math.min(h, Math.floor(floorTop + slabH)); py++) {
      for (let px = 0; px < w; px++) normHeight[py * w + px] = 0.96;
    }

    for (let c = 0; c < cols; c++) {
      const bayX = c * cellW;
      const roll = rand();

      // True human-scale window dimensions:
      //  Residential: ~1.55m W × 1.50m H (sill at +0.95m above floor -> spandrel 0.70m above)
      //  Modern glass curtain: ~2.95m W × 2.05m H
      //  Civic limestone: ~1.30m W × 1.90m H
      const winW =
        variant === 'glass_modern'
          ? Math.round(cellW * 0.84)
          : variant === 'civic_limestone'
            ? Math.round(cellW * 0.38)
            : Math.round(cellW * (roll > 0.65 ? 0.48 : 0.43));
      const winH =
        variant === 'glass_modern'
          ? Math.round(cellH * 0.66)
          : variant === 'civic_limestone'
            ? Math.round(cellH * 0.60)
            : Math.round(cellH * 0.49);
      const sillFromBot =
        variant === 'glass_modern' ? Math.round(cellH * 0.14) : Math.round(cellH * 0.28);

      const wx = Math.round(bayX + (cellW - winW) * 0.5);
      const wy = Math.round(floorBot - sillFromBot - winH);

      // Vertical stone pilasters framing Roman travertine / brick corners
      if (variant === 'travertine_roman' && c === 0) {
        cctx.fillStyle = palette.slab;
        cctx.fillRect(bayX, floorTop, 8, cellH);
        cctx.fillStyle = 'rgba(0,0,0,0.14)';
        cctx.fillRect(bayX + 8, floorTop, 2, cellH);
      }

      // Recessed stone surround + protruding sill
      if (variant !== 'glass_modern') {
        cctx.fillStyle = palette.sill;
        cctx.fillRect(wx - 4, wy - 4, winW + 8, winH + 4);
        cctx.fillRect(wx - 6, wy + winH, winW + 12, 6);
        cctx.fillStyle = 'rgba(20,16,12,0.28)';
        cctx.fillRect(wx - 4, wy + winH + 6, winW + 8, 5); // subtle rain AO drip
        // Rain streak below window corners
        cctx.fillStyle = 'rgba(55,48,40,0.08)';
        cctx.fillRect(wx - 2, wy + winH + 10, 4, 14);
        cctx.fillRect(wx + winW - 2, wy + winH + 10, 4, 14);
      }

      // Window frame
      cctx.fillStyle = palette.frame;
      cctx.fillRect(wx - 2, wy - 2, winW + 4, winH + 4);

      // Reflective glass gradient
      const gg = cctx.createLinearGradient(wx, wy, wx, wy + winH);
      gg.addColorStop(0, palette.glassTop);
      gg.addColorStop(0.58, palette.glassBot);
      gg.addColorStop(1, '#121922');
      cctx.fillStyle = gg;
      cctx.fillRect(wx, wy, winW, winH);

      // Interior curtain/blind depth
      if (variant !== 'glass_modern' && roll > 0.22) {
        cctx.fillStyle = roll > 0.55 ? 'rgba(240,236,228,0.34)' : 'rgba(218,210,198,0.26)';
        const cw = Math.round(winW * (roll > 0.6 ? 0.28 : 0.22));
        cctx.fillRect(wx + 2, wy + 2, cw, winH - 4);
        cctx.fillRect(wx + winW - cw - 2, wy + 2, cw, winH - 4);
      } else if (variant === 'glass_modern' && roll > 0.42) {
        cctx.fillStyle = 'rgba(210,224,236,0.22)';
        cctx.fillRect(wx + 2, wy + 2, winW - 4, Math.round(winH * (0.22 + (roll - 0.42) * 0.55)));
      }

      // Crisp diagonal sky reflection sheen
      cctx.fillStyle = 'rgba(220,238,255,0.13)';
      cctx.beginPath();
      cctx.moveTo(wx, wy);
      cctx.lineTo(wx + winW * 0.55, wy);
      cctx.lineTo(wx, wy + winH * 0.52);
      cctx.closePath();
      cctx.fill();

      // Mullions (human-scale panes)
      cctx.fillStyle = palette.frame;
      if (variant === 'glass_modern') {
        const sub = 3;
        for (let m = 1; m < sub; m++) {
          cctx.fillRect(wx + Math.round((winW * m) / sub) - 1, wy, 2, winH);
        }
        cctx.fillRect(wx, wy + Math.round(winH * 0.35), winW, 2);
      } else {
        cctx.fillRect(wx + Math.round(winW * 0.5) - 1, wy, 2, winH);
        if (winH >= 60) cctx.fillRect(wx, wy + Math.round(winH * 0.26), winW, 2);
      }

      // Juliet wrought-iron balcony railing on residential windows
      if (
        (variant === 'brick_warm' || variant === 'brick_ochre' || variant === 'travertine_roman') &&
        (c + r) % 3 === 1
      ) {
        const railH = Math.round(winH * 0.32);
        const ry = wy + winH - railH;
        cctx.fillStyle = '#202429';
        cctx.fillRect(wx - 4, ry, winW + 8, 2);
        for (let bx = wx - 2; bx <= wx + winW + 2; bx += 7) {
          cctx.fillRect(bx, ry, 1.5, railH);
        }
      }

      // Roughness: shiny glass vs matte masonry
      rctx.fillStyle = '#1e1e1e';
      rctx.fillRect(wx, wy, winW, winH);

      // Normal map recess for window panes
      const xEnd = Math.min(w - 1, wx + winW);
      const yEnd = Math.min(h - 1, wy + winH);
      for (let py = Math.max(0, wy); py < yEnd; py++) {
        for (let px = Math.max(0, wx); px < xEnd; px++) {
          normHeight[py * w + px] = 0.22;
        }
      }

      // Nighttime interior lights
      if (roll > 0.42) {
        ectx.fillStyle =
          variant === 'glass_modern'
            ? roll > 0.7 ? '#d7ebff' : '#fff0cf'
            : roll > 0.72 ? '#ffd28c' : '#ffe9be';
        ectx.fillRect(wx + 2, wy + 2, winW - 4, winH - 4);
      }
    }
  }

  const normalData = buildNormalDataFromHeight(normHeight, w, h, 3.4);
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
 * 9. True 1:1 Metric Ground-Floor Shopfront & Lobby Strip (EXACTLY 3.80 m tall × 14.40 m wide)
 * - 0.00..0.55 m: Dark granite/basalt sidewalk plinth
 * - 0.55..3.05 m: Recessed retail display glazing, glass entrance door, or steel roll-up shutter
 * - 3.05..3.80 m: Clean fascia signboard band + stone cornice drip ledge
 */
export function createMetricGroundShopPbrSet(
  anisotropy: number,
  seed: number
): FacadePbrSet {
  const w = 1024;
  const h = 256;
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
  normHeight.fill(0.88);

  // Textured granite/travertine structural piers
  cctx.fillStyle = '#4a453f';
  cctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#b4b4b4';
  rctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  let rng = (seed * 2654435761) ^ 0x45d9f3b;
  const rand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return (rng & 0xffff) / 0xffff;
  };
  for (let i = 0; i < 2400; i++) {
    cctx.fillStyle = rand() > 0.5 ? 'rgba(255,248,236,0.06)' : 'rgba(22,18,14,0.09)';
    cctx.fillRect(rand() * w, rand() * h, 2 + rand() * 5, 2 + rand() * 3);
  }

  // Top stone cornice drip ledge & bottom dark basalt plinth
  cctx.fillStyle = '#ded5c6';
  cctx.fillRect(0, 0, w, 12);
  cctx.fillStyle = 'rgba(20,16,12,0.28)';
  cctx.fillRect(0, 12, w, 3);
  cctx.fillStyle = '#262423';
  cctx.fillRect(0, h - 32, w, 32);
  cctx.fillStyle = 'rgba(255,255,255,0.1)';
  cctx.fillRect(0, h - 32, w, 2);

  const shops: Array<{
    title: string;
    sub: string;
    bg: string;
    accent: string;
    text: string;
    kind: 'market' | 'pharmacy' | 'cafe' | 'bakery' | 'fashion' | 'mobile' | 'pizza' | 'sweets';
  }> = [
    { title: 'سوپرمارکت ارومیه', sub: 'پخش روزانه · مواد غذایی', bg: '#123a63', accent: '#facc15', text: '#f8fafc', kind: 'market' },
    { title: 'داروخانه شبانه‌روزی', sub: 'دکتر رضایی · تجهیزات پزشکی', bg: '#0f5c41', accent: '#86efac', text: '#ffffff', kind: 'pharmacy' },
    { title: 'کافه چیچست', sub: 'قهوه تازه · کیک خانگی', bg: '#2c221d', accent: '#d99a5b', text: '#fef3c7', kind: 'cafe' },
    { title: 'نانوایی سنگک سنتی', sub: 'پخت تازه صبح و عصر', bg: '#6c3416', accent: '#fbbf24', text: '#fffbeb', kind: 'bakery' },
    { title: 'پوشاک و بوتیک ساوالان', sub: 'مجموعه فصل جدید', bg: '#242933', accent: '#cbd5e1', text: '#f1f5f9', kind: 'fashion' },
    { title: 'موبایل و تعمیرات', sub: 'لوازم جانبی · گلس اورجینال', bg: '#1d4ed8', accent: '#67e8f9', text: '#eff6ff', kind: 'mobile' },
    { title: 'پیتزا و فست‌فود', sub: 'ارسال سریع درون‌شهری', bg: '#7f1d1d', accent: '#fde047', text: '#fff7ed', kind: 'pizza' },
    { title: 'قنادی و شیرینی', sub: 'نقل ارومیه · باقلوا تازه', bg: '#581c3a', accent: '#f5d08a', text: '#fdf4ff', kind: 'sweets' },
  ];

  const bays = shops.length; // 8 distinct shops × 3.60 m = 28.80 m
  const bayW = w / bays;

  for (let b = 0; b < bays; b++) {
    const shop = shops[(b + seed) % shops.length];
    const bx = Math.round(b * bayW + 8);
    const bw = Math.round(bayW - 16);

    // Subtle stone column reveal
    cctx.fillStyle = 'rgba(0,0,0,0.22)';
    cctx.fillRect(bx - 2, 16, 2, h - 48);
    cctx.fillRect(bx + bw, 16, 2, h - 48);

    // Illuminated Persian fascia signboard (y: 16..58)
    cctx.fillStyle = shop.bg;
    cctx.fillRect(bx, 16, bw, 40);
    cctx.fillStyle = shop.accent;
    cctx.fillRect(bx, 16, bw, 3);
    cctx.fillRect(bx, 54, bw, 2);
    // Subtle top sheen
    cctx.fillStyle = 'rgba(255,255,255,0.09)';
    cctx.fillRect(bx, 19, bw, 12);

    // Pharmacy cross badge
    if (shop.kind === 'pharmacy') {
      cctx.fillStyle = '#22c55e';
      cctx.fillRect(bx + 8, 25, 6, 18);
      cctx.fillRect(bx + 2, 31, 18, 6);
    }

    // Crisp Persian RTL text on signboard
    cctx.save();
    cctx.textAlign = 'center';
    cctx.textBaseline = 'middle';
    cctx.fillStyle = shop.text;
    cctx.font = 'bold 12px Tahoma, "Vazirmatn", sans-serif';
    cctx.fillText(shop.title, bx + bw * (shop.kind === 'pharmacy' ? 0.56 : 0.5), 31, bw - (shop.kind === 'pharmacy' ? 24 : 8));
    cctx.fillStyle = shop.accent;
    cctx.font = '9px Tahoma, "Vazirmatn", sans-serif';
    cctx.fillText(shop.sub, bx + bw * (shop.kind === 'pharmacy' ? 0.56 : 0.5), 46, bw - (shop.kind === 'pharmacy' ? 24 : 10));
    cctx.restore();

    // Soft emissive backing on signboard
    ectx.fillStyle = shop.kind === 'cafe' ? '#4a351e' : shop.kind === 'pizza' ? '#4d1b1b' : '#263344';
    ectx.fillRect(bx + 2, 20, bw - 4, 32);

    // Opening (y: 59..222) -> ~2.45m clear height
    const oy = 59;
    const oh = 163;
    const shutterClosed = b === 3 && seed % 2 === 1;

    if (shutterClosed) {
      cctx.fillStyle = '#6c737c';
      cctx.fillRect(bx, oy, bw, oh);
      for (let sy = oy + 4; sy < oy + oh; sy += 6) {
        cctx.fillStyle = 'rgba(20,24,28,0.34)';
        cctx.fillRect(bx, sy, bw, 2);
        cctx.fillStyle = 'rgba(255,255,255,0.12)';
        cctx.fillRect(bx, sy + 2, bw, 1);
      }
      for (let py = oy; py < oy + oh; py++) {
        for (let px = bx; px < bx + bw; px++) {
          normHeight[py * w + px] = 0.55 + ((py % 6) < 2 ? -0.1 : 0.05);
        }
      }
    } else {
      // Unique shop interior backdrop
      const gg = cctx.createLinearGradient(bx, oy, bx, oy + oh);
      if (shop.kind === 'pharmacy') {
        gg.addColorStop(0, '#c8e4d9');
        gg.addColorStop(0.55, '#a7cbbd');
        gg.addColorStop(1, '#4c6d63');
      } else if (shop.kind === 'cafe' || shop.kind === 'bakery' || shop.kind === 'sweets') {
        gg.addColorStop(0, '#4d3221');
        gg.addColorStop(0.55, '#684127');
        gg.addColorStop(1, '#291810');
      } else if (shop.kind === 'fashion') {
        gg.addColorStop(0, '#3a424d');
        gg.addColorStop(0.6, '#505b69');
        gg.addColorStop(1, '#20262e');
      } else if (shop.kind === 'mobile') {
        gg.addColorStop(0, '#1e3a5f');
        gg.addColorStop(0.6, '#284c7a');
        gg.addColorStop(1, '#122238');
      } else if (shop.kind === 'pizza') {
        gg.addColorStop(0, '#592018');
        gg.addColorStop(0.6, '#7a331d');
        gg.addColorStop(1, '#2b120d');
      } else {
        gg.addColorStop(0, '#2a3e4c');
        gg.addColorStop(0.55, '#3b505d');
        gg.addColorStop(1, '#1b262e');
      }
      cctx.fillStyle = gg;
      cctx.fillRect(bx, oy, bw, oh);

      // Detailed window merchandise / shelves / silhouettes
      if (shop.kind === 'market') {
        const shelfColors = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#f97316', '#e2e8f0'];
        for (let row = 0; row < 4; row++) {
          const ry = oy + 32 + row * 28;
          cctx.fillStyle = 'rgba(255,255,255,0.28)';
          cctx.fillRect(bx + 6, ry, bw * 0.62, 3);
          for (let px = bx + 8; px < bx + bw * 0.64; px += 7) {
            cctx.fillStyle = shelfColors[(Math.floor(px) + row * 3) % shelfColors.length];
            cctx.fillRect(px, ry - 11, 5, 11);
          }
        }
      } else if (shop.kind === 'cafe' || shop.kind === 'sweets') {
        // Warm pendant lamps inside window
        for (const frac of [0.22, 0.45]) {
          const lx = bx + bw * frac;
          cctx.fillStyle = '#1f1612';
          cctx.fillRect(lx, oy + 4, 2, 34);
          cctx.fillStyle = '#fde68a';
          cctx.beginPath();
          cctx.arc(lx + 1, oy + 40, 5, 0, Math.PI * 2);
          cctx.fill();
        }
        // Display counter
        cctx.fillStyle = '#3b2416';
        cctx.fillRect(bx + 4, oy + 108, bw * 0.6, oh - 108);
        cctx.fillStyle = 'rgba(255,245,220,0.45)';
        cctx.fillRect(bx + 6, oy + 96, bw * 0.56, 12);
      } else if (shop.kind === 'fashion') {
        // Clothing rack & lit torso silhouettes
        cctx.fillStyle = '#cbd5e1';
        cctx.fillRect(bx + 8, oy + 56, bw * 0.54, 2);
        const garmentColors = ['#991b1b', '#1e3a8a', '#d6c7b2', '#065f46', '#1e293b'];
        for (let g = 0; g < 5; g++) {
          cctx.fillStyle = garmentColors[g];
          cctx.fillRect(bx + 12 + g * 10, oy + 58, 7, 36 + (g % 2) * 8);
        }
      } else {
        // Clean interior shelves / counter
        cctx.fillStyle = 'rgba(248,236,214,0.28)';
        cctx.fillRect(bx + 8, oy + 40, bw * 0.56, 5);
        cctx.fillRect(bx + 8, oy + 76, bw * 0.56, 5);
        cctx.fillRect(bx + 8, oy + 114, bw * 0.56, 44);
      }

      // Aluminum storefront mullions & entrance door
      const doorX = bx + Math.round(bw * 0.68);
      cctx.fillStyle = '#1b2128';
      cctx.fillRect(doorX, oy, 3, oh);
      cctx.fillRect(bx, oy, bw, 3);
      cctx.fillRect(bx, oy + oh - 3, bw, 3);
      cctx.fillRect(bx, oy, 3, oh);
      cctx.fillRect(bx + bw - 3, oy, 3, oh);
      // Transom divider
      cctx.fillRect(bx, oy + 26, bw, 2);
      // Metallic vertical door handle
      cctx.fillStyle = '#e2e8f0';
      cctx.fillRect(doorX + 7, oy + 82, 3, 28);

      // Subtle diagonal sky reflection on glass
      cctx.fillStyle = 'rgba(215,236,255,0.14)';
      cctx.beginPath();
      cctx.moveTo(bx + 3, oy + 3);
      cctx.lineTo(bx + bw * 0.46, oy + 3);
      cctx.lineTo(bx + 3, oy + oh * 0.62);
      cctx.closePath();
      cctx.fill();

      rctx.fillStyle = '#1c1c1c';
      rctx.fillRect(bx + 3, oy + 3, bw - 6, oh - 6);
      ectx.fillStyle = shop.kind === 'pharmacy' ? '#99f6e4' : shop.kind === 'mobile' ? '#bae6fd' : '#ffdca3';
      ectx.fillRect(bx + 5, oy + 5, bw - 10, oh - 10);

      for (let py = oy; py < oy + oh; py++) {
        for (let px = bx; px < bx + bw; px++) normHeight[py * w + px] = 0.22;
      }
    }
  }

  const normalData = buildNormalDataFromHeight(normHeight, w, h, 3.2);
  const finalizeCanvas = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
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
 * 10. Authentic Iranian Bituminous Membrane / Isogam (ایزوگام) & Gravel Roof PBR Set
 */
export function createBitumenRoofPbrSet(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const ctx = col.getContext('2d')!;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  ctx.fillStyle = '#7b7c7e';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(0, 0, size, size);

  let rng = 918273645;
  const rand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return (rng & 0xffff) / 0xffff;
  };

  // Overlapping silver-grey isogam roll seams
  for (let y = 0; y < size; y += 64) {
    ctx.fillStyle = 'rgba(40,42,44,0.34)';
    ctx.fillRect(0, y, size, 3);
    ctx.fillStyle = 'rgba(215,218,220,0.16)';
    ctx.fillRect(0, y + 3, size, 2);
  }
  for (let i = 0; i < 4200; i++) {
    const shade = rand();
    ctx.fillStyle = shade > 0.5 ? 'rgba(220,222,224,0.09)' : 'rgba(38,40,42,0.11)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = anisotropy;

  return { map, roughnessMap };
}

/**
 * 11. Organic Multi-Tone Park Grass / Orchard Turf PBR Set (Urmia parks & greenbelts)
 * Designed for world-meter UVs (`repeat = 0.055` => ~18m tile, zero plastic checkerboard).
 */
export function createParkGrassPbrSet(anisotropy: number, repeat = 0.055): PbrTextureSet {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const patch = tileableFbm(u, v, 4, 3, 211);
      const turf = tileableFbm(u, v, 14, 3, 389);
      const blade = tileableFbm(u, v, 36, 2, 577);
      const fine = hash2(x, y, size, 701);

      const h = patch * 0.25 + turf * 0.35 + blade * 0.28 + fine * 0.12;
      heights[y * size + x] = h;

      // Blend deep olive-emerald grass, sunlit warm meadow, and subtle dry loam clover spots
      const dryMask = Math.max(0, (patch - 0.62) * 2.2);
      const gR = 62 + turf * 34 + blade * 24 + dryMask * 48 + (fine - 0.5) * 14;
      const gG = 96 + turf * 42 + blade * 28 + dryMask * 16 + (fine - 0.5) * 16;
      const gB = 40 + turf * 16 + blade * 10 + dryMask * 12 + (fine - 0.5) * 10;

      const idx = (y * size + x) * 4;
      color[idx] = Math.max(36, Math.min(185, Math.round(gR)));
      color[idx + 1] = Math.max(58, Math.min(198, Math.round(gG)));
      color[idx + 2] = Math.max(24, Math.min(125, Math.round(gB)));
      color[idx + 3] = 255;

      const rVal = Math.round((0.88 + (1 - blade) * 0.1) * 255);
      rough[idx] = rough[idx + 1] = rough[idx + 2] = Math.max(210, Math.min(252, rVal));
      rough[idx + 3] = 255;
    }
  }

  const normal = buildNormalDataFromHeight(heights, size, size, 3.0);
  return {
    map: makeDataTexture(color, size, size, anisotropy, true, repeat, repeat),
    normalMap: makeDataTexture(normal, size, size, anisotropy, false, repeat, repeat),
    roughnessMap: makeDataTexture(rough, size, size, anisotropy, false, repeat, repeat),
  };
}

/**
 * 12. River Bank Pebbles, Damp Gravel & Sandy Silt PBR Set (Shahr Chay & canals)
 */
export function createRiverBankPbrSet(anisotropy: number, repeat = 1.0): PbrTextureSet {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const damp = tileableFbm(u, v, 5, 2, 163);
      const gravel = tileableFbm(u, v, 22, 3, 419);
      const pebbles = Math.pow(tileableFbm(u, v, 38, 2, 691), 1.45);
      const fine = hash2(x, y, size, 883);

      const h = gravel * 0.35 + pebbles * 0.5 + fine * 0.15;
      heights[y * size + x] = h;

      // Natural Urmia mountain river cobbles: warm grey, ochre silt, darker damp stone
      const tone = 92 + pebbles * 78 + gravel * 30 - damp * 26 + (fine - 0.5) * 18;
      const warmth = (pebbles - 0.45) * 14;
      const idx = (y * size + x) * 4;
      color[idx] = Math.max(58, Math.min(205, Math.round(tone + warmth)));
      color[idx + 1] = Math.max(54, Math.min(196, Math.round(tone + warmth * 0.45)));
      color[idx + 2] = Math.max(46, Math.min(176, Math.round(tone - warmth * 0.55 - 8)));
      color[idx + 3] = 255;

      const rVal = Math.round((0.72 + (1 - damp) * 0.22) * 255);
      rough[idx] = rough[idx + 1] = rough[idx + 2] = Math.max(165, Math.min(248, rVal));
      rough[idx + 3] = 255;
    }
  }

  const normal = buildNormalDataFromHeight(heights, size, size, 4.2);
  return {
    map: makeDataTexture(color, size, size, anisotropy, true, repeat, repeat),
    normalMap: makeDataTexture(normal, size, size, anisotropy, false, repeat, repeat),
    roughnessMap: makeDataTexture(rough, size, size, anisotropy, false, repeat, repeat),
  };
}

/**
 * 13. Urban Landuse / Compacted Earth & Stone Courtyard PBR Set
 * Eliminates flat putty polygons across commercial & industrial zones.
 */
export function createUrbanGroundPbrSet(anisotropy: number, repeat = 0.065): PbrTextureSet {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const jy = y % 64;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const jx = x % 64;
      const seam = jx < 2 || jy < 2 ? 1 : 0;
      const slabTone = (hash2(Math.floor(x / 64), Math.floor(y / 64), 4, 331) - 0.5) * 18;
      const macro = tileableFbm(u, v, 6, 3, 277);
      const grit = tileableFbm(u, v, 20, 2, 509);
      const fine = hash2(x, y, size, 643);

      heights[y * size + x] = (seam ? -0.32 : 0.08) + macro * 0.25 + grit * 0.25 + fine * 0.1;

      const base = 132 + slabTone + macro * 26 + grit * 18 + (fine - 0.5) * 10 - seam * 24;
      const idx = (y * size + x) * 4;
      color[idx] = Math.max(76, Math.min(198, Math.round(base + 6)));
      color[idx + 1] = Math.max(72, Math.min(192, Math.round(base)));
      color[idx + 2] = Math.max(62, Math.min(176, Math.round(base - 11)));
      color[idx + 3] = 255;

      const rVal = seam ? 245 : Math.round((0.86 + grit * 0.1) * 255);
      rough[idx] = rough[idx + 1] = rough[idx + 2] = Math.max(205, Math.min(252, rVal));
      rough[idx + 3] = 255;
    }
  }

  const normal = buildNormalDataFromHeight(heights, size, size, 2.4);
  return {
    map: makeDataTexture(color, size, size, anisotropy, true, repeat, repeat),
    normalMap: makeDataTexture(normal, size, size, anisotropy, false, repeat, repeat),
    roughnessMap: makeDataTexture(rough, size, size, anisotropy, false, repeat, repeat),
  };
}

/**
 * 14. Mottled Iranian Plane Tree (چنار) Bark Texture
 */
export function createPlaneTreeBarkTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#5c4f41';
  ctx.fillRect(0, 0, w, h);

  let rng = 771923;
  const rand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return (rng & 0xffff) / 0xffff;
  };
  // Exfoliating camo-like patches typical of Oriental plane trees
  const patches = ['#766958', '#8d816f', '#4b3f33', '#665a49', '#998d78'];
  for (let i = 0; i < 85; i++) {
    ctx.fillStyle = patches[Math.floor(rand() * patches.length)];
    const px = rand() * w;
    const py = rand() * h;
    ctx.beginPath();
    ctx.ellipse(px, py, 6 + rand() * 14, 14 + rand() * 28, (rand() - 0.5) * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(30,24,18,0.28)' : 'rgba(210,198,176,0.14)';
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 12 + rand() * 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 15. Alpha-Cutout Oriental Plane Tree (چنار) Leaf Cluster Card Texture
 */
export function createLeafClusterTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  let rng = 331991;
  const rand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return (rng & 0xffff) / 0xffff;
  };

  // Fine dark inner twigs
  ctx.strokeStyle = '#3d3326';
  ctx.lineWidth = 3;
  for (let t = 0; t < 7; t++) {
    const a = (t / 7) * Math.PI * 2 + (rand() - 0.5) * 0.3;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.54);
    ctx.quadraticCurveTo(
      size * 0.5 + Math.cos(a + 0.2) * 38,
      size * 0.5 + Math.sin(a + 0.2) * 38,
      size * 0.5 + Math.cos(a) * 86,
      size * 0.5 + Math.sin(a) * 82
    );
    ctx.stroke();
  }

  const leafColors = ['#355125', '#44632b', '#587130', '#707d34', '#8e8438', '#a88f3d'];
  // Overlapping palmate/serrated plane leaves
  for (let i = 0; i < 68; i++) {
    const ring = i / 68;
    const angle = rand() * Math.PI * 2;
    const dist = (0.14 + Math.pow(ring, 0.72) * 0.78) * (size * 0.39);
    const lx = size * 0.5 + Math.cos(angle) * dist;
    const ly = size * 0.5 + Math.sin(angle) * dist * 0.94;
    const r = 13 + rand() * 17;
    const color = leafColors[Math.min(leafColors.length - 1, Math.floor(ring * 4.5 + rand() * 2))];

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle + (rand() - 0.5) * 1.1);
    ctx.fillStyle = color;
    ctx.beginPath();
    // 5-lobe stylized maple/plane leaf silhouette
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.32, -r * 0.42);
    ctx.lineTo(r * 0.92, -r * 0.26);
    ctx.lineTo(r * 0.48, r * 0.14);
    ctx.lineTo(r * 0.65, r * 0.72);
    ctx.lineTo(0, r * 0.44);
    ctx.lineTo(-r * 0.65, r * 0.72);
    ctx.lineTo(-r * 0.48, r * 0.14);
    ctx.lineTo(-r * 0.92, -r * 0.26);
    ctx.lineTo(-r * 0.32, -r * 0.42);
    ctx.closePath();
    ctx.fill();
    // Subtle lighter mid-vein highlight
    ctx.strokeStyle = 'rgba(205,232,140,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.42);
    ctx.lineTo(0, -r * 0.65);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 16. Alpha-Cutout Layered Conifer / Pine Bough Texture
 */
export function createPineBoughTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  let rng = 882113;
  const rand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return (rng & 0xffff) / 0xffff;
  };
  const colors = ['#1b3b24', '#224a2b', '#2b5b33', '#366939'];
  for (let i = 0; i < 84; i++) {
    const a = (i / 84) * Math.PI * 2 + (rand() - 0.5) * 0.16;
    const len = size * (0.28 + rand() * 0.18);
    const sx = size * 0.5;
    const sy = size * 0.5;
    const ex = sx + Math.cos(a) * len;
    const ey = sy + Math.sin(a) * len;
    ctx.strokeStyle = colors[Math.floor(rand() * colors.length)];
    ctx.lineWidth = 10 + rand() * 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(a) * 14, sy + Math.sin(a) * 14);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Fine radiating needles at tips
    ctx.lineWidth = 2.4;
    for (let n = 0; n < 4; n++) {
      const na = a + (n - 1.5) * 0.35;
      ctx.beginPath();
      ctx.moveTo(ex * 0.8 + sx * 0.2, ey * 0.8 + sy * 0.2);
      ctx.lineTo(ex + Math.cos(na) * 16, ey + Math.sin(na) * 16);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}
