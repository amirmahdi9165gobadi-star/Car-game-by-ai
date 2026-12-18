import { MISSION_CATALOG } from '../simulation/missions';
import type { MissionType } from '../types/game';

interface MissionsModalProps {
  missionActive: boolean;
  bestTimesSec: Record<string, number>;
  onStartMission: (type: MissionType) => void;
  onClose: () => void;
}

export function MissionsModal({
  missionActive,
  bestTimesSec,
  onStartMission,
  onClose,
}: MissionsModalProps) {
  return (
    <div
      data-testid="missions-modal"
      className="fixed left-4 top-24 z-30 w-80 sm:w-96 rounded-2xl border border-white/15 p-4 pointer-events-auto shadow-2xl max-h-[75vh] overflow-y-auto"
      style={{ backgroundColor: 'rgba(18, 22, 28, 0.96)' }}
    >
      <div className="flex items-center justify-between mb-3 pb-2 border-b border-white/10">
        <h3 className="text-sm font-extrabold text-white">رویدادها و مأموریت‌های دنیای باز</h3>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-[#94a3b8] hover:text-white cursor-pointer"
        >
          بستن
        </button>
      </div>

      <div className="space-y-2">
        {MISSION_CATALOG.map((m) => {
          const best = bestTimesSec[m.type];
          return (
            <button
              key={m.type}
              type="button"
              data-testid={`start-${m.type}-btn`}
              onClick={() => onStartMission(m.type)}
              className="w-full text-right p-3 rounded-xl border border-white/10 bg-[#1e242c] hover:border-[#1fb8c9]/60 hover:bg-[#252e3a] cursor-pointer transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-white">{m.title}</span>
                <span className="text-[11px] font-bold text-[#f5c451] shrink-0">
                  +{m.rewardCredits} سکه
                </span>
              </div>
              <div className="text-[11px] text-[#94a3b8] mt-1">{m.subtitle}</div>
              {best !== undefined && (
                <div className="text-[10px] font-bold text-[#34d399] mt-1">
                  بهترین زمان شما: {best.toFixed(1)} ثانیه
                </div>
              )}
            </button>
          );
        })}

        {missionActive && (
          <button
            type="button"
            onClick={() => onStartMission('free_roam')}
            className="w-full py-2 rounded-lg text-xs font-bold bg-red-500/20 text-red-300 border border-red-400/30 cursor-pointer"
          >
            لغو مأموریت فعلی
          </button>
        )}
      </div>
    </div>
  );
}
