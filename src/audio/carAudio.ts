import type { VehicleSpec } from '../types/game';

export class CourtyardAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private masterVolume = 0.85;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private engineRunning = false;
  private engineProfile: VehicleSpec['engineProfile'] = 'v8_exotic';

  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainActive = false;

  private screechSource: AudioBufferSourceNode | null = null;
  private screechGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
  }

  public setEngineProfile(profile: VehicleSpec['engineProfile']): void {
    this.engineProfile = profile;
    if (this.engineOsc1 && this.engineOsc2) {
      this.engineOsc1.type = profile === 'sportbike' ? 'sawtooth' : profile === 'v8_truck' ? 'sawtooth' : 'sawtooth';
      this.engineOsc2.type = profile === 'v8_exotic' ? 'sawtooth' : 'triangle';
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(muted || !this.engineRunning ? 0 : 0.08 * this.masterVolume, this.ctx.currentTime, 0.06);
    }
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(muted || !this.rainActive ? 0 : 0.035 * this.masterVolume, this.ctx.currentTime, 0.15);
    }
    if (this.screechGain && this.ctx && muted) {
      this.screechGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    if (this.windGain && this.ctx && muted) {
      this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    if (muted) this.setHorn(false);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public startEngine(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.engineOsc1) {
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 190;
      this.engineFilter.Q.value = 2.4;

      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc1 = ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 38;

      this.engineOsc2 = ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 76;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(ctx.destination);

      this.engineOsc1.start();
      this.engineOsc2.start();
    }

    if (!this.screechSource) {
      const bufSize = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

      const sSrc = ctx.createBufferSource();
      sSrc.buffer = buffer;
      sSrc.loop = true;
      const sFilter = ctx.createBiquadFilter();
      sFilter.type = 'bandpass';
      sFilter.frequency.value = 1480;
      sFilter.Q.value = 5.5;
      this.screechGain = ctx.createGain();
      this.screechGain.gain.value = 0;
      sSrc.connect(sFilter);
      sFilter.connect(this.screechGain);
      this.screechGain.connect(ctx.destination);
      sSrc.start();
      this.screechSource = sSrc;

      const wSrc = ctx.createBufferSource();
      wSrc.buffer = buffer;
      wSrc.loop = true;
      const wFilter = ctx.createBiquadFilter();
      wFilter.type = 'lowpass';
      wFilter.frequency.value = 420;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      wSrc.connect(wFilter);
      wFilter.connect(this.windGain);
      this.windGain.connect(ctx.destination);
      wSrc.start();
      this.windSource = wSrc;
    }

    this.engineRunning = true;
    this.playStarterCrank();
  }

  public stopEngine(): void {
    this.engineRunning = false;
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
    if (this.screechGain && this.ctx) {
      this.screechGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    if (this.windGain && this.ctx) {
      this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  public updateDrivingAudio(rpmNorm: number, speedMs: number, driftSlip: number, active: boolean): void {
    if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineGain || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const mult =
      this.engineProfile === 'sportbike'
        ? 1.75
        : this.engineProfile === 'v8_exotic'
          ? 1.25
          : this.engineProfile === 'v8_truck'
            ? 0.78
            : this.engineProfile === 'rally_turbo'
              ? 1.12
              : 1.0;

    const baseFreq = (32 + rpmNorm * 86) * mult;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * (this.engineProfile === 'v8_exotic' ? 1.5 : 2.01), now, 0.05);
    this.engineFilter.frequency.setTargetAtTime((160 + rpmNorm * 420) * mult, now, 0.05);

    const volScale = this.muted || !active ? 0 : this.masterVolume;
    this.engineGain.gain.setTargetAtTime((0.052 + rpmNorm * 0.055) * volScale, now, 0.08);

    if (this.screechGain) {
      const screechVol = active && !this.muted ? Math.min(0.055, driftSlip * 0.055) * this.masterVolume : 0;
      this.screechGain.gain.setTargetAtTime(screechVol, now, 0.04);
    }
    if (this.windGain) {
      const speedNorm = Math.max(0, (Math.abs(speedMs) - 18) / 50);
      const windVol = active && !this.muted ? Math.min(0.045, speedNorm * 0.045) * this.masterVolume : 0;
      this.windGain.gain.setTargetAtTime(windVol, now, 0.1);
    }
  }

  public playCrashImpact(intensity: number): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || intensity < 0.08) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.18);
    gain.gain.setValueAtTime(Math.min(0.22, intensity * 0.22) * this.masterVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  private playStarterCrank(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110 + i * 12, now + i * 0.09);
      osc.frequency.exponentialRampToValueAtTime(75, now + i * 0.09 + 0.07);
      gain.gain.setValueAtTime(0.06 * this.masterVolume, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.085);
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
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
    } else {
      osc.frequency.setValueAtTime(130, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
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
      const bufSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.96 * b0 + white * 0.04;
        data[i] = b0 * 1.8 + white * 0.14;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      filter.Q.value = 0.6;

      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;

      src.connect(filter);
      filter.connect(this.rainGain);
      this.rainGain.connect(ctx.destination);
      src.start();
      this.rainSource = src;
    }

    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(this.muted ? 0 : 0.035 * this.masterVolume, ctx.currentTime, 0.2);
    }
  }

  public setHorn(active: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (active && !this.muted) {
      if (!this.hornGain) {
        this.hornGain = ctx.createGain();
        this.hornGain.gain.value = 0;

        this.hornOsc1 = ctx.createOscillator();
        this.hornOsc1.type = 'sawtooth';
        this.hornOsc1.frequency.value = 392;

        this.hornOsc2 = ctx.createOscillator();
        this.hornOsc2.type = 'sawtooth';
        this.hornOsc2.frequency.value = 493.88;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1400;

        this.hornOsc1.connect(filter);
        this.hornOsc2.connect(filter);
        filter.connect(this.hornGain);
        this.hornGain.connect(ctx.destination);

        this.hornOsc1.start();
        this.hornOsc2.start();
      }
      this.hornGain.gain.setTargetAtTime(0.065 * this.masterVolume, now, 0.02);
    } else if (this.hornGain) {
      this.hornGain.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  public dispose(): void {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.hornOsc1?.stop();
      this.hornOsc2?.stop();
      this.rainSource?.stop();
      this.screechSource?.stop();
      this.windSource?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
  }
}
