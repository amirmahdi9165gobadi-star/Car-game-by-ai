import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CourtyardCanvas,
  type GamePhase,
  type HudSnapshot,
  type SceneController,
} from './components/CourtyardCanvas';
import { CarDrivingController } from './components/CarDrivingController';
import { GarageModal } from './components/GarageModal';
import { GisInspectorPanel } from './components/GisInspectorPanel';
import { Minimap, type MinimapTelemetry } from './components/Minimap';
import { MissionsModal } from './components/MissionsModal';
import { SettingsModal } from './components/SettingsModal';
import { VirtualJoystick } from './components/VirtualJoystick';
import { WorldMapModal } from './components/WorldMapModal';
import type { SatelliteImageryMode } from './world/urmiaTerrain';
import {
  getDefaultCustomization,
  getUpgradeCost,
  getVehicleConfig,
  loadSaveState,
  writeSaveState,
  type AchievementId,
  type SaveGameState,
} from './engine/saveSystem';
import {
  DEFAULT_UPGRADES,
  GRAPHICS_PRESET_CONFIGS,
  VEHICLE_ORDER,
  VEHICLE_SPECS,
  type CameraMode,
  type GarageCameraPreset,
  type GraphicsQuality,
  type GraphicsSettings,
  type MissionType,
  type RegionId,
  type TimeOfDayPreset,
  type TransmissionMode,
  type VehicleCustomization,
  type VehicleId,
  type VehicleUpgrades,
  type WeatherMode,
  type WorldMapMode,
} from './types/game';

const INITIAL_HUD: HudSnapshot = {
  mode: 'foot',
  selectedVehicle: 'ferrari_458',
  carCameraMode: 'chase',
  canEnter: false,
  nearEnterVehicleName: null,
  nearGate: false,
  gateOpen: false,
  doorOpen: false,
  headlightsOn: false,
  sirenOn: false,
  speedKmh: 0,
  rpmNorm: 0.14,
  gearLabel: 'N',
  fuel: 100,
  health: 100,
  surface: 'concrete',
  waterDepth: 0,
  regionId: 'old_residential',
  regionName: 'محله قدیمی و حیاط خانه',
  nearStation: null,
  transmission: 'auto',
  toast: null,
  missionType: 'free_roam',
  missionActive: false,
  missionWaypointIndex: 0,
  missionWaypointTotal: 0,
  missionWaypointLabel: '',
  missionElapsedSec: 0,
  missionBestRaceSec: null,
  gpsWaypoint: null,
  isFlipped: false,
  physicsDebug: false,
  telemetry: {
    wheelContacts: [true, true, true, true],
    wheelGroundY: [0, 0, 0, 0],
    tireGripLong: 1,
    tireGripLat: 1,
    slipAngleRad: 0,
    combinedSlipUtil: 0,
    surfaceGripVal: 1,
    lastCollisionEvent: null,
    absActive: false,
    tcActive: false,
  },
  perf: {
    fps: 0,
    frameTimeMs: 0,
    drawCalls: 0,
    triangles: 0,
    activeChunks: 0,
    totalChunks: 0,
    activeTraffic: 0,
    activePeds: 0,
    heapMb: null,
    geometries: 0,
    textures: 0,
    softwareGl: false,
  },
};

const SURFACE_LABELS: Record<string, string> = {
  asphalt: 'آسفالت',
  wet_asphalt: 'آسفالت خیس',
  concrete: 'بتن / سنگفرش',
  gravel: 'جاده خاکی',
  dirt: 'خاک کوهستان',
  sand: 'شن و ماسه',
  grass: 'چمن / دشت',
};

const CAMERA_SHORT_LABELS: Record<CameraMode, string> = {
  chase: 'تعقیب',
  close: 'نزدیک',
  hood: 'کاپوت',
  cockpit: 'کابین',
  cinematic: 'سینمایی',
  orbit: '۳۶۰°',
  free: 'آزاد',
};

const TIME_LABELS: Record<TimeOfDayPreset, string> = {
  sunrise: 'طلوع',
  day: 'روز',
  sunset: 'غروب',
  night: 'شب',
};

const WEATHER_LABELS: Record<WeatherMode, string> = {
  clear: 'صاف',
  cloudy: 'ابری',
  rain: 'بارانی',
  heavy_rain: 'طوفانی',
  fog: 'مه‌آلود',
};

function getInitialPhase(): GamePhase {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'playing';
    }
  }
  return 'title';
}

