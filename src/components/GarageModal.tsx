import { useState } from 'react';
import { getUpgradeCost, getUpgradedVehicleStats } from '../engine/saveSystem';
import {
  DEFAULT_UPGRADES,
  FINISH_PRESETS,
  PAINT_PRESETS,
  RIM_PRESETS,
  SPOILER_PRESETS,
  VEHICLE_ORDER,
  VEHICLE_SPECS,
  type GarageCameraPreset,
  type VehicleCategory,
  type VehicleCustomization,
  type VehicleId,
  type VehicleUpgrades,
} from '../types/game';

interface GarageModalProps {
  credits: number;
  ownedVehicles: VehicleId[];
  selectedVehicle: VehicleId;
  customization: VehicleCustomization;
  upgrades: VehicleUpgrades;
  cameraPreset: GarageCameraPreset;
  vehicleHealth?: number;
  onChangeCameraPreset: (preset: GarageCameraPreset) => void;
  onSelectVehicle: (id: VehicleId) => void;
  onBuyVehicle: (id: VehicleId) => void;
  onChangeCustomization: (cust: VehicleCustomization) => void;
  onPurchaseUpgrade: (part: keyof VehicleUpgrades) => void;
  onRepairVehicle?: () => void;
  onClose: () => void;
}

type GarageTab = 'vehicles' | 'paint' | 'tuning';
type CategoryFilter = 'all' | 'supercar' | 'racing' | 'sports' | 'sedan_classic' | 'suv_offroad' | 'service' | 'motorcycle';

const CAMERA_PRESETS: { id: GarageCameraPreset; label: string }[] = [
  { id: 'orbit', label: '۳۶۰°' },
  { id: 'front', label: 'جلو' },
  { id: 'rear', label: 'عقب' },
  { id: 'side', label: 'بغل' },
  { id: 'interior', label: 'کابین' },
];

const CATEGORY_FILTERS: { id: CategoryFilter; label: string }[] = [
  { id: 'all', label: `همه (${VEHICLE_ORDER.length})` },
  { id: 'supercar', label: 'سوپراسپرت' },
  { id: 'racing', label: 'مسابقه‌ای' },
  { id: 'sports', label: 'اسپرت' },
  { id: 'sedan_classic', label: 'سدان و کلاسیک' },
  { id: 'suv_offroad', label: 'آفرود و SUV' },
  { id: 'service', label: 'خدماتی' },
  { id: 'motorcycle', label: 'موتور' },
];

function matchesCategory(cat: VehicleCategory, filter: CategoryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'sedan_classic') return cat === 'sedan' || cat === 'classic';
  if (filter === 'suv_offroad') return cat === 'suv' || cat === 'offroad';
  return cat === filter;
}

const UPGRADE_PARTS: { key: keyof VehicleUpgrades; label: string; desc: string }[] = [
  { key: 'engineLevel', label: 'پیشرانه و توربو', desc: '+۱۱٪ شتاب و +۷.۵٪ حداکثر سرعت در هر سطح' },
  { key: 'transmissionLevel', label: 'گیربکس ۶ سرعته', desc: 'تعویض سریع‌تر و بهبود شتاب ۰ تا ۱۰۰' },
  { key: 'tiresLevel', label: 'لاستیک اسپرت / آفرود', desc: '+۹٪ چسبندگی پیچ و پایداری دریفت' },
  { key: 'brakesLevel', label: 'ترمزهای سرامیکی', desc: '+۱۲٪ قدرت توقف در سرعت بالا' },
  { key: 'suspensionLevel', label: 'سیستم تعلیق تطبیقی', desc: '+۸٪ توان عبور از کوهستان، خاک و شن' },
];

