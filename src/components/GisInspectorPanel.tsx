import { useEffect, useState } from 'react';
import {
  DEFAULT_URMIA_ORIGIN,
  haversineDistanceMeters,
  localToUtm38N,
  localUtm38NToLatLon,
  UTM_ZONE_38N_EPSG,
} from '../world/geoProjection';
import { findNearestUrmiaRoad, getCachedUrmiaCityData } from '../world/realUrmiaData';
import {
  getUrmiaDemData,
  getUrmiaElevationASL,
  getUrmiaTerrainHeight,
  getUrmiaTerrainNormal,
} from '../world/urmiaTerrain';
import type { MinimapTelemetry } from './Minimap';

interface GisInspectorPanelProps {
  telemetryRef: React.MutableRefObject<MinimapTelemetry | null>;
  overlayEnabled: boolean;
  onToggleOverlay: () => void;
  onClose: () => void;
}

interface MeasurePoint {
  x: number;
  y: number;
  z: number;
  lat: number;
  lon: number;
  easting: number;
  northing: number;
  asl: number;
}

function capturePoint(x: number, z: number): MeasurePoint {
  const dem = getUrmiaDemData();
  const origin = dem
    ? {
        lat: dem.meta.originLat,
        lon: dem.meta.originLon,
        utmEasting: dem.meta.originUtmEasting ?? DEFAULT_URMIA_ORIGIN.utmEasting,
        utmNorthing: dem.meta.originUtmNorthing ?? DEFAULT_URMIA_ORIGIN.utmNorthing,
        epsg: dem.meta.crs ?? UTM_ZONE_38N_EPSG,
      }
    : DEFAULT_URMIA_ORIGIN;
  const ll = localUtm38NToLatLon(x, z, origin);
  const utm = localToUtm38N(x, z, origin);
  const y = getUrmiaTerrainHeight(x, z, dem);
  const asl = getUrmiaElevationASL(x, z, dem);
  return { x, y, z, lat: ll.lat, lon: ll.lon, easting: utm.easting, northing: utm.northing, asl };
}

