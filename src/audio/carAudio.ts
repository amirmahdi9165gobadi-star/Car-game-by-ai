import type { RegionId, SurfaceType, TimeOfDayPreset, VehicleId, VehicleSpec } from '../types/game';

export interface VehicleAudioRecipe {
  idleHz: number;
  redlineHz: number;
  subRatio: number;
  subGain: number;
  osc1Type: OscillatorType;
  osc2Type: OscillatorType;
  osc2Ratio: number;
  osc2Gain: number;
  osc3Type: OscillatorType;
  osc3Ratio: number;
  osc3Gain: number;
  lopeRateBase: number;
  lopeDepth: number;
  exhaustNoiseGain: number;
  exhaustNoiseFreq: number;
  exhaustNoiseQ: number;
  formantFreqMult: number;
  formantGainDb: number;
  lowpassBase: number;
  lowpassSpan: number;
  saturationDrive: number;
  whineType: 'none' | 'turbo' | 'supercharger' | 'intake';
  whineBaseHz: number;
  whineSpanHz: number;
  whineGain: number;
  overrunCrackles: boolean;
  hasBlowOff: boolean;
  starterPitchHz: number;
  starterRateSec: number;
  hornHz: [number, number];
}

export const VEHICLE_AUDIO_RECIPES: Record<VehicleId, VehicleAudioRecipe> = {
  peugeot_405: {
    idleHz: 26,
    redlineHz: 112,
    subRatio: 0.5,
    subGain: 0.55,
    osc1Type: 'sawtooth',
    osc2Type: 'triangle',
    osc2Ratio: 2.0,
    osc2Gain: 0.52,
    osc3Type: 'sawtooth',
    osc3Ratio: 3.01,
    osc3Gain: 0.16,
    lopeRateBase: 8.2,
    lopeDepth: 0.011,
    exhaustNoiseGain: 0.18,
    exhaustNoiseFreq: 285,
    exhaustNoiseQ: 1.35,
    formantFreqMult: 3.4,
    formantGainDb: 4.5,
    lowpassBase: 195,
    lowpassSpan: 560,
    saturationDrive: 2.4,
    whineType: 'none',
    whineBaseHz: 0,
    whineSpanHz: 0,
    whineGain: 0,
    overrunCrackles: false,
    hasBlowOff: false,
    starterPitchHz: 132,
    starterRateSec: 0.095,
    hornHz: [415, 523.25],
  },
  ferrari_458: {
    idleHz: 42,
    redlineHz: 192,
    subRatio: 0.5,
    subGain: 0.42,
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc2Ratio: 1.5,
    osc2Gain: 0.62,
    osc3Type: 'sawtooth',
    osc3Ratio: 2.506,
    osc3Gain: 0.34,
    lopeRateBase: 12.5,
    lopeDepth: 0.008,
    exhaustNoiseGain: 0.24,
    exhaustNoiseFreq: 520,
    exhaustNoiseQ: 1.6,
    formantFreqMult: 4.5,
    formantGainDb: 6.5,
    lowpassBase: 320,
    lowpassSpan: 1450,
    saturationDrive: 3.2,
    whineType: 'intake',
    whineBaseHz: 460,
    whineSpanHz: 1650,
    whineGain: 0.014,
    overrunCrackles: true,
    hasBlowOff: false,
    starterPitchHz: 175,
    starterRateSec: 0.068,
    hornHz: [523.25, 659.25],
  },
  apex_sports: {
    idleHz: 35,
    redlineHz: 176,
    subRatio: 0.5,
    subGain: 0.58,
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc2Ratio: 1.503,
    osc2Gain: 0.68,
    osc3Type: 'sawtooth',
    osc3Ratio: 3.008,
    osc3Gain: 0.38,
    lopeRateBase: 10.5,
    lopeDepth: 0.012,
    exhaustNoiseGain: 0.28,
    exhaustNoiseFreq: 420,
    exhaustNoiseQ: 1.45,
    formantFreqMult: 4.2,
    formantGainDb: 7.2,
    lowpassBase: 280,
    lowpassSpan: 1320,
    saturationDrive: 3.7,
    whineType: 'intake',
    whineBaseHz: 410,
    whineSpanHz: 1480,
    whineGain: 0.016,
    overrunCrackles: true,
    hasBlowOff: false,
    starterPitchHz: 158,
    starterRateSec: 0.074,
    hornHz: [466.16, 587.33],
  },
  rally_gt: {
    idleHz: 26,
    redlineHz: 118,
    subRatio: 0.5,
    subGain: 0.66,
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc2Ratio: 1.498,
    osc2Gain: 0.56,
    osc3Type: 'triangle',
    osc3Ratio: 2.008,
    osc3Gain: 0.28,
    lopeRateBase: 7.2,
    lopeDepth: 0.022,
    exhaustNoiseGain: 0.26,
    exhaustNoiseFreq: 340,
    exhaustNoiseQ: 1.25,
    formantFreqMult: 3.6,
    formantGainDb: 5.2,
    lowpassBase: 225,
    lowpassSpan: 760,
    saturationDrive: 3.1,
    whineType: 'turbo',
    whineBaseHz: 840,
    whineSpanHz: 1850,
    whineGain: 0.024,
    overrunCrackles: true,
    hasBlowOff: true,
    starterPitchHz: 122,
    starterRateSec: 0.086,
    hornHz: [440, 554.37],
  },
  executive_suv: {
    idleHz: 22,
    redlineHz: 94,
    subRatio: 0.5,
    subGain: 0.78,
    osc1Type: 'sawtooth',
    osc2Type: 'triangle',
    osc2Ratio: 1.25,
    osc2Gain: 0.56,
    osc3Type: 'sawtooth',
    osc3Ratio: 2.0,
    osc3Gain: 0.22,
    lopeRateBase: 6.2,
    lopeDepth: 0.017,
    exhaustNoiseGain: 0.22,
    exhaustNoiseFreq: 215,
    exhaustNoiseQ: 1.1,
    formantFreqMult: 3.0,
    formantGainDb: 5.5,
    lowpassBase: 165,
    lowpassSpan: 510,
    saturationDrive: 2.7,
    whineType: 'none',
    whineBaseHz: 0,
    whineSpanHz: 0,
    whineGain: 0,
    overrunCrackles: false,
    hasBlowOff: false,
    starterPitchHz: 96,
    starterRateSec: 0.098,
    hornHz: [311.13, 392.0],
  },
  pickup_4x4: {
    idleHz: 19.5,
    redlineHz: 78,
    subRatio: 0.5,
    subGain: 0.85,
    osc1Type: 'sawtooth',
    osc2Type: 'triangle',
    osc2Ratio: 1.334,
    osc2Gain: 0.52,
    osc3Type: 'square',
    osc3Ratio: 2.0,
    osc3Gain: 0.14,
    lopeRateBase: 5.4,
    lopeDepth: 0.024,
    exhaustNoiseGain: 0.25,
    exhaustNoiseFreq: 185,
    exhaustNoiseQ: 1.05,
    formantFreqMult: 2.7,
    formantGainDb: 5.8,
    lowpassBase: 145,
    lowpassSpan: 420,
    saturationDrive: 2.9,
    whineType: 'none',
    whineBaseHz: 0,
    whineSpanHz: 0,
    whineGain: 0,
    overrunCrackles: false,
    hasBlowOff: false,
    starterPitchHz: 84,
    starterRateSec: 0.112,
    hornHz: [246.94, 311.13],
  },
  police_interceptor: {
    idleHz: 24,
    redlineHz: 108,
    subRatio: 0.5,
    subGain: 0.74,
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc2Ratio: 1.252,
    osc2Gain: 0.58,
    osc3Type: 'triangle',
    osc3Ratio: 2.005,
    osc3Gain: 0.26,
    lopeRateBase: 6.8,
    lopeDepth: 0.016,
    exhaustNoiseGain: 0.24,
    exhaustNoiseFreq: 295,
    exhaustNoiseQ: 1.3,
    formantFreqMult: 3.3,
    formantGainDb: 5.8,
    lowpassBase: 195,
    lowpassSpan: 640,
    saturationDrive: 3.1,
    whineType: 'supercharger',
    whineBaseHz: 940,
    whineSpanHz: 1820,
    whineGain: 0.018,
    overrunCrackles: false,
    hasBlowOff: false,
    starterPitchHz: 104,
    starterRateSec: 0.09,
    hornHz: [329.63, 415.3],
  },
  city_taxi: {
    idleHz: 22.5,
    redlineHz: 90,
    subRatio: 0.5,
    subGain: 0.62,
    osc1Type: 'sawtooth',
    osc2Type: 'triangle',
    osc2Ratio: 1.5,
    osc2Gain: 0.48,
    osc3Type: 'triangle',
    osc3Ratio: 2.0,
    osc3Gain: 0.16,
    lopeRateBase: 6.5,
    lopeDepth: 0.011,
    exhaustNoiseGain: 0.14,
    exhaustNoiseFreq: 210,
    exhaustNoiseQ: 0.9,
    formantFreqMult: 2.9,
    formantGainDb: 3.8,
    lowpassBase: 168,
    lowpassSpan: 430,
    saturationDrive: 2.1,
    whineType: 'none',
    whineBaseHz: 0,
    whineSpanHz: 0,
    whineGain: 0,
    overrunCrackles: false,
    hasBlowOff: false,
    starterPitchHz: 106,
    starterRateSec: 0.092,
    hornHz: [369.99, 466.16],
  },
  superbike_r: {
    idleHz: 46,
    redlineHz: 248,
    subRatio: 0.5,
    subGain: 0.36,
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc2Ratio: 1.334,
    osc2Gain: 0.66,
    osc3Type: 'sawtooth',
    osc3Ratio: 2.668,
    osc3Gain: 0.36,
    lopeRateBase: 11.5,
    lopeDepth: 0.02,
    exhaustNoiseGain: 0.22,
    exhaustNoiseFreq: 680,
    exhaustNoiseQ: 1.65,
    formantFreqMult: 4.4,
    formantGainDb: 6.2,
    lowpassBase: 360,
    lowpassSpan: 1750,
    saturationDrive: 3.4,
    whineType: 'intake',
    whineBaseHz: 620,
    whineSpanHz: 2100,
    whineGain: 0.015,
    overrunCrackles: true,
    hasBlowOff: false,
    starterPitchHz: 210,
    starterRateSec: 0.062,
    hornHz: [622.25, 739.99],
  },
};

