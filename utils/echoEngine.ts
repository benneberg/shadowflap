export interface EchoSynthParams {
  baseFreq: number;
  osc1Type: OscillatorType;
  osc2Type: OscillatorType;
  detuneSpread: number;
  subLevel: number;
  fmRatio: number;
  fmDepth: number;
  noiseLevel: number;
}

export interface EchoFilterParams {
  cutoff: number;
  resonance: number;
  noiseCutoff: number;
  noiseQ: number;
}

export interface EchoModulationParams {
  lfoRate: number;
  lfoDepth: number;
  driftSpeed: number;
  stereoWidth: number;
}

export interface EchoFxParams {
  delayTime: number;
  delayFeedback: number;
  delayMix: number;
  reverbMix: number;
  drive: number;
}

export interface EchoParams {
  synth: EchoSynthParams;
  filter: EchoFilterParams;
  modulation: EchoModulationParams;
  fx: EchoFxParams;
}

export interface EchoStateVector {
  tension: number;
  instability: number;
  progression: number;
  proximity: number;
}

export type EchoEventType =
  | 'newGame'
  | 'portal'
  | 'approachingObstacle'
  | 'obstaclePassed'
  | 'nearMiss'
  | 'collision'
  | 'gameOver';

export interface EchoPreset {
  name: string;
  version: string;
  seed: string;
  synth: EchoSynthParams;
  filter: EchoFilterParams;
  modulation: EchoModulationParams;
  fx: EchoFxParams;
}

