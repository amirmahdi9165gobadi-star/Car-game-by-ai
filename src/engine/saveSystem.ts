import {
  DEFAULT_UPGRADES,
  GRAPHICS_PRESET_CONFIGS,
  VEHICLE_SPECS,
  type GraphicsQuality,
  type GraphicsSettings,
  type RegionId,
  type SavedVehicleConfig,
  type TransmissionMode,
  type VehicleCustomization,
  type VehicleId,
  type VehicleUpgrades,
} from '../types/game';

export type AchievementId =
  | 'first_drive'
  | 'speed_demon_200'
  | 'explorer_5_regions'
  | 'explorer_all_regions'
  | 'collector_5_cars'
  | 'mission_master'
  | 'airtime_stunt';

export interface AchievementDef {
  id: AchievementId;
  title: string;
  description: string;
  reward: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_drive', title: 'شروع ماجراجویی', description: 'برای اولین بار از حیاط وارد شهر شوید', reward: 300 },
  { id: 'speed_demon_200', title: 'سرعت بالای ۲۰۰', description: 'به سرعت ۲۰۰ کیلومتر بر ساعت برسید', reward: 800 },
  { id: 'explorer_5_regions', title: 'جهانگرد تازه‌کار', description: '۵ منطقه مختلف نقشه را کشف کنید', reward: 600 },
  { id: 'explorer_all_regions', title: 'فاتح نقشه تایتان', description: '۱۰ منطقه مختلف از نقشه را کشف کنید', reward: 2000 },
  { id: 'collector_5_cars', title: 'کلکسیونر گاراژ', description: 'حداقل ۵ خودرو در گاراژ داشته باشید', reward: 1500 },
  { id: 'mission_master', title: 'راننده حرفه‌ای', description: '۳ مأموریت یا مسابقه را با موفقیت کامل کنید', reward: 1200 },
  { id: 'airtime_stunt', title: 'پرواز آزاد', description: 'یک پرش بلند هوایی با خودرو ثبت کنید', reward: 500 },
];

export interface SaveGameState {
  version: number;
  credits: number;
  selectedVehicle: VehicleId;
  ownedVehicles: VehicleId[];
  vehicleConfigs: Partial<Record<VehicleId, SavedVehicleConfig>>;
  discoveredRegions: RegionId[];
  completedMissions: number;
  bestTimesSec: Record<string, number>;
  achievements: AchievementId[];
  distanceDrivenKm: number;
  settings: {
    quality: GraphicsQuality;
    graphicsSettings: GraphicsSettings;
    transmission: TransmissionMode;
    muted: boolean;
    volume: number;
    absEnabled: boolean;
    tcEnabled: boolean;
    showFps: boolean;
  };
}

const STORAGE_KEY = 'project_titan_save_v1';

export function getDefaultCustomization(id: VehicleId): VehicleCustomization {
  const spec = VEHICLE_SPECS[id];
  return {
    paintColor: spec.defaultPaint,
    rimColor: spec.defaultRimColor,
    clearcoat: 1.0,
    metalness: 0.64,
    roughness: 0.18,
    finishStyle: 'gloss',
    rimStyle: 'stock',
    spoilerStyle: 'none',
  };
}

export function createDefaultSaveState(): SaveGameState {
  return {
    version: 1,
    credits: 3500,
    selectedVehicle: 'ferrari_458',
    ownedVehicles: ['ferrari_458', 'rally_gt', 'peugeot_405'],
    vehicleConfigs: {
      ferrari_458: { customization: getDefaultCustomization('ferrari_458'), upgrades: { ...DEFAULT_UPGRADES } },
      rally_gt: { customization: getDefaultCustomization('rally_gt'), upgrades: { ...DEFAULT_UPGRADES } },
      peugeot_405: { customization: getDefaultCustomization('peugeot_405'), upgrades: { ...DEFAULT_UPGRADES } },
    },
    discoveredRegions: ['old_residential'],
    completedMissions: 0,
    bestTimesSec: {},
    achievements: [],
    distanceDrivenKm: 0,
    settings: {
      quality: 'high',
      graphicsSettings: { ...GRAPHICS_PRESET_CONFIGS.high },
      transmission: 'auto',
      muted: false,
      volume: 0.85,
      absEnabled: true,
      tcEnabled: true,
      showFps: false,
    },
  };
}

