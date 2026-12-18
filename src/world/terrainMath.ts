import type { RegionId, SurfaceType, WeatherMode } from '../types/game';

/**
 * Interconnected 1400m x 1400m Open World Bounds
 * World spans X: [-700, 700], Z: [-700, 700]
 * Courtyard Home Base remains anchored at (0, 0) on a flat residential plateau (y = 0).
 */
export const OPEN_WORLD_BOUNDS = {
  minX: -690,
  maxX: 690,
  minZ: -690,
  maxZ: 690,
};

export interface RegionInfo {
  id: RegionId;
  name: string;
  subtitle: string;
  centerX: number;
  centerZ: number;
  spawnYaw?: number;
  color: string;
}

export const WORLD_REGIONS: RegionInfo[] = [
  { id: 'old_residential', name: 'محله قدیمی و حیاط خانه', subtitle: 'پایگاه اصلی و گاراژ شخصی', centerX: 0, centerZ: 0, spawnYaw: Math.PI, color: '#38bdf8' },
  { id: 'downtown', name: 'مرکز شهر مدرن', subtitle: 'برج‌های شیشه‌ای و بلوار مرکزی', centerX: 0, centerZ: -175, spawnYaw: Math.PI, color: '#60a5fa' },
  { id: 'commercial', name: 'منطقه تجاری و خرید', subtitle: 'پاساژها، پمپ بنزین و پارک مرکزی', centerX: 95, centerZ: -72, spawnYaw: Math.PI / 2, color: '#f59e0b' },
  { id: 'luxury_hills', name: 'تپه‌های ویلایی لوکس', subtitle: 'عمارت‌های مرتفع و جاده‌های مشرف به شهر', centerX: -240, centerZ: -210, spawnYaw: Math.PI, color: '#c084fc' },
  { id: 'suburban', name: 'حومه مسکونی', subtitle: 'خیابان‌های آرام و منازل ویلایی', centerX: -165, centerZ: -16, spawnYaw: -Math.PI / 2, color: '#4ade80' },
  { id: 'industrial', name: 'منطقه صنعتی', subtitle: 'انبارها، کارخانه‌ها و تعمیرگاه', centerX: -220, centerZ: 220, spawnYaw: Math.PI / 2, color: '#fb923c' },
  { id: 'port', name: 'بندر و اسکله کانتینرها', subtitle: 'جرثقیل‌های بندری و اسکله ساحلی', centerX: -390, centerZ: 345, spawnYaw: Math.PI / 2, color: '#2dd4bf' },
  { id: 'coastal', name: 'ساحل و جاده ساحلی', subtitle: 'بزرگراه اقیانوس و اسکله تفریحی', centerX: -520, centerZ: -40, spawnYaw: Math.PI, color: '#0ea5e9' },
  { id: 'countryside', name: 'دشت و جاده روستایی', subtitle: 'مزارع سبز و جاده‌های خاکی', centerX: 245, centerZ: 95, spawnYaw: Math.PI / 2, color: '#84cc16' },
  { id: 'forest', name: 'جنگل کاج شمالی', subtitle: 'مسیرهای جنگلی و کلبه چوبی', centerX: -150, centerZ: -460, spawnYaw: Math.PI, color: '#16a34a' },
  { id: 'mountain', name: 'ارتفاعات و گردنه کوهستان', subtitle: 'پیچ‌های شیب‌دار و چشم‌انداز شهر', centerX: 140, centerZ: -480, spawnYaw: Math.PI, color: '#94a3b8' },
  { id: 'racing_circuit', name: 'پیست اتومبیل‌رانی تایتان', subtitle: 'مسیر مسابقه آسفالت با پیت‌لین', centerX: 430, centerZ: -120, spawnYaw: Math.PI / 2, color: '#ef4444' },
  { id: 'desert', name: 'کویر و تپه‌های شنی', subtitle: 'مسیرهای بیابانی و تپه‌نوردی', centerX: 400, centerZ: 140, spawnYaw: Math.PI / 2, color: '#eab308' },
  { id: 'airport', name: 'فرودگاه بین‌المللی', subtitle: 'باند طولانی تست حداکثر سرعت', centerX: 130, centerZ: 445, spawnYaw: Math.PI / 2, color: '#cbd5e1' },
  { id: 'highway', name: 'بزرگراه کمربندی تایتان', subtitle: 'اتوبان پرسرعت بین‌منطقه‌ای', centerX: -60, centerZ: 220, spawnYaw: Math.PI / 2, color: '#facc15' },
  { id: 'mafi_urmia', name: 'محله مافی ارومیه', subtitle: 'بلوار رسالت، دستغیب، کوی مروت، شهید کوه‌کمری و شهرچای', centerX: 205, centerZ: -154, spawnYaw: Math.PI, color: '#14b8a6' },
];

