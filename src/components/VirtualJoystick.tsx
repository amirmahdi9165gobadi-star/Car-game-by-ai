import { useCallback, useEffect, useRef, useState } from 'react';

interface VirtualJoystickProps {
  onChange: (x: number, z: number) => void;
  label?: string;
}

const MAX_RADIUS = 38;

export function VirtualJoystick({ onChange, label }: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const emitFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = baseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      const rawDx = clientX - cx;
      const rawDy = clientY - cy;
      const dist = Math.hypot(rawDx, rawDy);
      const clampedDist = Math.min(dist, MAX_RADIUS);
      const scale = dist > 0.001 ? clampedDist / dist : 0;

      const dx = rawDx * scale;
      const dy = rawDy * scale;

      setKnob({ x: dx, y: dy, active: true });

      // Screen-space -> worldPhysics convention:
      // +Z = forward (up on pad, dy < 0), +X = left (left on pad, dx < 0)
      const normZ = -dy / MAX_RADIUS;
      const normX = -dx / MAX_RADIUS;
      onChange(normX, normZ);
    },
    [onChange]
  );

  const resetStick = useCallback(() => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onChange(0, 0);
  }, [onChange]);

  useEffect(() => {
    const onWinMove = (e: PointerEvent) => {
      if (pointerIdRef.current !== e.pointerId) return;
      emitFromClient(e.clientX, e.clientY);
    };
    const onWinUp = (e: PointerEvent) => {
      if (pointerIdRef.current !== e.pointerId) return;
      resetStick();
    };
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
      onChange(0, 0);
    };
  }, [emitFromClient, onChange, resetStick]);

  return (
    <div
      className="flex flex-col items-center gap-1 touch-none select-none"
      dir="ltr"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        ref={baseRef}
        data-testid="virtual-joystick"
        role="slider"
        aria-label={label || 'جویستیک حرکت'}
        aria-valuenow={Math.round(Math.hypot(knob.x, knob.y))}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (pointerIdRef.current !== null) return;
          pointerIdRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore synthetic test events without active pointer
          }
          emitFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          e.preventDefault();
          e.stopPropagation();
          emitFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          } catch {
            // Ignore synthetic events
          }
          resetStick();
        }}
        onPointerCancel={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          resetStick();
        }}
        className="relative w-28 h-28 rounded-full border-2 border-white/25 flex items-center justify-center touch-none select-none"
        style={{
          backgroundColor: 'rgba(18, 22, 26, 0.72)',
          boxShadow: 'inset 0 0 18px rgba(0,0,0,0.45)',
        }}
      >
        {/* Crosshair guides */}
        <div className="absolute inset-3 rounded-full border border-white/10 pointer-events-none" />
        <span className="absolute top-1.5 text-[9px] font-bold text-white/45 pointer-events-none">▲</span>
        <span className="absolute bottom-1.5 text-[9px] font-bold text-white/45 pointer-events-none">▼</span>
        <span className="absolute left-2 text-[9px] font-bold text-white/45 pointer-events-none">◀</span>
        <span className="absolute right-2 text-[9px] font-bold text-white/45 pointer-events-none">▶</span>

        {/* Thumb knob */}
        <div
          data-testid="virtual-joystick-knob"
          className="w-12 h-12 rounded-full border-2 pointer-events-none transition-colors"
          style={{
            transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
            backgroundColor: knob.active ? '#1fb8c9' : 'rgba(220, 228, 236, 0.28)',
            borderColor: knob.active ? '#8cf0fb' : 'rgba(255, 255, 255, 0.45)',
            boxShadow: knob.active ? '0 0 16px rgba(31,184,201,0.55)' : '0 4px 10px rgba(0,0,0,0.35)',
          }}
        />
      </div>
      {label && (
        <span className="text-[10px] font-semibold text-white/75 bg-black/50 px-2 py-0.5 rounded pointer-events-none">
          {label}
        </span>
      )}
    </div>
  );
}
