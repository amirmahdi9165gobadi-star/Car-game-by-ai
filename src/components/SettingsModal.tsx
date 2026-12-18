import { ACHIEVEMENTS, type AchievementId } from '../engine/saveSystem';
import type { CameraMode, GraphicsQuality, TransmissionMode } from '../types/game';

interface SettingsModalProps {
  quality: GraphicsQuality;
  transmission: TransmissionMode;
  muted: boolean;
  volume: number;
  cameraMode: CameraMode;
  physicsDebug: boolean;
  unlockedAchievements: AchievementId[];
  distanceKm: number;
  onChangeQuality: (q: GraphicsQuality) => void;
  onChangeTransmission: (t: TransmissionMode) => void;
  onToggleMute: () => void;
  onChangeVolume: (v: number) => void;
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

export function SettingsModal({
  quality,
  transmission,
  muted,
  volume,
  cameraMode,
  physicsDebug,
  unlockedAchievements,
  distanceKm,
  onChangeQuality,
  onChangeTransmission,
  onToggleMute,
  onChangeVolume,
  onSelectCamera,
  onTogglePhysicsDebug,
  onResetWorld,
  onClose,
}: SettingsModalProps) {
  return (
    <div
      data-testid="settings-modal"
      className="fixed left-4 top-24 z-30 w-80 rounded-2xl border border-white/15 p-4 pointer-events-auto shadow-2xl space-y-3.5 max-h-[78vh] overflow-y-auto"
      style={{ backgroundColor: 'rgba(18, 22, 28, 0.96)' }}
    >
      <div className="flex items-center justify-between pb-2 border-b border-white/10">
        <h3 className="text-sm font-extrabold text-white">تنظیمات و دستاوردها</h3>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-[#94a3b8] hover:text-white cursor-pointer"
        >
          بستن
        </button>
      </div>

      {/* Graphics Quality */}
      <div>
        <div className="text-[11px] font-bold text-[#cbd5e1] mb-1.5">کیفیت پردازش و نورپردازی</div>
        <div className="grid grid-cols-4 gap-1.5">
          {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onChangeQuality(q)}
              className={`py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                quality === q
                  ? 'border-[#1fb8c9] bg-[#1fb8c9] text-[#0d1418]'
                  : 'border-white/10 bg-[#1e242c] text-[#cbd5e1]'
              }`}
            >
              {q === 'low' ? 'سبک' : q === 'medium' ? 'متوسط' : q === 'high' ? 'بالا' : 'اولترا'}
            </button>
          ))}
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
        <div className="space-y-1 max-h-28 overflow-y-auto">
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

      <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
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
