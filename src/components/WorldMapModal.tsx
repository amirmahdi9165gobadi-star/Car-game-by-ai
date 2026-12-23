import { useCallback, useEffect, useRef, useState } from 'react';
import { MISSION_CATALOG } from '../simulation/missions';
import type { RegionId, WorldMapMode } from '../types/game';
import { WORLD_BUILDINGS, WORLD_STATIONS } from '../world/buildOpenWorld';
import {
  getCachedUrmiaCityData,
  getUrmiaFastTravelSpots,
  getUrmiaWorldBounds,
} from '../world/realUrmiaData';
import {
  getUrmiaDemData,
  SATELLITE_IMAGERY_PROVIDERS,
  type SatelliteImageryMode,
} from '../world/urmiaTerrain';
import { WORLD_REGIONS, WORLD_ROADS } from '../world/terrainMath';
import type { MinimapTelemetry } from './Minimap';

interface WorldMapModalProps {
  telemetryRef: React.MutableRefObject<MinimapTelemetry | null>;
  discoveredRegions: RegionId[];
  gpsWaypoint: { x: number; z: number } | null;
  worldMapMode?: WorldMapMode;
  satelliteMode?: SatelliteImageryMode;
  onSetWorldMapMode?: (mode: WorldMapMode) => void;
  onSetSatelliteMode?: (mode: SatelliteImageryMode) => void;
  onOpenGisInspector?: () => void;
  onSetGpsWaypoint: (pos: { x: number; z: number } | null) => void;
  onTeleportTo: (x: number, z: number, yaw?: number) => void;
  onClose: () => void;
}

const TITAN_SPAN = 1400; // -700 .. +700

