import { ActiveMode, Difficulty, DifficultyParams, GameMode, MonsterType, Obstacle, PowerUpType } from '../types';

export const MONSTER_TYPES: readonly MonsterType[] = ['saw', 'gear', 'bloat', 'square', 'chaser', 'blade'];

export const getDifficultyParams = (difficulty: Difficulty): DifficultyParams => {
  switch (difficulty) {
    case Difficulty.EASY:
      return {
        speed: 1.85,
        speedMult: 1.032,
        gapBase: 220,
        gapShrinkRate: 0.08,
        spawnInterval: 470,
        gravity: 0.25,
        flap: -5.1
      };
    case Difficulty.HARD:
      return {
        speed: 2.85,
        speedMult: 1.06,
        gapBase: 145,
        gapShrinkRate: 0.12,
        spawnInterval: 365,
        gravity: 0.31,
        flap: -5.8
      };
    case Difficulty.MEDIUM:
    default:
      return {
        speed: 2.25,
        speedMult: 1.045,
        gapBase: 178,
        gapShrinkRate: 0.1,
        spawnInterval: 415,
        gravity: 0.28,
        flap: -5.45
      };
  }
};

export const calculateScoreGain = (mode: ActiveMode, activeBirdCount = 1): number => {
  if (mode === ActiveMode.SPLIT) return Math.max(1, activeBirdCount);
  if (mode === ActiveMode.MIRROR) return 3;
  if (mode === ActiveMode.GRAVITY) return 5;
  return 1;
};

export const calculateWorldSpeed = (
  baseSpeed: number,
  speedMult: number,
  score: number,
  isSlowMo = false
): number => {
  // Cap exponential scaling so ultra-high scores remain humanly playable
  const cappedSteps = Math.min(28, Math.floor(Math.max(0, score) / 5));
  const slowMoFactor = isSlowMo ? 0.55 : 1.0;
  return baseSpeed * Math.pow(speedMult, cappedSteps) * slowMoFactor;
};

export const calculateGapSize = (baseGap: number, shrinkRate: number, score: number, minGap = 96): number => {
  return Math.max(minGap, baseGap - Math.min(Math.max(0, score), 500) * shrinkRate);
};

export const getRank = (score: number): { label: string; color: string } => {
  if (score >= 1500) return { label: 'S+', color: 'text-yellow-400' };
  if (score >= 750) return { label: 'S', color: 'text-red-500' };
  if (score >= 350) return { label: 'A', color: 'text-purple-400' };
  if (score >= 150) return { label: 'B', color: 'text-blue-400' };
  if (score >= 50) return { label: 'C', color: 'text-emerald-400' };
  return { label: 'D', color: 'text-gray-400' };
};

export const getAvailablePortalModes = (mode: GameMode, highScore: number): ActiveMode[] => {
  if (mode === GameMode.MASTER) {
    return [ActiveMode.SPLIT, ActiveMode.MIRROR, ActiveMode.GRAVITY, ActiveMode.NORMAL];
  }
  if (highScore >= 300) return [ActiveMode.SPLIT, ActiveMode.MIRROR, ActiveMode.GRAVITY, ActiveMode.NORMAL];
  if (highScore >= 120) return [ActiveMode.SPLIT, ActiveMode.MIRROR, ActiveMode.NORMAL];
  if (highScore >= 30) return [ActiveMode.SPLIT, ActiveMode.NORMAL];
  return [ActiveMode.NORMAL];
};

/** True circle-vs-circle overlap test */
export const checkCircleCollision = (
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number
): boolean => {
  const dx = x1 - x2;
  const dy = y1 - y2;
  const rSum = Math.max(0, r1 + r2);
  return dx * dx + dy * dy < rSum * rSum;
};

