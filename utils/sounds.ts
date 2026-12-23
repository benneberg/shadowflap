import { EchoEngine, EchoStateVector } from './echoEngine';

const MUTE_KEY = 'shadow_flap_muted';
const VOLUME_KEY = 'shadow_flap_volume';

export class SoundManager {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private echo: EchoEngine;
  private muted = false;
  private volume = 0.7;

  constructor() {
    this.echo = new EchoEngine();
    if (typeof window !== 'undefined') {
      try {
        this.muted = localStorage.getItem(MUTE_KEY) === 'true';
        const savedVol = localStorage.getItem(VOLUME_KEY);
        if (savedVol !== null) {
          const parsed = parseFloat(savedVol);
          if (Number.isFinite(parsed)) {
            this.volume = Math.max(0, Math.min(1, parsed));
          }
        }
      } catch {
        // Ignore storage restrictions
      }
    }
    this.echo.setMuted(this.muted);
    this.echo.setVolume(this.volume);
  }

  private init(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.muted ? 0 : this.volume;
      this.sfxGain.connect(this.ctx.destination);
      this.echo.attachContext(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    this.echo.setMuted(muted);
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
    try {
      localStorage.setItem(MUTE_KEY, String(muted));
    } catch {
      // Ignore storage errors
    }
  }

  public toggleMute(): boolean {
    const next = !this.muted;
    this.setMuted(next);
    return next;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    this.echo.setVolume(this.volume);
    if (this.sfxGain && this.ctx && !this.muted) {
      this.sfxGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
    try {
      localStorage.setItem(VOLUME_KEY, this.volume.toFixed(2));
    } catch {
      // Ignore storage errors
    }
  }

  public getCurrentSeed(): string {
    return this.echo.seed;
  }

  public playFlap() {
    if (this.muted) return;
    const ctx = this.init();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playScore(multiplier = 1) {
    if (this.muted) return;
    const ctx = this.init();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const baseFreq = multiplier >= 5 ? 987.77 : multiplier >= 3 ? 880 : 740;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.35, now + 0.1);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
    this.echo.triggerEvent('obstaclePassed', { intensity: Math.min(1, 0.4 + multiplier * 0.12) });
  }

  public playPortalShift() {
    if (this.muted) return;
    this.init();
    this.echo.triggerEvent('portal', { intensity: 0.9 });
  }

  public playNearMiss() {
    if (this.muted) return;
    this.init();
    this.echo.triggerEvent('nearMiss', { intensity: 0.8 });
  }

  public playHit(isFatal = false) {
    if (this.muted) return;
    const ctx = this.init();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(isFatal ? 110 : 140, now);
    osc.frequency.linearRampToValueAtTime(24, now + (isFatal ? 0.5 : 0.28));
    gain.gain.setValueAtTime(isFatal ? 0.35 : 0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isFatal ? 0.52 : 0.3));
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (isFatal ? 0.55 : 0.32));
    this.echo.triggerEvent(isFatal ? 'gameOver' : 'collision', { intensity: isFatal ? 1.0 : 0.75 });
  }

  public playPowerUp() {
    if (this.muted) return;
    const ctx = this.init();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.045);
      gain.gain.setValueAtTime(0.14, now + idx * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.15);
    });
  }

  public playShieldBreak() {
    if (this.muted) return;
    const ctx = this.init();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.3);
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playStarCollect() {
    if (this.muted) return;
    const ctx = this.init();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(1820, now + 0.14);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playSlowMo() {
    if (this.muted) return;
    const ctx = this.init();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.4);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public updateAtmosphere(state: Partial<EchoStateVector>) {
    this.echo.setState(state);
  }

  public startBackgroundMusic(seed?: string) {
    this.init();
    const chosenSeed = seed || `sf-${Math.floor(100 + Math.random() * 899)}`;
    this.echo.start(chosenSeed);
    this.echo.triggerEvent('newGame', { seed: chosenSeed });
  }

  public pauseBackgroundMusic() {
    this.echo.stop(true);
  }

  public resumeBackgroundMusic() {
    if (!this.muted) {
      this.init();
      this.echo.start();
    }
  }

  public stopBackgroundMusic() {
    this.echo.stop(true);
  }
}

export const sounds = new SoundManager();
