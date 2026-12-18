import { useEffect, useRef } from 'react';
import {
  GameEngine,
  type GamePhase,
  type HudSnapshot,
  type SceneController,
} from '../engine/GameEngine';
import type { AchievementId } from '../engine/saveSystem';
import type {
  GarageCameraPreset,
  GraphicsQuality,
  GraphicsSettings,
  MissionType,
  RegionId,
  TimeOfDayPreset,
  TransmissionMode,
  VehicleCustomization,
  VehicleId,
  VehicleUpgrades,
  WeatherMode,
} from '../types/game';
import type { MinimapTelemetry } from './Minimap';

export type { GamePhase, HudSnapshot, SceneController };

interface CourtyardCanvasProps {
  phase: GamePhase;
  muted: boolean;
  volume: number;
  selectedVehicle: VehicleId;
  customization: VehicleCustomization;
  garageOpen: boolean;
  garageCameraPreset: GarageCameraPreset;
  mapOpen: boolean;
  timeOfDay: TimeOfDayPreset;
  weather: WeatherMode;
  quality: GraphicsQuality;
  graphicsSettings: GraphicsSettings;
  transmission: TransmissionMode;
  absEnabled: boolean;
  tcEnabled: boolean;
  showFps: boolean;
  discoveredRegions: RegionId[];
  unlockedAchievements: AchievementId[];
  retryNonce: number;
  getVehicleConfig: (id: VehicleId) => { customization: VehicleCustomization; upgrades: VehicleUpgrades };
  onLoadingProgress: (percent: number, label: string, ready: boolean, error: string | null) => void;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPhaseRequestPause: () => void;
  onToggleMap: () => void;
  onVehicleSwitched: (id: VehicleId) => void;
  onRegionDiscovered: (regionId: RegionId) => void;
  onMissionReward: (credits: number, missionType: MissionType, elapsedSec: number) => void;
  onAchievementUnlocked: (id: AchievementId, reward: number) => void;
  onDistanceTick: (deltaKm: number) => void;
  controllerRef: React.MutableRefObject<SceneController | null>;
  minimapTelemetryRef: React.MutableRefObject<MinimapTelemetry | null>;
}

export function CourtyardCanvas({
  phase,
  muted,
  volume,
  selectedVehicle,
  customization,
  garageOpen,
  garageCameraPreset,
  mapOpen,
  timeOfDay,
  weather,
  quality,
  graphicsSettings,
  transmission,
  absEnabled,
  tcEnabled,
  showFps,
  discoveredRegions,
  unlockedAchievements,
  retryNonce,
  getVehicleConfig,
  onLoadingProgress,
  onHudUpdate,
  onPhaseRequestPause,
  onToggleMap,
  onVehicleSwitched,
  onRegionDiscovered,
  onMissionReward,
  onAchievementUnlocked,
  onDistanceTick,
  controllerRef,
  minimapTelemetryRef,
}: CourtyardCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const cbRef = useRef({
    getVehicleConfig,
    onLoadingProgress,
    onHudUpdate,
    onPhaseRequestPause,
    onToggleMap,
    onVehicleSwitched,
    onRegionDiscovered,
    onMissionReward,
    onAchievementUnlocked,
    onDistanceTick,
    discoveredRegions,
    unlockedAchievements,
  });
  cbRef.current = {
    getVehicleConfig,
    onLoadingProgress,
    onHudUpdate,
    onPhaseRequestPause,
    onToggleMap,
    onVehicleSwitched,
    onRegionDiscovered,
    onMissionReward,
    onAchievementUnlocked,
    onDistanceTick,
    discoveredRegions,
    unlockedAchievements,
  };

  const initialVehicleRef = useRef(selectedVehicle);
  initialVehicleRef.current = selectedVehicle;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(
      container,
      initialVehicleRef.current,
      cbRef.current.discoveredRegions,
      {
        onLoadingProgress: (...a) => cbRef.current.onLoadingProgress(...a),
        onHudUpdate: (s) => cbRef.current.onHudUpdate(s),
        onPhaseRequestPause: () => cbRef.current.onPhaseRequestPause(),
        onToggleMap: () => cbRef.current.onToggleMap(),
        onVehicleSwitched: (id) => cbRef.current.onVehicleSwitched(id),
        onRegionDiscovered: (r) => cbRef.current.onRegionDiscovered(r),
        onMissionReward: (c, m, s) => cbRef.current.onMissionReward(c, m, s),
        onAchievementUnlocked: (id, r) => cbRef.current.onAchievementUnlocked(id, r),
        onDistanceTick: (d) => cbRef.current.onDistanceTick(d),
        getVehicleConfig: (id) => cbRef.current.getVehicleConfig(id),
        getUnlockedAchievements: () => cbRef.current.unlockedAchievements,
      },
      minimapTelemetryRef
    );

    engineRef.current = engine;
    controllerRef.current = engine.getController();

    return () => {
      controllerRef.current = null;
      engineRef.current = null;
      engine.dispose();
    };
  }, [controllerRef, minimapTelemetryRef, retryNonce]);

  useEffect(() => {
    if (!engineRef.current) return;
    engineRef.current.phase = phase;
    if (phase !== 'playing') engineRef.current.clearInputs();
    engineRef.current.setAudioSettings(muted, volume);
  }, [phase, muted, volume]);

  useEffect(() => {
    if (!engineRef.current) return;
    engineRef.current.garageOpen = garageOpen;
    engineRef.current.mapOpen = mapOpen;
    if (garageOpen || mapOpen) engineRef.current.clearInputs();
  }, [garageOpen, mapOpen]);

  useEffect(() => {
    engineRef.current?.setGarageCameraPreset(garageCameraPreset);
  }, [garageCameraPreset]);

  useEffect(() => {
    if (!engineRef.current) return;
    engineRef.current.timeOfDay = timeOfDay;
  }, [timeOfDay]);

  useEffect(() => {
    engineRef.current?.setWeather(weather);
  }, [weather]);

  useEffect(() => {
    engineRef.current?.applyGraphicsSettings(graphicsSettings);
  }, [quality, graphicsSettings]);

  useEffect(() => {
    engineRef.current?.setTransmission(transmission);
  }, [transmission]);

  useEffect(() => {
    engineRef.current?.setDriverAssists(absEnabled, tcEnabled);
  }, [absEnabled, tcEnabled]);

  useEffect(() => {
    engineRef.current?.setShowFps(showFps);
  }, [showFps]);

  const prevSelectedRef = useRef<VehicleId>(selectedVehicle);
  useEffect(() => {
    if (!engineRef.current || prevSelectedRef.current === selectedVehicle) return;
    prevSelectedRef.current = selectedVehicle;
    engineRef.current.swapActiveVehicle(selectedVehicle, customization);
  }, [selectedVehicle, customization]);

  useEffect(() => {
    engineRef.current?.applyActiveCustomization(customization);
  }, [customization]);

  return (
    <div
      ref={mountRef}
      data-testid="courtyard-canvas-host"
      className="fixed inset-0 touch-none select-none cursor-grab active:cursor-grabbing"
    />
  );
}