export function WorldMapModal({
  telemetryRef,
  discoveredRegions,
  gpsWaypoint,
  worldMapMode = 'urmia',
  satelliteMode = 'off',
  onSetWorldMapMode,
  onSetSatelliteMode,
  onOpenGisInspector,
  onSetGpsWaypoint,
  onTeleportTo,
  onClose,
}: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const urmiaData = worldMapMode === 'urmia' ? getCachedUrmiaCityData() : null;
  const urmiaDem = worldMapMode === 'urmia' ? getUrmiaDemData() : null;
  const isUrmia = Boolean(urmiaData && worldMapMode === 'urmia');
  const urmiaSpots = urmiaData ? getUrmiaFastTravelSpots(urmiaData) : [];
  const urmiaBounds = getUrmiaWorldBounds(urmiaData);
  const urmiaSpanX = urmiaBounds.maxX - urmiaBounds.minX;
  const urmiaSpanZ = urmiaBounds.maxZ - urmiaBounds.minZ;
  const urmiaBaseCenterX = (urmiaBounds.minX + urmiaBounds.maxX) * 0.5;
  const urmiaBaseCenterZ = (urmiaBounds.minZ + urmiaBounds.maxZ) * 0.5;

  // Interactive Zoom & Pan for inspecting every alley in the 8.5km x 7.4km Urmia map
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState<{ x: number; z: number }>({
    x: urmiaBaseCenterX,
    z: urmiaBaseCenterZ,
  });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; cx: number; cz: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    cx: urmiaBaseCenterX,
    cz: urmiaBaseCenterZ,
    moved: false,
  });

  useEffect(() => {
    setZoom(1);
    setCenter({ x: urmiaBaseCenterX, z: urmiaBaseCenterZ });
  }, [isUrmia, urmiaBaseCenterX, urmiaBaseCenterZ]);

  const focusPreset = useCallback((x: number, z: number, zLevel: number) => {
    setCenter({ x, z });
    setZoom(zLevel);
  }, []);

  const getViewParams = useCallback(
    (w: number, h: number) => {
      if (isUrmia) {
        const halfWorldW = (urmiaSpanX * 0.5) / zoom;
        const halfWorldH = (urmiaSpanZ * 0.5) / zoom;
        const minX = center.x - halfWorldW;
        const maxX = center.x + halfWorldW;
        const minZ = center.z - halfWorldH;
        const maxZ = center.z + halfWorldH;
        return {
          minX,
          maxX,
          minZ,
          maxZ,
          spanX: maxX - minX,
          spanZ: maxZ - minZ,
          toPx: (wx: number, wz: number): [number, number] => [
            ((wx - minX) / (maxX - minX)) * w,
            ((wz - minZ) / (maxZ - minZ)) * h,
          ],
          toWorld: (nx: number, nz: number): [number, number] => [
            minX + nx * (maxX - minX),
            minZ + nz * (maxZ - minZ),
          ],
        };
      }
      return {
        minX: -700,
        maxX: 700,
        minZ: -700,
        maxZ: 700,
        spanX: TITAN_SPAN,
        spanZ: TITAN_SPAN,
        toPx: (wx: number, wz: number): [number, number] => [
          ((wx + 700) / TITAN_SPAN) * w,
          ((wz + 700) / TITAN_SPAN) * h,
        ],
        toWorld: (nx: number, nz: number): [number, number] => [
          nx * TITAN_SPAN - 700,
          nz * TITAN_SPAN - 700,
        ],
      };
    },
    [isUrmia, urmiaSpanX, urmiaSpanZ, zoom, center]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const { minX, maxX, minZ, maxZ, toPx } = getViewParams(w, h);

    ctx.fillStyle = '#0f161f';
    ctx.fillRect(0, 0, w, h);

    if (isUrmia && urmiaData) {
      const margin = 120;
      const boxHits = (pts: [number, number][]) => {
        for (let i = 0; i < pts.length; i += Math.max(1, Math.floor(pts.length / 8))) {
          const [px, pz] = pts[i];
          if (px >= minX - margin && px <= maxX + margin && pz >= minZ - margin && pz <= maxZ + margin) return true;
        }
        return false;
      };

      // Subtle urban landuse zones
      for (const lu of urmiaData.landuses || []) {
        if (lu.pts.length < 3 || !boxHits(lu.pts)) continue;
        ctx.fillStyle = lu.kind === 'industrial' ? '#1c222a' : '#202630';
        ctx.beginPath();
        lu.pts.forEach(([px, pz], idx) => {
          const [sx, sz] = toPx(px, pz);
          if (idx === 0) ctx.moveTo(sx, sz);
          else ctx.lineTo(sx, sz);
        });
        ctx.closePath();
        ctx.fill();
      }

      // Real OSM Parks (263!)
      ctx.fillStyle = '#1e5032';
      for (const p of urmiaData.parks) {
        if (p.pts.length < 3 || !boxHits(p.pts)) continue;
        ctx.beginPath();
        p.pts.forEach(([px, pz], idx) => {
          const [sx, sz] = toPx(px, pz);
          if (idx === 0) ctx.moveTo(sx, sz);
          else ctx.lineTo(sx, sz);
        });
        ctx.closePath();
        ctx.fill();
      }

      // Surface Parkings
      ctx.fillStyle = '#2d3540';
      for (const pk of urmiaData.parkings) {
        if (pk.pts.length < 3 || !boxHits(pk.pts)) continue;
        ctx.beginPath();
        pk.pts.forEach(([px, pz], idx) => {
          const [sx, sz] = toPx(px, pz);
          if (idx === 0) ctx.moveTo(sx, sz);
          else ctx.lineTo(sx, sz);
        });
        ctx.closePath();
        ctx.fill();
      }

      // Real OSM Water Polygons (Ellar Baghi Artificial Lake!)
      ctx.fillStyle = '#0e7490';
      for (const wp of urmiaData.waterPolygons || []) {
        if (wp.pts.length < 3 || !boxHits(wp.pts)) continue;
        ctx.beginPath();
        wp.pts.forEach(([px, pz], idx) => {
          const [sx, sz] = toPx(px, pz);
          if (idx === 0) ctx.moveTo(sx, sz);
          else ctx.lineTo(sx, sz);
        });
        ctx.closePath();
        ctx.fill();
      }

      // Real OSM Waterways (Shahr Chay River & Canals!)
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const ww of urmiaData.waterways) {
        if (ww.pts.length < 2 || !boxHits(ww.pts)) continue;
        ctx.strokeStyle = ww.kind === 'river' ? '#06b6d4' : '#0284c7';
        ctx.lineWidth = Math.max(ww.kind === 'river' ? 2.8 : 1.3, ww.width * (zoom * 0.08));
        ctx.beginPath();
        ww.pts.forEach(([px, pz], idx) => {
          const [sx, sz] = toPx(px, pz);
          if (idx === 0) ctx.moveTo(sx, sz);
          else ctx.lineTo(sx, sz);
        });
        ctx.stroke();
      }

      // Real OSM Buildings (1,243 footprints!)
      ctx.fillStyle = '#334155';
      for (const b of urmiaData.buildings) {
        if (b.cx < minX - 45 || b.cx > maxX + 45 || b.cz < minZ - 45 || b.cz > maxZ + 45) continue;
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

      // Real OSM Roads (10,939 roads, alleys, links, bridges!)
      const lwBoost = Math.min(2.6, Math.max(0.75, zoom * 0.55));
      for (const r of urmiaData.roads) {
        if (r.pts.length < 2 || !boxHits(r.pts)) continue;
        const isTrunk = r.kind === 'motorway' || r.kind === 'trunk' || r.kind === 'primary';
        const isSec = r.kind === 'secondary' || r.kind.endsWith('_link');
        const isTert = r.kind === 'tertiary' || r.kind === 'unclassified';

        if (!isTrunk && !isSec && !isTert && zoom < 1.35) {
          ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
          ctx.lineWidth = 0.55;
        } else {
          ctx.strokeStyle = r.bridge
            ? '#cbd5e1'
            : isTrunk
              ? '#94a3b8'
              : isSec
                ? '#78889e'
                : isTert
                  ? '#5b6c82'
                  : '#3e4c5e';
          ctx.lineWidth = isTrunk
            ? 2.2 * lwBoost
            : isSec
              ? 1.55 * lwBoost
              : isTert
                ? 1.1 * lwBoost
                : 0.72 * lwBoost;
        }
        ctx.beginPath();
        r.pts.forEach(([px, pz], idx) => {
          const [sx, sz] = toPx(px, pz);
          if (idx === 0) ctx.moveTo(sx, sz);
          else ctx.lineTo(sx, sz);
        });
        ctx.stroke();
      }

      // Traffic signals (96!)
      ctx.fillStyle = '#ef4444';
      for (const [sx0, sz0] of urmiaData.signals) {
        if (sx0 < minX || sx0 > maxX || sz0 < minZ || sz0 > maxZ) continue;
        const [sx, sz] = toPx(sx0, sz0);
        ctx.beginPath();
        ctx.arc(sx, sz, Math.max(1.8, 2.2 * Math.sqrt(zoom)), 0, Math.PI * 2);
        ctx.fill();
      }

      // Zebra Crossings when zoomed in
      if (zoom >= 2.2 && urmiaData.crossings) {
        ctx.fillStyle = '#e2e8f0';
        for (const [cx0, cz0] of urmiaData.crossings) {
          if (cx0 < minX || cx0 > maxX || cz0 < minZ || cz0 > maxZ) continue;
          const [sx, sz] = toPx(cx0, cz0);
          ctx.fillRect(sx - 2, sz - 2, 4, 4);
        }
      }

      // Iconic Landmarks with smart anti-overlap labels
      ctx.font = 'bold 10.5px Tahoma, sans-serif';
      ctx.textAlign = 'center';
      const placedLabels: [number, number][] = [];
      for (const lm of urmiaData.landmarks) {
        const [lx, lz] = toPx(lm.x, lm.z);
        if (lx < -15 || lx > w + 15 || lz < -15 || lz > h + 15) continue;
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(lx, lz, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.3;
        ctx.stroke();

        const tooClose = placedLabels.some(([ox, oy]) => Math.abs(ox - lx) < 62 && Math.abs(oy - lz) < 16);
        if (!tooClose || zoom >= 2.2) {
          const halfW = Math.min(80, ctx.measureText(lm.name).width * 0.5 + 8);
          const labelX = Math.max(halfW, Math.min(w - halfW, lx));
          const labelY = lz < 24 ? lz + 15 : lz - 9;
          ctx.strokeStyle = 'rgba(10, 15, 22, 0.95)';
          ctx.lineWidth = 3;
          ctx.strokeText(lm.name, labelX, labelY);
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(lm.name, labelX, labelY);
          placedLabels.push([lx, lz]);
        }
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
  }, [telemetryRef, discoveredRegions, gpsWaypoint, isUrmia, urmiaData, zoom, center, getViewParams]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isUrmia) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      cx: center.x,
      cz: center.z,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isUrmia || !dragRef.current.active || !canvasRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 5) dragRef.current.moved = true;
    if (!dragRef.current.moved) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const worldPerPxX = urmiaSpanX / zoom / rect.width;
    const worldPerPxZ = urmiaSpanZ / zoom / rect.height;
    setCenter({
      x: dragRef.current.cx - dx * worldPerPxX,
      z: dragRef.current.cz - dy * worldPerPxZ,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    dragRef.current.moved = false;
    if (wasMoved || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const nz = (e.clientY - rect.top) / rect.height;
    const { toWorld } = getViewParams(canvasRef.current.width, canvasRef.current.height);
    const [wx, wz] = toWorld(nx, nz);
    onSetGpsWaypoint({ x: Math.round(wx), z: Math.round(wz) });
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!isUrmia) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.3 : 0.77;
    setZoom((z) => Math.max(1, Math.min(10, Number((z * factor).toFixed(2)))));
  };

  const s = urmiaData?.meta.stats;

  return (
    <div
      data-testid="world-map-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 14, 19, 0.88)' }}
    >
      <div className="w-full max-w-5xl rounded-2xl border border-white/15 bg-[#161c24] shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-white">
              {isUrmia && urmiaData
                ? `نقشه کامل شهر ارومیه — OpenStreetMap (${(urmiaData.meta.widthMeters / 1000).toFixed(2)}×${(urmiaData.meta.depthMeters / 1000).toFixed(2)} کیلومتر)`
                : 'نقشه دنیای باز تایتان (۱۴۰۰×۱۴۰۰ متر)'}
            </h2>
            <p className="text-[11px] text-[#94a3b8]">
              {isUrmia && s
                ? `${s.roads.toLocaleString()} معبر و کوچه (${s.uniqueNamedStreets.toLocaleString()} نام‌دار، ${s.roundabouts} میدان، ${s.bridges ?? 0} پل) · ${s.waterways} رود/کانال (شهرچای) · ${s.buildings.toLocaleString()} ساختمان`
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
            {isUrmia && onOpenGisInspector && (
              <button
                type="button"
                data-testid="open-gis-inspector-btn"
                onClick={() => {
                  onOpenGisInspector();
                  onClose();
                }}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/30 hover:bg-cyan-500/35 cursor-pointer"
              >
                بازرس GIS [F10]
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
            {isUrmia && (
              <div className="w-full max-w-[560px] flex flex-wrap items-center justify-between gap-1.5 mb-2">
                <div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => focusPreset(urmiaBaseCenterX, urmiaBaseCenterZ, 1)} className="px-2 py-1 rounded text-[10px] font-bold bg-[#202935] text-[#cbd5e1] hover:bg-[#2c3849] cursor-pointer">کل ارومیه</button>
                  <button type="button" onClick={() => focusPreset(-150, -150, 3.8)} className="px-2 py-1 rounded text-[10px] font-bold bg-[#202935] text-[#cbd5e1] hover:bg-[#2c3849] cursor-pointer">مافی و مرکز</button>
                  <button type="button" onClick={() => focusPreset(-1200, -50, 3.6)} className="px-2 py-1 rounded text-[10px] font-bold bg-[#202935] text-[#cbd5e1] hover:bg-[#2c3849] cursor-pointer">انقلاب و خیام</button>
                  <button type="button" onClick={() => focusPreset(-3950, 2100, 3.2)} className="px-2 py-1 rounded text-[10px] font-bold bg-[#202935] text-[#67e8f9] hover:bg-[#2c3849] cursor-pointer">شهرچای و قویون</button>
                  <button type="button" onClick={() => focusPreset(1450, 980, 3.5)} className="px-2 py-1 rounded text-[10px] font-bold bg-[#202935] text-[#86efac] hover:bg-[#2c3849] cursor-pointer">ائللر باغی</button>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" data-testid="map-zoom-in" onClick={() => setZoom((z) => Math.min(10, Number((z * 1.4).toFixed(2))))} className="w-6 h-6 rounded bg-[#253040] text-white font-bold text-xs cursor-pointer">+</button>
                  <button type="button" data-testid="map-zoom-out" onClick={() => setZoom((z) => Math.max(1, Number((z / 1.4).toFixed(2))))} className="w-6 h-6 rounded bg-[#253040] text-white font-bold text-xs cursor-pointer">−</button>
                  <span className="text-[10px] text-[#94a3b8] min-w-[34px] text-center">{zoom.toFixed(1)}×</span>
                </div>
              </div>
            )}
            <canvas
              ref={canvasRef}
              width={680}
              height={680}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => { dragRef.current.active = false; }}
              onWheel={handleWheel}
              className="w-full max-w-[560px] aspect-square rounded-xl border border-white/15 cursor-crosshair select-none touch-none"
            />
            <div className="flex flex-wrap items-center justify-center gap-3 mt-2.5 text-[10.5px] text-[#cbd5e1]">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-white inline-block" /> شما</span>
              {isUrmia ? (
                <>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b] inline-block" /> نقاط شاخص</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#06b6d4] inline-block" /> شهرچای و دریاچه</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#1e5032] inline-block" /> پارک‌ها</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#ef4444] inline-block" /> چراغ راهنما</span>
                  <span className="text-[#94a3b8]">© OpenStreetMap (ODbL)</span>
                  {urmiaDem && <span className="text-[#93c5fd]">DEM: AWS/Mapzen Terrarium</span>}
                  {satelliteMode !== 'off' && (
                    <span className="text-[#6ee7b7]">{SATELLITE_IMAGERY_PROVIDERS[satelliteMode].attribution}</span>
                  )}
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8] inline-block" /> خودروها</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b] inline-block" /> پمپ بنزین</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#10b981] inline-block" /> تعمیرگاه</span>
                </>
              )}
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#a855f7] inline-block" /> GPS</span>
            </div>
            {isUrmia && onSetSatelliteMode && (
              <div className="w-full max-w-[560px] flex flex-wrap items-center justify-between gap-2 mt-2 px-3 py-2 rounded-xl border border-white/10 bg-[#1a222c]">
                <span className="text-[10.5px] font-bold text-[#cbd5e1]">تصویر ماهواره‌ای روی زمین سه‌بعدی:</span>
                <div className="flex rounded-lg border border-white/15 overflow-hidden text-[10px] font-bold">
                  {(
                    [
                      ['off', 'خاموش (DEM)'],
                      ['sentinel2', 'Sentinel-2 (CC-BY)'],
                      ['esri', 'Esri Satellite'],
                    ] as [SatelliteImageryMode, string][]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      data-testid={`sat-mode-${key}`}
                      onClick={() => onSetSatelliteMode(key)}
                      className={`px-2 py-1 cursor-pointer ${
                        satelliteMode === key
                          ? 'bg-[#0ea5e9] text-[#04131c]'
                          : 'bg-[#202935] text-[#cbd5e1] hover:bg-[#2c3849]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
            {isUrmia && s ? (
              <>
                <div className="text-xs font-bold text-[#cbd5e1] mb-1">نقاط شاخص واقعی ارومیه ({urmiaSpots.length} سفر سریع)</div>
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
                  شفافیت داده جغرافیایی ({urmiaData?.meta.crs ?? 'EPSG:32638'} · UTM 38N): بازه واقعی شهری ({urmiaData?.meta.widthMeters.toLocaleString()}×{urmiaData?.meta.depthMeters.toLocaleString()} متر) شامل {s.roads.toLocaleString()} معبر ({s.totalRoadLengthKm ? `${s.totalRoadLengthKm.toLocaleString()} km` : '—'} خط وسط واقعی)، {s.narrowAlleys} کوچه باریک، {s.linkRoads ?? 0} رمپ، {s.roundabouts} میدان، {s.bridges ?? 0} پل، {s.parks} پارک و {s.waterways} رود/کانال (شهرچای) همگی داده واقعی OSM هستند.
                  {s.roadsWidthOsm !== undefined && (
                    <>
                      {' '}منبع عرض معابر: {s.roadsWidthOsm} عدد تگ واقعی عرض OSM، {s.roadsWidthLanes} عدد محاسبه از تعداد لاین OSM، و {s.roadsWidthEstimated?.toLocaleString()} عدد تخمین بر اساس کلاس راه.
                    </>
                  )}
                  {urmiaDem && (
                    <>
                      {' '}ارتفاع واقعی زمین (DEM — {urmiaDem.meta.source}): گام داخل شهر ~{urmiaDem.inner.stepXMeters}m ({Math.round(urmiaDem.inner.minElevM)}m تا {Math.round(urmiaDem.inner.maxElevM)}m ASL، مبدا {Math.round(urmiaDem.meta.originElevM)}m، اختلاف ارتفاع {Math.round(urmiaDem.inner.maxElevM - urmiaDem.inner.minElevM)}m) و رشته‌کوه زاگرس اطراف {Math.round(urmiaDem.outer.minElevM)}m تا {Math.round(urmiaDem.outer.maxElevM)}m ASL. (مرجع جایگزین Copernicus DEM GLO-30 نیز در تنظیمات خط لوله موجود است.)
                    </>
                  )}
                  {' '}از {s.buildings.toLocaleString()} پلان ساختمان واقعی OSM: {s.buildingsOsmHeight} عدد ارتفاع OSM، {s.buildingsOsmLevels} عدد طبقه OSM و {s.buildingsEstimatedHeight.toLocaleString()} عدد ارتفاع تخمینی دارند؛ همچنین پلاک‌های ثبت‌نشده کنار خیابان‌های واقعی به‌صورت رویه‌ای (procedural) با بلوک‌های ایرانی، سایه‌بان مغازه، درخت و خودروهای پارک‌شده تکمیل شده‌اند.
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
