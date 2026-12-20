import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraMode, TransmissionMode, VehicleId } from '../types/game';

export type SteeringControlMode = 'buttons' | 'wheel';

interface CarDrivingControllerProps {
  cameraMode: CameraMode;
  headlightsOn: boolean;
  sirenOn: boolean;
  gateOpen: boolean;
  hideGateButton?: boolean;
  doorOpen: boolean;
  selectedVehicle: VehicleId;
  transmission: TransmissionMode;
  gearLabel: string;
  onSteerChange: (steerX: number) => void;
  onThrottleChange: (throttleZ: number) => void;
  onHandbrakeChange: (active: boolean) => void;
  onCycleCamera: () => void;
  onToggleHeadlights: () => void;
  onToggleSiren: () => void;
  onToggleGate: () => void;
  onToggleDoor: () => void;
  onHideController: () => void;
  onHornChange: (active: boolean) => void;
  onToggleCarEntry: () => void;
  onShiftGear: (dir: 'up' | 'down') => void;
}

const CAMERA_BADGE: Record<CameraMode, string> = {
  chase: 'تعقیب',
  close: 'نزدیک',
  hood: 'کاپوت',
  cockpit: 'کابین',
  cinematic: 'سینما',
  orbit: '۳۶۰°',
  free: 'آزاد',
};

const MAX_WHEEL_DEG = 95;

