export type VehicleId =
  | 'peugeot_405'
  | 'ferrari_458'
  | 'rally_gt'
  | 'apex_sports'
  | 'executive_suv'
  | 'pickup_4x4'
  | 'police_interceptor'
  | 'city_taxi'
  | 'superbike_r';

export type VehicleCategory =
  | 'classic'
  | 'sedan'
  | 'sports'
  | 'supercar'
  | 'racing'
  | 'suv'
  | 'offroad'
  | 'service'
  | 'motorcycle';

export type DrivetrainType = 'FWD' | 'RWD' | 'AWD';

export type WeatherMode = 'clear' | 'cloudy' | 'rain' | 'heavy_rain' | 'fog';
export type TimeOfDayPreset = 'sunrise' | 'day' | 'sunset' | 'night';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type TransmissionMode = 'auto' | 'manual';

export type CameraMode =
  | 'chase'
  | 'close'
  | 'hood'
  | 'cockpit'
  | 'cinematic'
  | 'orbit'
  | 'free';

export type SurfaceType =
  | 'asphalt'
  | 'wet_asphalt'
  | 'concrete'
  | 'gravel'
  | 'dirt'
  | 'sand'
  | 'grass';

export type RegionId =
  | 'old_residential'
  | 'downtown'
  | 'commercial'
  | 'luxury_hills'
  | 'industrial'
  | 'port'
  | 'coastal'
  | 'suburban'
  | 'countryside'
  | 'forest'
  | 'mountain'
  | 'desert'
  | 'airport'
  | 'racing_circuit'
  | 'highway';

export type MissionType =
  | 'free_roam'
  | 'highway_race'
  | 'circuit_race'
  | 'city_delivery'
  | 'mountain_offroad'
  | 'taxi_fare';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  category: VehicleCategory;
  categoryLabel: string;
  subtitle: string;
  sourceType: 'glb' | 'sculpted';
  modelUrl?: string;
  wheelUrl?: string;
  drivetrain: DrivetrainType;
  massKg: number;
  topSpeedMs: number;
  engineForce: number; // Peak wheel tractive acceleration factor (m/s^2 equivalent before mass/curve)
  brakeRate: number;
  maxSteerRad: number;
  wheelbase: number;
  trackWidth: number;
  wheelRadius: number;
  halfWidth: number;
  halfLength: number;
  suspensionRest: number;
  suspensionStiffness: number;
  gripFactor: number; // Base lateral tire grip multiplier
  driftFactor: number; // Ease of initiating controlled slide
  offroadCapability: number; // 0..1 reduces dirt/sand/grass speed penalty
  downforceCoeff: number;
  dragCoeff: number;
  engineProfile: 'inline4' | 'v8_exotic' | 'rally_turbo' | 'v8_truck' | 'sportbike';
  driverSeatOffset: { x: number; y: number; z: number };
  defaultPaint: string;
  defaultRimColor: string;
  horsepower: number;
  zeroToHundredSec: number;
  handlingScore: number;
  price: number; // 0 = starter/unlocked by default
}

export interface VehicleCustomization {
  paintColor: string;
  rimColor: string;
  clearcoat: number;
  metalness: number;
  roughness: number;
}

export interface VehicleUpgrades {
  engineLevel: number; // 0..3
  brakesLevel: number; // 0..3
  suspensionLevel: number; // 0..3
  tiresLevel: number; // 0..3
  transmissionLevel: number; // 0..3
}

export interface SavedVehicleConfig {
  customization: VehicleCustomization;
  upgrades: VehicleUpgrades;
}

export const DEFAULT_UPGRADES: VehicleUpgrades = {
  engineLevel: 0,
  brakesLevel: 0,
  suspensionLevel: 0,
  tiresLevel: 0,
  transmissionLevel: 0,
};

