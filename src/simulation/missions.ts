import type { MissionType } from '../types/game';

export interface WaypointDef {
  x: number;
  z: number;
  label: string;
}

export interface MissionDef {
  type: Exclude<MissionType, 'free_roam'>;
  title: string;
  subtitle: string;
  rewardCredits: number;
  startX: number;
  startZ: number;
  startYaw: number;
  waypoints: WaypointDef[];
}

export interface MissionState {
  type: MissionType;
  active: boolean;
  waypoints: WaypointDef[];
  currentIndex: number;
  elapsedSec: number;
  completed: boolean;
  lastResultSec: number | null;
  bestRaceSec: number | null;
  rewardCredits: number;
}

export const HIGHWAY_RACE_WAYPOINTS: WaypointDef[] = [
  { x: 40, z: -16, label: 'شروع: بلوار اصلی' },
  { x: 114, z: -72, label: 'خیابان شرق تجاری' },
  { x: 114, z: -240, label: 'داون‌تاون شمالی' },
  { x: -114, z: -240, label: 'تقاطع برج‌های مدرن' },
  { x: -320, z: -240, label: 'تپه‌های ویلایی غرب' },
  { x: -520, z: -40, label: 'بزرگراه ساحلی اقیانوس' },
  { x: -320, z: 220, label: 'بزرگراه بندر و صنعت' },
  { x: 0, z: 220, label: 'بزرگراه جنوبی تایتان' },
  { x: 0, z: -16, label: 'خط پایان: مقابل حیاط' },
];

export const CIRCUIT_RACE_WAYPOINTS: WaypointDef[] = [
  { x: 445, z: -300, label: 'پیچ ۱: مسیر شمال پیست' },
  { x: 540, z: -210, label: 'پیچ ۲: مسیر مستقیم شرق' },
  { x: 445, z: -120, label: 'پیچ ۳: خط جنوب پیست' },
  { x: 350, z: -210, label: 'خط پایان پیت‌لین' },
];

export const CITY_DELIVERY_WAYPOINTS: WaypointDef[] = [
  { x: -32, z: -22, label: 'پمپ بنزین تجاری' },
  { x: 31, z: -22, label: 'میدان و پارک مرکزی' },
  { x: 0, z: -175, label: 'مرکز برج‌های داون‌تاون' },
  { x: -360, z: 300, label: 'بندر و اسکله کانتینرها' },
  { x: 180, z: 445, label: 'ترمینال فرودگاه بین‌المللی' },
];

export const MOUNTAIN_OFFROAD_WAYPOINTS: WaypointDef[] = [
  { x: 140, z: -360, label: 'ورودی جاده کوهستان' },
  { x: 140, z: -490, label: 'دامنه صخره‌ای شرق' },
  { x: 60, z: -580, label: 'گردنه مرتفع شمالی' },
  { x: -150, z: -560, label: 'مسیر جنگل کاج' },
  { x: -150, z: -360, label: 'خط پایان خروجی جنگل' },
];

export const TAXI_FARE_WAYPOINTS: WaypointDef[] = [
  { x: 85, z: -16, label: 'سوار کردن مسافر: مرکز خرید' },
  { x: -180, z: -30, label: 'مقصد ۱: حومه مسکونی' },
  { x: -505, z: -15, label: 'مقصد ۲: اسکله ساحلی' },
  { x: 240, z: 375, label: 'مقصد نهایی: ترمینال فرودگاه' },
];