export function GarageModal({
  credits,
  ownedVehicles,
  selectedVehicle,
  customization,
  upgrades,
  cameraPreset,
  vehicleHealth = 100,
  onChangeCameraPreset,
  onSelectVehicle,
  onBuyVehicle,
  onChangeCustomization,
  onPurchaseUpgrade,
  onRepairVehicle,
  onClose,
}: GarageModalProps) {
  const [tab, setTab] = useState<GarageTab>('vehicles');
  const [catFilter, setCatFilter] = useState<CategoryFilter>('all');
  const activeSpec = VEHICLE_SPECS[selectedVehicle];
  const tunedStats = getUpgradedVehicleStats(selectedVehicle, upgrades ?? DEFAULT_UPGRADES);
  const filteredVehicles = VEHICLE_ORDER.filter((vid) =>
    matchesCategory(VEHICLE_SPECS[vid].category, catFilter)
  );

  return (
    <div
      data-testid="garage-modal"
      className="pointer-events-auto fixed inset-x-3 bottom-3 sm:inset-x-auto sm:right-5 sm:top-20 sm:bottom-auto sm:w-[440px] z-30 rounded-2xl border border-white/15 p-4 text-right shadow-2xl max-h-[80vh] overflow-y-auto"
      style={{ backgroundColor: 'rgba(18, 22, 28, 0.96)' }}
    >
      <div className="flex items-center justify-between mb-2.5 pb-2.5 border-b border-white/10">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-white">نمایشگاه و گاراژ تایتان</h2>
          <div className="text-[11px] font-bold text-[#f5c451] tabular-nums">
            موجودی حساب: {credits.toLocaleString()} سکه · {ownedVehicles.length}/{VEHICLE_ORDER.length} خودرو
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          data-testid="close-garage-btn"
          className="px-3 py-1 rounded-lg text-xs font-bold bg-[#2a313b] text-white hover:bg-[#38414e] cursor-pointer"
        >
          بستن
        </button>
      </div>

      {/* Camera Angle Presets */}
      <div className="flex items-center gap-1 mb-3">
        <span className="text-[10px] font-bold text-[#94a3b8] shrink-0 ml-1">زاویه دوربین:</span>
        <div className="grid grid-cols-5 gap-1 flex-1">
          {CAMERA_PRESETS.map((cam) => (
            <button
              key={cam.id}
              type="button"
              data-testid={`garage-cam-${cam.id}`}
              onClick={() => onChangeCameraPreset(cam.id)}
              className={`py-1 rounded-md text-[10px] font-bold border cursor-pointer ${
                cameraPreset === cam.id
                  ? 'border-[#f5c451] bg-[#f5c451]/20 text-[#f5c451]'
                  : 'border-white/10 bg-[#1a2028] text-[#cbd5e1] hover:bg-[#262e38]'
              }`}
            >
              {cam.label}
            </button>
          ))}
        </div>
      </div>

      {/* Section Tabs */}
      <div className="grid grid-cols-3 gap-1.5 mb-3">
        {(
          [
            { id: 'vehicles', label: `ناوگان (${VEHICLE_ORDER.length})` },
            { id: 'paint', label: 'رنگ، رینگ و بال' },
            { id: 'tuning', label: 'ارتقا فنی' },
          ] as { id: GarageTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            data-testid={`garage-tab-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
              tab === t.id
                ? 'border-[#1fb8c9] bg-[#1fb8c9] text-[#0d1418]'
                : 'border-white/10 bg-[#1e242c] text-[#cbd5e1] hover:bg-[#272f3a]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Live Vehicle Specs Summary */}
      <div className="rounded-xl bg-[#161b22] border border-white/10 p-3 mb-3 space-y-1.5">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="font-extrabold text-white">{activeSpec.name}</span>
          <span className="text-[11px] font-bold text-[#38bdf8]">
            {tunedStats.horsepower} HP · {activeSpec.drivetrain} · {activeSpec.massKg}kg
          </span>
        </div>

        <div className="flex justify-between text-[11px]">
          <span className="text-[#94a3b8]">حداکثر سرعت</span>
          <span className="font-bold text-white tabular-nums">
            {Math.round(tunedStats.topSpeedMs * 3.6)} km/h
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full bg-[#1fb8c9]"
            style={{ width: `${Math.min(100, (tunedStats.topSpeedMs / 86) * 100)}%` }}
          />
        </div>

        <div className="flex justify-between text-[11px]">
          <span className="text-[#94a3b8]">شتاب (۰ تا ۱۰۰)</span>
          <span className="font-bold text-white tabular-nums">{tunedStats.zeroToHundredSec} ثانیه</span>
        </div>
        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full bg-[#f5c451]"
            style={{ width: `${Math.min(100, Math.max(12, (12 - tunedStats.zeroToHundredSec) * 10))}%` }}
          />
        </div>

        <div className="flex justify-between items-center text-[11px]">
          <span className="text-[#94a3b8]">فرمان‌پذیری / آفرود</span>
          <span className="font-bold text-white tabular-nums">
            {tunedStats.handlingScore}% / {Math.round(tunedStats.offroadCapability * 100)}%
          </span>
        </div>

        {vehicleHealth < 99 && onRepairVehicle && (
          <button
            type="button"
            data-testid="garage-repair-btn"
            onClick={onRepairVehicle}
            className="w-full mt-1 py-1.5 rounded-lg text-xs font-bold bg-[#10b981] text-[#052e16] hover:bg-[#34d399] cursor-pointer"
          >
            تعمیر کامل بدنه و چراغ‌ها (سلامت فعلی: {vehicleHealth}%)
          </button>
        )}
      </div>

      {tab === 'vehicles' && (
        <div className="space-y-2.5">
          {/* Category Filters */}
          <div className="flex flex-wrap gap-1">
            {CATEGORY_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                data-testid={`garage-filter-${f.id}`}
                onClick={() => setCatFilter(f.id)}
                className={`px-2 py-1 rounded-md text-[10px] font-bold border cursor-pointer ${
                  catFilter === f.id
                    ? 'border-[#1fb8c9] bg-[#1fb8c9]/20 text-[#5ce1f0]'
                    : 'border-white/10 bg-[#1a2028] text-[#94a3b8] hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-h-[38vh] overflow-y-auto pl-0.5">
            {filteredVehicles.map((vid) => {
              const spec = VEHICLE_SPECS[vid];
              const owned = ownedVehicles.includes(vid);
              const active = vid === selectedVehicle;
              const canAfford = credits >= spec.price;

              return (
                <div
                  key={vid}
                  className={`rounded-xl p-2.5 border transition-colors ${
                    active
                      ? 'border-[#1fb8c9] bg-[#1fb8c9]/14'
                      : 'border-white/10 bg-[#1e242c]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-extrabold text-white">{spec.name}</div>
                      <div className="text-[10px] text-[#94a3b8]">
                        {spec.categoryLabel} · {spec.horsepower} HP · {spec.drivetrain}
                      </div>
                    </div>
                    {owned ? (
                      <button
                        type="button"
                        data-testid={`select-vehicle-${vid}`}
                        onClick={() => onSelectVehicle(vid)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer shrink-0 ${
                          active
                            ? 'bg-[#1fb8c9] text-[#0d1418]'
                            : 'bg-[#2c3440] text-white hover:bg-[#3a4454]'
                        }`}
                      >
                        {active ? 'انتخاب‌شده' : 'سوار شدن'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAfford}
                        data-testid={`buy-vehicle-${vid}`}
                        onClick={() => onBuyVehicle(vid)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                          canAfford
                            ? 'bg-[#f5c451] text-[#14181e] hover:bg-[#fbd16b] cursor-pointer'
                            : 'bg-[#252b34] text-[#64748b] cursor-not-allowed'
                        }`}
                      >
                        خرید ({spec.price.toLocaleString()})
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] text-[#9aa6b2] mt-1">{spec.subtitle}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'paint' && (
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-[#cbd5e1]">رنگ بدنه خودرو</span>
              <input
                type="color"
                aria-label="رنگ دلخواه"
                value={customization.paintColor}
                onChange={(e) =>
                  onChangeCustomization({ ...customization, paintColor: e.target.value })
                }
                className="w-7 h-6 rounded border border-white/20 bg-transparent cursor-pointer"
              />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {PAINT_PRESETS.map((p) => {
                const active =
                  customization.paintColor.toLowerCase() === p.color.toLowerCase() &&
                  (customization.finishStyle ?? 'gloss') === p.finishStyle;
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() =>
                      onChangeCustomization({
                        ...customization,
                        paintColor: p.color,
                        metalness: p.metalness,
                        roughness: p.roughness,
                        clearcoat: p.clearcoat,
                        finishStyle: p.finishStyle,
                      })
                    }
                    className={`rounded-lg p-1.5 border text-center cursor-pointer transition-transform active:scale-95 ${
                      active ? 'border-[#1fb8c9] bg-white/10' : 'border-white/10 bg-[#1c222a]'
                    }`}
                    title={p.name}
                  >
                    <span
                      className="block w-full h-4 rounded mb-1 border border-white/20"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="block text-[9px] text-[#cbd5e1] truncate">{p.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Paint Finish Presets */}
          <div>
            <div className="text-xs font-bold text-[#cbd5e1] mb-1.5">نوع پوشش رنگ</div>
            <div className="grid grid-cols-4 gap-1.5">
              {FINISH_PRESETS.map((f) => {
                const active = (customization.finishStyle ?? 'gloss') === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`finish-${f.id}`}
                    onClick={() =>
                      onChangeCustomization({
                        ...customization,
                        finishStyle: f.id,
                        metalness: f.metalness,
                        roughness: f.roughness,
                        clearcoat: f.clearcoat,
                      })
                    }
                    className={`rounded-lg py-1.5 px-1.5 border text-[10px] font-bold cursor-pointer ${
                      active
                        ? 'border-[#1fb8c9] bg-[#1fb8c9]/20 text-white'
                        : 'border-white/10 bg-[#1c222a] text-[#cbd5e1]'
                    }`}
                  >
                    {f.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rim Presets */}
          <div>
            <div className="text-xs font-bold text-[#cbd5e1] mb-1.5">مدل و رنگ رینگ چرخ‌ها</div>
            <div className="grid grid-cols-2 gap-1.5">
              {RIM_PRESETS.map((r) => {
                const active =
                  (customization.rimStyle ?? 'stock') === r.style &&
                  customization.rimColor.toLowerCase() === r.color.toLowerCase();
                return (
                  <button
                    key={r.name}
                    type="button"
                    data-testid={`rim-${r.style}`}
                    onClick={() =>
                      onChangeCustomization({
                        ...customization,
                        rimColor: r.color,
                        rimStyle: r.style,
                      })
                    }
                    className={`rounded-lg py-1.5 px-2 border text-[11px] font-semibold cursor-pointer flex items-center justify-center gap-1.5 ${
                      active
                        ? 'border-[#1fb8c9] bg-[#1fb8c9]/15 text-white'
                        : 'border-white/10 bg-[#1c222a] text-[#cbd5e1]'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                      style={{ backgroundColor: r.color }}
                    />
                    <span>{r.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Spoiler Style Presets */}
          <div>
            <div className="text-xs font-bold text-[#cbd5e1] mb-1.5">بال عقب آیرودینامیک</div>
            <div className="grid grid-cols-3 gap-1.5">
              {SPOILER_PRESETS.map((s) => {
                const active = (customization.spoilerStyle ?? 'none') === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    data-testid={`spoiler-${s.id}`}
                    onClick={() =>
                      onChangeCustomization({ ...customization, spoilerStyle: s.id })
                    }
                    className={`rounded-lg py-1.5 px-2 border text-[10px] font-bold cursor-pointer ${
                      active
                        ? 'border-[#f5c451] bg-[#f5c451]/20 text-[#f5c451]'
                        : 'border-white/10 bg-[#1c222a] text-[#cbd5e1]'
                    }`}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'tuning' && (
        <div className="space-y-2.5">
          {UPGRADE_PARTS.map((part) => {
            const level = upgrades[part.key] ?? 0;
            const maxed = level >= 3;
            const cost = getUpgradeCost(level);
            const canAfford = credits >= cost;

            return (
              <div
                key={part.key}
                className="rounded-xl p-2.5 border border-white/10 bg-[#1e242c] flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-xs font-extrabold text-white">
                    {part.label} <span className="text-[#1fb8c9]">(سطح {level}/۳)</span>
                  </div>
                  <div className="text-[10px] text-[#94a3b8] mt-0.5">{part.desc}</div>
                </div>
                <button
                  type="button"
                  disabled={maxed || !canAfford}
                  data-testid={`upgrade-${part.key}`}
                  onClick={() => onPurchaseUpgrade(part.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                    maxed
                      ? 'bg-[#10b981]/20 text-[#34d399] cursor-default'
                      : canAfford
                        ? 'bg-[#f5c451] text-[#14181e] hover:bg-[#fbd16b] cursor-pointer'
                        : 'bg-[#252b34] text-[#64748b] cursor-not-allowed'
                  }`}
                >
                  {maxed ? 'حداکثر' : `${cost.toLocaleString()} سکه`}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
