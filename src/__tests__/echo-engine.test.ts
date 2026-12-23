import { describe, it, expect } from 'vitest';
import { clampUnit, createEchoPRNG, EchoEngine, ECHO_FACTORY_PRESETS } from '../../utils/echoEngine';

describe('EchoEngine Core', () => {
  it('generates deterministic PRNG sequences for matching seeds', () => {
    const a = createEchoPRNG('shadow-409');
    const b = createEchoPRNG('shadow-409');
    const seqA = Array.from({ length: 8 }, () => a());
    const seqB = Array.from({ length: 8 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it('generates distinct PRNG sequences for different seeds', () => {
    const a = createEchoPRNG('shadow-409');
    const b = createEchoPRNG('monolith-88');
    expect(a()).not.toBe(b());
  });

  it('clamps unit values safely including NaN and infinities', () => {
    expect(clampUnit(-0.5)).toBe(0);
    expect(clampUnit(0.42)).toBe(0.42);
    expect(clampUnit(1.9)).toBe(1);
    expect(clampUnit(Number.NaN)).toBe(0);
    expect(clampUnit(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('loads presets and mutates seed identity safely without a browser AudioContext', () => {
    const engine = new EchoEngine();
    engine.loadPreset(ECHO_FACTORY_PRESETS[1]);
    expect(engine.seed).toBe(ECHO_FACTORY_PRESETS[1].seed);
    expect(engine.params.synth.baseFreq).toBe(ECHO_FACTORY_PRESETS[1].synth.baseFreq);

    engine.applySeedIdentity('daily-20261223');
    expect(engine.seed).toBe('daily-20261223');
    expect(engine.params.synth.baseFreq).toBeGreaterThanOrEqual(30);
    engine.setState({ tension: 2, instability: -1, progression: 0.6 });
    expect(engine.state.tension).toBe(1);
    expect(engine.state.instability).toBe(0);
    expect(engine.state.progression).toBe(0.6);
    engine.destroy();
  });
});
