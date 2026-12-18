import { useState } from 'react';
import { ACHIEVEMENTS, type AchievementId } from '../engine/saveSystem';
import {
  GRAPHICS_PRESET_CONFIGS,
  type CameraMode,
  type GraphicsQuality,
  type GraphicsSettings,
  type PhysicsQualityLevel,
  type ShadowQualityLevel,
  type TransmissionMode,
} from '../types/game';

interface SettingsModalProps {
  quality: GraphicsQuality;
  graphicsSettings: GraphicsSettings;
  transmission: TransmissionMode;
  muted: boolean;
  volume: number;
  absEnabled: boolean;
  tcEnabled: boolean;
  showFps: boolean;
  cameraMode: CameraMode;
  physicsDebug: boolean;
  unlockedAchievements: AchievementId[];
  distanceKm: number;
  onChangeQuality: (q: GraphicsQuality) => void;
  onChangeGraphicsSettings: (patch: Partial<GraphicsSettings>) => void;
  onChangeTransmission: (t: TransmissionMode) => void;
  onToggleMute: () => void;
  onChangeVolume: (v: number) => void;
  onToggleAbs: () => void;
  onToggleTc: () => void;
  onToggleShowFps: () => void;
  onSelectCamera: (m: CameraMode) => void;
  onTogglePhysicsDebug: () => void;
  onResetWorld: () => void;
  onClose: () => void;
}

const CAMERA_OPTIONS: { id: CameraMode; label: string }[] = [
  { id: 'chase', label: 'تعقیب' },
  { id: 'close', label: 'نزدیک' },
  { id: 'hood', label: 'کاپوت' },
  { id: 'cockpit', label: 'کابین' },
  { id: 'cinematic', label: 'سینمایی' },
  { id: 'orbit', label: '۳۶۰°' },
  { id: 'free', label: 'آزاد' },
];

const PRESET_LABELS: Record<GraphicsQuality, string> = {
  low: 'سبک',
  medium: 'متوسط',
  high: 'بالا',
  ultra: 'اولترا',
  custom: 'سفارشی',
};

const SHADOW_OPTIONS: { id: ShadowQualityLevel; label: string }[] = [
  { id: 'off', label: 'خاموش' },
  { id: 'low', label: 'پایین' },
  { id: 'medium', label: 'متوسط' },
  { id: 'high', label: 'بالا' },
];

const PHYSICS_OPTIONS: { id: PhysicsQualityLevel; label: string }[] = [
  { id: 'balanced', label: 'متعادل' },
  { id: 'high', label: 'دقیق' },
  { id: 'ultra', label: 'حرفه‌ای' },
];

