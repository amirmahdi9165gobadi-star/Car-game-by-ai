import { useEffect, useRef } from 'react';
import { MISSION_CATALOG } from '../simulation/missions';
import type { RegionId, WorldMapMode } from '../types/game';
import { WORLD_BUILDINGS, WORLD_STATIONS } from '../world/buildOpenWorld';
import { getCachedUrmiaCityData, getUrmiaFastTravelSpots } from '../world/realUrmiaData';
import { WORLD_REGIONS, WORLD_ROADS } from '../world/terrainMath';
import type { MinimapTelemetry } from './Minimap';

interface WorldMapModalProps {
  telemetryRef: React.MutableRefObject<MinimapTelemetry | null>;
  discoveredRegions: RegionId[];
  gpsWaypoint: { x: number; z: number } | null;
  worldMapMode?: WorldMapMode;
  onSetWorldMapMode?: (mode: WorldMapMode) => void;
  onSetGpsWaypoint: (pos: { x: number; z: number } | null) => void;
  onTeleportTo: (x: number, z: number, yaw?: number) => void;
  onClose: () => void;
}

const TITAN_SPAN = 1400; // -700 .. +700
const URMIA_MIN_X = -760;
const URMIA_MAX_X = 880;
const URMIA_MIN_Z = -950;
const URMIA_MAX_Z = 760;
const URMIA_SPAN_X = URMIA_MAX_X - URMIA_MIN_X;
const URMIA_SPAN_Z = URMIA_MAX_Z - URMIA_MIN_Z;