/** Deterministic string-hashed Mulberry32 PRNG */
export function createEchoPRNG(seedStr: string): () => number {
  const normalized = String(seedStr || 'shadow-409');
  let h = 1779033703 ^ normalized.length;
  for (let i = 0; i < normalized.length; i++) {
    h = Math.imul(h ^ normalized.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = (h ^ (h >>> 16)) >>> 0;
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export const ECHO_FACTORY_PRESETS: EchoPreset[] = [
  {
    name: 'Subterranean Reactor',
    version: '1.0',
    seed: 'shadow-409',
    synth: { baseFreq: 55, osc1Type: 'sawtooth', osc2Type: 'triangle', detuneSpread: 14, subLevel: 0.45, fmRatio: 1.41, fmDepth: 18, noiseLevel: 0.25 },
    filter: { cutoff: 320, resonance: 4.2, noiseCutoff: 680, noiseQ: 6.5 },
    modulation: { lfoRate: 0.12, lfoDepth: 140, driftSpeed: 0.35, stereoWidth: 0.6 },
    fx: { delayTime: 0.42, delayFeedback: 0.48, delayMix: 0.32, reverbMix: 0.45, drive: 0.2 }
  },
  {
    name: 'Rusted Monolith',
    version: '1.0',
    seed: 'monolith-88',
    synth: { baseFreq: 41.2, osc1Type: 'sawtooth', osc2Type: 'square', detuneSpread: 26, subLevel: 0.6, fmRatio: 2.13, fmDepth: 48, noiseLevel: 0.35 },
    filter: { cutoff: 210, resonance: 7.5, noiseCutoff: 1120, noiseQ: 9.2 },
    modulation: { lfoRate: 0.07, lfoDepth: 220, driftSpeed: 0.55, stereoWidth: 0.75 },
    fx: { delayTime: 0.58, delayFeedback: 0.62, delayMix: 0.4, reverbMix: 0.6, drive: 0.42 }
  },
  {
    name: 'Abyssal Pressure',
    version: '1.0',
    seed: 'abyss-12',
    synth: { baseFreq: 36.7, osc1Type: 'triangle', osc2Type: 'sawtooth', detuneSpread: 19, subLevel: 0.8, fmRatio: 0.5, fmDepth: 12, noiseLevel: 0.18 },
    filter: { cutoff: 145, resonance: 3.4, noiseCutoff: 340, noiseQ: 4.5 },
    modulation: { lfoRate: 0.05, lfoDepth: 95, driftSpeed: 0.25, stereoWidth: 0.5 },
    fx: { delayTime: 0.72, delayFeedback: 0.54, delayMix: 0.36, reverbMix: 0.7, drive: 0.3 }
  }
];

interface EchoNodes {
  osc1: OscillatorNode;
  osc2: OscillatorNode;
  subOsc: OscillatorNode;
  fmOsc: OscillatorNode;
  osc1Gain: GainNode;
  osc2Gain: GainNode;
  subGain: GainNode;
  fmGain: GainNode;
  mainFilter: BiquadFilterNode;
  noiseSource: AudioBufferSourceNode;
  noiseFilter: BiquadFilterNode;
  noiseGain: GainNode;
  lfoFilter: OscillatorNode;
  lfoFilterGain: GainNode;
  lfoPan: OscillatorNode;
  lfoPanGain: GainNode;
  voiceBus: GainNode;
  panner: StereoPannerNode | GainNode;
  delayNode: DelayNode;
  delayFilter: BiquadFilterNode;
  delayFeedback: GainNode;
  delayWet: GainNode;
  convolver: ConvolverNode;
  reverbWet: GainNode;
  shaper: WaveShaperNode;
  compressor: DynamicsCompressorNode;
  masterGain: GainNode;
}

/**
 * Reusable zero-dependency procedural Web Audio atmosphere engine.
 * Shares an optional external AudioContext so SFX and ambience share one limiter/context.
 */
export class EchoEngine {
  private ctx: AudioContext | null = null;
  private ownsContext = false;
  private nodes: EchoNodes | null = null;
  private driftTimer: ReturnType<typeof setInterval> | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;
  private recoveryTimer: ReturnType<typeof setTimeout> | null = null;
  private visibilityHandler: (() => void) | null = null;

  public isRunning = false;
  public seed = 'shadow-409';
  private prng = createEchoPRNG(this.seed);
  private masterVolume = 0.28;
  private muted = false;

  public state: EchoStateVector = {
    tension: 0.2,
    instability: 0.25,
    progression: 0.1,
    proximity: 0.0
  };

  public params: EchoParams = structuredClone({
    synth: ECHO_FACTORY_PRESETS[0].synth,
    filter: ECHO_FACTORY_PRESETS[0].filter,
    modulation: ECHO_FACTORY_PRESETS[0].modulation,
    fx: ECHO_FACTORY_PRESETS[0].fx
  });

  private driftOffsets = {
    detune: 0,
    cutoffFactor: 1,
    noiseFactor: 1,
    fmAdd: 0
  };

  constructor(externalContext?: AudioContext) {
    if (externalContext) {
      this.ctx = externalContext;
      this.ownsContext = false;
    }
    this.bindLifecycle();
  }

  public attachContext(ctx: AudioContext) {
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    this.ownsContext = false;
    if (!this.nodes) {
      this.buildGraph();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.ownsContext = true;
    }
    if (!this.nodes) {
      this.buildGraph();
    }
    return this.ctx;
  }

  private buildGraph() {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const fmOsc = ctx.createOscillator();

    osc1.type = this.params.synth.osc1Type;
    osc2.type = this.params.synth.osc2Type;
    subOsc.type = 'sine';
    fmOsc.type = 'sine';

    const osc1Gain = ctx.createGain();
    const osc2Gain = ctx.createGain();
    const subGain = ctx.createGain();
    const fmGain = ctx.createGain();

    osc1Gain.gain.value = 0.35;
    osc2Gain.gain.value = 0.35;
    subGain.gain.value = this.params.synth.subLevel * 0.5;
    fmGain.gain.value = this.params.synth.fmDepth;

    fmOsc.connect(fmGain);
    fmGain.connect(osc1.frequency);
    fmGain.connect(osc2.frequency);

    const mainFilter = ctx.createBiquadFilter();
    mainFilter.type = 'lowpass';
    mainFilter.frequency.value = this.params.filter.cutoff;
    mainFilter.Q.value = this.params.filter.resonance;

    osc1.connect(osc1Gain);
    osc2.connect(osc2Gain);
    subOsc.connect(subGain);

    osc1Gain.connect(mainFilter);
    osc2Gain.connect(mainFilter);
    subGain.connect(mainFilter);

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = this.createBrownNoiseBuffer(ctx, 5.0);
    noiseSource.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = this.params.filter.noiseCutoff;
    noiseFilter.Q.value = this.params.filter.noiseQ;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = this.params.synth.noiseLevel * 0.4;

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);

    const lfoFilter = ctx.createOscillator();
    const lfoFilterGain = ctx.createGain();
    lfoFilter.type = 'sine';
    lfoFilter.frequency.value = this.params.modulation.lfoRate;
    lfoFilterGain.gain.value = this.params.modulation.lfoDepth;
    lfoFilter.connect(lfoFilterGain);
    lfoFilterGain.connect(mainFilter.frequency);

    const lfoPan = ctx.createOscillator();
    const lfoPanGain = ctx.createGain();
    lfoPan.type = 'triangle';
    lfoPan.frequency.value = 0.07;
    lfoPanGain.gain.value = this.params.modulation.stereoWidth * 0.7;

    const voiceBus = ctx.createGain();
    voiceBus.gain.value = 0.85;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : ctx.createGain();
    if ('pan' in panner) {
      lfoPan.connect(lfoPanGain);
      lfoPanGain.connect(panner.pan);
    }

    mainFilter.connect(voiceBus);
    noiseGain.connect(voiceBus);
    voiceBus.connect(panner);

    const delayNode = ctx.createDelay(2.0);
    delayNode.delayTime.value = this.params.fx.delayTime;

    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1400;

    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = this.params.fx.delayFeedback;

    const delayWet = ctx.createGain();
    delayWet.gain.value = this.params.fx.delayMix;

    panner.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(delayWet);

    const convolver = ctx.createConvolver();
    convolver.buffer = this.createDarkReverbIR(ctx, 2.8, 2.8);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = this.params.fx.reverbMix;

    panner.connect(convolver);
    convolver.connect(reverbWet);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.makeSoftClipCurve(this.params.fx.drive);
    shaper.oversample = '2x';

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, now);
    compressor.knee.setValueAtTime(10, now);
    compressor.ratio.setValueAtTime(12, now);
    compressor.attack.setValueAtTime(0.003, now);
    compressor.release.setValueAtTime(0.18, now);

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    panner.connect(shaper);
    delayWet.connect(shaper);
    reverbWet.connect(shaper);

    shaper.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    subOsc.start(now);
    fmOsc.start(now);
    noiseSource.start(now);
    lfoFilter.start(now);
    lfoPan.start(now);

    this.nodes = {
      osc1, osc2, subOsc, fmOsc,
      osc1Gain, osc2Gain, subGain, fmGain,
      mainFilter, noiseSource, noiseFilter, noiseGain,
      lfoFilter, lfoFilterGain, lfoPan, lfoPanGain,
      voiceBus, panner,
      delayNode, delayFilter, delayFeedback, delayWet,
      convolver, reverbWet,
      shaper, compressor, masterGain
    };

    this.applyParameters(0.05);
  }

  private createBrownNoiseBuffer(ctx: AudioContext, durationSeconds: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSeconds);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0.0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.025 * white) / 1.025;
      lastOut = data[i];
      data[i] *= 3.0;
    }
    return buffer;
  }

  private createDarkReverbIR(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channelData = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        const white = (Math.random() * 2 - 1) * env;
        lp = lp * 0.88 + white * 0.12;
        channelData[i] = lp * 1.5;
      }
    }
    return impulse;
  }

  private makeSoftClipCurve(driveNormalized: number): Float32Array<ArrayBuffer> {
    const samples = 512;
    const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
    const curve = new Float32Array(buffer);
    const k = 1 + clampUnit(driveNormalized) * 12;
    const norm = Math.tanh(k);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(k * x) / norm;
    }
    return curve;
  }

  public start(seed?: string) {
    const ctx = this.ensureContext();
    if (!ctx || !this.nodes) return;

    if (this.suspendTimer) {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    if (this.recoveryTimer) {
      clearTimeout(this.recoveryTimer);
      this.recoveryTimer = null;
    }

    if (seed) {
      this.applySeedIdentity(seed);
    }

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    this.isRunning = true;
    const targetGain = this.muted ? 0.0001 : Math.max(0.0001, this.masterVolume);
    this.nodes.masterGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.25);
    this.startStochasticDrift();
  }

  public stop(softFade = true) {
    if (!this.ctx || !this.nodes) return;
    this.isRunning = false;
    this.stopStochasticDrift();
    if (this.recoveryTimer) {
      clearTimeout(this.recoveryTimer);
      this.recoveryTimer = null;
    }
    const now = this.ctx.currentTime;
    this.nodes.masterGain.gain.setTargetAtTime(0.0001, now, softFade ? 0.16 : 0.04);

    if (this.ownsContext) {
      if (this.suspendTimer) clearTimeout(this.suspendTimer);
      this.suspendTimer = setTimeout(() => {
        if (!this.isRunning && this.ctx && this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {});
        }
      }, 360);
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx && this.nodes && this.isRunning) {
      const target = muted ? 0.0001 : Math.max(0.0001, this.masterVolume);
      this.nodes.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
    }
  }

  public setVolume(vol: number) {
    this.masterVolume = clampUnit(vol) * 0.45; // keep headroom under game SFX
    if (this.ctx && this.nodes && this.isRunning && !this.muted) {
      this.nodes.masterGain.gain.setTargetAtTime(
        Math.max(0.0001, this.masterVolume),
        this.ctx.currentTime,
        0.06
      );
    }
  }

  public setSeed(seedStr: string) {
    this.seed = String(seedStr).trim() || 'shadow-409';
    this.prng = createEchoPRNG(this.seed);
  }

  public applySeedIdentity(seedStr?: string) {
    if (seedStr) this.setSeed(seedStr);
    const r = this.prng;

    const roots = [36.7, 41.2, 43.65, 49.0, 51.9, 55.0, 61.7, 65.4, 73.4];
    const baseFreq = roots[Math.floor(r() * roots.length)] * (0.97 + r() * 0.06);
    const waves: OscillatorType[] = ['sawtooth', 'triangle', 'sine', 'square'];

    this.params.synth.baseFreq = Number(baseFreq.toFixed(1));
    this.params.synth.osc1Type = waves[Math.floor(r() * 3)];
    this.params.synth.osc2Type = waves[Math.floor(r() * waves.length)];
    this.params.synth.detuneSpread = Number((6 + r() * 30).toFixed(1));
    this.params.synth.fmRatio = Number((0.5 + r() * 2.2).toFixed(2));
    this.params.synth.fmDepth = Math.round(6 + r() * 44);
    this.params.synth.noiseLevel = Number((0.12 + r() * 0.3).toFixed(2));

    this.params.filter.cutoff = Math.round(140 + r() * 520);
    this.params.filter.resonance = Number((1.8 + r() * 7.0).toFixed(1));
    this.params.filter.noiseCutoff = Math.round(280 + r() * 1400);
    this.params.filter.noiseQ = Number((3.0 + r() * 9.0).toFixed(1));

    this.params.modulation.lfoRate = Number((0.05 + r() * 0.35).toFixed(2));
    this.params.modulation.lfoDepth = Math.round(60 + r() * 260);
    this.params.fx.delayTime = Number((0.24 + r() * 0.48).toFixed(2));
    this.params.fx.delayFeedback = Number((0.32 + r() * 0.36).toFixed(2));

    if (this.ctx && this.nodes) {
      this.nodes.osc1.type = this.params.synth.osc1Type;
      this.nodes.osc2.type = this.params.synth.osc2Type;
      this.applyParameters(0.5);
    }
  }

  private startStochasticDrift() {
    this.stopStochasticDrift();
    this.driftTimer = setInterval(() => {
      if (!this.isRunning || !this.ctx || !this.nodes) return;
      const r = this.prng;
      const speed = this.params.modulation.driftSpeed;
      const inst = this.state.instability;
      const chaos = Math.min(1, speed * 0.6 + inst * 0.7);

      this.driftOffsets.detune = (r() * 2 - 1) * 32 * chaos;
      this.driftOffsets.cutoffFactor = 0.78 + r() * (0.45 + chaos * 0.6);
      this.driftOffsets.noiseFactor = 0.7 + r() * (0.65 + chaos * 0.8);
      this.driftOffsets.fmAdd = r() * 40 * chaos;

      const lfoJitter = this.params.modulation.lfoRate * (0.82 + r() * 0.36);
      this.nodes.lfoFilter.frequency.setTargetAtTime(
        Math.max(0.02, lfoJitter),
        this.ctx.currentTime,
        0.8
      );

      this.applyParameters(0.45);
    }, 420);
  }

  private stopStochasticDrift() {
    if (this.driftTimer) {
      clearInterval(this.driftTimer);
      this.driftTimer = null;
    }
  }

  private applyParameters(glideTime = 0.15) {
    if (!this.ctx || !this.nodes) return;
    const now = this.ctx.currentTime;
    const { synth, filter, modulation, fx } = this.params;
    const { tension, instability, progression, proximity } = this.state;

    const progPitchMultiplier = 1 + progression * 0.22;
    const baseFreq = Math.max(24, synth.baseFreq * progPitchMultiplier);

    this.nodes.osc1.frequency.setTargetAtTime(baseFreq, now, glideTime);
    this.nodes.osc2.frequency.setTargetAtTime(baseFreq, now, glideTime);
    this.nodes.subOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, glideTime);
    this.nodes.fmOsc.frequency.setTargetAtTime(baseFreq * synth.fmRatio, now, glideTime);

    const totalDetune = synth.detuneSpread + instability * 26 + this.driftOffsets.detune;
    this.nodes.osc1.detune.setTargetAtTime(-totalDetune * 0.5, now, glideTime);
    this.nodes.osc2.detune.setTargetAtTime(totalDetune * 0.5, now, glideTime);

    const effectiveFm = synth.fmDepth + tension * 55 + instability * 35 + this.driftOffsets.fmAdd;
    this.nodes.fmGain.gain.setTargetAtTime(effectiveFm, now, glideTime);

    const effectiveSub = Math.min(0.85, (synth.subLevel + proximity * 0.3) * 0.55);
    this.nodes.subGain.gain.setTargetAtTime(effectiveSub, now, glideTime);

    const tensionCutoffBoost = 1 + tension * 2.0 + proximity * 0.7;
    const targetCutoff = Math.min(6000, Math.max(40, filter.cutoff * tensionCutoffBoost * this.driftOffsets.cutoffFactor));
    const targetRes = Math.min(18, filter.resonance + tension * 4.0);

    this.nodes.mainFilter.frequency.setTargetAtTime(targetCutoff, now, glideTime);
    this.nodes.mainFilter.Q.setTargetAtTime(targetRes, now, glideTime);

    const targetNoiseFreq = Math.min(5500, Math.max(90, filter.noiseCutoff * (1 + tension * 0.85) * this.driftOffsets.noiseFactor));
    this.nodes.noiseFilter.frequency.setTargetAtTime(targetNoiseFreq, now, glideTime);
    this.nodes.noiseFilter.Q.setTargetAtTime(Math.min(20, filter.noiseQ + instability * 4.5), now, glideTime);
    this.nodes.noiseGain.gain.setTargetAtTime((synth.noiseLevel + tension * 0.14) * 0.42, now, glideTime);

    const effectiveLfoDepth = modulation.lfoDepth * (1 + tension * 0.65 + instability * 0.55);
    this.nodes.lfoFilterGain.gain.setTargetAtTime(effectiveLfoDepth, now, glideTime);
    this.nodes.lfoPanGain.gain.setTargetAtTime(modulation.stereoWidth * 0.7, now, glideTime);
    this.nodes.lfoPan.frequency.setTargetAtTime(0.06 + proximity * 1.1, now, glideTime);

    this.nodes.delayNode.delayTime.setTargetAtTime(fx.delayTime, now, glideTime);
    this.nodes.delayFeedback.gain.setTargetAtTime(Math.min(0.86, fx.delayFeedback + tension * 0.1), now, glideTime);
    this.nodes.delayWet.gain.setTargetAtTime(fx.delayMix, now, glideTime);
    this.nodes.reverbWet.gain.setTargetAtTime(fx.reverbMix, now, glideTime);
  }

  public setState(partialState: Partial<EchoStateVector>) {
    if (partialState.tension !== undefined) this.state.tension = clampUnit(partialState.tension);
    if (partialState.instability !== undefined) this.state.instability = clampUnit(partialState.instability);
    if (partialState.progression !== undefined) this.state.progression = clampUnit(partialState.progression);
    if (partialState.proximity !== undefined) this.state.proximity = clampUnit(partialState.proximity);
    this.applyParameters(0.2);
  }

  public triggerEvent(type: EchoEventType, options: { intensity?: number; seed?: string } = {}) {
    if (!this.ctx || !this.nodes || !this.isRunning || this.muted) return;
    const now = this.ctx.currentTime;
    const intensity = clampUnit(options.intensity ?? 0.8);
    const r = this.prng;

    switch (type) {
      case 'newGame': {
        if (options.seed) this.applySeedIdentity(options.seed);
        this.spawnTransient({
          freqStart: this.params.synth.baseFreq * 2,
          freqEnd: this.params.synth.baseFreq,
          duration: 1.1,
          type: 'sine',
          fmFreq: this.params.synth.baseFreq * 1.5,
          fmIndex: 40,
          gain: 0.28
        });
        break;
      }
      case 'portal': {
        this.nodes.mainFilter.frequency.setTargetAtTime(2200, now, 0.1);
        this.nodes.mainFilter.frequency.setTargetAtTime(this.params.filter.cutoff, now + 0.42, 0.4);
        this.spawnTransient({
          freqStart: 180 + r() * 90,
          freqEnd: 740 + r() * 180,
          duration: 0.95,
          type: 'triangle',
          fmFreq: 110,
          fmIndex: 130 * intensity,
          gain: 0.26
        });
        break;
      }
      case 'approachingObstacle': {
        this.nodes.noiseFilter.frequency.setTargetAtTime(1500, now, 0.08);
        this.nodes.noiseFilter.frequency.setTargetAtTime(this.params.filter.noiseCutoff, now + 0.25, 0.22);
        this.spawnTransient({
          freqStart: this.params.synth.baseFreq * 2.5,
          freqEnd: this.params.synth.baseFreq * 3.1,
          duration: 0.35,
          type: 'sawtooth',
          fmFreq: 68,
          fmIndex: 55,
          gain: 0.14
        });
        break;
      }
      case 'obstaclePassed': {
        this.spawnTransient({
          freqStart: this.params.synth.baseFreq * 3,
          freqEnd: this.params.synth.baseFreq * 1.5,
          duration: 0.45,
          type: 'sine',
          fmFreq: this.params.synth.baseFreq,
          fmIndex: 12,
          gain: 0.15
        });
        break;
      }
      case 'nearMiss': {
        this.spawnTransient({
          freqStart: 580 + r() * 160,
          freqEnd: 150,
          duration: 0.4,
          type: 'sawtooth',
          fmFreq: 220,
          fmIndex: 190 * intensity,
          gain: 0.22
        });
        break;
      }
      case 'collision': {
        this.spawnTransient({
          freqStart: 130,
          freqEnd: 28,
          duration: 0.55,
          type: 'triangle',
          fmFreq: 53,
          fmIndex: 310 * intensity,
          gain: 0.42
        });
        break;
      }
      case 'gameOver': {
        const base = this.params.synth.baseFreq;
        this.nodes.osc1.frequency.setTargetAtTime(base * 0.5, now, 0.65);
        this.nodes.osc2.frequency.setTargetAtTime(base * 0.49, now, 0.65);
        this.nodes.mainFilter.frequency.setTargetAtTime(90, now, 0.5);
        this.spawnTransient({
          freqStart: base * 2,
          freqEnd: base * 0.5,
          duration: 1.8,
          type: 'sine',
          fmFreq: base * 0.75,
          fmIndex: 75,
          gain: 0.3
        });
        if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
        this.recoveryTimer = setTimeout(() => {
          if (this.isRunning) this.applyParameters(1.0);
        }, 1900);
        break;
      }
    }
  }

  private spawnTransient({
    freqStart,
    freqEnd,
    duration,
    type = 'sine',
    fmFreq = 80,
    fmIndex = 50,
    gain = 0.22
  }: {
    freqStart: number;
    freqEnd: number;
    duration: number;
    type?: OscillatorType;
    fmFreq?: number;
    fmIndex?: number;
    gain?: number;
  }) {
    if (!this.ctx || !this.nodes) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    carrier.type = type;
    carrier.frequency.setValueAtTime(Math.max(20, freqStart), now);
    carrier.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(Math.max(10, fmFreq), now);
    modGain.gain.setValueAtTime(fmIndex, now);
    modGain.gain.exponentialRampToValueAtTime(0.1, now + duration);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2500, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + duration);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(filter);
    filter.connect(env);
    env.connect(this.nodes.voiceBus);

    carrier.start(now);
    mod.start(now);
    carrier.stop(now + duration + 0.05);
    mod.stop(now + duration + 0.05);
  }

  public loadPreset(preset: EchoPreset) {
    if (preset.seed) this.setSeed(preset.seed);
    this.params = {
      synth: { ...preset.synth },
      filter: { ...preset.filter },
      modulation: { ...preset.modulation },
      fx: { ...preset.fx }
    };
    if (this.ctx && this.nodes) {
      this.nodes.osc1.type = this.params.synth.osc1Type;
      this.nodes.osc2.type = this.params.synth.osc2Type;
      this.nodes.shaper.curve = this.makeSoftClipCurve(this.params.fx.drive);
      this.applyParameters(0.25);
    }
  }

  private bindLifecycle() {
    if (typeof document === 'undefined') return;
    this.visibilityHandler = () => {
      if (!this.ctx || !this.nodes || !this.isRunning) return;
      if (document.hidden) {
        this.nodes.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      } else {
        void this.ctx.resume().catch(() => {});
        if (!this.muted) {
          this.nodes.masterGain.gain.setTargetAtTime(
            Math.max(0.0001, this.masterVolume),
            this.ctx.currentTime,
            0.15
          );
        }
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  public destroy() {
    this.stopStochasticDrift();
    if (this.suspendTimer) clearTimeout(this.suspendTimer);
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    if (typeof document !== 'undefined' && this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    if (this.ownsContext && this.ctx) {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.nodes = null;
  }
}