export const VEHICLE_SPECS: Record<VehicleId, VehicleSpec> = {
  peugeot_405: {
    id: 'peugeot_405',
    name: 'Peugeot 405 GLX',
    category: 'classic',
    categoryLabel: 'سدان کلاسیک',
    subtitle: 'سدان کلاسیک حیاط با درب بازشو و کابین کامل',
    sourceType: 'sculpted',
    drivetrain: 'FWD',
    massKg: 1140,
    topSpeedMs: 42.0, // ~151 km/h
    engineForce: 9.2,
    brakeRate: 18.0,
    maxSteerRad: 0.56,
    wheelbase: 2.66,
    trackWidth: 1.54,
    wheelRadius: 0.31,
    halfWidth: 0.86,
    halfLength: 2.22,
    suspensionRest: 0.32,
    suspensionStiffness: 28,
    gripFactor: 0.94,
    driftFactor: 0.42,
    offroadCapability: 0.48,
    downforceCoeff: 0.08,
    dragCoeff: 0.33,
    engineProfile: 'inline4',
    driverSeatOffset: { x: 0.36, y: 1.13, z: -0.02 },
    defaultPaint: '#4b5661',
    defaultRimColor: '#cfd5dc',
    horsepower: 120,
    zeroToHundredSec: 9.5,
    handlingScore: 79,
    price: 0,
  },
  ferrari_458: {
    id: 'ferrari_458',
    name: 'Ferrari 458 Italia',
    category: 'supercar',
    categoryLabel: 'سوپراسپرت',
    subtitle: 'موتور وسط V8 تنفس طبیعی با شتاب و آیرودینامیک مسابقه‌ای',
    sourceType: 'glb',
    modelUrl: '/models/ferrari.glb',
    drivetrain: 'RWD',
    massKg: 1380,
    topSpeedMs: 74.0, // ~266 km/h on airport/highway
    engineForce: 17.5,
    brakeRate: 28.0,
    maxSteerRad: 0.54,
    wheelbase: 2.65,
    trackWidth: 1.72,
    wheelRadius: 0.35,
    halfWidth: 0.96,
    halfLength: 2.26,
    suspensionRest: 0.25,
    suspensionStiffness: 42,
    gripFactor: 1.24,
    driftFactor: 0.78,
    offroadCapability: 0.22,
    downforceCoeff: 0.28,
    dragCoeff: 0.29,
    engineProfile: 'v8_exotic',
    driverSeatOffset: { x: 0.35, y: 1.01, z: -0.15 },
    defaultPaint: '#c81414',
    defaultRimColor: '#d8dde3',
    horsepower: 570,
    zeroToHundredSec: 3.4,
    handlingScore: 96,
    price: 0,
  },
  rally_gt: {
    id: 'rally_gt',
    name: 'Rally GT Coupe',
    category: 'racing',
    categoryLabel: 'مسابقه‌ای / رالی',
    subtitle: 'چهارچرخ محرک AWD، تعلیق رالی و چسبندگی فوق‌العاده در خاک و آسفالت',
    sourceType: 'glb',
    modelUrl: '/models/rally-chassis.glb',
    wheelUrl: '/models/rally-wheel.glb',
    drivetrain: 'AWD',
    massKg: 1260,
    topSpeedMs: 62.0, // ~223 km/h
    engineForce: 14.8,
    brakeRate: 25.0,
    maxSteerRad: 0.58,
    wheelbase: 2.7,
    trackWidth: 1.7,
    wheelRadius: 0.34,
    halfWidth: 0.98,
    halfLength: 2.34,
    suspensionRest: 0.34,
    suspensionStiffness: 34,
    gripFactor: 1.18,
    driftFactor: 0.85,
    offroadCapability: 0.86,
    downforceCoeff: 0.22,
    dragCoeff: 0.34,
    engineProfile: 'rally_turbo',
    driverSeatOffset: { x: 0.34, y: 1.06, z: -0.05 },
    defaultPaint: '#1b6dc1',
    defaultRimColor: '#e5e8ec',
    horsepower: 420,
    zeroToHundredSec: 3.9,
    handlingScore: 94,
    price: 0,
  },
  apex_sports: {
    id: 'apex_sports',
    name: 'Apex GT Coupe',
    category: 'sports',
    categoryLabel: 'اسپرت کوپه',
    subtitle: 'کوپه اسپرت شهری دیفرانسیل عقب آماده دریفت',
    sourceType: 'glb',
    modelUrl: '/models/traffic/sedan-sports.glb',
    drivetrain: 'RWD',
    massKg: 1410,
    topSpeedMs: 58.0, // ~208 km/h
    engineForce: 13.6,
    brakeRate: 23.0,
    maxSteerRad: 0.57,
    wheelbase: 2.68,
    trackWidth: 1.64,
    wheelRadius: 0.33,
    halfWidth: 0.92,
    halfLength: 2.22,
    suspensionRest: 0.28,
    suspensionStiffness: 36,
    gripFactor: 1.1,
    driftFactor: 0.92,
    offroadCapability: 0.35,
    downforceCoeff: 0.18,
    dragCoeff: 0.3,
    engineProfile: 'v8_exotic',
    driverSeatOffset: { x: 0.34, y: 1.06, z: -0.05 },
    defaultPaint: '#e0a812',
    defaultRimColor: '#252930',
    horsepower: 365,
    zeroToHundredSec: 4.5,
    handlingScore: 89,
    price: 1800,
  },
  executive_suv: {
    id: 'executive_suv',
    name: 'Monarch V8 SUV',
    category: 'suv',
    categoryLabel: 'شاسی‌بلند لوکس',
    subtitle: 'شاسی‌بلند سنگین‌وزن با تعلیق نرم و عبور مطمئن از مسیرهای کوهستانی',
    sourceType: 'glb',
    modelUrl: '/models/traffic/suv-luxury.glb',
    drivetrain: 'AWD',
    massKg: 2340,
    topSpeedMs: 49.0, // ~176 km/h
    engineForce: 11.4,
    brakeRate: 18.5,
    maxSteerRad: 0.52,
    wheelbase: 2.86,
    trackWidth: 1.76,
    wheelRadius: 0.38,
    halfWidth: 1.02,
    halfLength: 2.4,
    suspensionRest: 0.42,
    suspensionStiffness: 24,
    gripFactor: 0.92,
    driftFactor: 0.48,
    offroadCapability: 0.88,
    downforceCoeff: 0.08,
    dragCoeff: 0.42,
    engineProfile: 'v8_truck',
    driverSeatOffset: { x: 0.38, y: 1.38, z: 0.05 },
    defaultPaint: '#181b20',
    defaultRimColor: '#d8dde3',
    horsepower: 390,
    zeroToHundredSec: 6.1,
    handlingScore: 76,
    price: 2600,
  },
  pickup_4x4: {
    id: 'pickup_4x4',
    name: 'Titan Trail 4x4',
    category: 'offroad',
    categoryLabel: 'وانت آفرود',
    subtitle: 'پیکاپ ۴×۴ با ارتفاع بالا و گشتاور عالی برای کویر و کوهستان',
    sourceType: 'sculpted',
    drivetrain: 'AWD',
    massKg: 2180,
    topSpeedMs: 46.0, // ~165 km/h
    engineForce: 11.8,
    brakeRate: 17.5,
    maxSteerRad: 0.54,
    wheelbase: 3.05,
    trackWidth: 1.8,
    wheelRadius: 0.4,
    halfWidth: 1.02,
    halfLength: 2.55,
    suspensionRest: 0.46,
    suspensionStiffness: 25,
    gripFactor: 0.95,
    driftFactor: 0.65,
    offroadCapability: 0.96,
    downforceCoeff: 0.06,
    dragCoeff: 0.44,
    engineProfile: 'v8_truck',
    driverSeatOffset: { x: 0.4, y: 1.44, z: 0.18 },
    defaultPaint: '#155d47',
    defaultRimColor: '#3b4048',
    horsepower: 340,
    zeroToHundredSec: 6.8,
    handlingScore: 81,
    price: 2200,
  },
  police_interceptor: {
    id: 'police_interceptor',
    name: 'Titan PD Interceptor',
    category: 'service',
    categoryLabel: 'پلیس رهگیر',
    subtitle: 'خودرو گشت بزرگراه با آژیر نوری، شتاب قوی و پایداری بالا',
    sourceType: 'glb',
    modelUrl: '/models/traffic/police.glb',
    drivetrain: 'AWD',
    massKg: 1720,
    topSpeedMs: 60.0, // ~216 km/h
    engineForce: 13.8,
    brakeRate: 24.0,
    maxSteerRad: 0.55,
    wheelbase: 2.78,
    trackWidth: 1.68,
    wheelRadius: 0.34,
    halfWidth: 0.94,
    halfLength: 2.32,
    suspensionRest: 0.31,
    suspensionStiffness: 35,
    gripFactor: 1.12,
    driftFactor: 0.72,
    offroadCapability: 0.62,
    downforceCoeff: 0.16,
    dragCoeff: 0.32,
    engineProfile: 'v8_exotic',
    driverSeatOffset: { x: 0.35, y: 1.14, z: 0.0 },
    defaultPaint: '#1d2633',
    defaultRimColor: '#252930',
    horsepower: 400,
    zeroToHundredSec: 4.8,
    handlingScore: 88,
    price: 3200,
  },
  city_taxi: {
    id: 'city_taxi',
    name: 'Metro Yellow Cab',
    category: 'service',
    categoryLabel: 'تاکسی شهری',
    subtitle: 'سدان مخصوص مأموریت‌های جابجایی مسافر و درآمدزایی شهری',
    sourceType: 'glb',
    modelUrl: '/models/traffic/taxi.glb',
    drivetrain: 'FWD',
    massKg: 1360,
    topSpeedMs: 44.0, // ~158 km/h
    engineForce: 9.8,
    brakeRate: 19.0,
    maxSteerRad: 0.56,
    wheelbase: 2.7,
    trackWidth: 1.58,
    wheelRadius: 0.32,
    halfWidth: 0.9,
    halfLength: 2.25,
    suspensionRest: 0.32,
    suspensionStiffness: 29,
    gripFactor: 0.96,
    driftFactor: 0.45,
    offroadCapability: 0.45,
    downforceCoeff: 0.08,
    dragCoeff: 0.33,
    engineProfile: 'inline4',
    driverSeatOffset: { x: 0.34, y: 1.14, z: 0.0 },
    defaultPaint: '#eab308',
    defaultRimColor: '#cfd5dc',
    horsepower: 165,
    zeroToHundredSec: 8.6,
    handlingScore: 80,
    price: 900,
  },
  superbike_r: {
    id: 'superbike_r',
    name: 'Vortex RR-1000',
    category: 'motorcycle',
    categoryLabel: 'موتورسیکلت اسپرت',
    subtitle: 'سوپربایک فوق‌سبک با زاویه خم‌شدن در پیچ‌ها و شتاب خیره‌کننده',
    sourceType: 'sculpted',
    drivetrain: 'RWD',
    massKg: 205,
    topSpeedMs: 70.0, // ~252 km/h
    engineForce: 19.2,
    brakeRate: 24.5,
    maxSteerRad: 0.48,
    wheelbase: 1.44,
    trackWidth: 0.32,
    wheelRadius: 0.31,
    halfWidth: 0.42,
    halfLength: 1.06,
    suspensionRest: 0.28,
    suspensionStiffness: 38,
    gripFactor: 1.2,
    driftFactor: 0.55,
    offroadCapability: 0.38,
    downforceCoeff: 0.14,
    dragCoeff: 0.28,
    engineProfile: 'sportbike',
    driverSeatOffset: { x: 0, y: 1.12, z: -0.15 },
    defaultPaint: '#dc2626',
    defaultRimColor: '#16181c',
    horsepower: 205,
    zeroToHundredSec: 2.8,
    handlingScore: 93,
    price: 2800,
  },
};

