import { describe, it, expect } from 'vitest';
import { ActiveMode, Difficulty, GameMode } from '../../types';
import {
  buildObstacleGroup,
  calculateGapSize,
  calculateScoreGain,
  calculateWorldSpeed,
  checkCircleCollision,
  checkCircleRectCollision,
  getAvailablePortalModes,
  getDifficultyParams,
  getRank,
  normalizeDelta
} from '../../utils/gameLogic';
import { SeededRandom } from '../../utils/random';

describe('Production Game Logic', () => {
  it('applies accurate score multipliers per dimension mode', () => {
    expect(calculateScoreGain(ActiveMode.NORMAL)).toBe(1);
    expect(calculateScoreGain(ActiveMode.SPLIT, 3)).toBe(3);
    expect(calculateScoreGain(ActiveMode.SPLIT, 2)).toBe(2);
    expect(calculateScoreGain(ActiveMode.MIRROR)).toBe(3);
    expect(calculateScoreGain(ActiveMode.GRAVITY)).toBe(5);
  });

  it('scales difficulty speed with slow-mo and ultra-high-score cap', () => {
    const easy = getDifficultyParams(Difficulty.EASY);
    const speedAt0 = calculateWorldSpeed(easy.speed, easy.speedMult, 0);
    const speedAt20 = calculateWorldSpeed(easy.speed, easy.speedMult, 20);
    const speedAt500 = calculateWorldSpeed(easy.speed, easy.speedMult, 500);
    const speedAt1000 = calculateWorldSpeed(easy.speed, easy.speedMult, 1000);
    const speedSlowMo = calculateWorldSpeed(easy.speed, easy.speedMult, 20, true);

    expect(speedAt0).toBe(easy.speed);
    expect(speedAt20).toBeGreaterThan(speedAt0);
    expect(speedAt1000).toBe(speedAt500); // capped for human playability
    expect(speedSlowMo).toBeCloseTo(speedAt20 * 0.55, 5);
  });

  it('shrinks pillar gap sizes progressively with floor cap', () => {
    expect(calculateGapSize(180, 0.1, 0)).toBe(180);
    expect(calculateGapSize(180, 0.1, 200)).toBe(160);
    expect(calculateGapSize(180, 0.1, 1000)).toBe(130);
    expect(calculateGapSize(110, 0.5, 500)).toBe(96);
  });

  it('filters available portal modes by mode and high score', () => {
    expect(getAvailablePortalModes(GameMode.RANDOM, 10)).toEqual([ActiveMode.NORMAL]);
    expect(getAvailablePortalModes(GameMode.RANDOM, 50)).toEqual([ActiveMode.SPLIT, ActiveMode.NORMAL]);
    expect(getAvailablePortalModes(GameMode.RANDOM, 150)).toEqual([
      ActiveMode.SPLIT,
      ActiveMode.MIRROR,
      ActiveMode.NORMAL
    ]);
    expect(getAvailablePortalModes(GameMode.RANDOM, 350)).toEqual([
      ActiveMode.SPLIT,
      ActiveMode.MIRROR,
      ActiveMode.GRAVITY,
      ActiveMode.NORMAL
    ]);
    expect(getAvailablePortalModes(GameMode.MASTER, 0)).toEqual([
      ActiveMode.SPLIT,
      ActiveMode.MIRROR,
      ActiveMode.GRAVITY,
      ActiveMode.NORMAL
    ]);
  });

  it('evaluates circle-vs-circle and circle-vs-rect collisions accurately', () => {
    expect(checkCircleCollision(100, 100, 20, 110, 100, 20)).toBe(true);
    expect(checkCircleCollision(100, 100, 20, 140, 100, 20)).toBe(false);

    // Circle overlapping pillar face
    expect(checkCircleRectCollision(90, 100, 15, 100, 50, 80, 200)).toBe(true);
    // Circle near rounded corner outside circle radius (fair hitbox!)
    expect(checkCircleRectCollision(89, 39, 15, 100, 50, 80, 200)).toBe(false);
    // Circle deeply outside
    expect(checkCircleRectCollision(50, 100, 15, 100, 50, 80, 200)).toBe(false);
  });

  it('normalizes frame deltas safely across refresh rates and lag spikes', () => {
    expect(normalizeDelta(16.6667)).toBeCloseTo(1, 3);
    expect(normalizeDelta(8.3333)).toBeCloseTo(0.5, 2);
    expect(normalizeDelta(2000)).toBe(2.5); // tab-switch spike clamp
    expect(normalizeDelta(0)).toBe(1);
    expect(normalizeDelta(-10)).toBe(1);
  });

  it('guarantees strict monster-type homogeneity within every spawned group and variety across groups', () => {
    const rng = new SeededRandom(2026);
    const diffParams = getDifficultyParams(Difficulty.MEDIUM);
    const seenMonsterTypes = new Set<string>();

    for (let i = 1; i <= 120; i++) {
      const result = buildObstacleGroup({
        canvasWidth: 900,
        canvasHeight: 700,
        score: i,
        lastPortalScore: i,
        mode: GameMode.RANDOM,
        activeMode: ActiveMode.NORMAL,
        startingMode: ActiveMode.NORMAL,
        hasForcedPortalSpawned: true,
        hasPortalOnScreen: true,
        diffParams,
        nextRng: () => rng.next(),
        groupSeq: i
      });

      const monsters = result.obstacles.filter(o => o.type === 'monster');
      if (monsters.length > 0) {
        const expectedType = monsters[0].monsterType;
        expect(expectedType).toBeDefined();
        monsters.forEach(m => {
          expect(m.monsterType).toBe(expectedType);
        });
        seenMonsterTypes.add(expectedType!);
      }
    }

    // Independent RNG draws should produce all 6 monster silhouettes over 120 waves
    expect(seenMonsterTypes.size).toBe(6);
  });

  it('maps ranks accurately from D to S+', () => {
    expect(getRank(10).label).toBe('D');
    expect(getRank(60).label).toBe('C');
    expect(getRank(200).label).toBe('B');
    expect(getRank(400).label).toBe('A');
    expect(getRank(800).label).toBe('S');
    expect(getRank(1600).label).toBe('S+');
  });
});