export function loadSaveState(): SaveGameState {
  const def = createDefaultSaveState();
  try {
    if (typeof localStorage === 'undefined') return def;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<SaveGameState>;
    return {
      ...def,
      ...parsed,
      ownedVehicles: Array.isArray(parsed.ownedVehicles) && parsed.ownedVehicles.length > 0
        ? (parsed.ownedVehicles as VehicleId[])
        : def.ownedVehicles,
      vehicleConfigs: { ...def.vehicleConfigs, ...(parsed.vehicleConfigs ?? {}) },
      discoveredRegions: Array.isArray(parsed.discoveredRegions)
        ? (parsed.discoveredRegions as RegionId[])
        : def.discoveredRegions,
      bestTimesSec: { ...(parsed.bestTimesSec ?? {}) },
      achievements: Array.isArray(parsed.achievements)
        ? (parsed.achievements as AchievementId[])
        : [],
      settings: (() => {
        const merged = { ...def.settings, ...(parsed.settings ?? {}) };
        const q: GraphicsQuality =
          merged.quality === 'low' ||
          merged.quality === 'medium' ||
          merged.quality === 'high' ||
          merged.quality === 'ultra' ||
          merged.quality === 'custom'
            ? merged.quality
            : 'high';
        const basePreset =
          q === 'custom' ? GRAPHICS_PRESET_CONFIGS.high : GRAPHICS_PRESET_CONFIGS[q];
        return {
          ...merged,
          quality: q,
          graphicsSettings: {
            ...basePreset,
            ...(parsed.settings?.graphicsSettings ?? {}),
            preset: q,
          },
          absEnabled: typeof merged.absEnabled === 'boolean' ? merged.absEnabled : true,
          tcEnabled: typeof merged.tcEnabled === 'boolean' ? merged.tcEnabled : true,
          showFps: typeof merged.showFps === 'boolean' ? merged.showFps : false,
        };
      })(),
    };
  } catch {
    return def;
  }
}

export function writeSaveState(state: SaveGameState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function getVehicleConfig(save: SaveGameState, id: VehicleId): SavedVehicleConfig {
  const existing = save.vehicleConfigs[id];
  if (existing) return existing;
  return {
    customization: getDefaultCustomization(id),
    upgrades: { ...DEFAULT_UPGRADES },
  };
}

export function getUpgradeCost(currentLevel: number): number {
  return 650 * (currentLevel + 1);
}

export function getUpgradedVehicleStats(id: VehicleId, upgrades: VehicleUpgrades) {
  const spec = VEHICLE_SPECS[id];
  const topSpeedMs = spec.topSpeedMs * (1 + upgrades.engineLevel * 0.075 + upgrades.transmissionLevel * 0.03);
  const engineForce = spec.engineForce * (1 + upgrades.engineLevel * 0.11 + upgrades.transmissionLevel * 0.05);
  const brakeRate = spec.brakeRate * (1 + upgrades.brakesLevel * 0.12);
  const gripFactor = spec.gripFactor * (1 + upgrades.tiresLevel * 0.09);
  const offroadCapability = Math.min(1, spec.offroadCapability + upgrades.suspensionLevel * 0.08 + upgrades.tiresLevel * 0.04);
  const horsepower = Math.round(spec.horsepower * (1 + upgrades.engineLevel * 0.12));
  const zeroToHundredSec = Number(
    Math.max(1.9, spec.zeroToHundredSec * (1 - upgrades.engineLevel * 0.07 - upgrades.transmissionLevel * 0.04)).toFixed(1)
  );
  const handlingScore = Math.min(100, Math.round(spec.handlingScore + upgrades.tiresLevel * 2 + upgrades.suspensionLevel * 2));
  return {
    topSpeedMs,
    engineForce,
    brakeRate,
    gripFactor,
    offroadCapability,
    horsepower,
    zeroToHundredSec,
    handlingScore,
  };
}