export function CarDrivingController({
  cameraMode,
  headlightsOn,
  sirenOn,
  gateOpen,
  hideGateButton = false,
  doorOpen,
  selectedVehicle,
  transmission,
  gearLabel,
  onSteerChange,
  onThrottleChange,
  onHandbrakeChange,
  onCycleCamera,
  onToggleHeadlights,
  onToggleSiren,
  onToggleGate,
  onToggleDoor,
  onHideController,
  onHornChange,
  onToggleCarEntry,
  onShiftGear,
}: CarDrivingControllerProps) {
  const [steerMode, setSteerMode] = useState<SteeringControlMode>(() => {
    if (typeof window === 'undefined') return 'buttons';
    const saved = window.localStorage.getItem('titan_steer_mode');
    return saved === 'wheel' ? 'wheel' : 'buttons';
  });

  // Left / Right button multi-touch tracking
  const leftPtrRef = useRef<number | null>(null);
  const rightPtrRef = useRef<number | null>(null);
  const leftHeldRef = useRef(false);
  const rightHeldRef = useRef(false);
  const [leftHeld, setLeftHeld] = useState(false);
  const [rightHeld, setRightHeld] = useState(false);

  // Gas / Brake / Handbrake multi-touch tracking
  const gasPtrRef = useRef<number | null>(null);
  const brakePtrRef = useRef<number | null>(null);
  const hbPtrRef = useRef<number | null>(null);
  const hornPtrRef = useRef<number | null>(null);
  const gasHeldRef = useRef(false);
  const brakeHeldRef = useRef(false);
  const [gasHeld, setGasHeld] = useState(false);
  const [brakeHeld, setBrakeHeld] = useState(false);
  const [hbHeld, setHbHeld] = useState(false);
  const [hornHeld, setHornHeld] = useState(false);

  // Rotary wheel multi-touch state
  const wheelElRef = useRef<HTMLDivElement | null>(null);
  const wheelPtrRef = useRef<number | null>(null);
  const wheelStartAngleRef = useRef(0);
  const wheelAngleDegRef = useRef(0);
  const [wheelDeg, setWheelDeg] = useState(0);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('titan_steer_mode', steerMode);
    }
    leftPtrRef.current = null;
    rightPtrRef.current = null;
    wheelPtrRef.current = null;
    wheelAngleDegRef.current = 0;
    leftHeldRef.current = false;
    rightHeldRef.current = false;
    setLeftHeld(false);
    setRightHeld(false);
    setWheelDeg(0);
    onSteerChange(0);
  }, [steerMode, onSteerChange]);

  const updateButtonSteer = useCallback(
    (nextLeft: boolean, nextRight: boolean) => {
      leftHeldRef.current = nextLeft;
      rightHeldRef.current = nextRight;
      const steer = (nextLeft ? 1 : 0) - (nextRight ? 1 : 0);
      onSteerChange(steer);
    },
    [onSteerChange]
  );

  const updatePedalThrottle = useCallback(
    (nextGas: boolean, nextBrake: boolean) => {
      gasHeldRef.current = nextGas;
      brakeHeldRef.current = nextBrake;
      const throttle = (nextGas ? 1 : 0) - (nextBrake ? 1 : 0);
      onThrottleChange(throttle);
    },
    [onThrottleChange]
  );

  useEffect(() => {
    return () => {
      onSteerChange(0);
      onThrottleChange(0);
      onHandbrakeChange(false);
      onHornChange(false);
    };
  }, [onSteerChange, onThrottleChange, onHandbrakeChange, onHornChange]);

  const angleFromWheelCenter = (clientX: number, clientY: number): number => {
    const el = wheelElRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const handleWheelMove = (clientX: number, clientY: number) => {
    const current = angleFromWheelCenter(clientX, clientY);
    let delta = current - wheelStartAngleRef.current;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    wheelStartAngleRef.current = current;

    const nextDeg = Math.max(-MAX_WHEEL_DEG, Math.min(MAX_WHEEL_DEG, wheelAngleDegRef.current + delta));
    wheelAngleDegRef.current = nextDeg;
    setWheelDeg(nextDeg);
    onSteerChange(-nextDeg / MAX_WHEEL_DEG);
  };

  const releaseWheel = () => {
    wheelPtrRef.current = null;
    wheelAngleDegRef.current = 0;
    setWheelDeg(0);
    onSteerChange(0);
  };

  return (
    <div
      data-testid="car-driving-controller"
      dir="ltr"
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-x-0 bottom-0 z-20 pointer-events-none flex items-end justify-between px-2.5 pb-2.5 sm:px-5 sm:pb-4 select-none"
    >
      {/* ================================================================= */}
      {/* LEFT CLUSTER: STEERING MODE SWITCHER + PADS / ROTARY STEERING WHEEL */}
      {/* ================================================================= */}
      <div className="pointer-events-auto flex flex-col items-start gap-1.5 sm:gap-2 touch-none select-none">
        <div
          className="inline-flex rounded-lg border border-white/15 p-0.5"
          style={{ backgroundColor: 'rgba(18, 22, 28, 0.88)' }}
        >
          <button
            type="button"
            tabIndex={-1}
            data-testid="steer-mode-buttons"
            onClick={(e) => {
              e.currentTarget.blur();
              setSteerMode('buttons');
            }}
            className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
              steerMode === 'buttons' ? 'bg-[#1fb8c9] text-[#0d1418]' : 'text-[#cbd5e1] hover:text-white'
            }`}
          >
            دکمه‌ای
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="steer-mode-wheel"
            onClick={(e) => {
              e.currentTarget.blur();
              setSteerMode('wheel');
            }}
            className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
              steerMode === 'wheel' ? 'bg-[#1fb8c9] text-[#0d1418]' : 'text-[#cbd5e1] hover:text-white'
            }`}
          >
            فرمان
          </button>
        </div>

        {steerMode === 'buttons' ? (
          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              tabIndex={-1}
              data-testid="touch-steer-left"
              aria-label="چرخش به چپ"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (leftPtrRef.current !== null) return;
                leftPtrRef.current = e.pointerId;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore synthetic pointer
                }
                setLeftHeld(true);
                updateButtonSteer(true, rightHeldRef.current);
              }}
              onPointerUp={(e) => {
                if (leftPtrRef.current !== e.pointerId) return;
                leftPtrRef.current = null;
                setLeftHeld(false);
                updateButtonSteer(false, rightHeldRef.current);
              }}
              onPointerCancel={(e) => {
                if (leftPtrRef.current !== e.pointerId) return;
                leftPtrRef.current = null;
                setLeftHeld(false);
                updateButtonSteer(false, rightHeldRef.current);
              }}
              onLostPointerCapture={() => {
                leftPtrRef.current = null;
                setLeftHeld(false);
                updateButtonSteer(false, rightHeldRef.current);
              }}
              className="w-[62px] h-[62px] sm:w-[78px] sm:h-[78px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer touch-none select-none transition-transform active:scale-95"
              style={{
                backgroundColor: leftHeld ? '#1fb8c9' : 'rgba(18, 22, 28, 0.86)',
                borderColor: leftHeld ? '#9ef5ff' : 'rgba(255, 255, 255, 0.22)',
                color: leftHeld ? '#0b1216' : '#f1f5f9',
                boxShadow: leftHeld ? '0 0 18px rgba(31,184,201,0.45)' : '0 8px 20px rgba(0,0,0,0.42)',
              }}
            >
              <svg viewBox="0 0 24 24" className="w-6 h-6 sm:w-7 sm:h-7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 18l-6-6 6-6" />
              </svg>
              <span className="text-[10px] sm:text-[11px] font-bold whitespace-nowrap">چپ</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="touch-steer-right"
              aria-label="چرخش به راست"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (rightPtrRef.current !== null) return;
                rightPtrRef.current = e.pointerId;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore synthetic pointer
                }
                setRightHeld(true);
                updateButtonSteer(leftHeldRef.current, true);
              }}
              onPointerUp={(e) => {
                if (rightPtrRef.current !== e.pointerId) return;
                rightPtrRef.current = null;
                setRightHeld(false);
                updateButtonSteer(leftHeldRef.current, false);
              }}
              onPointerCancel={(e) => {
                if (rightPtrRef.current !== e.pointerId) return;
                rightPtrRef.current = null;
                setRightHeld(false);
                updateButtonSteer(leftHeldRef.current, false);
              }}
              onLostPointerCapture={() => {
                rightPtrRef.current = null;
                setRightHeld(false);
                updateButtonSteer(leftHeldRef.current, false);
              }}
              className="w-[62px] h-[62px] sm:w-[78px] sm:h-[78px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer touch-none select-none transition-transform active:scale-95"
              style={{
                backgroundColor: rightHeld ? '#1fb8c9' : 'rgba(18, 22, 28, 0.86)',
                borderColor: rightHeld ? '#9ef5ff' : 'rgba(255, 255, 255, 0.22)',
                color: rightHeld ? '#0b1216' : '#f1f5f9',
                boxShadow: rightHeld ? '0 0 18px rgba(31,184,201,0.45)' : '0 8px 20px rgba(0,0,0,0.42)',
              }}
            >
              <svg viewBox="0 0 24 24" className="w-6 h-6 sm:w-7 sm:h-7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 18l6-6-6-6" />
              </svg>
              <span className="text-[10px] sm:text-[11px] font-bold whitespace-nowrap">راست</span>
            </button>
          </div>
        ) : (
          <div
            ref={wheelElRef}
            data-testid="touch-steering-wheel"
            role="slider"
            aria-label="فرمان لمسی خودرو"
            aria-valuenow={Math.round(-wheelDeg)}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (wheelPtrRef.current !== null) return;
              wheelPtrRef.current = e.pointerId;
              wheelStartAngleRef.current = angleFromWheelCenter(e.clientX, e.clientY);
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore synthetic events
              }
            }}
            onPointerMove={(e) => {
              if (wheelPtrRef.current !== e.pointerId) return;
              e.preventDefault();
              e.stopPropagation();
              handleWheelMove(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (wheelPtrRef.current !== e.pointerId) return;
              e.stopPropagation();
              releaseWheel();
            }}
            onPointerCancel={(e) => {
              if (wheelPtrRef.current !== e.pointerId) return;
              releaseWheel();
            }}
            onLostPointerCapture={releaseWheel}
            className="w-[112px] h-[112px] sm:w-[144px] sm:h-[144px] rounded-full border-2 border-white/20 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none"
            style={{
              backgroundColor: 'rgba(18, 22, 28, 0.78)',
              boxShadow: '0 10px 26px rgba(0,0,0,0.48)',
            }}
          >
            <svg
              viewBox="0 0 120 120"
              className="w-[98px] h-[98px] sm:w-[126px] sm:h-[126px] pointer-events-none"
              style={{
                transform: `rotate(${wheelDeg}deg)`,
                transition: wheelPtrRef.current === null ? 'transform 130ms ease-out' : 'none',
              }}
            >
              <circle cx="60" cy="60" r="48" fill="none" stroke="#1e242c" strokeWidth="14" />
              <circle cx="60" cy="60" r="48" fill="none" stroke="#52606e" strokeWidth="2.5" strokeDasharray="18 280" />
              <rect x="57" y="6" width="6" height="12" rx="2" fill="#f59e0b" />
              <path d="M16 58 H44 L48 64 H16 Z" fill="#94a3b8" />
              <path d="M104 58 H76 L72 64 H104 Z" fill="#94a3b8" />
              <path d="M55 72 H65 V104 H55 Z" fill="#64748b" />
              <circle cx="60" cy="60" r="16" fill="#252c35" stroke="#1fb8c9" strokeWidth="2" />
              <circle cx="60" cy="60" r="5" fill="#1fb8c9" />
            </svg>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* RIGHT CLUSTER: QUICK ACTIONS + HANDBRAKE / BRAKE / GAS PEDALS     */}
      {/* ================================================================= */}
      <div className="pointer-events-auto flex flex-col items-end gap-1.5 sm:gap-2 touch-none select-none">
        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-end">
          {transmission === 'manual' && (
            <div
              className="flex items-center gap-1 px-1.5 py-0.5 sm:py-1 rounded-lg border border-white/15"
              style={{ backgroundColor: 'rgba(18, 22, 28, 0.88)' }}
            >
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onShiftGear('down');
                }}
                className="w-6 h-6 sm:w-7 sm:h-7 rounded bg-[#272e38] hover:bg-[#343d4a] text-xs font-extrabold text-[#f5c451] cursor-pointer"
              >
                -
              </button>
              <span className="px-1 text-[11px] sm:text-xs font-extrabold text-white tabular-nums">{gearLabel}</span>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onShiftGear('up');
                }}
                className="w-6 h-6 sm:w-7 sm:h-7 rounded bg-[#272e38] hover:bg-[#343d4a] text-xs font-extrabold text-[#f5c451] cursor-pointer"
              >
                +
              </button>
            </div>
          )}

          {(selectedVehicle === 'police_interceptor' ||
            selectedVehicle === 'patrol_cruiser' ||
            selectedVehicle === 'ambulance_rescue' ||
            selectedVehicle === 'kenney_firetruck') && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSiren();
              }}
              className={`h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-bold border whitespace-nowrap cursor-pointer ${
                sirenOn
                  ? 'border-red-400 bg-red-600/80 text-white'
                  : 'border-white/15 bg-[#12161c]/90 text-white hover:bg-[#222933]'
              }`}
            >
              آژیر
            </button>
          )}

          {selectedVehicle === 'peugeot_405' && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleDoor();
              }}
              className={`h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-bold border whitespace-nowrap cursor-pointer ${
                doorOpen
                  ? 'border-[#1fb8c9] bg-[#1fb8c9]/25 text-[#67e8f9]'
                  : 'border-white/15 bg-[#12161c]/90 text-white hover:bg-[#222933]'
              }`}
            >
              {doorOpen ? 'بستن در' : 'در خودرو'}
            </button>
          )}

          {!hideGateButton && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="controller-gate-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleGate();
              }}
              className={`h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-bold border whitespace-nowrap cursor-pointer ${
                gateOpen
                  ? 'border-[#1fb8c9] bg-[#1fb8c9]/25 text-[#67e8f9]'
                  : 'border-white/15 bg-[#12161c]/90 text-white hover:bg-[#222933]'
              }`}
            >
              {gateOpen ? 'بستن حیاط' : 'درب حیاط'}
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            data-testid="controller-camera-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-bold border border-white/15 text-white hover:bg-[#222933] whitespace-nowrap cursor-pointer"
            style={{ backgroundColor: 'rgba(18, 22, 28, 0.88)' }}
          >
            دوربین: {CAMERA_BADGE[cameraMode]}
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="controller-lights-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHeadlights();
            }}
            className={`h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-bold border whitespace-nowrap cursor-pointer ${
              headlightsOn
                ? 'border-[#f5c451] bg-[#f5c451] text-[#111]'
                : 'border-white/15 bg-[#12161c]/90 text-white hover:bg-[#222933]'
            }`}
          >
            چراغ
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="controller-horn-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (hornPtrRef.current !== null) return;
              hornPtrRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              setHornHeld(true);
              onHornChange(true);
            }}
            onPointerUp={(e) => {
              if (hornPtrRef.current !== e.pointerId) return;
              hornPtrRef.current = null;
              setHornHeld(false);
              onHornChange(false);
            }}
            onPointerCancel={(e) => {
              if (hornPtrRef.current !== e.pointerId) return;
              hornPtrRef.current = null;
              setHornHeld(false);
              onHornChange(false);
            }}
            onLostPointerCapture={() => {
              hornPtrRef.current = null;
              setHornHeld(false);
              onHornChange(false);
            }}
            className={`h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-bold border whitespace-nowrap cursor-pointer touch-none ${
              hornHeld
                ? 'border-[#1fb8c9] bg-[#1fb8c9] text-[#0d1418]'
                : 'border-white/15 bg-[#12161c]/90 text-white hover:bg-[#222933]'
            }`}
          >
            بوق
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="controller-exit-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCarEntry();
            }}
            className="h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-bold border border-[#e56b4e]/60 bg-[#e56b4e] text-white hover:bg-[#f07d61] whitespace-nowrap cursor-pointer"
          >
            پیاده
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="controller-hide-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onHideController();
            }}
            className="h-7 sm:h-8 px-2 rounded-lg text-[10px] sm:text-[11px] font-semibold border border-white/15 bg-[#12161c]/90 text-[#94a3b8] hover:text-white whitespace-nowrap cursor-pointer"
            title="مخفی کردن کنترلر لمسی"
          >
            ✕
          </button>
        </div>

        {/* PEDAL CLUSTER: HANDBRAKE + BRAKE/REVERSE + ACCELERATOR */}
        <div className="flex items-end gap-1.5 sm:gap-2">
          <button
            type="button"
            tabIndex={-1}
            data-testid="touch-handbrake-btn"
            aria-label="ترمز دستی"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (hbPtrRef.current !== null) return;
              hbPtrRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              setHbHeld(true);
              onHandbrakeChange(true);
            }}
            onPointerUp={(e) => {
              if (hbPtrRef.current !== e.pointerId) return;
              hbPtrRef.current = null;
              setHbHeld(false);
              onHandbrakeChange(false);
            }}
            onPointerCancel={(e) => {
              if (hbPtrRef.current !== e.pointerId) return;
              hbPtrRef.current = null;
              setHbHeld(false);
              onHandbrakeChange(false);
            }}
            onLostPointerCapture={() => {
              hbPtrRef.current = null;
              setHbHeld(false);
              onHandbrakeChange(false);
            }}
            className="w-[48px] h-[58px] sm:w-[60px] sm:h-[76px] rounded-xl border-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer touch-none select-none transition-transform active:scale-95"
            style={{
              backgroundColor: hbHeld ? '#f59e0b' : 'rgba(24, 28, 34, 0.88)',
              borderColor: hbHeld ? '#fde68a' : 'rgba(245, 158, 11, 0.45)',
              color: hbHeld ? '#111827' : '#fcd34d',
              boxShadow: '0 8px 20px rgba(0,0,0,0.42)',
            }}
          >
            <span className="text-[11px] sm:text-xs font-extrabold">P</span>
            <span className="text-[9px] sm:text-[10px] font-bold whitespace-nowrap">دستی</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="touch-brake-btn"
            aria-label="ترمز و دنده عقب"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (brakePtrRef.current !== null) return;
              brakePtrRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              setBrakeHeld(true);
              updatePedalThrottle(gasHeldRef.current, true);
            }}
            onPointerUp={(e) => {
              if (brakePtrRef.current !== e.pointerId) return;
              brakePtrRef.current = null;
              setBrakeHeld(false);
              updatePedalThrottle(gasHeldRef.current, false);
            }}
            onPointerCancel={(e) => {
              if (brakePtrRef.current !== e.pointerId) return;
              brakePtrRef.current = null;
              setBrakeHeld(false);
              updatePedalThrottle(gasHeldRef.current, false);
            }}
            onLostPointerCapture={() => {
              brakePtrRef.current = null;
              setBrakeHeld(false);
              updatePedalThrottle(gasHeldRef.current, false);
            }}
            className="w-[58px] h-[74px] sm:w-[72px] sm:h-[94px] rounded-xl border-2 flex flex-col items-center justify-between py-2 cursor-pointer touch-none select-none transition-transform active:scale-95"
            style={{
              backgroundColor: brakeHeld ? '#ef4444' : 'rgba(28, 20, 24, 0.90)',
              borderColor: brakeHeld ? '#fecaca' : 'rgba(239, 68, 68, 0.55)',
              color: '#ffffff',
              boxShadow: brakeHeld ? '0 0 18px rgba(239,68,68,0.5)' : '0 8px 20px rgba(0,0,0,0.42)',
            }}
          >
            <div className="flex flex-col gap-1 w-8 sm:w-9 opacity-65 pointer-events-none">
              <div className="h-1 rounded bg-white/60" />
              <div className="h-1 rounded bg-white/60" />
              <div className="h-1 rounded bg-white/60" />
            </div>
            <span className="text-[10px] sm:text-[11px] font-extrabold whitespace-nowrap">ترمز / عقب</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="touch-gas-btn"
            aria-label="پدال گاز"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (gasPtrRef.current !== null) return;
              gasPtrRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              setGasHeld(true);
              updatePedalThrottle(true, brakeHeldRef.current);
            }}
            onPointerUp={(e) => {
              if (gasPtrRef.current !== e.pointerId) return;
              gasPtrRef.current = null;
              setGasHeld(false);
              updatePedalThrottle(false, brakeHeldRef.current);
            }}
            onPointerCancel={(e) => {
              if (gasPtrRef.current !== e.pointerId) return;
              gasPtrRef.current = null;
              setGasHeld(false);
              updatePedalThrottle(false, brakeHeldRef.current);
            }}
            onLostPointerCapture={() => {
              gasPtrRef.current = null;
              setGasHeld(false);
              updatePedalThrottle(false, brakeHeldRef.current);
            }}
            className="w-[66px] h-[90px] sm:w-[82px] sm:h-[116px] rounded-xl border-2 flex flex-col items-center justify-between py-2.5 sm:py-3 cursor-pointer touch-none select-none transition-transform active:scale-95"
            style={{
              backgroundColor: gasHeld ? '#10b981' : 'rgba(16, 30, 28, 0.90)',
              borderColor: gasHeld ? '#a7f3d0' : 'rgba(16, 185, 129, 0.6)',
              color: gasHeld ? '#052e16' : '#ecfdf5',
              boxShadow: gasHeld ? '0 0 20px rgba(16,185,129,0.55)' : '0 8px 22px rgba(0,0,0,0.45)',
            }}
          >
            <div className="flex flex-col gap-1 sm:gap-1.5 w-8 sm:w-10 opacity-70 pointer-events-none">
              <div className="h-1 rounded bg-current" />
              <div className="h-1 rounded bg-current" />
              <div className="h-1 rounded bg-current" />
              <div className="h-1 rounded bg-current" />
            </div>
            <span className="text-xs sm:text-sm font-extrabold whitespace-nowrap">گاز</span>
          </button>
        </div>
      </div>
    </div>
  );
}
