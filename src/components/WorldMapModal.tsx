import { useEffect, useRef } from 'react';
import { MISSION_CATALOG } from '../simulation/missions';
import type { RegionId } from '../types/game';
import { WORLD_BUILDINGS, WORLD_STATIONS } from '../world/buildOpenWorld';
import { WORLD_REGIONS, WORLD_ROADS } from '../world/terrainMath';
import type { MinimapTelemetry } from './Minimap';

interface WorldMapModalProps {
  telemetryRef: React.MutableRefObject<MinimapTelemetry | null>;
  discoveredRegions: RegionId[];
  gpsWaypoint: { x: number; z: number } | null;
  onSetGpsWaypoint: (pos: { x: number; z: number } | null) => void;
  onTeleportTo: (x: number, z: number, yaw?: number) => void;
  onClose: () => void;
}

const WORLD_SPAN = 1400; // -700 .. +700

export function WorldMapModal({
  telemetryRef,
  discoveredRegions,
  gpsWaypoint,
  onSetGpsWaypoint,
  onTeleportTo,
  onClose,
}: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const toPx = (wx: number, wz: number): [number, number] => [
      ((wx + 700) / WORLD_SPAN) * w,
      ((wz + 700) / WORLD_SPAN) * h,
    ];

    ctx.fillStyle = '#141c24';
    ctx.fillRect(0, 0, w, h);

    // Biome regions backdrop
    const paintRect = (x0: number, z0: number, x1: number, z1: number, col: string) => {
      const [px0, pz0] = toPx(x0, z0);
      const [px1, pz1] = toPx(x1, z1);
      ctx.fillStyle = col;
      ctx.fillRect(px0, pz0, px1 - px0, pz1 - pz0);
    };

    paintRect(-700, -700, -545, 700, '#0d3d5c'); // Coastal Ocean
    paintRect(-545, -700, -520, 700, '#8f7d56'); // Beach
    paintRect(330, -60, 700, 340, '#6a5638'); // Desert
    paintRect(-520, -700, -10, -350, '#1e3c25'); // Forest
    paintRect(-10, -700, 420, -350, '#363b42'); // Mountain
    paintRect(330, -320, 565, -95, '#2b303a'); // Racing Circuit
    paintRect(145, -265, 298, -8, '#1d2d30'); // Mafi Urmia
    paintRect(244, -128, 280, -84, '#244f32'); // Niayesh Park
    paintRect(299, -265, 309, 195, '#125e78'); // Shahar Chay River
    paintRect(20, 345, 580, 530, '#2c333c'); // Airport
    paintRect(-520, 200, -280, 460, '#27313b'); // Port

    // Roads
    for (const r of WORLD_ROADS) {
      ctx.fillStyle =
        r.kind === 'dirt_road'
          ? '#7c6244'
          : r.kind === 'runway'
            ? '#64748b'
            : r.kind === 'alley'
              ? '#475569'
              : '#334155';
      const rw = r.axis === 'x' ? r.max - r.min : r.width;
      const rd = r.axis === 'x' ? r.width : r.max - r.min;
      const cx = r.axis === 'x' ? (r.min + r.max) * 0.5 : r.coord;
      const cz = r.axis === 'x' ? r.coord : (r.min + r.max) * 0.5;
      const [px, pz] = toPx(cx - rw / 2, cz - rd / 2);
      ctx.fillRect(px, pz, Math.max(2, (rw / WORLD_SPAN) * w), Math.max(2, (rd / WORLD_SPAN) * h));
    }

    // Buildings
    ctx.fillStyle = '#475569';
    for (const b of WORLD_BUILDINGS) {
      const [bx, bz] = toPx(b.x - b.w / 2, b.z - b.d / 2);
      ctx.fillRect(bx, bz, Math.max(2, (b.w / WORLD_SPAN) * w), Math.max(2, (b.d / WORLD_SPAN) * h));
    }

    // Mafi Imam Hossein Mosque marker
    const [mqx, mqz] = toPx(219.5, -171);
    ctx.fillStyle = '#14b8a6';
    ctx.beginPath();
    ctx.arc(mqx, mqz, 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Stations
    for (const st of WORLD_STATIONS) {
      const [sx, sz] = toPx(st.x, st.z);
      ctx.fillStyle = st.kind === 'gas' ? '#f59e0b' : '#10b981';
      ctx.beginPath();
      ctx.arc(sx, sz, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mission Start Markers
    for (const m of MISSION_CATALOG) {
      const [mx, mz] = toPx(m.startX, m.startZ);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(mx, mz, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Region Names
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    for (const reg of WORLD_REGIONS) {
      const [rx, rz] = toPx(reg.centerX, reg.centerZ);
      ctx.fillStyle = discoveredRegions.includes(reg.id) ? '#e2e8f0' : '#64748b';
      ctx.fillText(reg.name, rx, rz);
    }

    // GPS Waypoint
    if (gpsWaypoint) {
      const [gx, gz] = toPx(gpsWaypoint.x, gpsWaypoint.z);
      ctx.fillStyle = '#a855f7';
      ctx.beginPath();
      ctx.arc(gx, gz, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Player & Vehicles
    const t = telemetryRef.current;
    if (t) {
      for (const v of t.vehicles) {
        const [vx, vz] = toPx(v.x, v.z);
        ctx.fillStyle = v.active ? '#22d3ee' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(vx, vz, v.active ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const fx = t.inCar ? t.carX : t.playerX;
      const fz = t.inCar ? t.carZ : t.playerZ;
      const [px, pz] = toPx(fx, fz);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, pz, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }, [telemetryRef, discoveredRegions, gpsWaypoint]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const nz = (e.clientY - rect.top) / rect.height;
    const wx = Math.round(nx * WORLD_SPAN - 700);
    const wz = Math.round(nz * WORLD_SPAN - 700);
    onSetGpsWaypoint({ x: wx, z: wz });
  };

  return (
    <div
      data-testid="world-map-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 14, 19, 0.86)' }}
    >
      <div className="w-full max-w-5xl rounded-2xl border border-white/15 bg-[#161c24] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-white">نقشه کامل دنیای باز تایتان (۱۴۰۰×۱۴۰۰ متر)</h2>
            <p className="text-[11px] text-[#94a3b8]">
              برای تنظیم مقصد GPS روی نقشه کلیک کنید · مناطق کشف‌شده: {discoveredRegions.length} از {WORLD_REGIONS.length}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {gpsWaypoint && (
              <button
                type="button"
                onClick={() => onSetGpsWaypoint(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#2a313b] text-[#e2e8f0] hover:bg-[#38414e] cursor-pointer"
              >
                حذف مقصد GPS
              </button>
            )}
            <button
              type="button"
              data-testid="close-world-map-btn"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#1fb8c9] text-[#0e1418] hover:bg-[#34cde0] cursor-pointer"
            >
              بستن [M]
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 p-4 overflow-y-auto">
          <div className="lg:col-span-2 flex flex-col items-center">
            <canvas
              ref={canvasRef}
              width={640}
              height={640}
              onClick={handleCanvasClick}
              className="w-full max-w-[540px] aspect-square rounded-xl border border-white/15 cursor-crosshair"
            />
            <div className="flex flex-wrap items-center justify-center gap-4 mt-2.5 text-[11px] text-[#cbd5e1]">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-white inline-block" /> موقعیت شما</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8] inline-block" /> خودروهای پارک‌شده</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b] inline-block" /> پمپ بنزین</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#10b981] inline-block" /> تعمیرگاه</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#a855f7] inline-block" /> مقصد GPS</span>
            </div>
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            <div className="text-xs font-bold text-[#cbd5e1] mb-1">مناطق ۱۶گانه و سفر سریع</div>
            {WORLD_REGIONS.map((reg) => {
              const discovered = discoveredRegions.includes(reg.id);
              return (
                <div
                  key={reg.id}
                  className={`rounded-xl p-2.5 border ${
                    discovered ? 'border-white/15 bg-[#1e252f]' : 'border-white/5 bg-[#151a22]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: reg.color }} />
                      <span className="text-xs font-extrabold text-white">{reg.name}</span>
                    </div>
                    <button
                      type="button"
                      data-testid={`teleport-${reg.id}`}
                      onClick={() => {
                        onTeleportTo(reg.centerX, reg.centerZ, reg.spawnYaw ?? 0);
                        onClose();
                      }}
                      className="px-2 py-1 rounded text-[10px] font-bold bg-[#1fb8c9]/20 text-[#5ce1f0] hover:bg-[#1fb8c9]/35 cursor-pointer shrink-0"
                    >
                      سفر سریع
                    </button>
                  </div>
                  <div className="text-[10px] text-[#94a3b8] mt-1">{reg.subtitle}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
