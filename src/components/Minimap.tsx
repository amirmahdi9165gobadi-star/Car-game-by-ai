import { useEffect, useRef } from 'react';
import type { VehicleId, WorldMapMode } from '../types/game';
import { WORLD_BUILDINGS, WORLD_STATIONS } from '../world/buildOpenWorld';
import { getCachedUrmiaCityData } from '../world/realUrmiaData';
import { WORLD_ROADS } from '../world/terrainMath';

export interface MinimapTelemetry {
  carX: number;
  carZ: number;
  carYaw: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  inCar: boolean;
  vehicles: { x: number; z: number; vehicleId: VehicleId; active: boolean }[];
  traffic: { x: number; z: number }[];
  checkpoint: { x: number; z: number } | null;
  gpsWaypoint: { x: number; z: number } | null;
  regionName: string;
  worldMapMode?: WorldMapMode;
}

interface MinimapProps {
  telemetryRef: React.MutableRefObject<MinimapTelemetry | null>;
  onOpenFullMap: () => void;
}

export function Minimap({ telemetryRef, onOpenFullMap }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let frame = 0;

    const draw = () => {
      rafId = requestAnimationFrame(draw);
      frame += 1;
      if (frame % 3 !== 0) return;

      const canvas = canvasRef.current;
      const t = telemetryRef.current;
      if (!canvas || !t) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const size = canvas.width;
      const half = size / 2;
      const isUrmia = t.worldMapMode === 'urmia';
      const scale = isUrmia ? 0.28 : 0.34;

      const focusX = t.inCar ? t.carX : t.playerX;
      const focusZ = t.inCar ? t.carZ : t.playerZ;
      const heading = t.inCar ? t.carYaw : t.playerYaw;

      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#11161d';
      ctx.fillRect(0, 0, size, size);

      const toPx = (wx: number, wz: number): [number, number] => [
        half + (wx - focusX) * scale,
        half + (wz - focusZ) * scale,
      ];

      const urmia = isUrmia ? getCachedUrmiaCityData() : null;
      if (urmia) {
        const viewHalfWorld = half / scale + 60;
        const inView = (px: number, pz: number) =>
          Math.abs(px - focusX) <= viewHalfWorld && Math.abs(pz - focusZ) <= viewHalfWorld;
        const polyNearView = (pts: [number, number][]) => {
          for (let i = 0; i < pts.length; i += Math.max(1, Math.floor(pts.length / 6))) {
            if (inView(pts[i][0], pts[i][1])) return true;
          }
          return false;
        };

        // Real OSM Parks
        ctx.fillStyle = '#1e4b2e';
        for (const p of urmia.parks) {
          if (p.pts.length < 3 || !polyNearView(p.pts)) continue;
          ctx.beginPath();
          p.pts.forEach(([px, pz], idx) => {
            const [sx, sz] = toPx(px, pz);
            if (idx === 0) ctx.moveTo(sx, sz);
            else ctx.lineTo(sx, sz);
          });
          ctx.closePath();
          ctx.fill();
        }

        // Real OSM Waterways (Shahr Chay river, canals) & Water Polygons (Ellar Baghi lake)
        ctx.fillStyle = '#126487';
        for (const wp of urmia.waterPolygons || []) {
          if (wp.pts.length < 3 || !polyNearView(wp.pts)) continue;
          ctx.beginPath();
          wp.pts.forEach(([px, pz], idx) => {
            const [sx, sz] = toPx(px, pz);
            if (idx === 0) ctx.moveTo(sx, sz);
            else ctx.lineTo(sx, sz);
          });
          ctx.closePath();
          ctx.fill();
        }
        for (const ww of urmia.waterways) {
          if (ww.pts.length < 2 || !polyNearView(ww.pts)) continue;
          ctx.strokeStyle = '#1782ab';
          ctx.lineWidth = Math.max(2, ww.width * scale);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ww.pts.forEach(([px, pz], idx) => {
            const [sx, sz] = toPx(px, pz);
            if (idx === 0) ctx.moveTo(sx, sz);
            else ctx.lineTo(sx, sz);
          });
          ctx.stroke();
        }

        // Real OSM Buildings
        ctx.fillStyle = '#252f3d';
        for (const b of urmia.buildings) {
          if (Math.abs(b.cx - focusX) > viewHalfWorld + 40 || Math.abs(b.cz - focusZ) > viewHalfWorld + 40) continue;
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

        // Real OSM Roads (fast per-segment viewport culling for 10,939+ roads!)
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const r of urmia.roads) {
          const pts = r.pts;
          if (pts.length < 2) continue;
          // Quick bounding reject using first/last/mid
          const p0 = pts[0];
          const pM = pts[Math.floor(pts.length / 2)];
          const pL = pts[pts.length - 1];
          if (!inView(p0[0], p0[1]) && !inView(pM[0], pM[1]) && !inView(pL[0], pL[1])) continue;
          const isMain = r.kind === 'trunk' || r.kind === 'primary' || r.kind === 'secondary' || r.kind.endsWith('_link');
          ctx.strokeStyle = r.bridge ? '#94a3b8' : isMain ? '#64748b' : r.kind === 'tertiary' ? '#475569' : '#2e3846';
          ctx.lineWidth = Math.max(1, r.width * scale);
          ctx.beginPath();
          pts.forEach(([px, pz], idx) => {
            const [sx, sz] = toPx(px, pz);
            if (idx === 0) ctx.moveTo(sx, sz);
            else ctx.lineTo(sx, sz);
          });
          ctx.stroke();
        }

        // Urmia Landmarks
        for (const lm of urmia.landmarks) {
          const [lx, lz] = toPx(lm.x, lm.z);
          if (lx < -10 || lx > size + 10 || lz < -10 || lz > size + 10) continue;
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(lx, lz, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Classic Titan Sandbox Radar
        const [oceanEdgeX] = toPx(-555, 0);
        if (oceanEdgeX > 0) {
          ctx.fillStyle = '#0e3a59';
          ctx.fillRect(0, 0, Math.min(size, oceanEdgeX), size);
        }

        const [rx0, rz0] = toPx(299, -265);
        const [rx1, rz1] = toPx(309, 195);
        if (rx1 >= 0 && rx0 <= size && rz1 >= 0 && rz0 <= size) {
          ctx.fillStyle = '#125e78';
          ctx.fillRect(rx0, rz0, rx1 - rx0, rz1 - rz0);
        }

        const [nx0, nz0] = toPx(244, -128);
        const [nx1, nz1] = toPx(280, -84);
        if (nx1 >= 0 && nx0 <= size && nz1 >= 0 && nz0 <= size) {
          ctx.fillStyle = '#1e462a';
          ctx.fillRect(nx0, nz0, nx1 - nx0, nz1 - nz0);
        }

        for (const r of WORLD_ROADS) {
          ctx.fillStyle =
            r.kind === 'dirt_road'
              ? '#5e4b36'
              : r.kind === 'runway'
                ? '#434b57'
                : r.kind === 'alley'
                  ? '#252c36'
                  : '#2d3540';
          const w = r.axis === 'x' ? r.max - r.min : r.width;
          const d = r.axis === 'x' ? r.width : r.max - r.min;
          const cx = r.axis === 'x' ? (r.min + r.max) * 0.5 : r.coord;
          const cz = r.axis === 'x' ? r.coord : (r.min + r.max) * 0.5;
          const [px, pz] = toPx(cx - w / 2, cz - d / 2);
          const pw = w * scale;
          const pd = d * scale;
          if (px + pw < 0 || px > size || pz + pd < 0 || pz > size) continue;
          ctx.fillRect(px, pz, pw, pd);
        }

        const [hx, hz] = toPx(-5.5, -7.5);
        ctx.fillStyle = '#475569';
        ctx.fillRect(hx, hz, 11 * scale, 15 * scale);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1;
        ctx.strokeRect(hx, hz, 11 * scale, 15 * scale);

        ctx.fillStyle = '#202935';
        for (const b of WORLD_BUILDINGS) {
          const [bx, bz] = toPx(b.x - b.w / 2, b.z - b.d / 2);
          const bw = b.w * scale;
          const bd = b.d * scale;
          if (bx + bw < 0 || bx > size || bz + bd < 0 || bz > size) continue;
          ctx.fillRect(bx, bz, bw, bd);
        }

        for (const st of WORLD_STATIONS) {
          const [sx, sz] = toPx(st.x, st.z);
          if (sx < -4 || sx > size + 4 || sz < -4 || sz > size + 4) continue;
          ctx.fillStyle = st.kind === 'gas' ? '#f59e0b' : '#10b981';
          ctx.fillRect(sx - 2.5, sz - 2.5, 5, 5);
        }

        ctx.fillStyle = '#38bdf8';
        for (const v of t.vehicles) {
          if (v.active && t.inCar) continue;
          const [vx, vz] = toPx(v.x, v.z);
          if (vx < -4 || vx > size + 4 || vz < -4 || vz > size + 4) continue;
          ctx.beginPath();
          ctx.arc(vx, vz, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // AI Traffic dots
      ctx.fillStyle = '#fb923c';
      for (const tc of t.traffic) {
        const [tx, tz] = toPx(tc.x, tc.z);
        if (tx < -4 || tx > size + 4 || tz < -4 || tz > size + 4) continue;
        ctx.beginPath();
        ctx.arc(tx, tz, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Clamped compass pins
      const drawTargetPin = (wx: number, wz: number, fill: string) => {
        const [mx, mz] = toPx(wx, wz);
        const dx = mx - half;
        const dz = mz - half;
        const dist = Math.hypot(dx, dz);
        const maxR = half - 10;
        const drawX = dist > maxR ? half + (dx / dist) * maxR : mx;
        const drawZ = dist > maxR ? half + (dz / dist) * maxR : mz;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(drawX, drawZ, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      };

      if (t.gpsWaypoint) drawTargetPin(t.gpsWaypoint.x, t.gpsWaypoint.z, '#a855f7');
      if (t.checkpoint) drawTargetPin(t.checkpoint.x, t.checkpoint.z, '#22d3ee');

      // Center player heading arrow
      ctx.save();
      ctx.translate(half, half);
      const screenAngle = Math.atan2(Math.cos(heading), Math.sin(heading));
      ctx.rotate(screenAngle);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-6, -5.5);
      ctx.lineTo(-3.2, 0);
      ctx.lineTo(-6, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [telemetryRef]);

  return (
    <button
      type="button"
      data-testid="minimap-radar"
      aria-label="باز کردن نقشه کامل شهر"
      onClick={onOpenFullMap}
      className="relative rounded-xl overflow-hidden border border-white/20 shadow-lg bg-[#11161d] cursor-pointer hover:border-[#1fb8c9] transition-colors block"
    >
      <canvas
        ref={canvasRef}
        width={224}
        height={224}
        className="w-[140px] h-[140px] sm:w-[224px] sm:h-[224px] block"
      />
      <div className="absolute bottom-1.5 right-2 text-[10.5px] font-bold text-[#e2e8f0] pointer-events-none bg-black/70 px-1.5 py-0.5 rounded">
        نقشه [M]
      </div>
    </button>
  );
}