/** True closest-point circle-vs-AABB overlap test (fair rounded pillar & laser corners) */
export const checkCircleRectCollision = (
  cx: number,
  cy: number,
  radius: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean => {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < radius * radius;
};

/** Normalize frame delta to 60fps units with clamping to prevent tunneling on tab switches */
export const normalizeDelta = (elapsedMs: number): number => {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 1;
  return Math.min(2.5, Math.max(0.25, elapsedMs / 16.6667));
};

export interface SpawnContext {
  canvasWidth: number;
  canvasHeight: number;
  score: number;
  lastPortalScore: number;
  mode: GameMode;
  activeMode: ActiveMode;
  startingMode: ActiveMode;
  hasForcedPortalSpawned: boolean;
  hasPortalOnScreen: boolean;
  diffParams: DifficultyParams;
  nextRng: () => number;
  groupSeq: number;
}

export interface SpawnResult {
  obstacles: Obstacle[];
  spawnedPortal: boolean;
  spawnedForcedPortal: boolean;
}

/**
 * Pure, deterministic obstacle group spawner.
 * Guarantees independent RNG draws and strict monster-type homogeneity within every group.
 */
export function buildObstacleGroup(ctx: SpawnContext): SpawnResult {
  const {
    canvasWidth,
    canvasHeight,
    score,
    lastPortalScore,
    mode,
    activeMode,
    startingMode,
    hasForcedPortalSpawned,
    hasPortalOnScreen,
    diffParams,
    nextRng,
    groupSeq
  } = ctx;

  const groupId = `grp_${groupSeq}`;

  // Forced practice portal on run start
  if (startingMode !== ActiveMode.NORMAL && !hasForcedPortalSpawned) {
    return {
      obstacles: [
        {
          id: 'forced_portal',
          groupId: 'forced_grp',
          type: 'portal',
          movementPattern: 'static',
          portalType: startingMode,
          x: canvasWidth + 110,
          y: canvasHeight / 2,
          width: 150,
          height: 150,
          speedX: 0,
          speedY: 0,
          phase: 0,
          rotation: 0,
          passed: false
        }
      ],
      spawnedPortal: true,
      spawnedForcedPortal: true
    };
  }

  // Portals spawn frequently so players regularly experience dimensional shifts
  const portalFreq = mode === GameMode.MASTER ? 2 : 3;
  const currentThresh = Math.floor(score / portalFreq);
  const lastThresh = Math.floor(lastPortalScore / portalFreq);
  const portalRoll = nextRng();
  const shouldSpawnPortal =
    (currentThresh > lastThresh && score > 0) ||
    (!hasPortalOnScreen && score >= 3 && portalRoll < 0.25);

  if (shouldSpawnPortal && !hasPortalOnScreen) {
    const allModes: ActiveMode[] = [ActiveMode.SPLIT, ActiveMode.MIRROR, ActiveMode.GRAVITY, ActiveMode.NORMAL];
    const filteredModes = allModes.filter(m => m !== activeMode);
    const portalToSpawn = filteredModes[Math.floor(nextRng() * filteredModes.length)] ?? ActiveMode.SPLIT;
    const padY = Math.min(160, canvasHeight * 0.22);
    const portalY = padY + nextRng() * Math.max(40, canvasHeight - padY * 2);

    return {
      obstacles: [
        {
          id: `${groupId}_portal`,
          groupId,
          type: 'portal',
          movementPattern: 'static',
          portalType: portalToSpawn,
          x: canvasWidth + 200,
          y: portalY,
          width: 155,
          height: 155,
          speedX: 0,
          speedY: 0,
          phase: 0,
          rotation: 0,
          passed: false
        }
      ],
      spawnedPortal: true,
      spawnedForcedPortal: false
    };
  }

  // Independent RNG draws for pattern, monster silhouette, and placement!
  const patternRoll = nextRng();
  const monsterRoll = nextRng();
  const placeRoll = nextRng();
  const bonusRoll = nextRng();
  const chosenType: MonsterType = MONSTER_TYPES[Math.floor(monsterRoll * MONSTER_TYPES.length)];
  const safeMargin = Math.min(140, canvasHeight * 0.18);
  const obstacles: Obstacle[] = [];

  if (patternRoll < 0.12) {
    // Giant silhouette brute monster
    const size = Math.min(230, canvasHeight * 0.32);
    const cy = Math.max(safeMargin, Math.min(canvasHeight - safeMargin, canvasHeight * (0.3 + placeRoll * 0.4)));
    obstacles.push({
      id: groupId,
      groupId,
      type: 'monster',
      movementPattern: 'sway',
      monsterType: chosenType,
      x: canvasWidth + 200,
      y: cy,
      baseY: cy,
      width: size,
      height: size,
      speedX: 0,
      speedY: 0,
      phase: placeRoll * Math.PI * 2,
      rotation: 0,
      passed: false
    });
  } else if (patternRoll < 0.29) {
    // Pillars with gap & optional power-up
    const gapSize = calculateGapSize(diffParams.gapBase, diffParams.gapShrinkRate, score);
    const minGapY = gapSize / 2 + 56;
    const maxGapY = Math.max(minGapY + 20, canvasHeight - gapSize / 2 - 56);
    const gapY = minGapY + placeRoll * (maxGapY - minGapY);

    obstacles.push({
      id: `${groupId}_t`,
      groupId,
      type: 'pillar',
      movementPattern: 'static',
      x: canvasWidth,
      y: 0,
      width: 80,
      height: Math.max(24, gapY - gapSize / 2),
      speedX: 0,
      speedY: 0,
      phase: 0,
      rotation: 0,
      passed: false
    });
    obstacles.push({
      id: `${groupId}_b`,
      groupId,
      type: 'pillar',
      movementPattern: 'static',
      x: canvasWidth,
      y: gapY + gapSize / 2,
      width: 80,
      height: Math.max(24, canvasHeight - (gapY + gapSize / 2)),
      speedX: 0,
      speedY: 0,
      phase: 0,
      rotation: 0,
      passed: false
    });

    if (bonusRoll < 0.4) {
      const pTypes: PowerUpType[] = ['shield', 'slowmo', 'star', 'star'];
      const chosenP = pTypes[Math.floor(nextRng() * pTypes.length)];
      obstacles.push({
        id: `${groupId}_pwr`,
        groupId,
        type: 'powerup',
        movementPattern: 'static',
        powerUpType: chosenP,
        x: canvasWidth + 40,
        y: gapY,
        width: 38,
        height: 38,
        speedX: 0,
        speedY: 0,
        phase: 0,
        rotation: 0,
        passed: false
      });
    }
  } else if (patternRoll < 0.43) {
    // Tunnel wave of 4 top and 4 bottom monsters — strictly identical chosenType
    const topY = Math.max(70, canvasHeight * 0.14);
    const botY = Math.min(canvasHeight - 70, canvasHeight * 0.86);
    for (let i = 0; i < 4; i++) {
      obstacles.push({
        id: `${groupId}_t_${i}`,
        groupId,
        type: 'monster',
        movementPattern: 'wave-top',
        monsterType: chosenType,
        x: canvasWidth + i * 100,
        y: topY,
        baseY: topY,
        width: 78,
        height: 78,
        speedX: 0,
        speedY: 0,
        rotation: 0,
        passed: false,
        phase: i * 0.5
      });
      obstacles.push({
        id: `${groupId}_b_${i}`,
        groupId,
        type: 'monster',
        movementPattern: 'wave-bottom',
        monsterType: chosenType,
        x: canvasWidth + i * 100,
        y: botY,
        baseY: botY,
        width: 78,
        height: 78,
        speedX: 0,
        speedY: 0,
        rotation: 0,
        passed: false,
        phase: i * 0.5
      });
    }
  } else if (patternRoll < 0.56) {
    // Rotating satellite cluster of 4 identical monsters
    const centerX = canvasWidth + 200;
    const radius = Math.min(110, canvasHeight * 0.17);
    const minY = radius + 65;
    const maxY = Math.max(minY + 10, canvasHeight - radius - 65);
    const centerY = minY + placeRoll * (maxY - minY);
    for (let i = 0; i < 4; i++) {
      obstacles.push({
        id: `${groupId}_${i}`,
        groupId,
        type: 'monster',
        movementPattern: 'orbit',
        monsterType: chosenType,
        x: centerX,
        y: centerY,
        width: 70,
        height: 70,
        speedX: 0,
        speedY: 0,
        rotation: 0,
        passed: false,
        orbitCenter: { x: centerX, y: centerY },
        orbitRadius: radius,
        orbitAngle: (i / 4) * Math.PI * 2,
        orbitSpeed: 0.042,
        phase: 0
      });
    }
  } else if (patternRoll < 0.69) {
    // Spider hazard suspended on silk thread
    obstacles.push({
      id: groupId,
      groupId,
      type: 'spider',
      movementPattern: 'spider',
      monsterType: chosenType,
      x: canvasWidth + 100,
      y: canvasHeight * 0.2,
      baseY: canvasHeight / 2,
      width: 88,
      height: 88,
      speedX: 0,
      speedY: 2.5,
      rotation: 0,
      passed: false,
      phase: placeRoll * Math.PI * 2
    });
  } else if (patternRoll < 0.81) {
    // Horizontal laser beam hazard with warning phase + rewarding star
    const padY = Math.min(170, canvasHeight * 0.24);
    const laserY = padY + placeRoll * Math.max(40, canvasHeight - padY * 2);
    obstacles.push({
      id: `${groupId}_laser`,
      groupId,
      type: 'laser',
      movementPattern: 'laser',
      x: canvasWidth + 100,
      y: laserY,
      width: 310,
      height: 24,
      speedX: 0,
      speedY: 0,
      phase: 0,
      rotation: 0,
      passed: false,
      laserState: 'warning',
      laserTimer: 0
    });
    const starY = laserY > canvasHeight / 2 ? laserY - 105 : laserY + 105;
    obstacles.push({
      id: `${groupId}_star`,
      groupId,
      type: 'powerup',
      movementPattern: 'static',
      powerUpType: 'star',
      x: canvasWidth + 255,
      y: Math.max(50, Math.min(canvasHeight - 50, starY)),
      width: 38,
      height: 38,
      speedX: 0,
      speedY: 0,
      phase: 0,
      rotation: 0,
      passed: false
    });
  } else if (patternRoll < 0.91) {
    // Swooping tandem pair — BOTH identical chosenType
    const minY = Math.min(180, canvasHeight * 0.26);
    const maxY = Math.max(minY + 20, canvasHeight - minY);
    const startY = minY + placeRoll * (maxY - minY);
    obstacles.push({
      id: `${groupId}_lead`,
      groupId,
      type: 'monster',
      movementPattern: 'sway',
      monsterType: chosenType,
      x: canvasWidth + 120,
      y: startY,
      baseY: startY,
      width: 82,
      height: 82,
      speedX: 0,
      speedY: 0,
      phase: placeRoll * Math.PI * 2,
      rotation: 0,
      passed: false
    });
    obstacles.push({
      id: `${groupId}_wing`,
      groupId,
      type: 'monster',
      movementPattern: 'orbit',
      monsterType: chosenType,
      x: canvasWidth + 230,
      y: startY,
      width: 82,
      height: 82,
      speedX: 0,
      speedY: 0,
      rotation: 0,
      passed: false,
      orbitCenter: { x: canvasWidth + 230, y: startY },
      orbitRadius: Math.min(92, canvasHeight * 0.14),
      orbitAngle: 0,
      orbitSpeed: 0.065,
      phase: 0
    });
  } else {
    // Pulsing orbiting ring of 4 identical monsters (clamped safely to viewport)
    const cx = canvasWidth + 200;
    const cy = canvasHeight / 2;
    const maxSafeRadius = Math.min(175, canvasHeight * 0.24);
    for (let i = 0; i < 4; i++) {
      obstacles.push({
        id: `${groupId}_${i}`,
        groupId,
        type: 'monster',
        movementPattern: 'orbit',
        monsterType: chosenType,
        x: cx,
        y: cy,
        width: 70,
        height: 70,
        speedX: 0,
        speedY: 0,
        rotation: 0,
        passed: false,
        orbitCenter: { x: cx, y: cy },
        orbitRadius: maxSafeRadius,
        orbitAngle: (i / 4) * Math.PI * 2,
        orbitSpeed: 0.015,
        isPulsing: true,
        phase: i
      });
    }
  }

  return {
    obstacles,
    spawnedPortal: false,
    spawnedForcedPortal: false
  };
}
