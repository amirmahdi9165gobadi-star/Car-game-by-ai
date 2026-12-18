import { useEffect, useRef } from 'react';
import type { VehicleId } from '../types/game';
import { WORLD_BUILDINGS, WORLD_STATIONS } from '../world/buildOpenWorld';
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
      const scale = 0.42; // ~290m visible diameter around player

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

      // Western Ocean indicator on radar
      const [oceanEdgeX] = toPx(-555, 0);
      if (oceanEdgeX > 0) {
        ctx.fillStyle = '#0e3a59';
        ctx.fillRect(0, 0, Math.min(size, oceanEdgeX), size);
      }

      // Shahar Chay River (East Urmia Mafi border)
      const [rx0, rz0] = toPx(299, -265);
      const [rx1, rz1] = toPx(309, 195);
      if (rx1 >= 0 && rx0 <= size && rz1 >= 0 && rz0 <= size) {
        ctx.fillStyle = '#125e78';
        ctx.fillRect(rx0, rz0, rx1 - rx0, rz1 - rz0);
      }

      // Boosetan Niayesh Park (Mafi Urmia)
      const [nx0, nz0] = toPx(244, -128);
      const [nx1, nz1] = toPx(280, -84);
      if (nx1 >= 0 && nx0 <= size && nz1 >= 0 && nz0 <= size) {
        ctx.fillStyle = '#1e462a';
        ctx.fillRect(nx0, nz0, nx1 - nx0, nz1 - nz0);
      }

      // Roads from WORLD_ROADS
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

      // Courtyard home marker
      const [hx, hz] = toPx(-5.5, -7.5);
      ctx.fillStyle = '#475569';
      ctx.fillRect(hx, hz, 11 * scale, 15 * scale);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      ctx.strokeRect(hx, hz, 11 * scale, 15 * scale);

      // Buildings
      ctx.fillStyle = '#202935';
      for (const b of WORLD_BUILDINGS) {
        const [bx, bz] = toPx(b.x - b.w / 2, b.z - b.d / 2);
        const bw = b.w * scale;
        const bd = b.d * scale;
        if (bx + bw < 0 || bx > size || bz + bd < 0 || bz > size) continue;
        ctx.fillRect(bx, bz, bw, bd);
      }

      // Gas & Garage Stations
      for (const st of WORLD_STATIONS) {
        const [sx, sz] = toPx(st.x, st.z);
        if (sx < -4 || sx > size + 4 || sz < -4 || sz > size + 4) continue;
        ctx.fillStyle = st.kind === 'gas' ? '#f59e0b' : '#10b981';
        ctx.fillRect(sx - 2.5, sz - 2.5, 5, 5);
      }

      // World Vehicles (when parked)
      ctx.fillStyle = '#38bdf8';
      for (const v of t.vehicles) {
        if (v.active && t.inCar) continue;
        const [vx, vz] = toPx(v.x, v.z);
        if (vx < -4 || vx > size + 4 || vz < -4 || vz > size + 4) continue;
        ctx.beginPath();
        ctx.arc(vx, vz, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // AI Traffic dots
      ctx.fillStyle = '#fb923c';
      for (const tc of t.traffic) {
        const [tx, tz] = toPx(tc.x, tc.z);
        if (tx < -4 || tx > size + 4 || tz < -4 || tz > size + 4) continue;
        ctx.beginPath();
        ctx.arc(tx, tz, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Helper for clamped compass edge pins
      const drawTargetPin = (wx: number, wz: number, fill: string) => {
        const [mx, mz] = toPx(wx, wz);
        const dx = mx - half;
        const dz = mz - half;
        const dist = Math.hypot(dx, dz);
        const maxR = half - 8;
        const drawX = dist > maxR ? half + (dx / dist) * maxR : mx;
        const drawZ = dist > maxR ? half + (dz / dist) * maxR : mz;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(drawX, drawZ, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      };

      if (t.gpsWaypoint) drawTargetPin(t.gpsWaypoint.x, t.gpsWaypoint.z, '#a855f7');
      if (t.checkpoint) drawTargetPin(t.checkpoint.x, t.checkpoint.z, '#22d3ee');

      // Center heading arrow
      ctx.save();
      ctx.translate(half, half);
      const screenAngle = Math.atan2(Math.cos(heading), Math.sin(heading));
      ctx.rotate(screenAngle);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(6.5, 0);
      ctx.lineTo(-4.5, -4);
      ctx.lineTo(-2.5, 0);
      ctx.lineTo(-4.5, 4);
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
        width={126}
        height={126}
        className="w-[98px] h-[98px] sm:w-[126px] sm:h-[126px] block"
      />
      <div className="absolute bottom-1 right-1.5 text-[9px] font-bold text-[#cbd5e1] pointer-events-none bg-black/55 px-1 rounded">
        نقشه [M]
      </div>
    </button>
  );
}