export default function App() {
  const [saveState, setSaveState] = useState<SaveGameState>(() => loadSaveState());
  const [phase, setPhase] = useState<GamePhase>(getInitialPhase);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const [loadProgress, setLoadProgress] = useState(0);
  const [loadLabel, setLoadLabel] = useState('در حال بارگذاری دنیای باز سه‌بعدی...');
  const [assetsReady, setAssetsReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const [garageOpen, setGarageOpen] = useState(false);
  const [garageCameraPreset, setGarageCameraPreset] = useState<GarageCameraPreset>('orbit');
  const [mapOpen, setMapOpen] = useState(false);
  const [missionsOpen, setMissionsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDayPreset>('sunset');
  const [weather, setWeather] = useState<WeatherMode>('clear');
  const [worldMapMode, setWorldMapMode] = useState<WorldMapMode>('urmia');
  const [satelliteMode, setSatelliteMode] = useState<SatelliteImageryMode>('off');
  const [gisInspectorOpen, setGisInspectorOpen] = useState(false);
  const [gisOverlayEnabled, setGisOverlayEnabled] = useState(false);

  const [hasTouch, setHasTouch] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(pointer: coarse)')?.matches ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0
    );
  });
  const [drivingControllerEnabled, setDrivingControllerEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('titan_driving_controller');
    return saved !== 'false';
  });

  const controllerRef = useRef<SceneController | null>(null);
  const minimapTelemetryRef = useRef<MinimapTelemetry | null>(null);
  const saveRef = useRef(saveState);
  saveRef.current = saveState;

  useEffect(() => {
    writeSaveState(saveState);
  }, [saveState]);

  useEffect(() => {
    const onTouch = () => setHasTouch(true);
    window.addEventListener('touchstart', onTouch, { once: true, passive: true });
    return () => window.removeEventListener('touchstart', onTouch);
  }, []);

  const selectedVehicle = saveState.selectedVehicle;
  const activeCfg = getVehicleConfig(saveState, selectedVehicle);

  const handleLoadingProgress = useCallback(
    (percent: number, label: string, ready: boolean, error: string | null) => {
      setLoadProgress(percent);
      setLoadLabel(label);
      setAssetsReady(ready);
      setLoadError(error);
    },
    []
  );

  const getVehicleConfigCb = useCallback(
    (id: VehicleId) => getVehicleConfig(saveRef.current, id),
    []
  );

  const handleSelectVehicle = useCallback((id: VehicleId) => {
    setSaveState((prev) => {
      const existing = prev.vehicleConfigs[id];
      return {
        ...prev,
        selectedVehicle: id,
        vehicleConfigs: existing
          ? prev.vehicleConfigs
          : {
              ...prev.vehicleConfigs,
              [id]: { customization: getDefaultCustomization(id), upgrades: { ...DEFAULT_UPGRADES } },
            },
      };
    });
  }, []);

  const handleBuyVehicle = useCallback((id: VehicleId) => {
    const spec = VEHICLE_SPECS[id];
    setSaveState((prev) => {
      if (prev.ownedVehicles.includes(id) || prev.credits < spec.price) return prev;
      const nextOwned = [...prev.ownedVehicles, id];
      const bonusAch: AchievementId[] =
        nextOwned.length >= 5 && !prev.achievements.includes('collector_5_cars')
          ? ['collector_5_cars']
          : [];
      return {
        ...prev,
        credits: prev.credits - spec.price + (bonusAch.length > 0 ? 1500 : 0),
        ownedVehicles: nextOwned,
        selectedVehicle: id,
        achievements: [...prev.achievements, ...bonusAch],
        vehicleConfigs: {
          ...prev.vehicleConfigs,
          [id]: prev.vehicleConfigs[id] ?? {
            customization: getDefaultCustomization(id),
            upgrades: { ...DEFAULT_UPGRADES },
          },
        },
      };
    });
  }, []);

  const handleChangeCustomization = useCallback((cust: VehicleCustomization) => {
    setSaveState((prev) => {
      const vid = prev.selectedVehicle;
      const cur = getVehicleConfig(prev, vid);
      return {
        ...prev,
        vehicleConfigs: {
          ...prev.vehicleConfigs,
          [vid]: { ...cur, customization: cust },
        },
      };
    });
  }, []);

  const handlePurchaseUpgrade = useCallback((part: keyof VehicleUpgrades) => {
    setSaveState((prev) => {
      const vid = prev.selectedVehicle;
      const cur = getVehicleConfig(prev, vid);
      const lvl = cur.upgrades[part] ?? 0;
      if (lvl >= 3) return prev;
      const cost = getUpgradeCost(lvl);
      if (prev.credits < cost) return prev;
      return {
        ...prev,
        credits: prev.credits - cost,
        vehicleConfigs: {
          ...prev.vehicleConfigs,
          [vid]: {
            ...cur,
            upgrades: { ...cur.upgrades, [part]: lvl + 1 },
          },
        },
      };
    });
  }, []);

  const handleRegionDiscovered = useCallback((regionId: RegionId) => {
    setSaveState((prev) => {
      if (prev.discoveredRegions.includes(regionId)) return prev;
      return {
        ...prev,
        credits: prev.credits + 250,
        discoveredRegions: [...prev.discoveredRegions, regionId],
      };
    });
  }, []);

  const handleMissionReward = useCallback((credits: number, missionType: MissionType, elapsedSec: number) => {
    setSaveState((prev) => {
      const completedMissions = prev.completedMissions + 1;
      const prevBest = prev.bestTimesSec[missionType];
      const nextBest = prevBest === undefined || elapsedSec < prevBest ? elapsedSec : prevBest;
      const bonusAch: AchievementId[] =
        completedMissions >= 3 && !prev.achievements.includes('mission_master')
          ? ['mission_master']
          : [];
      return {
        ...prev,
        credits: prev.credits + credits + (bonusAch.length > 0 ? 1200 : 0),
        completedMissions,
        achievements: [...prev.achievements, ...bonusAch],
        bestTimesSec: { ...prev.bestTimesSec, [missionType]: nextBest },
      };
    });
  }, []);

  const handleAchievementUnlocked = useCallback((id: AchievementId, reward: number) => {
    setSaveState((prev) => {
      if (prev.achievements.includes(id)) return prev;
      return {
        ...prev,
        credits: prev.credits + reward,
        achievements: [...prev.achievements, id],
      };
    });
  }, []);

  const handleDistanceTick = useCallback((deltaKm: number) => {
    setSaveState((prev) => ({
      ...prev,
      distanceDrivenKm: prev.distanceDrivenKm + deltaKm,
    }));
  }, []);

  const handleVehicleSwitched = useCallback((id: VehicleId) => {
    setSaveState((prev) => {
      const owned = prev.ownedVehicles.includes(id) ? prev.ownedVehicles : [...prev.ownedVehicles, id];
      return {
        ...prev,
        selectedVehicle: id,
        ownedVehicles: owned,
        vehicleConfigs: prev.vehicleConfigs[id]
          ? prev.vehicleConfigs
          : {
              ...prev.vehicleConfigs,
              [id]: { customization: getDefaultCustomization(id), upgrades: { ...DEFAULT_UPGRADES } },
            },
      };
    });
  }, []);

  const handleJoystickChange = useCallback((x: number, z: number) => {
    controllerRef.current?.setAnalogAxis(x, z);
  }, []);

  const handleControllerSteer = useCallback((x: number) => {
    controllerRef.current?.setAnalogSteer(x);
  }, []);

  const handleControllerThrottle = useCallback((z: number) => {
    controllerRef.current?.setAnalogThrottle(z);
  }, []);

  const handleControllerHandbrake = useCallback((active: boolean) => {
    controllerRef.current?.setVirtualKey('handbrake', active);
  }, []);

  const handleControllerHorn = useCallback((active: boolean) => {
    controllerRef.current?.setHorn(active);
  }, []);

  const handleControllerCamera = useCallback(() => {
    controllerRef.current?.cycleCameraMode();
  }, []);

  const handleControllerLights = useCallback(() => {
    controllerRef.current?.toggleHeadlights();
  }, []);

  const handleControllerSiren = useCallback(() => {
    controllerRef.current?.toggleSiren();
  }, []);

  const handleControllerExit = useCallback(() => {
    controllerRef.current?.toggleCarEntry();
  }, []);

  const handleControllerShift = useCallback((dir: 'up' | 'down') => {
    controllerRef.current?.shiftGear(dir);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('titan_driving_controller', String(drivingControllerEnabled));
    }
  }, [drivingControllerEnabled]);

  useEffect(() => {
    document.body.dataset.state = assetsReady ? phase : 'loading';
    document.body.dataset.mode = hud.mode;
    document.body.dataset.camera = hud.carCameraMode;
    document.body.dataset.vehicle = selectedVehicle;
    if (phase !== 'playing') {
      controllerRef.current?.setAnalogAxis(0, 0);
    }
  }, [phase, hud.mode, hud.carCameraMode, assetsReady, selectedVehicle]);

  const startGame = useCallback(() => {
    if (!assetsReady) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setPhase('playing');
  }, [assetsReady]);

  const resumeGame = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setPhase('playing');
  }, []);

  const handleRestart = useCallback(() => {
    controllerRef.current?.resetWorld();
    setGarageOpen(false);
    setMapOpen(false);
    setMissionsOpen(false);
    setSettingsOpen(false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setPhase('playing');
  }, []);

  const handleReturnTitle = useCallback(() => {
    controllerRef.current?.resetWorld();
    setGarageOpen(false);
    setMapOpen(false);
    setMissionsOpen(false);
    setSettingsOpen(false);
    setPhase('title');
  }, []);

  const handleToggleMap = useCallback(() => {
    setGarageOpen(false);
    setMissionsOpen(false);
    setSettingsOpen(false);
    setMapOpen((v) => !v);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase === 'title' && assetsReady) {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          startGame();
        }
      } else if (phase === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          resumeGame();
        } else if (e.code === 'KeyR') {
          e.preventDefault();
          handleRestart();
        }
      } else if (phase === 'playing' && e.code === 'F10') {
        e.preventDefault();
        setGisInspectorOpen((v) => !v);
      } else if (phase === 'playing' && mapOpen) {
        if (e.code === 'KeyM' || e.code === 'Escape') {
          e.preventDefault();
          setMapOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, assetsReady, mapOpen, startGame, resumeGame, handleRestart]);

  const cycleTimeOfDay = () => {
    const order: TimeOfDayPreset[] = ['sunrise', 'day', 'sunset', 'night'];
    setTimeOfDay((prev) => order[(order.indexOf(prev) + 1) % order.length]);
  };

  const cycleWeather = () => {
    const order: WeatherMode[] = ['clear', 'cloudy', 'rain', 'heavy_rain', 'fog'];
    setWeather((prev) => order[(order.indexOf(prev) + 1) % order.length]);
  };

  const startMission = (type: MissionType) => {
    controllerRef.current?.startMission(type);
    setMissionsOpen(false);
  };

  const activeVehicleName = VEHICLE_SPECS[selectedVehicle].name;
  const cameraLabel = CAMERA_SHORT_LABELS[hud.carCameraMode];

  const updateSettings = (patch: Partial<SaveGameState['settings']>) => {
    setSaveState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#14181e] text-[#f0f2f4]">
      <CourtyardCanvas
        phase={phase}
        muted={saveState.settings.muted}
        volume={saveState.settings.volume}
        selectedVehicle={selectedVehicle}
        customization={activeCfg.customization}
        garageOpen={garageOpen}
        garageCameraPreset={garageCameraPreset}
        mapOpen={mapOpen}
        timeOfDay={timeOfDay}
        weather={weather}
        quality={saveState.settings.quality}
        graphicsSettings={saveState.settings.graphicsSettings}
        transmission={saveState.settings.transmission}
        absEnabled={saveState.settings.absEnabled}
        tcEnabled={saveState.settings.tcEnabled}
        showFps={saveState.settings.showFps}
        discoveredRegions={saveState.discoveredRegions}
        unlockedAchievements={saveState.achievements}
        retryNonce={retryNonce}
        getVehicleConfig={getVehicleConfigCb}
        onLoadingProgress={handleLoadingProgress}
        onHudUpdate={setHud}
        onPhaseRequestPause={() => setPhase('paused')}
        onToggleMap={handleToggleMap}
        onVehicleSwitched={handleVehicleSwitched}
        onRegionDiscovered={handleRegionDiscovered}
        onMissionReward={handleMissionReward}
        onAchievementUnlocked={handleAchievementUnlocked}
        onDistanceTick={handleDistanceTick}
        controllerRef={controllerRef}
        minimapTelemetryRef={minimapTelemetryRef}
      />

      {/* ================================================================= */}
      {/* LOADING SCREEN OVERLAY                                            */}
      {/* ================================================================= */}
      {!assetsReady && (
        <div
          data-testid="loading-screen"
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ backgroundColor: '#12161c' }}
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 p-6 bg-[#1a2029] shadow-2xl text-center">
            <div className="text-xs font-bold uppercase tracking-widest text-[#1fb8c9] mb-2">
              PROJECT TITAN · OPEN WORLD
            </div>
            <h1 className="text-xl font-extrabold text-white mb-2">
              دنیای باز تایتان: شهر، کوهستان و بزرگراه سه‌بعدی
            </h1>
            <p className="text-xs text-[#9aa6b2] mb-5">{loadLabel}</p>

            {loadError ? (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/30 text-xs text-red-200">
                  {loadError}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLoadError(null);
                    setRetryNonce((n) => n + 1);
                  }}
                  className="w-full py-2.5 rounded-lg font-bold text-sm text-[#0d1418] bg-[#1fb8c9] hover:bg-[#35cde0] cursor-pointer"
                >
                  تلاش مجدد برای بارگذاری
                </button>
              </div>
            ) : (
              <div>
                <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden mb-2">
                  <div
                    className="h-full bg-[#1fb8c9] transition-all duration-200"
                    style={{ width: `${loadProgress}%` }}
                  />
                </div>
                <div className="text-xs font-bold text-[#cbd5e1] tabular-nums">{loadProgress}%</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TITLE SCREEN OVERLAY                                              */}
      {/* ================================================================= */}
      {assetsReady && phase === 'title' && (
        <div className="fixed inset-0 pointer-events-none flex flex-col justify-between p-5 sm:p-9">
          <div className="flex items-start justify-between">
            <div
              className="pointer-events-auto max-w-md rounded-2xl p-5 sm:p-6 border border-white/15"
              style={{
                backgroundColor: 'rgba(18, 22, 28, 0.88)',
                boxShadow: '0 22px 54px rgba(0,0,0,0.48)',
              }}
            >
              <div className="flex items-center gap-2.5 mb-2">
                <svg
                  viewBox="0 0 40 40"
                  aria-hidden="true"
                  className="w-9 h-9 shrink-0 text-[#1fb8c9]"
                  fill="none"
                >
                  <path
                    d="M20 3L35 10V22C35 30.2 28.4 35.8 20 38C11.6 35.8 5 30.2 5 22V10L20 3Z"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    fill="rgba(31, 184, 201, 0.14)"
                  />
                  <path
                    d="M12 22L17.5 14H22.5L28 22H12ZM15.5 22V27M24.5 22V27"
                    stroke="#f5c451"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <div>
                  <div className="text-[11px] font-bold tracking-wider uppercase text-[#1fb8c9]">
                    OPEN-WORLD DRIVING · 16 REGIONS · {VEHICLE_ORDER.length} VEHICLES
                  </div>
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                    تایتان: دنیای باز و شبیه‌ساز رانندگی
                  </h1>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-[#c2cbd4] leading-relaxed mb-4">
                بازسازی واقعی شهر ارومیه با داده‌های GIS (مختصات EPSG:32638 · بازه ۸.۴۹×۷.۴۳ کیلومتر، ۱۰٬۹۳۲ معبر و ۱٬۴۴۵ کیلومتر خط وسط واقعی، ۱٬۲۴۳ ساختمان OSM و ارتفاع زمین z14 تا رشته‌کوه زاگرس) همراه با امکان جابه‌جایی به نقشه تایتان ۱۴۰۰×۱۴۰۰ متری، {VEHICLE_ORDER.length} خودرو، فیزیک یکپارچه و ترافیک زنده
              </p>

              {/* Quick Showcase Selector from Owned Vehicles */}
              <div className="grid grid-cols-3 gap-1.5 mb-4">
                {saveState.ownedVehicles.slice(0, 3).map((vid) => {
                  const active = selectedVehicle === vid;
                  return (
                    <button
                      key={vid}
                      type="button"
                      onClick={() => handleSelectVehicle(vid)}
                      className={`py-2 px-1.5 rounded-lg text-[11px] font-bold border cursor-pointer truncate ${
                        active
                          ? 'border-[#1fb8c9] bg-[#1fb8c9]/20 text-white'
                          : 'border-white/10 bg-[#232a33] text-[#cbd5e1] hover:bg-[#2c343f]'
                      }`}
                    >
                      {VEHICLE_SPECS[vid].name.split(' ')[0]} {vid === 'peugeot_405' ? '۴۰۵' : ''}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-start="true"
                onClick={startGame}
                className="w-full py-3 px-6 rounded-xl font-bold text-base text-[#0e1418] bg-[#1fb8c9] hover:bg-[#34cde0] active:scale-[0.99] transition-transform cursor-pointer"
              >
                شروع گشت‌وگذار در دنیای باز
              </button>
            </div>
          </div>

          <div className="flex justify-center">
            <p
              className="text-xs sm:text-sm text-[#eef2f5] px-4 py-2 rounded-lg border border-white/10 text-center"
              style={{ backgroundColor: 'rgba(18, 22, 26, 0.82)' }}
            >
              WASD حرکت · F سوار/پیاده · Space پرش / ترمز دستی · C تغییر دوربین (۷ زاویه) · M نقشه کامل · G درب حیاط
            </p>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* PLAYING HUD (>= 85% UNOBSTRUCTED VIEWPORT)                        */}
      {/* ================================================================= */}
      {assetsReady && phase === 'playing' && (
        <div className="fixed inset-0 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
          {/* Top Bar */}
          <div className="flex items-start justify-between gap-2">
            {/* Right Side (RTL Start): Vehicle Telemetry + Region + Credits + Mission */}
            <div className="flex flex-col gap-1.5 sm:gap-2 pointer-events-auto max-w-[178px] sm:max-w-none">
              <div
                className="rounded-xl px-2.5 py-1.5 sm:px-4 sm:py-2.5 border border-white/15 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3"
                style={{ backgroundColor: 'rgba(18, 22, 28, 0.88)' }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <span className="text-[10px] font-bold text-[#1fb8c9] truncate max-w-[105px] sm:max-w-none">
                      {hud.mode === 'foot' ? 'حالت پیاده' : activeVehicleName}
                    </span>
                    <span className="text-[10px] font-bold text-[#f5c451] tabular-nums" data-testid="credits-readout">
                      {saveState.credits.toLocaleString()} Cr
                    </span>
                  </div>
                  <div className="text-[11px] sm:text-sm font-bold text-white truncate sm:whitespace-nowrap" data-testid="region-readout">
                    {hud.regionName}
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-[#94a3b8] truncate">
                    {hud.mode === 'foot'
                      ? 'Space پرش · Shift دویدن'
                      : `${hud.waterDepth > 0.06 ? 'آب / سیلاب' : (SURFACE_LABELS[hud.surface] ?? hud.surface)} · ${cameraLabel}`}
                  </div>
                </div>

                {hud.mode === 'car' && (
                  <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-2.5 border-t sm:border-t-0 sm:border-r border-white/15 pt-1 sm:pt-0 sm:pr-3">
                    <div>
                      <div className="flex items-baseline gap-1">
                        <span
                          data-testid="speed-readout"
                          className="text-lg sm:text-2xl font-extrabold text-white tabular-nums leading-none"
                        >
                          {hud.speedKmh}
                        </span>
                        <span className="text-[9px] sm:text-[10px] text-[#9aa5b0]">km/h</span>
                      </div>
                      <div className="w-14 sm:w-16 h-1.5 rounded-full bg-white/10 mt-1 overflow-hidden">
                        <div
                          className="h-full bg-[#1fb8c9]"
                          style={{ width: `${Math.round(hud.rpmNorm * 100)}%` }}
                        />
                      </div>
                      <div className="flex items-center gap-1 mt-0.5 text-[9px] text-[#94a3b8] tabular-nums">
                        <span>سوخت {hud.fuel}%</span>
                        <span>·</span>
                        <span>بدنه {hud.health}%</span>
                        {hud.telemetry.absActive && (
                          <span className="px-1 rounded bg-[#f5c451]/25 text-[#f5c451] font-bold">ABS</span>
                        )}
                        {hud.telemetry.tcActive && (
                          <span className="px-1 rounded bg-[#1fb8c9]/25 text-[#5ce1f0] font-bold">TC</span>
                        )}
                      </div>
                    </div>
                    <div className="px-1.5 py-0.5 sm:px-2 sm:py-1 rounded bg-[#272e37] text-[11px] sm:text-xs font-extrabold text-[#f5c451] tabular-nums">
                      {hud.gearLabel}
                    </div>
                  </div>
                )}
              </div>

              {hud.missionActive && (
                <div
                  data-testid="mission-hud"
                  className="rounded-xl px-3 py-2 border border-[#1fb8c9]/45 text-xs flex items-center justify-between gap-3"
                  style={{ backgroundColor: 'rgba(16, 22, 28, 0.90)' }}
                >
                  <div>
                    <div className="font-bold text-[#38bdf8]">
                      ایستگاه {hud.missionWaypointIndex + 1} از {hud.missionWaypointTotal}
                    </div>
                    <div className="text-[11px] text-[#cbd5e1]">{hud.missionWaypointLabel}</div>
                  </div>
                  <div className="text-sm font-extrabold text-white tabular-nums">
                    {hud.missionElapsedSec.toFixed(1)}s
                  </div>
                </div>
              )}
            </div>

            {/* Left Side (RTL End): Toolbar + Minimap */}
            <div className="pointer-events-auto flex flex-col items-end gap-1.5 sm:gap-2 max-w-[196px] sm:max-w-none">
              <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-end">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="open-map-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleToggleMap();
                  }}
                  className={`px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold border cursor-pointer ${
                    mapOpen
                      ? 'border-[#1fb8c9] bg-[#1fb8c9] text-[#0e1418]'
                      : 'border-white/15 bg-[#161b22]/90 text-white hover:bg-[#262e39]'
                  }`}
                >
                  نقشه [M]
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="open-garage-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setMissionsOpen(false);
                    setSettingsOpen(false);
                    setMapOpen(false);
                    setGarageCameraPreset('orbit');
                    setGarageOpen((v) => !v);
                  }}
                  className={`px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold border cursor-pointer ${
                    garageOpen
                      ? 'border-[#1fb8c9] bg-[#1fb8c9] text-[#0e1418]'
                      : 'border-white/15 bg-[#161b22]/90 text-white hover:bg-[#262e39]'
                  }`}
                >
                  گاراژ
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="open-missions-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setGarageOpen(false);
                    setSettingsOpen(false);
                    setMapOpen(false);
                    setMissionsOpen((v) => !v);
                  }}
                  className={`px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold border cursor-pointer ${
                    missionsOpen || hud.missionActive
                      ? 'border-[#f5c451] bg-[#1e242c] text-[#f5c451]'
                      : 'border-white/15 bg-[#161b22]/90 text-white hover:bg-[#262e39]'
                  }`}
                >
                  مأموریت
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="cycle-time-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    cycleTimeOfDay();
                  }}
                  className="px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold border border-white/15 bg-[#161b22]/90 text-white hover:bg-[#262e39] cursor-pointer"
                >
                  {TIME_LABELS[timeOfDay]}
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="cycle-weather-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    cycleWeather();
                  }}
                  className={`px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold border cursor-pointer ${
                    weather === 'rain' || weather === 'heavy_rain'
                      ? 'border-[#38bdf8] bg-[#162230] text-[#38bdf8]'
                      : 'border-white/15 bg-[#161b22]/90 text-white hover:bg-[#262e39]'
                  }`}
                >
                  {WEATHER_LABELS[weather]}
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="open-settings-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setGarageOpen(false);
                    setMissionsOpen(false);
                    setMapOpen(false);
                    setSettingsOpen((v) => !v);
                  }}
                  className="px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold border border-white/15 bg-[#161b22]/90 text-white hover:bg-[#262e39] cursor-pointer"
                >
                  تنظیمات
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="توقف"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setPhase('paused');
                  }}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg border border-white/15 bg-[#161b22]/90 flex items-center justify-center text-white hover:bg-[#262e39] cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="currentColor">
                    <rect x="6" y="5" width="4" height="14" rx="1" />
                    <rect x="14" y="5" width="4" height="14" rx="1" />
                  </svg>
                </button>
              </div>

              <Minimap telemetryRef={minimapTelemetryRef} onOpenFullMap={handleToggleMap} />
            </div>
          </div>

          {/* Contextual Toast */}
          {hud.toast && (
            <div className="fixed top-[232px] sm:top-20 left-1/2 -translate-x-1/2 z-20 pointer-events-none max-w-[92vw]">
              <div
                className="px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-white border border-[#1fb8c9]/40 text-center"
                style={{ backgroundColor: 'rgba(18, 24, 28, 0.92)' }}
              >
                {hud.toast}
              </div>
            </div>
          )}

          {/* Modals */}
          {garageOpen && (
            <GarageModal
              credits={saveState.credits}
              ownedVehicles={saveState.ownedVehicles}
              selectedVehicle={selectedVehicle}
              customization={activeCfg.customization}
              upgrades={activeCfg.upgrades}
              cameraPreset={garageCameraPreset}
              vehicleHealth={hud.health}
              onChangeCameraPreset={setGarageCameraPreset}
              onSelectVehicle={handleSelectVehicle}
              onBuyVehicle={handleBuyVehicle}
              onChangeCustomization={handleChangeCustomization}
              onPurchaseUpgrade={handlePurchaseUpgrade}
              onRepairVehicle={() => controllerRef.current?.repairActiveVehicle()}
              onClose={() => setGarageOpen(false)}
            />
          )}

          {mapOpen && (
            <WorldMapModal
              telemetryRef={minimapTelemetryRef}
              discoveredRegions={saveState.discoveredRegions}
              gpsWaypoint={hud.gpsWaypoint}
              worldMapMode={worldMapMode}
              satelliteMode={satelliteMode}
              onSetWorldMapMode={(mode) => {
                setWorldMapMode(mode);
                controllerRef.current?.setWorldMapMode(mode);
              }}
              onSetSatelliteMode={(mode) => {
                setSatelliteMode(mode);
                controllerRef.current?.setUrmiaSatelliteImagery(mode);
              }}
              onSetGpsWaypoint={(pos) => controllerRef.current?.setGpsWaypoint(pos)}
              onTeleportTo={(x, z, yaw) => controllerRef.current?.teleportTo(x, z, yaw)}
              onOpenGisInspector={() => setGisInspectorOpen(true)}
              onClose={() => setMapOpen(false)}
            />
          )}

          {missionsOpen && (
            <MissionsModal
              missionActive={hud.missionActive}
              bestTimesSec={saveState.bestTimesSec}
              onStartMission={startMission}
              onClose={() => setMissionsOpen(false)}
            />
          )}

          {settingsOpen && (
            <SettingsModal
              quality={saveState.settings.quality}
              graphicsSettings={saveState.settings.graphicsSettings}
              transmission={saveState.settings.transmission}
              muted={saveState.settings.muted}
              volume={saveState.settings.volume}
              absEnabled={saveState.settings.absEnabled}
              tcEnabled={saveState.settings.tcEnabled}
              showFps={saveState.settings.showFps}
              cameraMode={hud.carCameraMode}
              physicsDebug={hud.physicsDebug}
              unlockedAchievements={saveState.achievements}
              distanceKm={saveState.distanceDrivenKm}
              onChangeQuality={(q: GraphicsQuality) =>
                updateSettings({
                  quality: q,
                  graphicsSettings:
                    q === 'custom'
                      ? { ...saveState.settings.graphicsSettings, preset: 'custom' }
                      : { ...GRAPHICS_PRESET_CONFIGS[q], preset: q },
                })
              }
              onChangeGraphicsSettings={(patch: Partial<GraphicsSettings>) =>
                updateSettings({
                  quality: patch.preset ?? 'custom',
                  graphicsSettings: {
                    ...saveState.settings.graphicsSettings,
                    ...patch,
                    preset: patch.preset ?? 'custom',
                  },
                })
              }
              onChangeTransmission={(t: TransmissionMode) => updateSettings({ transmission: t })}
              onToggleMute={() => updateSettings({ muted: !saveState.settings.muted })}
              onChangeVolume={(v: number) => updateSettings({ volume: v })}
              onToggleAbs={() => updateSettings({ absEnabled: !saveState.settings.absEnabled })}
              onToggleTc={() => updateSettings({ tcEnabled: !saveState.settings.tcEnabled })}
              onToggleShowFps={() => updateSettings({ showFps: !saveState.settings.showFps })}
              onSelectCamera={(m: CameraMode) => controllerRef.current?.setCameraMode(m)}
              onTogglePhysicsDebug={() => controllerRef.current?.togglePhysicsDebug()}
              onResetWorld={() => {
                controllerRef.current?.resetWorld();
                setSettingsOpen(false);
              }}
              onClose={() => setSettingsOpen(false)}
            />
          )}

          {/* Optional FPS & Performance Telemetry Counter (Strictly OFF by default) */}
          {saveState.settings.showFps && (
            <div
              data-testid="fps-hud"
              dir="ltr"
              className="fixed top-[72px] sm:top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none rounded-lg border border-[#10b981]/45 px-2.5 py-1 text-[10px] font-mono text-[#d1fae5] shadow-lg whitespace-nowrap"
              style={{ backgroundColor: 'rgba(11, 18, 16, 0.90)' }}
            >
              <div className="flex items-center justify-center gap-2 font-bold">
                <span className="text-[#34d399]">{hud.perf.fps} FPS</span>
                <span className="text-[#94a3b8]">{hud.perf.frameTimeMs.toFixed(1)} ms</span>
                <span className="text-[#a7f3d0]/90 font-normal hidden sm:inline">
                  DC:{hud.perf.drawCalls} · CHK:{hud.perf.activeChunks}/{hud.perf.totalChunks} · AI:{hud.perf.activeTraffic}+{hud.perf.activePeds}
                  {hud.perf.heapMb !== null ? ` · ${hud.perf.heapMb}MB` : ''}
                </span>
              </div>
              <div className="text-[9px] text-[#a7f3d0]/90 text-center sm:hidden">
                DC:{hud.perf.drawCalls} · CHK:{hud.perf.activeChunks}/{hud.perf.totalChunks} · AI:{hud.perf.activeTraffic}+{hud.perf.activePeds}
              </div>
            </div>
          )}

          {/* Physics Debug Overlay (Strictly OFF by default; toggled via F9 / Settings) */}
          {hud.physicsDebug && (
            <div
              data-testid="physics-debug-hud"
              dir="ltr"
              className="fixed left-3 top-[198px] sm:left-5 sm:top-[206px] z-20 pointer-events-none rounded-xl border border-[#22d3ee]/45 px-3 py-2 text-[10px] font-mono text-[#e2e8f0] space-y-1 shadow-xl"
              style={{ backgroundColor: 'rgba(11, 16, 22, 0.90)' }}
            >
              <div className="font-bold text-[#22d3ee]">PHYSICS DEBUG [F9]</div>
              <div>
                WHEELS: {hud.telemetry.wheelContacts.map((c, idx) => `${['FL', 'FR', 'RL', 'RR'][idx]}:${c ? 'OK' : 'AIR'}`).join(' · ')}
              </div>
              <div>
                PACEJKA SLIP: {Math.round(hud.telemetry.combinedSlipUtil * 100)}% · μ={hud.telemetry.surfaceGripVal.toFixed(2)} · ALPHA={(hud.telemetry.slipAngleRad * 57.3).toFixed(1)}°
              </div>
              <div>
                GRIP L/T: {hud.telemetry.tireGripLong.toFixed(2)} / {hud.telemetry.tireGripLat.toFixed(2)}
                {hud.telemetry.lastCollisionEvent ? ` · HIT: ${hud.telemetry.lastCollisionEvent}` : ''}
              </div>
            </div>
          )}

          {/* GIS Inspector & Measurement Tool (Strictly OFF by default; toggled via F10 / World Map) */}
          {gisInspectorOpen && (
            <GisInspectorPanel
              telemetryRef={minimapTelemetryRef}
              overlayEnabled={gisOverlayEnabled}
              onToggleOverlay={() => {
                const next = !gisOverlayEnabled;
                setGisOverlayEnabled(next);
                controllerRef.current?.setGisOverlayEnabled(next);
              }}
              onClose={() => setGisInspectorOpen(false)}
            />
          )}

          {/* Virtual Analog Joystick (Foot Mode on Touch / Mobile) */}
          {!garageOpen && !mapOpen && hud.mode === 'foot' && (
            <div
              className={`fixed left-3.5 bottom-24 sm:bottom-24 pointer-events-auto z-20 ${
                hasTouch ? 'block' : 'md:hidden'
              }`}
            >
              <VirtualJoystick onChange={handleJoystickChange} label="حرکت" />
            </div>
          )}

          {/* Dedicated Multi-Touch Car Driving Controller (Android & All Devices) */}
          {!garageOpen && !mapOpen && !settingsOpen && !missionsOpen && hud.mode === 'car' && drivingControllerEnabled && (
            <CarDrivingController
              cameraMode={hud.carCameraMode}
              headlightsOn={hud.headlightsOn}
              sirenOn={hud.sirenOn}
              gateOpen={hud.gateOpen}
              hideGateButton={worldMapMode === 'urmia'}
              doorOpen={hud.doorOpen}
              selectedVehicle={selectedVehicle}
              transmission={hud.transmission}
              gearLabel={hud.gearLabel}
              onSteerChange={handleControllerSteer}
              onThrottleChange={handleControllerThrottle}
              onHandbrakeChange={handleControllerHandbrake}
              onCycleCamera={handleControllerCamera}
              onToggleHeadlights={handleControllerLights}
              onToggleSiren={handleControllerSiren}
              onToggleGate={() => controllerRef.current?.toggleGate()}
              onToggleDoor={() => controllerRef.current?.toggleDoor()}
              onHideController={() => setDrivingControllerEnabled(false)}
              onHornChange={handleControllerHorn}
              onToggleCarEntry={handleControllerExit}
              onShiftGear={handleControllerShift}
            />
          )}

          {/* Bottom Prompts + Dock (hidden behind open modals) */}
          {!garageOpen && !mapOpen && !settingsOpen && !missionsOpen && (
          <div className="flex flex-col items-center gap-2">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hud.canEnter && hud.nearEnterVehicleName && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    controllerRef.current?.toggleCarEntry();
                  }}
                  className="pointer-events-auto px-4 py-2 rounded-lg font-bold text-sm text-[#0e1418] bg-[#1fb8c9] hover:bg-[#34cde0] shadow-lg cursor-pointer"
                >
                  سوار شدن به {hud.nearEnterVehicleName} [F]
                </button>
              )}

              {hud.nearGate && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    controllerRef.current?.toggleGate();
                  }}
                  className="pointer-events-auto px-3.5 py-2 rounded-lg font-semibold text-xs sm:text-sm text-white border border-white/20 hover:bg-[#2b323b] cursor-pointer"
                  style={{ backgroundColor: 'rgba(20, 24, 28, 0.88)' }}
                >
                  {hud.gateOpen ? 'بستن درب حیاط [G]' : 'باز کردن درب حیاط [G]'}
                </button>
              )}

              {hud.mode === 'car' && hud.isFlipped && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="recover-flip-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    controllerRef.current?.recoverFlip();
                  }}
                  className="pointer-events-auto px-4 py-2 rounded-lg font-extrabold text-xs sm:text-sm text-[#14181e] bg-[#f5c451] hover:bg-[#fbd16b] shadow-lg cursor-pointer"
                >
                  خودرو واژگون شد — برگرداندن خودرو [X]
                </button>
              )}

              {hud.mode === 'car' &&
                hud.nearStation &&
                ((hud.nearStation.kind === 'gas' && hud.fuel < 98) ||
                  (hud.nearStation.kind === 'garage' && hud.health < 99)) && (
                  <div
                    className="pointer-events-auto flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold text-[#34d399] border border-[#10b981]/40"
                    style={{ backgroundColor: 'rgba(16, 24, 24, 0.90)' }}
                  >
                    <span>
                      {hud.nearStation.name} — توقف کنید تا {hud.nearStation.kind === 'gas' ? 'سوخت‌گیری' : 'تعمیر'} انجام شود
                    </span>
                    {hud.nearStation.kind === 'garage' && (
                      <button
                        type="button"
                        tabIndex={-1}
                        data-testid="repair-station-btn"
                        onClick={() => controllerRef.current?.repairActiveVehicle()}
                        className="px-2 py-0.5 rounded bg-[#10b981] text-[#052e16] hover:bg-[#34d399] cursor-pointer"
                      >
                        تعمیر فوری
                      </button>
                    )}
                  </div>
                )}
            </div>

            {!(hud.mode === 'car' && drivingControllerEnabled) && (
            <div className="pointer-events-auto flex flex-col items-center">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setDockCollapsed((prev) => !prev);
                }}
                className="px-3 py-1 rounded-t-lg text-[11px] font-semibold text-[#c5cfd8] border border-b-0 border-white/15 hover:text-white cursor-pointer"
                style={{ backgroundColor: 'rgba(20, 24, 28, 0.88)' }}
              >
                {dockCollapsed ? '▴ نمایش کنترل‌ها' : '▾ مخفی کردن کنترل‌ها'}
              </button>

              {!dockCollapsed && (
                <div
                  className="rounded-xl border border-white/15 px-2.5 py-2 sm:px-3 sm:py-2 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 max-w-[96vw]"
                  style={{ backgroundColor: 'rgba(18, 22, 28, 0.92)' }}
                >
                  {!(hud.mode === 'car' && drivingControllerEnabled) && (
                    <button
                      type="button"
                      tabIndex={-1}
                      data-testid="toggle-car-btn"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        controllerRef.current?.toggleCarEntry();
                      }}
                      className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-bold cursor-pointer transition-colors ${
                        hud.mode === 'car'
                          ? 'bg-[#e56b4e] text-white hover:bg-[#f07d61]'
                          : hud.canEnter
                            ? 'bg-[#1fb8c9] text-[#0d1418] hover:bg-[#35cde0]'
                            : 'bg-[#2a3038] text-[#cdd5de] hover:bg-[#363e48]'
                      }`}
                    >
                      {hud.mode === 'car' ? 'پیاده شدن [F]' : 'سوار شدن [F]'}
                    </button>
                  )}

                  {hud.mode === 'foot' && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        controllerRef.current?.triggerJump();
                      }}
                      className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold bg-[#2a3038] text-white hover:bg-[#363e48] cursor-pointer"
                    >
                      پرش [Space]
                    </button>
                  )}

                  {hud.mode === 'car' && !drivingControllerEnabled && (
                    <button
                      type="button"
                      tabIndex={-1}
                      data-testid="cycle-camera-btn"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        controllerRef.current?.cycleCameraMode();
                      }}
                      className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold bg-[#2a3038] text-white hover:bg-[#363e48] cursor-pointer"
                    >
                      دوربین: {cameraLabel} [C]
                    </button>
                  )}

                  {hud.mode === 'car' && !drivingControllerEnabled && hud.transmission === 'manual' && (
                    <div className="flex items-center gap-1" dir="ltr">
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => controllerRef.current?.shiftGear('down')}
                        className="px-2 py-1 rounded bg-[#2a3038] text-[11px] font-bold text-[#f5c451] hover:bg-[#363e48] cursor-pointer"
                      >
                        Q -
                      </button>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => controllerRef.current?.shiftGear('up')}
                        className="px-2 py-1 rounded bg-[#2a3038] text-[11px] font-bold text-[#f5c451] hover:bg-[#363e48] cursor-pointer"
                      >
                        E +
                      </button>
                    </div>
                  )}

                  {selectedVehicle === 'peugeot_405' && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        controllerRef.current?.toggleDoor();
                      }}
                      className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold cursor-pointer ${
                        hud.doorOpen
                          ? 'bg-[#1fb8c9]/20 text-[#5ce1f0] border border-[#1fb8c9]/50'
                          : 'bg-[#2a3038] text-[#e1e6eb] hover:bg-[#363e48]'
                      }`}
                    >
                      {hud.doorOpen ? 'بستن در [E]' : 'باز کردن در [E]'}
                    </button>
                  )}

                  {(selectedVehicle === 'police_interceptor' ||
                    selectedVehicle === 'patrol_cruiser' ||
                    selectedVehicle === 'ambulance_rescue' ||
                    selectedVehicle === 'kenney_firetruck') &&
                    !drivingControllerEnabled && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        controllerRef.current?.toggleSiren();
                      }}
                      className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold cursor-pointer ${
                        hud.sirenOn
                          ? 'bg-red-500/30 text-red-200 border border-red-400'
                          : 'bg-[#2a3038] text-[#e1e6eb] hover:bg-[#363e48]'
                      }`}
                    >
                      آژیر اضطراری [T]
                    </button>
                  )}

                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="toggle-gate-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      controllerRef.current?.toggleGate();
                    }}
                    className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold cursor-pointer ${
                      hud.gateOpen
                        ? 'bg-[#1fb8c9]/20 text-[#5ce1f0] border border-[#1fb8c9]/50'
                        : 'bg-[#2a3038] text-[#e1e6eb] hover:bg-[#363e48]'
                    }`}
                  >
                    {hud.gateOpen ? 'بستن درب حیاط [G]' : 'باز کردن درب حیاط [G]'}
                  </button>

                  {!(hud.mode === 'car' && drivingControllerEnabled) && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        controllerRef.current?.toggleHeadlights();
                      }}
                      className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold cursor-pointer ${
                        hud.headlightsOn
                          ? 'bg-[#f5c451] text-[#181c20]'
                          : 'bg-[#2a3038] text-[#e1e6eb] hover:bg-[#363e48]'
                      }`}
                    >
                      چراغ [L]
                    </button>
                  )}

                  {hud.mode === 'car' && (
                    <button
                      type="button"
                      tabIndex={-1}
                      data-testid="toggle-driving-controller-btn"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setDrivingControllerEnabled((v) => !v);
                      }}
                      className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold cursor-pointer ${
                        drivingControllerEnabled
                          ? 'bg-[#1fb8c9]/20 text-[#5ce1f0] border border-[#1fb8c9]/50'
                          : 'bg-[#2a3038] text-[#e1e6eb] hover:bg-[#363e48]'
                      }`}
                    >
                      کنترلر لمسی
                    </button>
                  )}

                  {!(hud.mode === 'car' && drivingControllerEnabled) && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onContextMenu={(e) => e.preventDefault()}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {
                          // Ignore
                        }
                        controllerRef.current?.setHorn(true);
                      }}
                      onPointerUp={(e) => {
                        try {
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                        } catch {
                          // Ignore
                        }
                        controllerRef.current?.setHorn(false);
                      }}
                      onPointerCancel={() => controllerRef.current?.setHorn(false)}
                      onLostPointerCapture={() => controllerRef.current?.setHorn(false)}
                      className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold bg-[#2a3038] text-[#e1e6eb] hover:bg-[#363e48] active:bg-[#1fb8c9] active:text-[#111] cursor-pointer touch-none select-none"
                    >
                      بوق [H]
                    </button>
                  )}

                  {!(hud.mode === 'car' && drivingControllerEnabled) && (
                    <div className="hidden md:flex items-center gap-1 border-r border-white/15 pr-2 mr-1 touch-none select-none" dir="ltr">
                      {(
                        [
                          { key: 'left', text: 'A', aria: 'چپ' },
                          { key: 'forward', text: 'W', aria: 'جلو' },
                          { key: 'backward', text: 'S', aria: 'عقب / ترمز' },
                          { key: 'right', text: 'D', aria: 'راست' },
                        ] as const
                      ).map((btn) => (
                        <button
                          key={btn.key}
                          type="button"
                          tabIndex={-1}
                          aria-label={btn.aria}
                          onContextMenu={(e) => e.preventDefault()}
                          onPointerDown={(e) => {
                            e.preventDefault();
                            try {
                              e.currentTarget.setPointerCapture(e.pointerId);
                            } catch {
                              // Ignore
                            }
                            controllerRef.current?.setVirtualKey(btn.key, true);
                          }}
                          onPointerUp={(e) => {
                            try {
                              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                e.currentTarget.releasePointerCapture(e.pointerId);
                              }
                            } catch {
                              // Ignore
                            }
                            controllerRef.current?.setVirtualKey(btn.key, false);
                          }}
                          onPointerCancel={() => controllerRef.current?.setVirtualKey(btn.key, false)}
                          onLostPointerCapture={() => controllerRef.current?.setVirtualKey(btn.key, false)}
                          className="w-8 h-8 rounded bg-[#2a3038] hover:bg-[#363e48] active:bg-[#1fb8c9] active:text-[#111] text-xs font-bold cursor-pointer touch-none select-none"
                        >
                          {btn.text}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            )}
          </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* PAUSE MODAL                                                       */}
      {/* ================================================================= */}
      {assetsReady && phase === 'paused' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(12, 15, 18, 0.75)' }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/15 p-6 text-center"
            style={{ backgroundColor: '#1b2025' }}
          >
            <h2 className="text-xl font-extrabold text-white mb-1">توقف موقت</h2>
            <p className="text-xs text-[#9aa5b0] mb-5">
              WASD حرکت · درگ موس نگاه · F سوار/پیاده · C دوربین · M نقشه · G درب حیاط · L چراغ · H بوق
            </p>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={resumeGame}
                className="w-full py-2.5 rounded-lg font-bold text-sm text-[#0e1418] bg-[#1fb8c9] hover:bg-[#34cde0] cursor-pointer"
              >
                ادامه [Esc]
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="w-full py-2.5 rounded-lg font-semibold text-sm text-white bg-[#2b323a] hover:bg-[#363f49] cursor-pointer"
              >
                بازگشت به حیاط [R]
              </button>
              <button
                type="button"
                onClick={handleReturnTitle}
                className="w-full py-2.5 rounded-lg font-semibold text-sm text-[#c5cfd8] bg-transparent border border-white/15 hover:bg-white/5 cursor-pointer"
              >
                صفحه اصلی
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
