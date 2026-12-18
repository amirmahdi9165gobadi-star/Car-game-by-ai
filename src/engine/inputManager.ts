import type { InputState } from '../simulation/worldPhysics';

export interface InputActionCallbacks {
  isPlaying: () => boolean;
  isCarMode: () => boolean;
  isManualTransmission: () => boolean;
  onToggleCarEntry: () => void;
  onCycleCamera: () => void;
  onToggleDoor: () => void;
  onToggleGate: () => void;
  onToggleHeadlights: () => void;
  onToggleSiren: () => void;
  onToggleMap: () => void;
  onHornChange: (active: boolean) => void;
  onResetWorld: () => void;
  onPause: () => void;
  onRecoverFlip?: () => void;
  onTogglePhysicsDebug?: () => void;
  onPointerLook: (dx: number, dy: number, isTouch: boolean) => void;
  onWheelZoom: (deltaY: number) => void;
}

export class InputManager {
  public readonly kb: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    handbrake: false,
    jump: false,
    shiftUp: false,
    shiftDown: false,
  };

  public readonly virtual: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    handbrake: false,
    jump: false,
  };

  public readonly analog = { x: 0, z: 0 };
  public readonly lookTurn = { left: false, right: false };

  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pendingShiftUp = false;
  private pendingShiftDown = false;
  private pendingJump = false;
  private pendingRecoverFlip = false;

  constructor(
    private readonly domElement: HTMLElement,
    private readonly cb: InputActionCallbacks
  ) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearAll);
    document.addEventListener('visibilitychange', this.clearAll);
    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.domElement.addEventListener('wheel', this.onWheel, { passive: true });
  }

  public setVirtualKey(key: keyof InputState, pressed: boolean): void {
    if (key === 'analogX' || key === 'analogZ') return;
    if (key === 'shiftUp' && pressed) {
      this.pendingShiftUp = true;
      return;
    }
    if (key === 'shiftDown' && pressed) {
      this.pendingShiftDown = true;
      return;
    }
    if (key === 'jump' && pressed) {
      this.pendingJump = true;
    }
    this.virtual[key] = pressed;
  }

  public setAnalogAxis(x: number, z: number): void {
    this.analog.x = Math.max(-1, Math.min(1, x));
    this.analog.z = Math.max(-1, Math.min(1, z));
  }

  public setAnalogSteer(x: number): void {
    this.analog.x = Math.max(-1, Math.min(1, x));
  }

  public setAnalogThrottle(z: number): void {
    this.analog.z = Math.max(-1, Math.min(1, z));
  }

  public resetVirtualDriving(): void {
    this.analog.x = 0;
    this.analog.z = 0;
    this.virtual.forward = false;
    this.virtual.backward = false;
    this.virtual.left = false;
    this.virtual.right = false;
    this.virtual.handbrake = false;
  }

  public triggerShift(dir: 'up' | 'down'): void {
    if (dir === 'up') this.pendingShiftUp = true;
    else this.pendingShiftDown = true;
  }

  public triggerJump(): void {
    this.pendingJump = true;
  }

  public sampleMergedInput(): InputState {
    // Poll HTML5 Gamepad API if connected
    let gpX = 0;
    let gpZ = 0;
    let gpSprint = false;
    let gpBrake = false;
    let gpJump = false;

    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad) continue;
      const lx = Math.abs(pad.axes[0] ?? 0) > 0.14 ? -(pad.axes[0] ?? 0) : 0;
      const ly = Math.abs(pad.axes[1] ?? 0) > 0.14 ? -(pad.axes[1] ?? 0) : 0;
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      gpX = lx;
      gpZ = Math.abs(rt - lt) > 0.08 ? rt - lt : ly;
      gpBrake = Boolean(pad.buttons[0]?.pressed || pad.buttons[2]?.pressed);
      gpSprint = Boolean(pad.buttons[1]?.pressed);
      gpJump = Boolean(pad.buttons[0]?.pressed);
      break;
    }

    const shiftUp = this.pendingShiftUp;
    const shiftDown = this.pendingShiftDown;
    const jump = this.kb.jump || this.virtual.jump || this.pendingJump || gpJump;
    const recoverFlip = this.pendingRecoverFlip;
    this.pendingShiftUp = false;
    this.pendingShiftDown = false;
    this.pendingJump = false;
    this.pendingRecoverFlip = false;

    return {
      forward: this.kb.forward || this.virtual.forward,
      backward: this.kb.backward || this.virtual.backward,
      left: this.kb.left || this.virtual.left,
      right: this.kb.right || this.virtual.right,
      sprint: this.kb.sprint || this.virtual.sprint || gpSprint,
      handbrake: this.kb.handbrake || this.virtual.handbrake || gpBrake,
      jump,
      shiftUp,
      shiftDown,
      recoverFlip,
      analogX: Math.max(-1, Math.min(1, this.analog.x + gpX)),
      analogZ: Math.max(-1, Math.min(1, this.analog.z + gpZ)),
    };
  }

  public clearAll = (): void => {
    this.kb.forward = false;
    this.kb.backward = false;
    this.kb.left = false;
    this.kb.right = false;
    this.kb.sprint = false;
    this.kb.handbrake = false;
    this.kb.jump = false;
    this.virtual.forward = false;
    this.virtual.backward = false;
    this.virtual.left = false;
    this.virtual.right = false;
    this.virtual.sprint = false;
    this.virtual.handbrake = false;
    this.virtual.jump = false;
    this.analog.x = 0;
    this.analog.z = 0;
    this.lookTurn.left = false;
    this.lookTurn.right = false;
    this.pendingShiftUp = false;
    this.pendingShiftDown = false;
    this.pendingJump = false;
    this.pendingRecoverFlip = false;
    this.cb.onHornChange(false);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.cb.isPlaying()) return;

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.kb.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.kb.backward = true;
        break;
      case 'KeyA':
        this.kb.left = true;
        break;
      case 'KeyD':
        this.kb.right = true;
        break;
      case 'ArrowLeft':
        if (this.cb.isCarMode()) this.kb.left = true;
        else this.lookTurn.left = true;
        break;
      case 'ArrowRight':
        if (this.cb.isCarMode()) this.kb.right = true;
        else this.lookTurn.right = true;
        break;
      case 'KeyQ':
        if (!e.repeat && this.cb.isCarMode() && this.cb.isManualTransmission()) {
          this.pendingShiftDown = true;
        } else {
          this.lookTurn.left = true;
        }
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.kb.sprint = true;
        break;
      case 'Space':
        if (this.cb.isCarMode()) {
          this.kb.handbrake = true;
        } else {
          this.kb.jump = true;
        }
        break;
      case 'KeyF':
        if (!e.repeat) this.cb.onToggleCarEntry();
        break;
      case 'KeyC':
        if (!e.repeat && this.cb.isCarMode()) this.cb.onCycleCamera();
        break;
      case 'KeyE':
        if (!e.repeat) {
          if (this.cb.isCarMode() && this.cb.isManualTransmission()) {
            this.pendingShiftUp = true;
          } else {
            this.cb.onToggleDoor();
          }
        }
        break;
      case 'KeyG':
        if (!e.repeat) this.cb.onToggleGate();
        break;
      case 'KeyL':
        if (!e.repeat) this.cb.onToggleHeadlights();
        break;
      case 'KeyT':
        if (!e.repeat) this.cb.onToggleSiren();
        break;
      case 'KeyM':
        if (!e.repeat) this.cb.onToggleMap();
        break;
      case 'KeyH':
        this.cb.onHornChange(true);
        break;
      case 'KeyR':
        if (!e.repeat) this.cb.onResetWorld();
        break;
      case 'KeyX':
        if (!e.repeat && this.cb.isCarMode()) {
          this.pendingRecoverFlip = true;
          this.cb.onRecoverFlip?.();
        }
        break;
      case 'F9':
        e.preventDefault();
        if (!e.repeat) this.cb.onTogglePhysicsDebug?.();
        break;
      case 'Escape':
      case 'KeyP':
        if (!e.repeat) {
          this.clearAll();
          this.cb.onPause();
        }
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.kb.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.kb.backward = false;
        break;
      case 'KeyA':
        this.kb.left = false;
        break;
      case 'KeyD':
        this.kb.right = false;
        break;
      case 'ArrowLeft':
        this.kb.left = false;
        this.lookTurn.left = false;
        break;
      case 'ArrowRight':
        this.kb.right = false;
        this.lookTurn.right = false;
        break;
      case 'KeyQ':
        this.lookTurn.left = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.kb.sprint = false;
        break;
      case 'Space':
        this.kb.handbrake = false;
        this.kb.jump = false;
        break;
      case 'KeyH':
        this.cb.onHornChange(false);
        break;
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.cb.isPlaying()) return;
    if (this.activePointerId !== null) return;
    this.activePointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId || !this.cb.isPlaying()) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.cb.onPointerLook(dx, dy, e.pointerType === 'touch');
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.activePointerId === e.pointerId) {
      this.activePointerId = null;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.cb.isPlaying()) {
      this.cb.onWheelZoom(e.deltaY);
    }
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearAll);
    document.removeEventListener('visibilitychange', this.clearAll);
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.domElement.removeEventListener('wheel', this.onWheel);
  }
}