export interface DrivingAudioTelemetry {
  rpmNorm: number;
  speedMs: number;
  driftSlip: number;
  active: boolean;
  throttle?: number;
  surface?: SurfaceType;
  gear?: number;
  sirenOn?: boolean;
  turboBoost?: number;
}

export class CourtyardAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private masterVolume = 0.85;

  // Multi-layer engine synthesis
  private engineSub: OscillatorNode | null = null;
  private subGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private osc2Gain: GainNode | null = null;
  private engineOsc3: OscillatorNode | null = null;
  private osc3Gain: GainNode | null = null;
  private engineLfo: OscillatorNode | null = null;
  private engineLfoGain: GainNode | null = null;
  private exhaustNoiseSource: AudioBufferSourceNode | null = null;
  private exhaustNoiseFilter: BiquadFilterNode | null = null;
  private exhaustNoiseGain: GainNode | null = null;
  private turboWhineOsc: OscillatorNode | null = null;
  private turboWhineGain: GainNode | null = null;
  private engineShaper: WaveShaperNode | null = null;
  private engineLowpass: BiquadFilterNode | null = null;
  private engineFormant: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Horn & Police Siren
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenLfo: OscillatorNode | null = null;
  private sirenLfoGain: GainNode | null = null;
  private sirenGain: GainNode | null = null;

  // Ambient weather & living world soundscape
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainActive = false;

  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private birdCooldownSec = 1.8;

  // Tire screech, surface road noise & aero wind
  private noiseBuffer: AudioBuffer | null = null;
  private screechSource: AudioBufferSourceNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  private roadSource: AudioBufferSourceNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;

  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private engineRunning = false;
  private vehicleId: VehicleId = 'ferrari_458';
  private engineProfile: VehicleSpec['engineProfile'] = 'v8_exotic';
  private lastGear = 0;
  private prevThrottle = 0;
  private prevRpmNorm = 0;
  private prevBoost = 0;
  private lastBovTime = 0;
  private lastCrackleTime = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
  }

  public setVehicleAudio(id: VehicleId, profile?: VehicleSpec['engineProfile']): void {
    this.vehicleId = id;
    if (profile) this.engineProfile = profile;
    const recipe = VEHICLE_AUDIO_RECIPES[id];
    const now = this.ctx?.currentTime ?? 0;

    if (this.engineOsc1 && this.engineOsc2 && this.engineOsc3) {
      this.engineOsc1.type = recipe.osc1Type;
      this.engineOsc2.type = recipe.osc2Type;
      this.engineOsc3.type = recipe.osc3Type;
    }
    if (this.subGain && this.ctx) this.subGain.gain.setTargetAtTime(recipe.subGain, now, 0.05);
    if (this.osc2Gain && this.ctx) this.osc2Gain.gain.setTargetAtTime(recipe.osc2Gain, now, 0.05);
    if (this.osc3Gain && this.ctx) this.osc3Gain.gain.setTargetAtTime(recipe.osc3Gain, now, 0.05);
    if (this.engineShaper) {
      this.engineShaper.curve = this.createSaturationCurve(recipe.saturationDrive);
    }
    if (this.engineFormant && this.ctx) {
      this.engineFormant.gain.setTargetAtTime(recipe.formantGainDb, now, 0.05);
    }
    if (this.hornOsc1 && this.hornOsc2 && this.ctx) {
      this.hornOsc1.frequency.setTargetAtTime(recipe.hornHz[0], now, 0.02);
      this.hornOsc2.frequency.setTargetAtTime(recipe.hornHz[1], now, 0.02);
    }
  }

  public setEngineProfile(profile: VehicleSpec['engineProfile']): void {
    this.engineProfile = profile;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    const now = this.ctx?.currentTime ?? 0;
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(
        muted || !this.engineRunning ? 0 : 0.08 * this.masterVolume,
        now,
        0.06
      );
    }
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(
        muted || !this.rainActive ? 0 : 0.042 * this.masterVolume,
        now,
        0.15
      );
    }
    if (muted && this.ctx) {
      this.screechGain?.gain.setTargetAtTime(0, now, 0.04);
      this.roadGain?.gain.setTargetAtTime(0, now, 0.04);
      this.windGain?.gain.setTargetAtTime(0, now, 0.04);
      this.sirenGain?.gain.setTargetAtTime(0, now, 0.04);
      this.ambientGain?.gain.setTargetAtTime(0, now, 0.08);
      this.setHorn(false);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOrCreateNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    // Warm pink/brown-blended buffer prevents harsh metallic hiss while keeping crisp HF for wet spray
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.95 * b2 + w * 0.048;
      ch[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.18) * 1.45));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private createSaturationCurve(drive = 3.2): Float32Array<ArrayBuffer> {
    const samples = 256;
    const buf = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buf);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * drive);
    }
    return curve;
  }

  private ensureNoiseSources(ctx: AudioContext): void {
    if (this.screechSource) return;
    const buf = this.getOrCreateNoiseBuffer(ctx);

    // Dual-layer Tire Screech
    const sSrc = ctx.createBufferSource();
    sSrc.buffer = buf;
    sSrc.loop = true;
    this.screechFilter = ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 1420;
    this.screechFilter.Q.value = 6.2;
    this.screechGain = ctx.createGain();
    this.screechGain.gain.value = 0;
    sSrc.connect(this.screechFilter);
    this.screechFilter.connect(this.screechGain);
    this.screechGain.connect(ctx.destination);
    sSrc.start();
    this.screechSource = sSrc;

    // Surface Rolling Road Texture (Asphalt hum / Wet spray / Gravel crunch)
    const rSrc = ctx.createBufferSource();
    rSrc.buffer = buf;
    rSrc.loop = true;
    this.roadFilter = ctx.createBiquadFilter();
    this.roadFilter.type = 'bandpass';
    this.roadFilter.frequency.value = 260;
    this.roadFilter.Q.value = 0.85;
    this.roadGain = ctx.createGain();
    this.roadGain.gain.value = 0;
    rSrc.connect(this.roadFilter);
    this.roadFilter.connect(this.roadGain);
    this.roadGain.connect(ctx.destination);
    rSrc.start();
    this.roadSource = rSrc;

    // High-speed Aerodynamic Wind Rush
    const wSrc = ctx.createBufferSource();
    wSrc.buffer = buf;
    wSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 420;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(ctx.destination);
    wSrc.start();
    this.windSource = wSrc;

    // Environmental Living World Soundscape Bed
    const aSrc = ctx.createBufferSource();
    aSrc.buffer = buf;
    aSrc.loop = true;
    this.ambientFilter = ctx.createBiquadFilter();
    this.ambientFilter.type = 'bandpass';
    this.ambientFilter.frequency.value = 260;
    this.ambientFilter.Q.value = 0.65;
    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0;
    aSrc.connect(this.ambientFilter);
    this.ambientFilter.connect(this.ambientGain);
    this.ambientGain.connect(ctx.destination);
    aSrc.start();
    this.ambientSource = aSrc;
  }

  public startEngine(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureNoiseSources(ctx);
    const recipe = VEHICLE_AUDIO_RECIPES[this.vehicleId];

    if (!this.engineOsc1) {
      this.engineShaper = ctx.createWaveShaper();
      this.engineShaper.curve = this.createSaturationCurve(recipe.saturationDrive);
      this.engineShaper.oversample = '2x';

      this.engineFormant = ctx.createBiquadFilter();
      this.engineFormant.type = 'peaking';
      this.engineFormant.frequency.value = 320;
      this.engineFormant.Q.value = 1.65;
      this.engineFormant.gain.value = recipe.formantGainDb;

      this.engineLowpass = ctx.createBiquadFilter();
      this.engineLowpass.type = 'lowpass';
      this.engineLowpass.frequency.value = recipe.lowpassBase;
      this.engineLowpass.Q.value = 1.75;

      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineSub = ctx.createOscillator();
      this.engineSub.type = 'sine';
      this.engineSub.frequency.value = recipe.idleHz * recipe.subRatio;
      this.subGain = ctx.createGain();
      this.subGain.gain.value = recipe.subGain;

      this.engineOsc1 = ctx.createOscillator();
      this.engineOsc1.type = recipe.osc1Type;
      this.engineOsc1.frequency.value = recipe.idleHz;

      this.engineOsc2 = ctx.createOscillator();
      this.engineOsc2.type = recipe.osc2Type;
      this.engineOsc2.frequency.value = recipe.idleHz * recipe.osc2Ratio;
      this.osc2Gain = ctx.createGain();
      this.osc2Gain.gain.value = recipe.osc2Gain;

      this.engineOsc3 = ctx.createOscillator();
      this.engineOsc3.type = recipe.osc3Type;
      this.engineOsc3.frequency.value = recipe.idleHz * recipe.osc3Ratio;
      this.osc3Gain = ctx.createGain();
      this.osc3Gain.gain.value = recipe.osc3Gain;

      // Exhaust & intake mechanical air rasp noise layer
      const nBuf = this.getOrCreateNoiseBuffer(ctx);
      this.exhaustNoiseSource = ctx.createBufferSource();
      this.exhaustNoiseSource.buffer = nBuf;
      this.exhaustNoiseSource.loop = true;
      this.exhaustNoiseFilter = ctx.createBiquadFilter();
      this.exhaustNoiseFilter.type = 'bandpass';
      this.exhaustNoiseFilter.frequency.value = recipe.exhaustNoiseFreq;
      this.exhaustNoiseFilter.Q.value = recipe.exhaustNoiseQ;
      this.exhaustNoiseGain = ctx.createGain();
      this.exhaustNoiseGain.gain.value = recipe.exhaustNoiseGain;
      this.exhaustNoiseSource.connect(this.exhaustNoiseFilter);
      this.exhaustNoiseFilter.connect(this.exhaustNoiseGain);
      this.exhaustNoiseGain.connect(this.engineShaper);

      // Turbo / supercharger / intake induction whine layer
      this.turboWhineOsc = ctx.createOscillator();
      this.turboWhineOsc.type = 'sine';
      this.turboWhineOsc.frequency.value = 900;
      this.turboWhineGain = ctx.createGain();
      this.turboWhineGain.gain.value = 0;
      this.turboWhineOsc.connect(this.turboWhineGain);
      this.turboWhineGain.connect(ctx.destination);

      // Idle combustion pulse flutter LFO
      this.engineLfo = ctx.createOscillator();
      this.engineLfo.type = 'sine';
      this.engineLfo.frequency.value = recipe.lopeRateBase;
      this.engineLfoGain = ctx.createGain();
      this.engineLfoGain.gain.value = recipe.lopeDepth;
      this.engineLfo.connect(this.engineLfoGain);
      this.engineLfoGain.connect(this.engineGain.gain);

      this.engineSub.connect(this.subGain);
      this.subGain.connect(this.engineShaper);
      this.engineOsc1.connect(this.engineShaper);
      this.engineOsc2.connect(this.osc2Gain);
      this.osc2Gain.connect(this.engineShaper);
      this.engineOsc3.connect(this.osc3Gain);
      this.osc3Gain.connect(this.engineShaper);

      this.engineShaper.connect(this.engineFormant);
      this.engineFormant.connect(this.engineLowpass);
      this.engineLowpass.connect(this.engineGain);
      this.engineGain.connect(ctx.destination);

      this.engineSub.start();
      this.engineOsc1.start();
      this.engineOsc2.start();
      this.engineOsc3.start();
      this.exhaustNoiseSource.start();
      this.turboWhineOsc.start();
      this.engineLfo.start();
    }

    this.engineRunning = true;
    this.setVehicleAudio(this.vehicleId, this.engineProfile);
    this.playStarterCrank();
  }

  public stopEngine(): void {
    this.engineRunning = false;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.08);
    this.turboWhineGain?.gain.setTargetAtTime(0, now, 0.06);
    this.screechGain?.gain.setTargetAtTime(0, now, 0.05);
    this.roadGain?.gain.setTargetAtTime(0, now, 0.06);
    this.windGain?.gain.setTargetAtTime(0, now, 0.08);
    this.setSiren(false);
  }

  public updateDrivingAudio(telemetry: DrivingAudioTelemetry): void {
    const {
      rpmNorm,
      speedMs,
      driftSlip,
      active,
      throttle = 0,
      surface = 'asphalt',
      gear = 0,
      sirenOn = false,
      turboBoost = 0,
    } = telemetry;

    if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineSub || !this.engineGain || !this.engineLowpass) {
      return;
    }

    const now = this.ctx.currentTime;
    const recipe = VEHICLE_AUDIO_RECIPES[this.vehicleId];
    const rpmCurve = Math.pow(Math.max(0, Math.min(1, rpmNorm)), 0.92);
    const baseFreq = recipe.idleHz + rpmCurve * (recipe.redlineHz - recipe.idleHz);

    this.engineSub.frequency.setTargetAtTime(Math.max(16, baseFreq * recipe.subRatio), now, 0.04);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * recipe.osc2Ratio, now, 0.04);
    this.engineOsc3?.frequency.setTargetAtTime(baseFreq * recipe.osc3Ratio, now, 0.04);

    if (this.exhaustNoiseFilter && this.exhaustNoiseGain) {
      this.exhaustNoiseFilter.frequency.setTargetAtTime(
        recipe.exhaustNoiseFreq + rpmNorm * 460 + throttle * 180,
        now,
        0.05
      );
      this.exhaustNoiseFilter.Q.setTargetAtTime(recipe.exhaustNoiseQ, now, 0.06);
      this.exhaustNoiseGain.gain.setTargetAtTime(
        recipe.exhaustNoiseGain * (0.65 + throttle * 0.55 + rpmNorm * 0.35),
        now,
        0.05
      );
    }

    if (this.engineLfo && this.engineLfoGain) {
      const lopeRate = recipe.lopeRateBase + rpmNorm * 16;
      this.engineLfo.frequency.setTargetAtTime(lopeRate, now, 0.06);
      const lopeDepth =
        active && !this.muted ? (1 - rpmNorm * 0.65) * recipe.lopeDepth * this.masterVolume : 0;
      this.engineLfoGain.gain.setTargetAtTime(lopeDepth, now, 0.06);
    }

    const filterCutoff = recipe.lowpassBase + rpmNorm * recipe.lowpassSpan + throttle * 280;
    this.engineLowpass.frequency.setTargetAtTime(Math.min(5400, filterCutoff), now, 0.045);
    if (this.engineFormant) {
      this.engineFormant.frequency.setTargetAtTime(Math.min(2200, baseFreq * recipe.formantFreqMult), now, 0.06);
    }

    const volScale = this.muted || !active ? 0 : this.masterVolume;
    const loadVol = 0.05 + rpmNorm * 0.048 + throttle * 0.025;
    this.engineGain.gain.setTargetAtTime(loadVol * volScale, now, 0.055);

    if (this.turboWhineOsc && this.turboWhineGain) {
      if (recipe.whineType === 'none' || !active || this.muted) {
        this.turboWhineGain.gain.setTargetAtTime(0, now, 0.05);
      } else {
        const whineStrength =
          recipe.whineType === 'turbo'
            ? turboBoost
            : recipe.whineType === 'supercharger'
              ? rpmNorm * (0.4 + throttle * 0.6)
              : Math.max(0, (rpmNorm - 0.42) * 1.7) * (0.4 + throttle * 0.6);
        this.turboWhineOsc.frequency.setTargetAtTime(
          recipe.whineBaseHz + Math.max(rpmNorm, turboBoost) * recipe.whineSpanHz,
          now,
          0.05
        );
        this.turboWhineGain.gain.setTargetAtTime(whineStrength * recipe.whineGain * this.masterVolume, now, 0.06);
      }
    }

    // Gearshift exhaust pop, turbo blow-off valve, & sporty overrun crackles
    if (active && !this.muted) {
      if (gear > this.lastGear && this.lastGear >= 1 && throttle > 0.3) {
        this.playGearShiftPop(recipe.overrunCrackles);
      }
      if (
        recipe.hasBlowOff &&
        this.prevThrottle > 0.52 &&
        throttle < 0.15 &&
        this.prevBoost > 0.38 &&
        now - this.lastBovTime > 0.65
      ) {
        this.lastBovTime = now;
        this.playTurboBlowOff();
      }
      if (
        recipe.overrunCrackles &&
        this.prevThrottle > 0.45 &&
        throttle < 0.12 &&
        this.prevRpmNorm > 0.52 &&
        now - this.lastCrackleTime > 0.75
      ) {
        this.lastCrackleTime = now;
        this.playOverrunCrackle();
      }
    }
    this.lastGear = gear;
    this.prevThrottle = throttle;
    this.prevRpmNorm = rpmNorm;
    this.prevBoost = turboBoost;

    // Multi-surface Rolling Tire Road Bed
    const absSpeed = Math.abs(speedMs);
    if (this.roadGain && this.roadFilter) {
      const roadSpeedNorm = Math.min(1, absSpeed / 40);
      let freq = 240;
      let q = 0.8;
      let gainScale = 0.028;
      if (surface === 'wet_asphalt') {
        freq = 1650;
        q = 0.9;
        gainScale = 0.048;
      } else if (surface === 'gravel' || surface === 'dirt') {
        freq = 640;
        q = 1.4;
        gainScale = 0.046;
      } else if (surface === 'sand' || surface === 'grass') {
        freq = 360;
        q = 1.1;
        gainScale = 0.036;
      }
      this.roadFilter.frequency.setTargetAtTime(freq + roadSpeedNorm * 220, now, 0.08);
      this.roadFilter.Q.setTargetAtTime(q, now, 0.08);
      const roadVol = active && !this.muted && absSpeed > 1.2 ? roadSpeedNorm * gainScale * this.masterVolume : 0;
      this.roadGain.gain.setTargetAtTime(roadVol, now, 0.08);
    }

    // Tire Screech (higher pitch on dry asphalt, muffled skid on dirt/wet)
    if (this.screechGain && this.screechFilter) {
      const screechFreq = surface === 'wet_asphalt' ? 980 : surface === 'gravel' || surface === 'dirt' ? 620 : 1480;
      this.screechFilter.frequency.setTargetAtTime(screechFreq + driftSlip * 260, now, 0.05);
      const screechScale = surface === 'gravel' || surface === 'dirt' || surface === 'sand' ? 0.032 : 0.062;
      const screechVol = active && !this.muted ? Math.min(screechScale, driftSlip * screechScale) * this.masterVolume : 0;
      this.screechGain.gain.setTargetAtTime(screechVol, now, 0.04);
    }

    // High-speed Aerodynamic Wind
    if (this.windGain && this.windFilter) {
      const speedNorm = Math.max(0, (absSpeed - 15) / 52);
      this.windFilter.frequency.setTargetAtTime(340 + speedNorm * 620, now, 0.1);
      const windVol = active && !this.muted ? Math.min(0.052, speedNorm * 0.052) * this.masterVolume : 0;
      this.windGain.gain.setTargetAtTime(windVol, now, 0.1);
    }

    this.setSiren(active && sirenOn);
  }

  public updateEnvironmentAmbience(
    dt: number,
    regionId: RegionId,
    isPlaying: boolean,
    timeOfDay: TimeOfDayPreset
  ): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || !isPlaying) {
      if (this.ambientGain && ctx) {
        this.ambientGain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      }
      return;
    }

    this.ensureNoiseSources(ctx);
    const now = ctx.currentTime;
    let ambFreq = 260;
    let ambQ = 0.7;
    let ambVol = 0.018;

    if (regionId === 'coastal' || regionId === 'port') {
      ambFreq = 380 + Math.sin(now * 0.38) * 140;
      ambQ = 0.9;
      ambVol = 0.032; // Ocean wave surf swells
    } else if (regionId === 'mountain' || regionId === 'desert') {
      ambFreq = 460 + Math.sin(now * 0.55) * 180;
      ambQ = 1.2;
      ambVol = 0.026; // Open canyon / desert breeze
    } else if (regionId === 'forest' || regionId === 'countryside') {
      ambFreq = 540;
      ambQ = 0.65;
      ambVol = 0.02; // Leafy wind rustle
    } else if (regionId === 'mafi_urmia' || regionId === 'downtown' || regionId === 'commercial') {
      ambFreq = 220;
      ambQ = 0.6;
      ambVol = 0.022; // Distant lively city & Shahar Chay murmur
    }

    if (this.ambientFilter && this.ambientGain) {
      this.ambientFilter.frequency.setTargetAtTime(ambFreq, now, 0.25);
      this.ambientFilter.Q.setTargetAtTime(ambQ, now, 0.25);
      this.ambientGain.gain.setTargetAtTime(ambVol * this.masterVolume, now, 0.3);
    }

    // Occasional daylight songbird chirps in Mafi/Niayesh Park, Forest, Countryside & Suburban
    const hasBirds =
      timeOfDay !== 'night' &&
      (regionId === 'mafi_urmia' ||
        regionId === 'forest' ||
        regionId === 'countryside' ||
        regionId === 'suburban' ||
        regionId === 'old_residential');
    if (hasBirds) {
      this.birdCooldownSec -= dt;
      if (this.birdCooldownSec <= 0) {
        this.birdCooldownSec = 2.6 + Math.random() * 4.2;
        this.triggerAmbientBird();
      }
    }
  }

  private triggerAmbientBird(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < notes; i++) {
      const start = now + i * 0.095;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const baseF = 2400 + Math.random() * 1400;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseF, start);
      osc.frequency.exponentialRampToValueAtTime(baseF * 1.28, start + 0.045);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.92, start + 0.08);
      gain.gain.setValueAtTime(0.0005, start);
      gain.gain.linearRampToValueAtTime(0.011 * this.masterVolume, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0004, start + 0.082);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.085);
    }
  }

  private playGearShiftPop(sporty: boolean): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(sporty ? 145 : 95, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.08);
    gain.gain.setValueAtTime((sporty ? 0.07 : 0.035) * this.masterVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private playTurboBlowOff(): void {
    if (!this.ctx || this.muted) return;
    const buf = this.getOrCreateNoiseBuffer(this.ctx);
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3400, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.16);
    filter.Q.value = 3.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.032 * this.masterVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.18);
  }

  public playLandingThud(airtimeSec: number): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(76, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.16);
    const amp = Math.min(0.18, 0.06 + airtimeSec * 0.1);
    gain.gain.setValueAtTime(amp * this.masterVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playCrashImpact(intensity: number): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || intensity < 0.08) return;
    const now = ctx.currentTime;

    // Low structural thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.2);
    gain.gain.setValueAtTime(Math.min(0.24, intensity * 0.24) * this.masterVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);

    // Metallic crunch noise burst
    const buf = this.getOrCreateNoiseBuffer(ctx);
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = buf;
    const nFilt = ctx.createBiquadFilter();
    nFilt.type = 'bandpass';
    nFilt.frequency.setValueAtTime(1350, now);
    nFilt.Q.value = 1.1;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(Math.min(0.16, intensity * 0.16) * this.masterVolume, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    nSrc.connect(nFilt);
    nFilt.connect(nGain);
    nGain.connect(ctx.destination);
    nSrc.start(now);
    nSrc.stop(now + 0.18);
  }

  private playOverrunCrackle(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const pops = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < pops; i++) {
      const t = now + i * (0.065 + Math.random() * 0.055);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160 + Math.random() * 75, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.055);
      gain.gain.setValueAtTime(0.042 * this.masterVolume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.065);
    }
  }

  private playStarterCrank(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const recipe = VEHICLE_AUDIO_RECIPES[this.vehicleId];
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + i * recipe.starterRateSec;
      osc.frequency.setValueAtTime(recipe.starterPitchHz + i * 14, t);
      osc.frequency.exponentialRampToValueAtTime(recipe.starterPitchHz * 0.62, t + recipe.starterRateSec * 0.8);
      gain.gain.setValueAtTime(0.055 * this.masterVolume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + recipe.starterRateSec * 0.86);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + recipe.starterRateSec * 0.9);
    }
  }

  public playDoorSound(open: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    if (open) {
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.09);
    } else {
      osc.frequency.setValueAtTime(132, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.14);
    }
    gain.gain.setValueAtTime(0.14 * this.masterVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playFootstep(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const pitchJitter = 0.92 + Math.random() * 0.16;
    osc.frequency.setValueAtTime(115 * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(52 * pitchJitter, now + 0.065);
    gain.gain.setValueAtTime(0.055 * this.masterVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.03);
    gain.gain.setValueAtTime(0.04 * this.masterVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playCheckpointChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.08 * this.masterVolume, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.24);
    });
  }

  public setRain(active: boolean): void {
    this.rainActive = active;
    if (!active) {
      if (this.rainGain && this.ctx) {
        this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.rainSource) {
      const buf = this.getOrCreateNoiseBuffer(ctx);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1180;
      filter.Q.value = 0.65;

      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;

      src.connect(filter);
      filter.connect(this.rainGain);
      this.rainGain.connect(ctx.destination);
      src.start();
      this.rainSource = src;
    }

    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(
        this.muted ? 0 : 0.042 * this.masterVolume,
        ctx.currentTime,
        0.2
      );
    }
  }

  public setSiren(active: boolean): void {
    if (!active || this.muted) {
      if (this.sirenGain && this.ctx) {
        this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (!this.sirenOsc) {
      this.sirenOsc = ctx.createOscillator();
      this.sirenOsc.type = 'sawtooth';
      this.sirenOsc.frequency.value = 820;

      this.sirenLfo = ctx.createOscillator();
      this.sirenLfo.type = 'sine';
      this.sirenLfo.frequency.value = 1.35;

      this.sirenLfoGain = ctx.createGain();
      this.sirenLfoGain.gain.value = 240;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 950;
      filter.Q.value = 1.4;

      this.sirenGain = ctx.createGain();
      this.sirenGain.gain.value = 0;

      this.sirenLfo.connect(this.sirenLfoGain);
      this.sirenLfoGain.connect(this.sirenOsc.frequency);
      this.sirenOsc.connect(filter);
      filter.connect(this.sirenGain);
      this.sirenGain.connect(ctx.destination);

      this.sirenOsc.start();
      this.sirenLfo.start();
    }

    if (this.sirenGain) {
      this.sirenGain.gain.setTargetAtTime(0.048 * this.masterVolume, now, 0.05);
    }
  }

  public setHorn(active: boolean): void {
    if (!active || this.muted) {
      if (this.hornGain && this.ctx) {
        this.hornGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const [h1, h2] = VEHICLE_AUDIO_RECIPES[this.vehicleId].hornHz;

    if (!this.hornGain) {
      this.hornGain = ctx.createGain();
      this.hornGain.gain.value = 0;

      this.hornOsc1 = ctx.createOscillator();
      this.hornOsc1.type = 'sawtooth';
      this.hornOsc1.frequency.value = h1;

      this.hornOsc2 = ctx.createOscillator();
      this.hornOsc2.type = 'sawtooth';
      this.hornOsc2.frequency.value = h2;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;

      this.hornOsc1.connect(filter);
      this.hornOsc2.connect(filter);
      filter.connect(this.hornGain);
      this.hornGain.connect(ctx.destination);

      this.hornOsc1.start();
      this.hornOsc2.start();
    } else if (this.hornOsc1 && this.hornOsc2) {
      this.hornOsc1.frequency.setTargetAtTime(h1, now, 0.015);
      this.hornOsc2.frequency.setTargetAtTime(h2, now, 0.015);
    }
    this.hornGain.gain.setTargetAtTime(0.068 * this.masterVolume, now, 0.02);
  }

  public dispose(): void {
    try {
      this.engineSub?.stop();
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.engineOsc3?.stop();
      this.exhaustNoiseSource?.stop();
      this.turboWhineOsc?.stop();
      this.engineLfo?.stop();
      this.hornOsc1?.stop();
      this.hornOsc2?.stop();
      this.sirenOsc?.stop();
      this.sirenLfo?.stop();
      this.rainSource?.stop();
      this.ambientSource?.stop();
      this.screechSource?.stop();
      this.roadSource?.stop();
      this.windSource?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
  }
}