export const MISSION_CATALOG: MissionDef[] = [
  {
    type: 'highway_race',
    title: 'مسابقه بزرگراه کمربندی (۹ ایستگاه)',
    subtitle: 'عبور پرسرعت از داون‌تاون، ویلاها، ساحل و بزرگراه جنوب',
    rewardCredits: 1400,
    startX: 0,
    startZ: -16,
    startYaw: Math.PI / 2,
    waypoints: HIGHWAY_RACE_WAYPOINTS,
  },
  {
    type: 'circuit_race',
    title: 'گرندپری پیست اتومبیل‌رانی تایتان',
    subtitle: 'رقابت زمان‌گیری روی پیست آسفالت شرق',
    rewardCredits: 1100,
    startX: 350,
    startZ: -250,
    startYaw: 0,
    waypoints: CIRCUIT_RACE_WAYPOINTS,
  },
  {
    type: 'city_delivery',
    title: 'ارسال فوری بین‌منطقه‌ای (۵ مقصد)',
    subtitle: 'تحویل بسته از مرکز شهر به بندر و فرودگاه بین‌المللی',
    rewardCredits: 1000,
    startX: 0,
    startZ: -16,
    startYaw: -Math.PI / 2,
    waypoints: CITY_DELIVERY_WAYPOINTS,
  },
  {
    type: 'mountain_offroad',
    title: 'رالی آفرود کوهستان و جنگل',
    subtitle: 'مسیر خاکی و شیب‌دار ارتفاعات شمالی (پیشنهاد: شاسی‌بلند یا ۴×۴)',
    rewardCredits: 1300,
    startX: 140,
    startZ: -310,
    startYaw: Math.PI,
    waypoints: MOUNTAIN_OFFROAD_WAYPOINTS,
  },
  {
    type: 'taxi_fare',
    title: 'سفرهای ویژه تاکسی VIP',
    subtitle: 'جابجایی مسافران از پاساژ به ساحل و فرودگاه',
    rewardCredits: 950,
    startX: 25,
    startZ: -16,
    startYaw: Math.PI / 2,
    waypoints: TAXI_FARE_WAYPOINTS,
  },
];

const BEST_RACE_STORAGE_KEY = 'courtyard_best_race_sec_v1';

export function loadBestRaceTime(): number | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(BEST_RACE_STORAGE_KEY);
    if (!raw) return null;
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

export function saveBestRaceTime(sec: number): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(BEST_RACE_STORAGE_KEY, sec.toFixed(2));
  } catch {
    // Ignore
  }
}

export function createMissionState(type: MissionType = 'free_roam'): MissionState {
  const bestRaceSec = loadBestRaceTime();
  const def = MISSION_CATALOG.find((m) => m.type === type);
  if (!def) {
    return {
      type: 'free_roam',
      active: false,
      waypoints: [],
      currentIndex: 0,
      elapsedSec: 0,
      completed: false,
      lastResultSec: null,
      bestRaceSec,
      rewardCredits: 0,
    };
  }
  return {
    type: def.type,
    active: true,
    waypoints: def.waypoints,
    currentIndex: 0,
    elapsedSec: 0,
    completed: false,
    lastResultSec: null,
    bestRaceSec,
    rewardCredits: def.rewardCredits,
  };
}

export function stepMissionState(
  mission: MissionState,
  carX: number,
  carZ: number,
  dt: number
): 'none' | 'checkpoint' | 'completed' {
  if (!mission.active || mission.completed || mission.waypoints.length === 0) {
    return 'none';
  }

  mission.elapsedSec += dt;
  const target = mission.waypoints[mission.currentIndex];
  const dist = Math.hypot(carX - target.x, carZ - target.z);

  if (dist <= 6.2) {
    if (mission.currentIndex + 1 >= mission.waypoints.length) {
      mission.completed = true;
      mission.active = false;
      mission.lastResultSec = mission.elapsedSec;
      if (mission.type === 'highway_race') {
        if (mission.bestRaceSec === null || mission.elapsedSec < mission.bestRaceSec) {
          mission.bestRaceSec = mission.elapsedSec;
          saveBestRaceTime(mission.elapsedSec);
        }
      }
      return 'completed';
    }
    mission.currentIndex += 1;
    return 'checkpoint';
  }

  return 'none';
}

export function getActiveWaypoint(mission: MissionState): WaypointDef | null {
  if (!mission.active || mission.completed) return null;
  return mission.waypoints[mission.currentIndex] ?? null;
}