export const VEHICLE_ORDER: VehicleId[] = [
  'ferrari_458',
  'rally_gt',
  'peugeot_405',
  'apex_sports',
  'pickup_4x4',
  'executive_suv',
  'city_taxi',
  'police_interceptor',
  'superbike_r',
];

export const PAINT_PRESETS: { name: string; color: string; metalness: number; roughness: number; clearcoat: number }[] = [
  { name: 'قرمز فراری', color: '#c81414', metalness: 0.62, roughness: 0.16, clearcoat: 1.0 },
  { name: 'خاکستری دلفینی', color: '#4b5661', metalness: 0.7, roughness: 0.2, clearcoat: 1.0 },
  { name: 'آبی مسابقه‌ای', color: '#1b6dc1', metalness: 0.68, roughness: 0.18, clearcoat: 1.0 },
  { name: 'مشکی متالیک', color: '#181b20', metalness: 0.78, roughness: 0.14, clearcoat: 1.0 },
  { name: 'سفید صدفی', color: '#e9edf2', metalness: 0.35, roughness: 0.18, clearcoat: 1.0 },
  { name: 'زرد مسابقه‌ای', color: '#e0a812', metalness: 0.5, roughness: 0.18, clearcoat: 1.0 },
  { name: 'سبز زمردی', color: '#155d47', metalness: 0.72, roughness: 0.18, clearcoat: 1.0 },
  { name: 'مات گرافیتی', color: '#33383e', metalness: 0.35, roughness: 0.56, clearcoat: 0.15 },
];

export const RIM_PRESETS: { name: string; color: string }[] = [
  { name: 'نقره‌ای', color: '#d8dde3' },
  { name: 'دوده‌ای', color: '#3b4048' },
  { name: 'طلایی', color: '#c9a145' },
  { name: 'مشکی براق', color: '#16181c' },
];