export function SettingsModal({
  quality,
  graphicsSettings,
  transmission,
  muted,
  volume,
  absEnabled,
  tcEnabled,
  showFps,
  cameraMode,
  physicsDebug,
  unlockedAchievements,
  distanceKm,
  onChangeQuality,
  onChangeGraphicsSettings,
  onChangeTransmission,
  onToggleMute,
  onChangeVolume,
  onToggleAbs,
  onToggleTc,
  onToggleShowFps,
  onSelectCamera,
  onTogglePhysicsDebug,
  onResetWorld,
  onClose,
}: SettingsModalProps) {
  const [customOpen, setCustomOpen] = useState(quality === 'custom');

  const handleSelectPreset = (q: GraphicsQuality) => {
    onChangeQuality(q);
    if (q === 'custom') {
      setCustomOpen(true);
    } else {
      onChangeGraphicsSettings({ ...GRAPHICS_PRESET_CONFIGS[q], preset: q });
    }
  };

  return (
    <div
      data-testid="settings-modal"
      className="fixed left-3 right-3 sm:right-auto sm:left-4 top-20 sm:top-24 z-30 sm:w-[340px] max-w-[94vw] rounded-2xl border border-white/15 p-4 pointer-events-auto shadow-2xl space-y-3.5 max-h-[80vh] overflow-y-auto"
      style={{ backgroundColor: 'rgba(18, 22, 28, 0.97)' }}
    >
      <div className="flex items-center justify-between pb-2 border-b border-white/10">
        <h3 className="text-sm font-extrabold text-white">تنظیمات گرافیک، فیزیک و دستاوردها</h3>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-[#94a3b8] hover:text-white cursor-pointer"
        >
          بستن
        </button>
      </div>

      {/* Graphics Preset Selector */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-[#cbd5e1]">کیفیت گرافیک و بهینه‌سازی</span>
          <button
            type="button"
            data-testid="toggle-custom-graphics-btn"
            onClick={() => setCustomOpen((v) => !v)}
            className="text-[10px] font-bold text-[#1fb8c9] hover:text-[#5ce1f0] cursor-pointer"
          >
            {customOpen ? 'بستن جزئیات' : 'تنظیم دستی'}
          </button>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {(['low', 'medium', 'high', 'ultra', 'custom'] as GraphicsQuality[]).map((q) => (
            <button
              key={q}
              type="button"
              data-testid={`quality-preset-${q}`}
              onClick={() => handleSelectPreset(q)}
              className={`py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                quality === q
                  ? 'border-[#1fb8c9] bg-[#1fb8c9] text-[#0d1418]'
                  : 'border-white/10 bg-[#1e242c] text-[#cbd5e1]'
              }`}
            >
              {PRESET_LABELS[q]}
            </button>
          ))}
        </div>

        {/* Granular Custom Graphics Controls */}
        {customOpen && (
          <div
            data-testid="custom-graphics-panel"
            className="rounded-xl border border-white/10 p-2.5 space-y-2.5 text-[10px]"
            style={{ backgroundColor: 'rgba(12, 16, 22, 0.85)' }}
          >
            {/* Shadow Quality */}
            <div>
              <div className="flex justify-between text-[#cbd5e1] mb-1">
                <span>کیفیت سایه‌ها</span>
                <span className="text-[#94a3b8]">{SHADOW_OPTIONS.find((s) => s.id === graphicsSettings.shadowQuality)?.label}</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {SHADOW_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeGraphicsSettings({ shadowQuality: opt.id, preset: 'custom' })}
                    className={`py-1 rounded border cursor-pointer ${
                      graphicsSettings.shadowQuality === opt.id
                        ? 'border-[#1fb8c9] bg-[#1fb8c9]/20 text-[#5ce1f0]'
                        : 'border-white/10 bg-[#1b222c] text-[#94a3b8]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* View Distance */}
            <div>
              <div className="flex justify-between text-[#cbd5e1]">
                <span>فاصله دید (Chunk Streaming)</span>
                <span className="tabular-nums text-[#5ce1f0]">{graphicsSettings.viewDistance}m</span>
              </div>
              <input
                dir="ltr"
                type="range"
                min={320}
                max={1100}
                step={20}
                value={graphicsSettings.viewDistance}
                onChange={(e) => onChangeGraphicsSettings({ viewDistance: Number(e.target.value), preset: 'custom' })}
                className="w-full accent-[#1fb8c9] cursor-pointer"
              />
            </div>

            {/* Texture / Resolution Scale */}
            <div>
              <div className="flex justify-between text-[#cbd5e1]">
                <span>کیفیت بافت و وضوح تصویر</span>
                <span className="tabular-nums text-[#5ce1f0]">{Math.round(graphicsSettings.textureQuality * 100)}%</span>
              </div>
              <input
                dir="ltr"
                type="range"
                min={0.5}
                max={1.0}
                step={0.05}
                value={graphicsSettings.textureQuality}
                onChange={(e) => onChangeGraphicsSettings({ textureQuality: Number(e.target.value), preset: 'custom' })}
                className="w-full accent-[#1fb8c9] cursor-pointer"
              />
            </div>

            {/* Reflection Quality */}
            <div>
              <div className="flex justify-between text-[#cbd5e1]">
                <span>کیفیت بازتاب محیط (PBR)</span>
                <span className="tabular-nums text-[#5ce1f0]">{Math.round(graphicsSettings.reflectionQuality * 100)}%</span>
              </div>
              <input
                dir="ltr"
                type="range"
                min={0.15}
                max={1.0}
                step={0.05}
                value={graphicsSettings.reflectionQuality}
                onChange={(e) => onChangeGraphicsSettings({ reflectionQuality: Number(e.target.value), preset: 'custom' })}
                className="w-full accent-[#1fb8c9] cursor-pointer"
              />
            </div>

            {/* Vegetation Density */}
            <div>
              <div className="flex justify-between text-[#cbd5e1]">
                <span>تراکم درختان و پوشش گیاهی</span>
                <span className="tabular-nums text-[#5ce1f0]">{Math.round(graphicsSettings.vegetationDensity * 100)}%</span>
              </div>
              <input
                dir="ltr"
                type="range"
                min={0.25}
                max={1.0}
                step={0.05}
                value={graphicsSettings.vegetationDensity}
                onChange={(e) => onChangeGraphicsSettings({ vegetationDensity: Number(e.target.value), preset: 'custom' })}
                className="w-full accent-[#1fb8c9] cursor-pointer"
              />
            </div>

            {/* Traffic Density */}
            <div>
              <div className="flex justify-between text-[#cbd5e1]">
                <span>تراکم ترافیک شهری</span>
                <span className="tabular-nums text-[#5ce1f0]">{Math.round(graphicsSettings.trafficDensity * 100)}%</span>
              </div>
              <input
                dir="ltr"
                type="range"
                min={0.25}
                max={1.0}
                step={0.05}
                value={graphicsSettings.trafficDensity}
                onChange={(e) => onChangeGraphicsSettings({ trafficDensity: Number(e.target.value), preset: 'custom' })}
                className="w-full accent-[#1fb8c9] cursor-pointer"
              />
            </div>

            {/* NPC Density */}
            <div>
              <div className="flex justify-between text-[#cbd5e1]">
                <span>تراکم عابران پیاده</span>
                <span className="tabular-nums text-[#5ce1f0]">{Math.round(graphicsSettings.npcDensity * 100)}%</span>
              </div>
              <input
                dir="ltr"
                type="range"
                min={0.25}
                max={1.0}
                step={0.05}
                value={graphicsSettings.npcDensity}
                onChange={(e) => onChangeGraphicsSettings({ npcDensity: Number(e.target.value), preset: 'custom' })}
                className="w-full accent-[#1fb8c9] cursor-pointer"
              />
            </div>

            {/* Physics Quality */}
            <div>
              <div className="flex justify-between text-[#cbd5e1] mb-1">
                <span>دقت شبیه‌سازی فیزیک</span>
                <span className="text-[#94a3b8]">{PHYSICS_OPTIONS.find((p) => p.id === graphicsSettings.physicsQuality)?.label}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {PHYSICS_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeGraphicsSettings({ physicsQuality: opt.id, preset: 'custom' })}
                    className={`py-1 rounded border cursor-pointer ${
                      graphicsSettings.physicsQuality === opt.id
                        ? 'border-[#1fb8c9] bg-[#1fb8c9]/20 text-[#5ce1f0]'
                        : 'border-white/10 bg-[#1b222c] text-[#94a3b8]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Toggle Flags */}
            <div className="grid grid-cols-3 gap-1 pt-1">
              <button
                type="button"
                onClick={() => onChangeGraphicsSettings({ ambientOcclusion: !graphicsSettings.ambientOcclusion, preset: 'custom' })}
                className={`py-1 px-1 rounded border cursor-pointer ${
                  graphicsSettings.ambientOcclusion
                    ? 'border-[#10b981]/60 bg-[#10b981]/15 text-[#6ee7b7]'
                    : 'border-white/10 bg-[#1b222c] text-[#64748b]'
                }`}
              >
                AO محیطی
              </button>
              <button
                type="button"
                onClick={() => onChangeGraphicsSettings({ antiAliasing: !graphicsSettings.antiAliasing, preset: 'custom' })}
                className={`py-1 px-1 rounded border cursor-pointer ${
                  graphicsSettings.antiAliasing
                    ? 'border-[#10b981]/60 bg-[#10b981]/15 text-[#6ee7b7]'
                    : 'border-white/10 bg-[#1b222c] text-[#64748b]'
                }`}
              >
                AA*
              </button>
              <button
                type="button"
                onClick={() => onChangeGraphicsSettings({ postProcessing: !graphicsSettings.postProcessing, preset: 'custom' })}
                className={`py-1 px-1 rounded border cursor-pointer ${
                  graphicsSettings.postProcessing
                    ? 'border-[#10b981]/60 bg-[#10b981]/15 text-[#6ee7b7]'
                    : 'border-white/10 bg-[#1b222c] text-[#64748b]'
                }`}
              >
                پست‌پراسس
              </button>
            </div>
            <div className="text-[9px] text-[#64748b] leading-snug">
              * فعال/غیرفعال‌سازی سخت‌افزاری Anti-Aliasing در بارگذاری بعدی صفحه اعمال می‌شود.
            </div>
          </div>
        )}
      </div>

      {/* Driving Assists: ABS & Traction Control */}
      <div>
        <div className="text-[11px] font-bold text-[#cbd5e1] mb-1.5">سامانه‌های کمکی رانندگی (ABS / TC)</div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="toggle-abs-btn"
            onClick={onToggleAbs}
            className={`py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
              absEnabled
                ? 'border-[#f5c451] bg-[#f5c451]/20 text-[#f5c451]'
                : 'border-white/10 bg-[#1e242c] text-[#94a3b8]'
            }`}
          >
            ABS: {absEnabled ? 'فعال' : 'خاموش'}
          </button>
          <button
            type="button"
            data-testid="toggle-tc-btn"
            onClick={onToggleTc}
            className={`py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
              tcEnabled
                ? 'border-[#1fb8c9] bg-[#1fb8c9]/20 text-[#5ce1f0]'
                : 'border-white/10 bg-[#1e242c] text-[#94a3b8]'
            }`}
          >
            TC: {tcEnabled ? 'فعال' : 'خاموش'}
          </button>
        </div>
      </div>

      {/* Transmission Mode */}
      <div>
        <div className="text-[11px] font-bold text-[#cbd5e1] mb-1.5">گیربکس خودرو</div>
        <div className="grid grid-cols-2 gap-1.5">
          {(['auto', 'manual'] as TransmissionMode[]).map((tr) => (
            <button
              key={tr}
              type="button"
              onClick={() => onChangeTransmission(tr)}
              className={`py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                transmission === tr
                  ? 'border-[#1fb8c9] bg-[#1fb8c9] text-[#0d1418]'
                  : 'border-white/10 bg-[#1e242c] text-[#cbd5e1]'
              }`}
            >
              {tr === 'auto' ? 'اتوماتیک' : 'دستی [Q / E]'}
            </button>
          ))}
        </div>
      </div>

      {/* Camera Mode Selector */}
      <div>
        <div className="text-[11px] font-bold text-[#cbd5e1] mb-1.5">زاویه دوربین خودرو [C]</div>
        <div className="grid grid-cols-4 gap-1">
          {CAMERA_OPTIONS.map((cam) => (
            <button
              key={cam.id}
              type="button"
              onClick={() => onSelectCamera(cam.id)}
              className={`py-1 rounded-md text-[10px] font-bold border cursor-pointer ${
                cameraMode === cam.id
                  ? 'border-[#f5c451] bg-[#f5c451]/20 text-[#f5c451]'
                  : 'border-white/10 bg-[#1e242c] text-[#cbd5e1]'
              }`}
            >
              {cam.label}
            </button>
          ))}
        </div>
      </div>

      {/* Audio Volume & Mute */}
      <div className="space-y-2 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="text-xs text-[#cbd5e1]">صداهای موتور، تایر و محیط</span>
          <button
            type="button"
            onClick={onToggleMute}
            className="px-3 py-1 rounded-lg text-xs font-bold bg-[#262e39] text-white cursor-pointer"
          >
            {muted ? 'قطع' : 'فعال'}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#94a3b8]">بلندی صدا</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            className="flex-1 accent-[#1fb8c9] cursor-pointer"
          />
        </div>
      </div>

      {/* Achievements Summary */}
      <div className="pt-2 border-t border-white/10 space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-bold text-[#cbd5e1]">دستاوردها ({unlockedAchievements.length}/{ACHIEVEMENTS.length})</span>
          <span className="text-[#94a3b8] tabular-nums">{distanceKm.toFixed(1)} km</span>
        </div>
        <div className="space-y-1 max-h-24 overflow-y-auto">
          {ACHIEVEMENTS.map((a) => {
            const done = unlockedAchievements.includes(a.id);
            return (
              <div
                key={a.id}
                className={`px-2 py-1 rounded text-[10px] border ${
                  done ? 'border-[#10b981]/40 bg-[#10b981]/10 text-[#d1fae5]' : 'border-white/5 bg-[#151a22] text-[#64748b]'
                }`}
              >
                <span className="font-bold">{a.title}</span> — {a.description}
              </div>
            );
          })}
        </div>
      </div>

      {/* Optional Telemetry & Physics Debug */}
      <div className="pt-2 border-t border-white/10 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[#cbd5e1]">نمایش FPS و مصرف حافظه</span>
          <button
            type="button"
            data-testid="toggle-fps-btn"
            onClick={onToggleShowFps}
            className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
              showFps
                ? 'bg-[#10b981] text-[#052e16]'
                : 'bg-[#262e39] text-white hover:bg-[#313b49]'
            }`}
          >
            {showFps ? 'فعال' : 'خاموش'}
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[#cbd5e1]">نمایش دیباگ فیزیک و کولایدرها [F9]</span>
          <button
            type="button"
            data-testid="toggle-physics-debug-btn"
            onClick={onTogglePhysicsDebug}
            className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
              physicsDebug
                ? 'bg-[#1fb8c9] text-[#0d1418]'
                : 'bg-[#262e39] text-white hover:bg-[#313b49]'
            }`}
          >
            {physicsDebug ? 'فعال' : 'خاموش'}
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={onResetWorld}
        className="w-full py-2 rounded-lg text-xs font-bold bg-[#262e39] hover:bg-[#313b49] text-white cursor-pointer"
      >
        بازگشت به حیاط [R]
      </button>
    </div>
  );
}