export interface RoadSegmentDef {
  id: string;
  axis: 'x' | 'z';
  coord: number; // fixed z for 'x' axis road, fixed x for 'z' axis road
  min: number;
  max: number;
  width: number;
  kind: 'highway' | 'boulevard' | 'street' | 'alley' | 'dirt_road' | 'runway' | 'circuit';
}

// Primary interconnected road network across all 1400x1400m regions
export const WORLD_ROADS: RoadSegmentDef[] = [
  // Central City & Mafi Urmia Arterials (بلوار رسالت، خیابان مافی، خیابان فرهنگ)
  { id: 'blvd-courtyard', axis: 'x', coord: -16, min: -440, max: 320, width: 14, kind: 'boulevard' },
  { id: 'blvd-midtown', axis: 'x', coord: -72, min: -340, max: 320, width: 14, kind: 'boulevard' },
  { id: 'blvd-downtown-n', axis: 'x', coord: -140, min: -320, max: 320, width: 16, kind: 'boulevard' },
  { id: 'blvd-downtown-top', axis: 'x', coord: -240, min: -340, max: 320, width: 16, kind: 'boulevard' },

  // North-South City & Mafi Avenues (بلوار دستغیب، خیابان پیروزی، خیابان ساحلی شهرچای)
  { id: 'ave-central-n', axis: 'z', coord: 0, min: -360, max: -16, width: 14, kind: 'boulevard' },
  { id: 'ave-west', axis: 'z', coord: -58, min: -250, max: 220, width: 12, kind: 'street' },
  { id: 'ave-east', axis: 'z', coord: 58, min: -250, max: 220, width: 12, kind: 'street' },
  { id: 'ave-inner-w', axis: 'z', coord: -114, min: -250, max: 220, width: 14, kind: 'boulevard' },
  { id: 'ave-inner-e', axis: 'z', coord: 114, min: -250, max: 220, width: 14, kind: 'boulevard' },
  { id: 'ave-mafi-dastgheib', axis: 'z', coord: 175, min: -260, max: -10, width: 15, kind: 'boulevard' },
  { id: 'ave-mafi-piroozi', axis: 'z', coord: 235, min: -255, max: -12, width: 12, kind: 'street' },
  { id: 'ave-mafi-saheli', axis: 'z', coord: 290, min: -255, max: -12, width: 13, kind: 'boulevard' },

  // Authentic Mafi Urmia Residential Alleys (کوچه‌های مافی: کوی مروت، نهم پیروزی، شهید کوه‌کمری، ۴ مافی، ۲ مافی)
  { id: 'alley-mafi-morovvat', axis: 'x', coord: -190, min: 175, max: 290, width: 8.0, kind: 'alley' },
  { id: 'alley-mafi-piroozi9', axis: 'x', coord: -108, min: 175, max: 235, width: 7.5, kind: 'alley' },
  { id: 'alley-mafi-koohkamari', axis: 'z', coord: 205, min: -240, max: -140, width: 8.0, kind: 'alley' },
  { id: 'alley-mafi-4', axis: 'z', coord: 264, min: -240, max: -140, width: 7.5, kind: 'alley' },
  { id: 'alley-mafi-2', axis: 'z', coord: 205, min: -140, max: -72, width: 7.5, kind: 'alley' },

  // Grand Ring Highway Network (connects Airport, Port, Coastal, Hills, Mountain, Racing Circuit, Desert)
  { id: 'hwy-north', axis: 'x', coord: -360, min: -520, max: 520, width: 20, kind: 'highway' },
  { id: 'hwy-south', axis: 'x', coord: 220, min: -520, max: 520, width: 20, kind: 'highway' },
  { id: 'hwy-west-coast', axis: 'z', coord: -520, min: -370, max: 420, width: 18, kind: 'highway' },
  { id: 'hwy-east-desert', axis: 'z', coord: 320, min: -370, max: 480, width: 18, kind: 'highway' },
  { id: 'hwy-airport-link', axis: 'x', coord: 360, min: -320, max: 480, width: 16, kind: 'highway' },
  { id: 'hwy-port-link', axis: 'z', coord: -320, min: 200, max: 430, width: 16, kind: 'boulevard' },

  // Luxury Hills Loop
  { id: 'hills-road-w', axis: 'z', coord: -240, min: -360, max: -140, width: 11, kind: 'street' },

  // Racing Circuit Perimeter Oval at East (+350..+540, -300..-120)
  { id: 'circuit-n', axis: 'x', coord: -300, min: 350, max: 540, width: 15, kind: 'circuit' },
  { id: 'circuit-s', axis: 'x', coord: -120, min: 350, max: 540, width: 15, kind: 'circuit' },
  { id: 'circuit-w', axis: 'z', coord: 350, min: -300, max: -120, width: 15, kind: 'circuit' },
  { id: 'circuit-e', axis: 'z', coord: 540, min: -300, max: -120, width: 15, kind: 'circuit' },

  // Airport Main Runway & Taxiway at South-East (x: +60..+520, z: +445)
  { id: 'airport-runway', axis: 'x', coord: 445, min: 40, max: 540, width: 32, kind: 'runway' },
  { id: 'airport-taxiway', axis: 'x', coord: 398, min: 80, max: 480, width: 14, kind: 'street' },

  // Dirt / Off-road Mountain & Desert Trails
  { id: 'trail-mountain-w', axis: 'z', coord: 140, min: -590, max: -355, width: 9, kind: 'dirt_road' },
  { id: 'trail-mountain-top', axis: 'x', coord: -580, min: -160, max: 320, width: 9, kind: 'dirt_road' },
  { id: 'trail-forest-w', axis: 'z', coord: -150, min: -585, max: -355, width: 9, kind: 'dirt_road' },
  { id: 'trail-desert-e', axis: 'x', coord: 140, min: 315, max: 580, width: 10, kind: 'dirt_road' },
];

