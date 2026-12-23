export class SeededRandom {
  private seed: number;

  constructor(seed: number) {
    this.seed = (seed >>> 0) || 1;
  }

  // Linear Congruential Generator (unsigned 32-bit safe)
  next(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  between(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
}

export const getDailySeed = (): number => {
  const d = new Date();
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
};