export function GisInspectorPanel({
  telemetryRef,
  overlayEnabled,
  onToggleOverlay,
  onClose,
}: GisInspectorPanelProps) {
  const [ptA, setPtA] = useState<MeasurePoint | null>(null);
  const [ptB, setPtB] = useState<MeasurePoint | null>(null);
  const [snap, setSnap] = useState<{
    x: number;
    y: number;
    z: number;
    lat: number;
    lon: number;
    easting: number;
    northing: number;
    asl: number;
    slopePct: number;
    chunkKey: string;
    roadName: string;
    roadKind: string;
    roadWidth: number | null;
    roadWidthSource: string;
    roadFlags: string;
  } | null>(null);

  useEffect(() => {
    const update = () => {
      const t = telemetryRef.current;
      if (!t) return;
      const x = t.inCar ? t.carX : t.playerX;
      const z = t.inCar ? t.carZ : t.playerZ;
      const p = capturePoint(x, z);
      const n = getUrmiaTerrainNormal(x, z);
      const slopePct = (Math.hypot(n.nx, n.nz) / Math.max(0.01, n.ny)) * 100;
      const chunkKey = `${Math.floor(x / 320)},${Math.floor(z / 320)}`;
      const urmia = getCachedUrmiaCityData();
      const near = urmia ? findNearestUrmiaRoad(urmia, x, z, 60) : null;
      const r = near?.road;
      setSnap({
        x: p.x,
        y: p.y,
        z: p.z,
        lat: p.lat,
        lon: p.lon,
        easting: p.easting,
        northing: p.northing,
        asl: p.asl,
        slopePct,
        chunkKey,
        roadName: r?.name?.trim() || 'بدون نام',
        roadKind: r?.kind || '—',
        roadWidth: r?.width ?? null,
        roadWidthSource: r?.widthSource || 'class_estimate',
        roadFlags: r ? [r.oneway ? 'یک‌طرفه' : 'دوطرفه', r.bridge ? 'پل' : null, r.roundabout ? 'میدان' : null].filter(Boolean).join(' · ') : '—',
      });
    };
    update();
    const timer = window.setInterval(update, 180);
    return () => window.clearInterval(timer);
  }, [telemetryRef]);

  const setMeasure = (slot: 'A' | 'B') => {
    const t = telemetryRef.current;
    if (!t) return;
    const x = t.inCar ? t.carX : t.playerX;
    const z = t.inCar ? t.carZ : t.playerZ;
    const p = capturePoint(x, z);
    if (slot === 'A') setPtA(p);
    else setPtB(p);
  };

  let measureResult: {
    world2d: number;
    world3d: number;
    utmDist: number;
    haversine: number;
    deltaElev: number;
    scaleErrM: number;
  } | null = null;
  if (ptA && ptB) {
    const dx = ptB.x - ptA.x;
    const dz = ptB.z - ptA.z;
    const dy = ptB.asl - ptA.asl;
    const world2d = Math.hypot(dx, dz);
    const world3d = Math.hypot(dx, dy, dz);
    const utmDist = Math.hypot(ptB.easting - ptA.easting, ptB.northing - ptA.northing);
    const haversine = haversineDistanceMeters(ptA.lat, ptA.lon, ptB.lat, ptB.lon);
    measureResult = {
      world2d,
      world3d,
      utmDist,
      haversine,
      deltaElev: dy,
      scaleErrM: Math.abs(world2d - haversine),
    };
  }

  return (
    <div
      data-testid="gis-inspector-panel"
      className="fixed left-3 bottom-32 sm:bottom-auto sm:left-5 sm:top-[232px] z-30 w-[308px] max-w-[92vw] rounded-xl border border-cyan-400/35 bg-[#0d141d]/92 text-[#e2e8f0] p-3 text-[11px] shadow-2xl pointer-events-auto"
      dir="rtl"
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-1.5 mb-2">
        <span className="font-extrabold text-cyan-300">بازرس GIS · EPSG:32638 (UTM 38N)</span>
        <button
          type="button"
          data-testid="close-gis-inspector"
          onClick={onClose}
          className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold cursor-pointer"
        >
          بستن
        </button>
      </div>

      {snap ? (
        <div className="space-y-1 font-mono text-[10.5px]" dir="ltr">
          <div className="flex justify-between">
            <span className="text-slate-400">WGS84:</span>
            <span className="text-white">{snap.lat.toFixed(6)}, {snap.lon.toFixed(6)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">UTM38N:</span>
            <span className="text-cyan-200">{snap.easting.toFixed(1)}E, {snap.northing.toFixed(1)}N</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">World(m):</span>
            <span>x={snap.x.toFixed(1)} y={snap.y.toFixed(1)} z={snap.z.toFixed(1)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Elev / Slope:</span>
            <span className="text-emerald-300">{snap.asl.toFixed(1)}m ASL · {snap.slopePct.toFixed(1)}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Chunk 320m:</span>
            <span>[{snap.chunkKey}]</span>
          </div>
        </div>
      ) : (
        <div className="text-slate-400">در انتظار داده موقعیت...</div>
      )}

      {snap && (
        <div className="mt-2 pt-2 border-t border-white/10 space-y-0.5">
          <div className="text-[10.5px] font-bold text-white truncate">معبر: {snap.roadName}</div>
          <div className="text-[10px] text-slate-300">
            نوع: <span className="font-mono text-sky-300">{snap.roadKind}</span> · عرض:{' '}
            <span className="font-mono">{snap.roadWidth ? `${snap.roadWidth}m` : '—'}</span> ({snap.roadWidthSource})
          </div>
          <div className="text-[10px] text-slate-400">{snap.roadFlags}</div>
        </div>
      )}

      <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
        <button
          type="button"
          data-testid="gis-toggle-overlay"
          onClick={onToggleOverlay}
          className={`flex-1 px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
            overlayEnabled ? 'bg-cyan-400 text-[#04131c]' : 'bg-white/10 text-slate-200 hover:bg-white/20'
          }`}
        >
          {overlayEnabled ? 'لایه وکتور ۳D: روشن' : 'لایه وکتور ۳D: خاموش'}
        </button>
      </div>

      <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[9.5px] text-slate-300">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />ساختمان تأییدشده (OSM)</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />ارتفاع تخمینی</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-400 inline-block" />خط وسط معبر</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-cyan-400 inline-block" />مرز چانک</span>
      </div>

      <div className="mt-2 pt-2 border-t border-white/10">
        <div className="text-[10.5px] font-bold text-amber-200 mb-1">ابزار سنجش فاصله واقعی (۱:۱)</div>
        <div className="flex gap-1">
          <button
            type="button"
            data-testid="gis-set-a"
            onClick={() => setMeasure('A')}
            className="flex-1 py-1 rounded bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-200 text-[10px] font-bold cursor-pointer"
          >
            نقطه A
          </button>
          <button
            type="button"
            data-testid="gis-set-b"
            onClick={() => setMeasure('B')}
            className="flex-1 py-1 rounded bg-sky-600/30 hover:bg-sky-600/50 text-sky-200 text-[10px] font-bold cursor-pointer"
          >
            نقطه B
          </button>
          <button
            type="button"
            data-testid="gis-clear-measure"
            onClick={() => { setPtA(null); setPtB(null); }}
            className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-300 text-[10px] font-bold cursor-pointer"
          >
            پاک
          </button>
        </div>
        {(ptA || ptB) && (
          <div className="mt-1.5 font-mono text-[9.5px] space-y-0.5 text-slate-400" dir="ltr">
            {ptA && (
              <div className="flex justify-between">
                <span className="text-emerald-300 font-bold">A:</span>
                <span>({ptA.x.toFixed(1)}, {ptA.z.toFixed(1)}) · {ptA.asl.toFixed(1)}m</span>
              </div>
            )}
            {ptB && (
              <div className="flex justify-between">
                <span className="text-sky-300 font-bold">B:</span>
                <span>({ptB.x.toFixed(1)}, {ptB.z.toFixed(1)}) · {ptB.asl.toFixed(1)}m</span>
              </div>
            )}
          </div>
        )}
        {measureResult && (
          <div className="mt-1.5 pt-1 border-t border-white/10 font-mono text-[10px] space-y-0.5 text-slate-200" dir="ltr">
            <div className="flex justify-between"><span>World 2D:</span><span>{measureResult.world2d.toFixed(2)} m</span></div>
            <div className="flex justify-between"><span>UTM 38N:</span><span>{measureResult.utmDist.toFixed(2)} m</span></div>
            <div className="flex justify-between"><span>Haversine:</span><span className="text-emerald-300">{measureResult.haversine.toFixed(2)} m</span></div>
            <div className="flex justify-between"><span>Δ Elev / 3D:</span><span>{measureResult.deltaElev >= 0 ? '+' : ''}{measureResult.deltaElev.toFixed(1)}m / {measureResult.world3d.toFixed(1)}m</span></div>
            <div className="flex justify-between"><span>Scale Error:</span><span className="text-cyan-300">{measureResult.scaleErrM.toFixed(3)} m</span></div>
          </div>
        )}
      </div>
    </div>
  );
}
