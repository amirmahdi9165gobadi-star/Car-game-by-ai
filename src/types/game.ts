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
  | 'mafi_urmia'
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
    maxSteerRad: 0.45,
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
    defaultPaint: '#7c858e',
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
    maxSteerRad: 0.42,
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
    maxSteerRad: 0.46,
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
    name: 'Lamborghini Aventador SVJ',
    category: 'sports',
    categoryLabel: 'سوپراسپرت V12',
    subtitle: 'لامبورگینی اونتادور با مدل سه‌بعدی واقعی، آیرودینامیک فعال و دریفت کنترل‌شده',
    sourceType: 'glb',
    modelUrl: '/models/lamborghini_light.glb',
    drivetrain: 'AWD',
    massKg: 1525,
    topSpeedMs: 79.0, // ~284 km/h
    engineForce: 18.2,
    brakeRate: 28.5,
    maxSteerRad: 0.42,
    wheelbase: 2.7,
    trackWidth: 1.74,
    wheelRadius: 0.35,
    halfWidth: 0.98,
    halfLength: 2.38,
    suspensionRest: 0.24,
    suspensionStiffness: 42,
    gripFactor: 1.24,
    driftFactor: 0.86,
    offroadCapability: 0.24,
    downforceCoeff: 0.32,
    dragCoeff: 0.29,
    engineProfile: 'v8_exotic',
    driverSeatOffset: { x: 0.36, y: 0.85, z: -0.06 },
    defaultPaint: '#e0a812',
    defaultRimColor: '#252930',
    horsepower: 770,
    zeroToHundredSec: 2.8,
    handlingScore: 95,
    price: 1800,
  },
  executive_suv: {
    id: 'executive_suv',
    name: 'Jeep Grand Cherokee SRT8',
    category: 'suv',
    categoryLabel: 'شاسی‌بلند لوکس',
    subtitle: 'شاسی‌بلند قدرتمند جیپ گرند چروکی SRT8 با تعلیق تطبیقی و گشتاور V8',
    sourceType: 'glb',
    modelUrl: '/models/grand_cherokee.glb',
    drivetrain: 'AWD',
    massKg: 2320,
    topSpeedMs: 54.0, // ~194 km/h
    engineForce: 12.6,
    brakeRate: 20.0,
    maxSteerRad: 0.43,
    wheelbase: 2.88,
    trackWidth: 1.76,
    wheelRadius: 0.38,
    halfWidth: 1.02,
    halfLength: 2.42,
    suspensionRest: 0.42,
    suspensionStiffness: 26,
    gripFactor: 0.98,
    driftFactor: 0.52,
    offroadCapability: 0.88,
    downforceCoeff: 0.09,
    dragCoeff: 0.4,
    engineProfile: 'v8_truck',
    driverSeatOffset: { x: 0.38, y: 1.38, z: 0.05 },
    defaultPaint: '#181b20',
    defaultRimColor: '#d8dde3',
    horsepower: 475,
    zeroToHundredSec: 4.8,
    handlingScore: 82,
    price: 2600,
  },
  pickup_4x4: {
    id: 'pickup_4x4',
    name: 'Jeep Gladiator Rubicon 4x4',
    category: 'offroad',
    categoryLabel: 'پیکاپ آفرود ۴×۴',
    subtitle: 'پیکاپ آفرود واقعی جیپ گلادیاتور با محور صلب و عبور بی‌نقص از کوهستان و کویر',
    sourceType: 'glb',
    modelUrl: '/models/jeep_gladiator.glb',
    drivetrain: 'AWD',
    massKg: 2240,
    topSpeedMs: 48.0, // ~173 km/h
    engineForce: 12.4,
    brakeRate: 18.5,
    maxSteerRad: 0.45,
    wheelbase: 3.12,
    trackWidth: 1.82,
    wheelRadius: 0.41,
    halfWidth: 1.02,
    halfLength: 2.62,
    suspensionRest: 0.48,
    suspensionStiffness: 25,
    gripFactor: 0.96,
    driftFactor: 0.65,
    offroadCapability: 0.96,
    downforceCoeff: 0.06,
    dragCoeff: 0.44,
    engineProfile: 'v8_truck',
    driverSeatOffset: { x: 0.4, y: 1.44, z: 0.16 },
    defaultPaint: '#155d47',
    defaultRimColor: '#3b4048',
    horsepower: 385,
    zeroToHundredSec: 6.2,
    handlingScore: 83,
    price: 2200,
  },
  police_interceptor: {
    id: 'police_interceptor',
    name: 'Dodge Charger SRT8 Police',
    category: 'service',
    categoryLabel: 'پلیس رهگیر',
    subtitle: 'خودرو گشت داج چارجر SRT8 با آژیر صوتی و نوری، گارد جلو و شتاب رهگیری',
    sourceType: 'glb',
    modelUrl: '/models/charger_patrol.glb',
    drivetrain: 'AWD',
    massKg: 1780,
    topSpeedMs: 63.0, // ~226 km/h
    engineForce: 14.4,
    brakeRate: 24.5,
    maxSteerRad: 0.44,
    wheelbase: 2.86,
    trackWidth: 1.7,
    wheelRadius: 0.35,
    halfWidth: 0.96,
    halfLength: 2.46,
    suspensionRest: 0.31,
    suspensionStiffness: 35,
    gripFactor: 1.14,
    driftFactor: 0.74,
    offroadCapability: 0.62,
    downforceCoeff: 0.16,
    dragCoeff: 0.32,
    engineProfile: 'v8_exotic',
    driverSeatOffset: { x: 0.35, y: 1.14, z: 0.0 },
    defaultPaint: '#1d2633',
    defaultRimColor: '#252930',
    horsepower: 470,
    zeroToHundredSec: 4.3,
    handlingScore: 90,
    price: 3200,
  },
  city_taxi: {
    id: 'city_taxi',
    name: 'Dodge Charger R/T Taxi',
    category: 'service',
    categoryLabel: 'تاکسی شهری',
    subtitle: 'تاکسی ۴در واقعی داج چارجر R/T برای جابجایی مسافران در خیابان‌های شهر و مافی',
    sourceType: 'glb',
    modelUrl: '/models/charger_2012.glb',
    drivetrain: 'RWD',
    massKg: 1680,
    topSpeedMs: 52.0, // ~187 km/h
    engineForce: 11.8,
    brakeRate: 21.0,
    maxSteerRad: 0.44,
    wheelbase: 2.86,
    trackWidth: 1.68,
    wheelRadius: 0.34,
    halfWidth: 0.94,
    halfLength: 2.44,
    suspensionRest: 0.32,
    suspensionStiffness: 30,
    gripFactor: 1.0,
    driftFactor: 0.68,
    offroadCapability: 0.45,
    downforceCoeff: 0.1,
    dragCoeff: 0.33,
    engineProfile: 'v8_truck',
    driverSeatOffset: { x: 0.35, y: 1.14, z: 0.0 },
    defaultPaint: '#eab308',
    defaultRimColor: '#cfd5dc',
    horsepower: 370,
    zeroToHundredSec: 5.5,
    handlingScore: 84,
    price: 900,
  },
  superbike_r: {
    id: 'superbike_r',
    name: 'Ducati Panigale V4R',
    category: 'motorcycle',
    categoryLabel: 'سوپربایک ایتالیایی',
    subtitle: 'موتور مسابقه‌ای دوکاتی پانیگاله V4R با زاویه خم‌شدن واقعی در پیچ‌ها و صدای غران',
    sourceType: 'glb',
    modelUrl: '/models/ducati_v4r.glb',
    drivetrain: 'RWD',
    massKg: 193,
    topSpeedMs: 76.0, // ~274 km/h
    engineForce: 20.5,
    brakeRate: 25.5,
    maxSteerRad: 0.41,
    wheelbase: 1.46,
    trackWidth: 0.32,
    wheelRadius: 0.31,
    halfWidth: 0.42,
    halfLength: 1.06,
    suspensionRest: 0.28,
    suspensionStiffness: 39,
    gripFactor: 1.24,
    driftFactor: 0.56,
    offroadCapability: 0.36,
    downforceCoeff: 0.15,
    dragCoeff: 0.27,
    engineProfile: 'sportbike',
    driverSeatOffset: { x: 0, y: 1.12, z: -0.15 },
    defaultPaint: '#dc2626',
    defaultRimColor: '#16181c',
    horsepower: 221,
    zeroToHundredSec: 2.6,
    handlingScore: 95,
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