export function WorldMapModal({
  telemetryRef,
  discoveredRegions,
  gpsWaypoint,
  worldMapMode = 'urmia',
  onSetWorldMapMode,
  onSetGpsWaypoint,
  onTeleportTo,
  onClose,
}: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const urmiaData = worldMapMode === 'urmia' ? getCachedUrmiaCityData() : null;
  const isUrmia = Boolean(urmiaData && worldMapMode === 'urmia');
  const urmiaSpots = urmiaData ? getUrmiaFastTravelSpots(urmiaData) : [];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const toPx = (wx: number, wz: number): [number, number] =>
      isUrmia
        ? [((wx - URMIA_MIN_X) / URMIA_SPAN_X) * w, ((wz - URMIA_MIN_Z) / URMIA_SPAN_Z) * h]
        : [((wx + 700) / TITAN_SPAN) * w, ((wz + 700) / TITAN_SPAN) * h];

    ctx.fillStyle = '#121820';
    ctx.fillRect(0, 0, w, h);

    if (isUrmia && urmiaData) {
      // Parks
      ctx.fillStyle = '#1f5232';
      for (const p of urmiaData.parks) {
        if (p.pts.length < 3) continue;
        ctx.beginPath();
        p.pts.forEach(([px, pz], idx) => {
          const [sx, sz] = toPx(px, pz);
          if (idx === 0) ctx.moveTo(sx, sz);
          else ctx.lineTo(sx, sz);
        });
        ctx.closePath();
        ctx.fill();
      }

      // Parkings
      ctx.fillStyle = '#2d3540';
      for (const pk of urmiaData.parkings) {
        if (pk.pts.length < 3) continue;
        ctx.beginPath();
        pk.pts.forEach(([px, pz], idx) => {
          const [sx, sz] = toPx(px, pz);
          if (idx === 0) ctx.moveTo(sx, sz);
          else ctx.lineTo(sx, sz);
        });
        ctx.closePath();
        ctx.fill();
      }

      // Buildings (real OSM footprints)
      ctx.fillStyle = '#334155';
      for (const b of urmiaData.buildings) {
        if (b.pts.length < 3) continue;
        ctx.beginPath();
        b.pts.forEach(([px, pz], idx) => {
          const [sx, sz] = toPx(px, pz);
          if (idx === 0) ctx.moveTo(sx, sz);
          else ctx.lineTo(sx, sz);
        });
        ctx.closePath();
        ctx.fill();
      }

      // Roads (arterial vs residential vs alleys)
      for (const r of urmiaData.roads) {
        if (r.pts.length < 2) continue;
        const isMain = r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'trunk';
        ctx.strokeStyle = isMain ? '#94a3b8' : r.kind === 'tertiary' ? '#64748b' : '#3d4a5c';
        ctx.lineWidth = isMain ? 3.2 : r.kind === 'tertiary' ? 2.0 : 1.05;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        r.pts.forEach(([px, pz], idx) => {
          const [sx, sz] = toPx(px, pz);
          if (idx === 0) ctx.moveTo(sx, sz);
          else ctx.lineTo(sx, sz);
        });
        ctx.stroke();
      }

      // Traffic signal nodes
      ctx.fillStyle = '#ef4444';
      for (const [sx0, sz0] of urmiaData.signals) {
        const [sx, sz] = toPx(sx0, sz0);
        ctx.beginPath();
        ctx.arc(sx, sz, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Landmarks with labels
      ctx.font = 'bold 11px Tahoma, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(12, 18, 26, 0.92)';
      for (const lm of urmiaData.landmarks) {
        const [lx, lz] = toPx(lm.x, lm.z);
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(lx, lz, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        const labelY = lz < 28 ? lz + 17 : lz - 10;
        ctx.strokeStyle = 'rgba(12, 18, 26, 0.95)';
        ctx.lineWidth = 3;
        ctx.strokeText(lm.name, lx, labelY);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(lm.name, lx, labelY);
      }
    } else {
      const paintRect = (x0: number, z0: number, x1: number, z1: number, col: string) => {
        const [px0, pz0] = toPx(x0, z0);
        const [px1, pz1] = toPx(x1, z1);
        ctx.fillStyle = col;
        ctx.fillRect(px0, pz0, px1 - px0, pz1 - pz0);
      };

      paintRect(-700, -700, -545, 700, '#0d3d5c');
      paintRect(-545, -700, -520, 700, '#8f7d56');
      paintRect(330, -60, 700, 340, '#6a5638');
      paintRect(-520, -700, -10, -350, '#1e3c25');
      paintRect(-10, -700, 420, -350, '#363b42');
      paintRect(330, -320, 565, -95, '#2b303a');
      paintRect(145, -265, 298, -8, '#1d2d30');
      paintRect(244, -128, 280, -84, '#244f32');
      paintRect(299, -265, 309, 195, '#125e78');
      paintRect(20, 345, 580, 530, '#2c333c');
      paintRect(-520, 200, -280, 460, '#27313b');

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
        ctx.fillRect(px, pz, Math.max(2, (rw / TITAN_SPAN) * w), Math.max(2, (rd / TITAN_SPAN) * h));
      }

      ctx.fillStyle = '#475569';
      for (const b of WORLD_BUILDINGS) {
        const [bx, bz] = toPx(b.x - b.w / 2, b.z - b.d / 2);
        ctx.fillRect(bx, bz, Math.max(2, (b.w / TITAN_SPAN) * w), Math.max(2, (b.d / TITAN_SPAN) * h));
      }

      for (const st of WORLD_STATIONS) {
        const [sx, sz] = toPx(st.x, st.z);
        ctx.fillStyle = st.kind === 'gas' ? '#f59e0b' : '#10b981';
        ctx.beginPath();
        ctx.arc(sx, sz, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const m of MISSION_CATALOG) {
        const [mx, mz] = toPx(m.startX, m.startZ);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(mx, mz, 5.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      for (const reg of WORLD_REGIONS) {
        const [rx, rz] = toPx(reg.centerX, reg.centerZ);
        ctx.fillStyle = discoveredRegions.includes(reg.id) ? '#e2e8f0' : '#64748b';
        ctx.fillText(reg.name, rx, rz);
      }
    }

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

    const t = telemetryRef.current;
    if (t) {
      if (!isUrmia) {
        for (const v of t.vehicles) {
          const [vx, vz] = toPx(v.x, v.z);
          ctx.fillStyle = v.active ? '#22d3ee' : '#38bdf8';
          ctx.beginPath();
          ctx.arc(vx, vz, v.active ? 5 : 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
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
  }, [telemetryRef, discoveredRegions, gpsWaypoint, isUrmia, urmiaData]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const nz = (e.clientY - rect.top) / rect.height;
    const wx = isUrmia ? Math.round(URMIA_MIN_X + nx * URMIA_SPAN_X) : Math.round(nx * TITAN_SPAN - 700);
    const wz = isUrmia ? Math.round(URMIA_MIN_Z + nz * URMIA_SPAN_Z) : Math.round(nz * TITAN_SPAN - 700);
    onSetGpsWaypoint({ x: wx, z: wz });
  };

  return (
    <div
      data-testid="world-map-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 14, 19, 0.86)' }}
    >
      <div className="w-full max-w-5xl rounded-2xl border border-white/15 bg-[#161c24] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-white">
              {isUrmia
                ? `نقشه واقعی شهر ارومیه — OpenStreetMap (${urmiaData?.meta.widthMeters ?? 1589}×${urmiaData?.meta.depthMeters ?? 1609} متر)`
                : 'نقشه دنیای باز تایتان (۱۴۰۰×۱۴۰۰ متر)'}
            </h2>
            <p className="text-[11px] text-[#94a3b8]">
              {isUrmia && urmiaData
                ? `${urmiaData.meta.stats.roads} معبر (${urmiaData.meta.stats.uniqueNamedStreets} خیابان نام‌دار) · ${urmiaData.meta.stats.buildings} پلان ساختمان (${urmiaData.meta.stats.buildingsOsmHeight} ارتفاع OSM، ${urmiaData.meta.stats.buildingsOsmLevels} طبقه OSM، ${urmiaData.meta.stats.buildingsEstimatedHeight} تخمینی)`
                : `برای تنظیم مقصد GPS روی نقشه کلیک کنید · مناطق کشف‌شده: ${discoveredRegions.length} از ${WORLD_REGIONS.length}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onSetWorldMapMode && (
              <div className="flex rounded-lg border border-white/15 overflow-hidden text-[11px] font-bold">
                <button
                  type="button"
                  data-testid="map-mode-urmia"
                  onClick={() => onSetWorldMapMode('urmia')}
                  className={`px-2.5 py-1.5 cursor-pointer ${
                    isUrmia ? 'bg-[#10b981] text-[#041d15]' : 'bg-[#202731] text-[#cbd5e1] hover:bg-[#2a3441]'
                  }`}
                >
                  ارومیه واقعی (OSM)
                </button>
                <button
                  type="button"
                  data-testid="map-mode-titan"
                  onClick={() => onSetWorldMapMode('titan')}
                  className={`px-2.5 py-1.5 cursor-pointer ${
                    !isUrmia ? 'bg-[#1fb8c9] text-[#081316]' : 'bg-[#202731] text-[#cbd5e1] hover:bg-[#2a3441]'
                  }`}
                >
                  تایتان (آزمایشی)
                </button>
              </div>
            )}
            {gpsWaypoint && (
              <button
                type="button"
                onClick={() => onSetGpsWaypoint(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#2a313b] text-[#e2e8f0] hover:bg-[#38414e] cursor-pointer"
              >
                حذف GPS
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
              {isUrmia ? (
                <>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b] inline-block" /> بناهای شاخص واقعی</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#1f5232] inline-block" /> پارک‌ها</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#ef4444] inline-block" /> چراغ راهنما</span>
                  <span className="text-[#94a3b8]">© OpenStreetMap contributors (ODbL)</span>
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8] inline-block" /> خودروهای پارک‌شده</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b] inline-block" /> پمپ بنزین</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#10b981] inline-block" /> تعمیرگاه</span>
                </>
              )}
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#a855f7] inline-block" /> مقصد GPS</span>
            </div>
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {isUrmia ? (
              <>
                <div className="text-xs font-bold text-[#cbd5e1] mb-1">نقاط شاخص واقعی ارومیه (سفر سریع)</div>
                {urmiaSpots.map((spot) => (
                  <div key={spot.id} className="rounded-xl p-2.5 border border-white/15 bg-[#1e252f]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: spot.color }} />
                        <span className="text-xs font-extrabold text-white">{spot.name}</span>
                      </div>
                      <button
                        type="button"
                        data-testid={`teleport-${spot.id}`}
                        onClick={() => {
                          onTeleportTo(spot.x, spot.z, spot.yaw);
                          onClose();
                        }}
                        className="px-2 py-1 rounded text-[10px] font-bold bg-[#10b981]/20 text-[#6ee7b7] hover:bg-[#10b981]/35 cursor-pointer shrink-0"
                      >
                        سفر سریع
                      </button>
                    </div>
                    <div className="text-[10px] text-[#94a3b8] mt-1">{spot.subtitle}</div>
                  </div>
                ))}
                <div className="rounded-xl p-2.5 border border-amber-500/25 bg-amber-950/20 text-[10px] text-amber-200 leading-relaxed mt-3">
                  محدودیت داده واقعی در این نسخه: بخش مرکزی ارومیه (۱۵۸۹×۱۶۰۹ متر) از OpenStreetMap استخراج شده است.
                  از ۲۶۸ پلان ساختمان، ۲۶۶ مورد در OSM بدون تگ ارتفاع/طبقه بوده‌اند و ارتفاع تخمینی بر اساس مساحت و کاربری دارند.
                  مسیردریاچه یا رودخانه شهرچای در این بازه مرکزی قرار ندارد.
                </div>
              </>
            ) : (
              <>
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
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