export interface StuntRampDef {
  id: string;
  x: number;
  z: number;
  yaw: number; // Direction of climb (+Z local climbs upward)
  width: number;
  length: number;
  height: number;
}

export interface SpeedBumpDef {
  id: string;
  x: number;
  z: number;
  yaw: number;
  w: number;
  height: number;
  halfLen: number;
}

export const WORLD_SPEED_BUMPS: SpeedBumpDef[] = [
  { id: 'sb-mafi-morovvat', x: 192, z: -190, yaw: Math.PI / 2, w: 7.4, height: 0.095, halfLen: 0.44 },
  { id: 'sb-mafi-koohkamari', x: 205, z: -158, yaw: 0, w: 7.4, height: 0.095, halfLen: 0.44 },
  { id: 'sb-mafi-piroozi9', x: 219, z: -108, yaw: Math.PI / 2, w: 6.8, height: 0.09, halfLen: 0.42 },
];

export const WORLD_RAMPS: StuntRampDef[] = [
  { id: 'ramp-airport', x: 260, z: 445, yaw: Math.PI / 2, width: 8.5, length: 16, height: 3.4 },
  { id: 'ramp-port', x: -415, z: 310, yaw: 0, width: 7.0, length: 13, height: 2.8 },
  { id: 'ramp-desert', x: 460, z: 140, yaw: Math.PI / 2, width: 8.0, length: 14, height: 3.0 },
  { id: 'ramp-highway-s', x: 0, z: 220, yaw: Math.PI / 2, width: 7.5, length: 14, height: 2.6 },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes exact ground height y at any (x, z) in the 1400x1400m open world.
 * Flat y=0 inside the urban city core, airport, port, and courtyard, rising smoothly
 * into Luxury Hills, Forest, and Mountain peaks, and sloping down to Coastal water in the far West.
 */
export function getTerrainHeight(x: number, z: number): number {
  let h = 0;

  // 1. Flat urban/airport/port mask keeps city streets, courtyard, circuit, and runway crisp
  const cityMaskX = 1 - smoothstep(130, 210, Math.abs(x));
  const cityMaskZ = 1 - smoothstep(-260, -340, z) * 0; // handled per region below

  // Urban core (-180..+180 X, -270..+120 Z) & Mafi Urmia (145..298 X, -265..-8 Z) strictly flat y=0
  const inFlatUrban =
    (Math.abs(x) < 160 && z > -265 && z < 110) ||
    (x >= 145 && x <= 298.5 && z >= -265 && z <= -8);
  const inAirport = x > 20 && x < 580 && z > 345 && z < 520;
  const inCircuit = x > 330 && x < 565 && z > -325 && z < -95;
  const inPort = x < -260 && z > 200;

  // 2. Mountain Region (North-East: z < -360, x > -80)
  if (z < -340 && x > -120) {
    const northFactor = smoothstep(-350, -610, z);
    const eastFactor = smoothstep(-110, 80, x) * (1 - smoothstep(420, 620, x));
    const ridge =
      Math.sin(x * 0.017) * Math.cos(z * 0.019) * 5.5 +
      Math.sin(x * 0.038 + z * 0.025) * 2.2;
    h += northFactor * eastFactor * (22.0 + ridge);
  }

  // 3. Forest Region (North-West: z < -340, x < -60)
  if (z < -340 && x < -40) {
    const northF = smoothstep(-350, -580, z);
    const westF = smoothstep(-50, -180, x) * (1 - smoothstep(-460, -560, x));
    h += northF * westF * (8.5 + Math.sin(x * 0.024) * Math.cos(z * 0.022) * 3.0);
  }

  // 4. Luxury Hills (West-North-West: x in [-430..-150], z in [-330..-110])
  if (x < -140 && x > -460 && z < -100 && z > -350) {
    const hillX = smoothstep(-150, -240, x) * (1 - smoothstep(-380, -455, x));
    const hillZ = smoothstep(-110, -185, z) * (1 - smoothstep(-300, -350, z));
    h += hillX * hillZ * (9.5 + Math.sin(x * 0.03) * 1.4);
  }

  // 5. Desert Dunes (East: x > 330, z > -60 && z < 330)
  if (x > 330 && z > -70 && z < 340) {
    const eastF = smoothstep(335, 430, x);
    const zF = smoothstep(-70, 20, z) * (1 - smoothstep(260, 335, z));
    const dunes = Math.sin(x * 0.032 + z * 0.018) * 3.2 + Math.cos(z * 0.045) * 1.6;
    h += eastF * zF * Math.max(0.5, 4.2 + dunes);
  }

  // 6. Countryside Gentle Rolling Hills (South-East outside Mafi Urmia & North buffer)
  if (x > 165 && x < 298 && z > -8 && z < 195) {
    const rollF = smoothstep(165, 225, x) * (1 - smoothstep(275, 298, x));
    const zFade = smoothstep(-8, 30, z) * (1 - smoothstep(165, 195, z));
    h += rollF * zFade * (1.8 + Math.sin(x * 0.028) * Math.cos(z * 0.028) * 1.4);
  }

  // 7. Coastal Slope into Ocean (Far West: x < -550)
  if (x < -545) {
    const coastDrop = smoothstep(-545, -635, x);
    h -= coastDrop * 4.5;
  }

  // 7b. Shahar Chay Riverbed (Urmia East border of Mafi: x in [298.5, 309.5], z in [-270, 195])
  const onShaharChayBridge =
    Math.abs(z + 240) < 9.0 ||
    Math.abs(z + 140) < 9.0 ||
    Math.abs(z + 72) < 8.0 ||
    Math.abs(z + 16) < 8.0;
  if (x > 298.5 && x < 309.5 && z > -270 && z < 195 && !onShaharChayBridge) {
    const channelMask = smoothstep(298.5, 301.2, x) * (1 - smoothstep(306.8, 309.5, x));
    const endFade = smoothstep(-270, -252, z) * (1 - smoothstep(178, 195, z));
    h = -1.65 * channelMask * endFade;
  }

  if (inFlatUrban || inAirport || inCircuit || inPort || (x > 298.5 && x < 310.5 && onShaharChayBridge)) {
    h = 0;
  } else {
    // Smoothly grade major paved highways so roads never have sudden jagged cliffs
    for (const r of WORLD_ROADS) {
      if (r.kind === 'dirt_road') continue;
      if (r.axis === 'x' && x >= r.min - 12 && x <= r.max + 12) {
        const d = Math.abs(z - r.coord);
        const halfW = r.width * 0.5;
        if (d < halfW + 10) {
          const flatten = 1 - smoothstep(halfW, halfW + 10, d);
          if (r.kind === 'highway') h *= 1 - flatten * 0.85;
        }
      } else if (r.axis === 'z' && z >= r.min - 12 && z <= r.max + 12) {
        const d = Math.abs(x - r.coord);
        const halfW = r.width * 0.5;
        if (d < halfW + 10) {
          const flatten = 1 - smoothstep(halfW, halfW + 10, d);
          if (r.kind === 'highway') h *= 1 - flatten * 0.85;
        }
      }
    }
  }

  // Keep slight city outer transition smooth
  void cityMaskX;
  void cityMaskZ;

  // 8. Check Drivable Stunt Ramps
  for (const ramp of WORLD_RAMPS) {
    const dx = x - ramp.x;
    const dz = z - ramp.z;
    const sin = Math.sin(ramp.yaw);
    const cos = Math.cos(ramp.yaw);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    if (Math.abs(localX) <= ramp.width * 0.5 && Math.abs(localZ) <= ramp.length * 0.5) {
      const t = (localZ + ramp.length * 0.5) / ramp.length;
      const rampY = h + t * ramp.height;
      if (rampY > h) h = rampY;
    }
  }

  // 9. Physical Speed Bumps & Courtyard Gate Threshold Curb
  for (const sb of WORLD_SPEED_BUMPS) {
    const dx = x - sb.x;
    const dz = z - sb.z;
    if (Math.abs(dx) > sb.w && Math.abs(dz) > sb.w) continue;
    const sin = Math.sin(sb.yaw);
    const cos = Math.cos(sb.yaw);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    if (Math.abs(localX) <= sb.w * 0.5 && Math.abs(localZ) <= sb.halfLen) {
      const phase = (localZ / sb.halfLen) * Math.PI * 0.5;
      h += Math.cos(phase) * sb.height;
    }
  }

  // Courtyard gate driveway threshold strip (z = -7.5)
  if (Math.abs(x) <= 2.1 && z >= -7.85 && z <= -7.15) {
    const tz = (z + 7.5) / 0.35;
    h += Math.cos(tz * Math.PI * 0.5) * 0.042;
  }

  return h;
}

/**
 * Returns water surface height (meters) at (x, z) for Shahar Chay river, coastal sea,
 * and storm floodplains during heavy rain; returns null when surface is dry ground.
 */
export function getWaterSurfaceHeight(x: number, z: number, weather: WeatherMode = 'clear'): number | null {
  const isFlood = weather === 'heavy_rain';
  const onShaharChayBridge =
    Math.abs(z + 240) < 9.0 ||
    Math.abs(z + 140) < 9.0 ||
    Math.abs(z + 72) < 8.0 ||
    Math.abs(z + 16) < 8.0;

  // 1. Shahar Chay River Channel (always water at -0.32m; swells to -0.02m & overflows Saheli edge in heavy storm)
  if (!onShaharChayBridge) {
    const minChanX = isFlood ? 284 : 298.5;
    const maxChanX = isFlood ? 314 : 309.5;
    if (x >= minChanX && x <= maxChanX && z >= -270 && z <= 195) {
      return isFlood ? 0.24 : -0.32;
    }
  }

  // 2. Western Coastal Ocean (ocean plane at -1.55m, swells to -1.15m in heavy rain storm surge)
  if (x < -545) {
    return isFlood ? -1.15 : -1.55;
  }

  // 3. Heavy-Rain Flash-Flood Zones (سیلاب شهری در معابر کم‌ارتفاع ساحلی و کمربندی)
  if (isFlood) {
    if (x < -512 && x >= -545) return 0.28;
    if (z >= 209 && z <= 231 && x >= -130 && x <= 145) return 0.25;
  }

  return null;
}

export function getTerrainNormal(x: number, z: number): { nx: number; ny: number; nz: number } {
  const eps = 0.6;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { nx: nx / len, ny: ny / len, nz: nz / len };
}

export function isOnPavedRoad(x: number, z: number): 'asphalt' | 'dirt_road' | 'runway' | null {
  for (const r of WORLD_ROADS) {
    const hw = r.width * 0.5;
    if (r.axis === 'x') {
      if (x >= r.min - 2 && x <= r.max + 2 && Math.abs(z - r.coord) <= hw) {
        if (r.kind === 'dirt_road') return 'dirt_road';
        if (r.kind === 'runway') return 'runway';
        return 'asphalt';
      }
    } else {
      if (z >= r.min - 2 && z <= r.max + 2 && Math.abs(x - r.coord) <= hw) {
        if (r.kind === 'dirt_road') return 'dirt_road';
        if (r.kind === 'runway') return 'runway';
        return 'asphalt';
      }
    }
  }
  return null;
}

export function getSurfaceType(x: number, z: number, weather: WeatherMode = 'clear'): SurfaceType {
  // Courtyard concrete/tile
  if (Math.abs(x) < 6 && z > -8 && z < 8) {
    return 'concrete';
  }

  const road = isOnPavedRoad(x, z);
  if (road === 'asphalt' || road === 'runway') {
    return weather === 'rain' || weather === 'heavy_rain' ? 'wet_asphalt' : 'asphalt';
  }
  if (road === 'dirt_road') {
    return 'gravel';
  }

  // Airport apron & Port concrete
  if (x > 40 && x < 540 && z > 350 && z < 500) return 'concrete';
  if (x < -280 && z > 210) return 'concrete';

  // Coastal Beach & Desert Sand
  if (x < -535 && x > -610) return 'sand';
  if (x > 335 && z > -60 && z < 340) return 'sand';

  // Mafi Niayesh Park grass lawn vs urban concrete & Shahar Chay riverbed
  if (x >= 244 && x <= 280 && z >= -128 && z <= -84) return 'grass';
  if (x > 299.5 && x < 308.5 && z > -265 && z < 195) return 'gravel';
  if (z < -360 && x > 20) return 'dirt';
  if (Math.abs(x) < 165 && z > -265 && z < 110) return 'concrete';
  if (x >= 165 && x <= 298.5 && z >= -265 && z <= -8) return 'concrete';

  return 'grass';
}

export function getSurfaceFriction(surface: SurfaceType, offroadCapability = 0.4): {
  grip: number;
  rollingDrag: number;
} {
  switch (surface) {
    case 'asphalt':
      return { grip: 1.05, rollingDrag: 0.015 };
    case 'wet_asphalt':
      return { grip: 0.72, rollingDrag: 0.022 };
    case 'concrete':
      return { grip: 0.98, rollingDrag: 0.018 };
    case 'gravel':
      return { grip: 0.74 + offroadCapability * 0.14, rollingDrag: 0.036 - offroadCapability * 0.01 };
    case 'dirt':
      return { grip: 0.68 + offroadCapability * 0.16, rollingDrag: 0.044 - offroadCapability * 0.012 };
    case 'grass':
      return { grip: 0.62 + offroadCapability * 0.15, rollingDrag: 0.052 - offroadCapability * 0.014 };
    case 'sand':
      return { grip: 0.52 + offroadCapability * 0.2, rollingDrag: 0.075 - offroadCapability * 0.024 };
  }
}

export function getRegionAt(x: number, z: number): RegionInfo {
  if (Math.abs(x) <= 65 && z >= -35 && z <= 75) return WORLD_REGIONS[0]; // old_residential
  if (x > 40 && x < 560 && z > 345) return WORLD_REGIONS[13]; // airport
  if (x < -300 && z > 200) return WORLD_REGIONS[6]; // port
  if (x < -505) return WORLD_REGIONS[7]; // coastal
  if (x > 330 && z < -80 && z > -330) return WORLD_REGIONS[11]; // racing_circuit
  if (x > 330 && z >= -80 && z <= 345) return WORLD_REGIONS[12]; // desert
  if (z < -350 && x >= -10) return WORLD_REGIONS[10]; // mountain
  if (z < -350 && x < -10) return WORLD_REGIONS[9]; // forest
  if (x < -140 && z < -95 && z >= -350) return WORLD_REGIONS[3]; // luxury_hills
  if (x < -150 && z > 100 && z <= 345) return WORLD_REGIONS[5]; // industrial
  if (Math.abs(x) <= 130 && z < -80 && z >= -340) return WORLD_REGIONS[1]; // downtown
  if (x >= 145 && x <= 325 && z >= -265 && z <= -8) return WORLD_REGIONS[15]; // mafi_urmia
  if (x > 50 && x < 145 && z >= -100 && z <= 100) return WORLD_REGIONS[2]; // commercial
  if (x < -55 && x >= -340 && z >= -95 && z <= 100) return WORLD_REGIONS[4]; // suburban
  if (x > 145 && x <= 330 && z > -8 && z <= 210) return WORLD_REGIONS[8]; // countryside
  return WORLD_REGIONS[14]; // highway
}
