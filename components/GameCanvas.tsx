import React, { useRef, useEffect, useCallback } from 'react';
import {
  ActiveMode,
  Difficulty,
  GameMode,
  GameState,
  HudSnapshot,
  Obstacle,
  RunSummary
} from '../types';
import { SeededRandom, getDailySeed } from '../utils/random';
import {
  drawBackground,
  drawBird,
  drawLaser,
  drawMonster,
  drawPillar,
  drawPortal,
  drawPowerUp,
  drawTrail
} from '../utils/drawing';
import { sounds } from '../utils/sounds';
import { ParticleSystem } from '../utils/particles';
import {
  buildObstacleGroup,
  calculateScoreGain,
  calculateWorldSpeed,
  checkCircleCollision,
  checkCircleRectCollision,
  getDifficultyParams,
  normalizeDelta
} from '../utils/gameLogic';

interface GameCanvasProps {
  mode: GameMode;
  state: GameState;
  difficulty?: Difficulty;
  runCounter: number;
  onGameOver: (summary: RunSummary) => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  startingMode?: ActiveMode;
}

interface BirdEntity {
  x: number;
  y: number;
  vel: number;
  active: boolean;
  trail: { x: number; y: number; alpha: number; scale: number }[];
}

const BIRD_RADIUS = 16;

const GameCanvas: React.FC<GameCanvasProps> = ({
  mode,
  state,
  difficulty = Difficulty.MEDIUM,
  runCounter,
  onGameOver,
  onHudUpdate,
  startingMode = ActiveMode.NORMAL
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const viewSizeRef = useRef<{ w: number; h: number }>({ w: 800, h: 600 });

  const stateRef = useRef<GameState>(state);
  const modeRef = useRef<GameMode>(mode);
  const difficultyRef = useRef<Difficulty>(difficulty);
  const diffParamsRef = useRef(getDifficultyParams(difficulty));
  const startingModeRef = useRef<ActiveMode>(startingMode);
  const onGameOverRef = useRef(onGameOver);
  const onHudUpdateRef = useRef(onHudUpdate);

  const birds = useRef<BirdEntity[]>([]);
  const activeMode = useRef<ActiveMode>(ActiveMode.NORMAL);
  const obstacles = useRef<Obstacle[]>([]);
  const scoredGroups = useRef<Set<string>>(new Set());
  const score = useRef(0);
  const nearMissCount = useRef(0);
  const portalShifts = useRef(0);
  const worldOffset = useRef(0);
  const lastSpawn = useRef(0);
  const lastPortalScore = useRef(0);
  const groupSeq = useRef(0);
  const invincibilityFrames = useRef(0);
  const seededRandom = useRef<SeededRandom | null>(null);
  const hasForcedPortalSpawned = useRef(false);
  const particles = useRef<ParticleSystem>(new ParticleSystem());
  const hasShield = useRef(false);
  const slowMoTimer = useRef(0); // frames in 60fps units
  const screenShake = useRef(0);
  const flashAlpha = useRef(0);
  const flashColor = useRef('#ffffff');
  const lastHudEmitTime = useRef(0);
  const lastAtmosphereEmitTime = useRef(0);
  const hasEndedRun = useRef(false);

  // Sync latest props into refs so RAF loop stays rock-solid without restarting
  useEffect(() => {
    stateRef.current = state;
    if (state === GameState.PAUSED) {
      sounds.pauseBackgroundMusic();
    } else if (state === GameState.PLAYING && lastFrameTimeRef.current > 0 && !hasEndedRun.current) {
      lastFrameTimeRef.current = performance.now();
      sounds.resumeBackgroundMusic();
    }
  }, [state]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    difficultyRef.current = difficulty;
    diffParamsRef.current = getDifficultyParams(difficulty);
  }, [difficulty]);

  useEffect(() => {
    startingModeRef.current = startingMode;
  }, [startingMode]);

  useEffect(() => {
    onGameOverRef.current = onGameOver;
  }, [onGameOver]);

  useEffect(() => {
    onHudUpdateRef.current = onHudUpdate;
  }, [onHudUpdate]);

  const emitHud = useCallback((force = false) => {
    const now = performance.now();
    if (!force && now - lastHudEmitTime.current < 90) return;
    lastHudEmitTime.current = now;
    const activeCount = birds.current.filter(b => b.active).length;
    onHudUpdateRef.current({
      score: score.current,
      activeMode: activeMode.current,
      activeBirdCount: activeCount,
      hasShield: hasShield.current,
      slowMoRemaining: Math.max(0, slowMoTimer.current / 60),
      nearMissCount: nearMissCount.current,
      portalShifts: portalShifts.current,
      seedLabel: sounds.getCurrentSeed()
    });
  }, []);

  const initGame = useCallback(() => {
    const { w, h } = viewSizeRef.current;
    const dp = diffParamsRef.current;

    activeMode.current = ActiveMode.NORMAL;
    const startX = Math.max(84, Math.min(w * 0.25, 260));
    const startY = h / 2;

    birds.current = [
      {
        x: startX,
        y: startY,
        vel: 0,
        active: true,
        trail: []
      }
    ];

    obstacles.current = [];
    scoredGroups.current = new Set();
    score.current = 0;
    nearMissCount.current = 0;
    portalShifts.current = 0;
    worldOffset.current = 0;
    lastSpawn.current = -dp.spawnInterval;
    lastPortalScore.current = 0;
    groupSeq.current = 0;
    invincibilityFrames.current = 0;
    hasForcedPortalSpawned.current = false;
    hasShield.current = false;
    slowMoTimer.current = 0;
    screenShake.current = 0;
    flashAlpha.current = 0;
    hasEndedRun.current = false;
    particles.current.clear();

    if (modeRef.current === GameMode.DAILY) {
      const dailySeed = getDailySeed();
      seededRandom.current = new SeededRandom(dailySeed);
      sounds.startBackgroundMusic(`daily-${dailySeed}`);
    } else {
      seededRandom.current = null;
      sounds.startBackgroundMusic();
    }

    emitHud(true);
  }, [emitHud]);

  // Trigger fresh run only when runCounter increments (prevents re-init on resume from PAUSE)
  useEffect(() => {
    if (runCounter > 0) {
      initGame();
    }
  }, [runCounter, initGame]);

  const performFlap = useCallback(() => {
    if (stateRef.current !== GameState.PLAYING || hasEndedRun.current) return;
    const dp = diffParamsRef.current;
    const currentFlap = activeMode.current === ActiveMode.GRAVITY ? -dp.flap : dp.flap;
    const flapDir = activeMode.current === ActiveMode.GRAVITY ? -1 : 1;

    let anyActive = false;
    birds.current.forEach(bird => {
      if (bird.active) {
        bird.vel = currentFlap;
        particles.current.emitFlapBurst(bird.x, bird.y, activeMode.current, flapDir);
        anyActive = true;
      }
    });

    if (anyActive) {
      sounds.playFlap();
    }
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (stateRef.current === GameState.PLAYING) {
        if (e.cancelable) e.preventDefault();
        performFlap();
      }
    },
    [performFlap]
  );

  // Desktop keyboard flap support (Space / ArrowUp / W) without auto-repeat spam
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (stateRef.current === GameState.PLAYING) {
          e.preventDefault();
          performFlap();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, { passive: false });
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [performFlap]);

  // Main render + fixed-normalized update loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      viewSizeRef.current = { w, h };
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Keep active birds safely inside new viewport instead of resetting mid-run
      birds.current.forEach(bird => {
        bird.x = Math.max(64, Math.min(w * 0.25, 260));
        bird.y = Math.max(BIRD_RADIUS + 8, Math.min(h - BIRD_RADIUS - 8, bird.y));
      });
    };

    resize();
    window.addEventListener('resize', resize);

    const triggerFlash = (color: string, intensity = 0.45) => {
      flashColor.current = color;
      flashAlpha.current = Math.max(flashAlpha.current, intensity);
    };

    const endRun = () => {
      if (hasEndedRun.current) return;
      hasEndedRun.current = true;
      screenShake.current = 14;
      triggerFlash('#ef4444', 0.4);
      sounds.playHit(true);
      sounds.stopBackgroundMusic();
      onGameOverRef.current({
        score: score.current,
        nearMisses: nearMissCount.current,
        portalShifts: portalShifts.current,
        mode: modeRef.current,
        difficulty: difficultyRef.current
      });
    };

    const handleCollision = (bird: BirdEntity) => {
      screenShake.current = 10;
      if (hasShield.current) {
        hasShield.current = false;
        sounds.playShieldBreak();
        particles.current.emitShieldShatter(bird.x, bird.y);
        particles.current.emitFloatingText(bird.x, bird.y - 24, 'SHIELD BREAK', '#38bdf8', 0.9);
        invincibilityFrames.current = 85;
        triggerFlash('#38bdf8', 0.3);
        emitHud(true);
        return;
      }

      if (activeMode.current === ActiveMode.SPLIT) {
        bird.active = false;
        sounds.playHit(false);
        invincibilityFrames.current = 28;
        triggerFlash('#ef4444', 0.25);
        const remainingCount = birds.current.filter(b => b.active).length;
        if (remainingCount <= 1) {
          activeMode.current = ActiveMode.NORMAL;
        }
        emitHud(true);
      } else if (activeMode.current === ActiveMode.NORMAL) {
        bird.active = false;
      } else {
        activeMode.current = ActiveMode.NORMAL;
        invincibilityFrames.current = 110;
        sounds.playHit(false);
        triggerFlash('#ef4444', 0.3);
        bird.vel = 0;
        particles.current.emitFloatingText(bird.x, bird.y - 24, 'SHIFT BROKEN', '#f87171', 0.9);
        emitHud(true);
      }
    };

    const updatePlaying = (dt: number) => {
      if (hasEndedRun.current) return;
      const { w, h } = viewSizeRef.current;
      const dp = diffParamsRef.current;

      const isSlowMo = slowMoTimer.current > 0;
      if (slowMoTimer.current > 0) {
        slowMoTimer.current = Math.max(0, slowMoTimer.current - dt);
      }

      const currentSpeed = calculateWorldSpeed(dp.speed, dp.speedMult, score.current, isSlowMo);
      const moveStep = currentSpeed * dt;
      worldOffset.current += moveStep;

      if (invincibilityFrames.current > 0) {
        invincibilityFrames.current = Math.max(0, invincibilityFrames.current - dt);
      }

      const curGravity = activeMode.current === ActiveMode.GRAVITY ? -dp.gravity : dp.gravity;

      birds.current.forEach(bird => {
        if (!bird.active) return;
        const previousVel = bird.vel;
        bird.vel += curGravity * dt;
        // Clamp terminal velocity for responsive control
        bird.vel = Math.max(-10.5, Math.min(10.5, bird.vel));
        bird.y += bird.vel * dt;

        // Subtle apex particles
        if ((previousVel < 0 && bird.vel >= 0) || (previousVel > 0 && bird.vel <= 0)) {
          particles.current.emitFlapBurst(bird.x, bird.y, activeMode.current, bird.vel > 0 ? 1 : -1);
        }

        const inflation = Math.max(0.95, 1 - bird.vel * 0.06);
        bird.trail.unshift({ x: bird.x, y: bird.y, alpha: 0.42, scale: inflation });
        if (bird.trail.length > 15) bird.trail.pop();
        bird.trail.forEach(p => {
          p.alpha -= 0.025 * dt;
        });

        // Ceiling collision
        if (bird.y - BIRD_RADIUS < 0) {
          if (hasShield.current) {
            hasShield.current = false;
            sounds.playShieldBreak();
            particles.current.emitShieldShatter(bird.x, 18);
            invincibilityFrames.current = 80;
            bird.y = 32;
            bird.vel = 2.2;
            screenShake.current = 8;
            triggerFlash('#38bdf8', 0.25);
            emitHud(true);
          } else {
            particles.current.emitCollisionImpact(bird.x, 10, false);
            if (activeMode.current !== ActiveMode.NORMAL) {
              activeMode.current = ActiveMode.NORMAL;
              bird.y = 50;
              bird.vel = 1.2;
              invincibilityFrames.current = 100;
              screenShake.current = 8;
              sounds.playHit(false);
              emitHud(true);
            } else {
              bird.active = false;
            }
          }
        }

        // Floor collision
        if (bird.y + BIRD_RADIUS > h) {
          if (hasShield.current) {
            hasShield.current = false;
            sounds.playShieldBreak();
            particles.current.emitShieldShatter(bird.x, h - 18);
            invincibilityFrames.current = 80;
            bird.y = h - 32;
            bird.vel = -2.2;
            screenShake.current = 8;
            triggerFlash('#38bdf8', 0.25);
            emitHud(true);
          } else {
            particles.current.emitCollisionImpact(bird.x, h - 10, false);
            if (activeMode.current !== ActiveMode.NORMAL) {
              activeMode.current = ActiveMode.NORMAL;
              bird.y = h / 2;
              bird.vel = 0;
              invincibilityFrames.current = 100;
              screenShake.current = 8;
              sounds.playHit(false);
              emitHud(true);
            } else {
              bird.active = false;
            }
          }
        }
      });

      const activeBirds = birds.current.filter(b => b.active);
      if (activeBirds.length === 0) {
        endRun();
        return;
      }

      // Spawn next obstacle group using pure spawner
      if (worldOffset.current - lastSpawn.current > dp.spawnInterval) {
        groupSeq.current += 1;
        const nextRng = () => (seededRandom.current ? seededRandom.current.next() : Math.random());
        const result = buildObstacleGroup({
          canvasWidth: w,
          canvasHeight: h,
          score: score.current,
          lastPortalScore: lastPortalScore.current,
          mode: modeRef.current,
          activeMode: activeMode.current,
          startingMode: startingModeRef.current,
          hasForcedPortalSpawned: hasForcedPortalSpawned.current,
          hasPortalOnScreen: obstacles.current.some(o => o.type === 'portal'),
          diffParams: dp,
          nextRng,
          groupSeq: groupSeq.current
        });
        if (result.spawnedForcedPortal) hasForcedPortalSpawned.current = true;
        if (result.spawnedPortal) lastPortalScore.current = score.current;
        obstacles.current.push(...result.obstacles);
        lastSpawn.current = worldOffset.current;
      }

      const leadBird = activeBirds.reduce((prev, curr) => (curr.x > prev.x ? curr : prev), activeBirds[0]);
      let closestHazardDist = Infinity;

      obstacles.current.forEach(obs => {
        obs.x -= moveStep;

        if (obs.movementPattern === 'orbit' && obs.orbitCenter) {
          obs.orbitAngle = (obs.orbitAngle ?? 0) + (obs.orbitSpeed ?? 0.04) * dt;
          obs.orbitCenter.x -= moveStep;
          const baseRadius = obs.orbitRadius ?? 100;
          const currentRadius = obs.isPulsing
            ? Math.max(45, baseRadius + Math.sin(worldOffset.current * 0.01) * (baseRadius * 0.45))
            : baseRadius;
          obs.x = obs.orbitCenter.x + Math.cos(obs.orbitAngle) * currentRadius;
          obs.y = obs.orbitCenter.y + Math.sin(obs.orbitAngle) * currentRadius;
          obs.rotation += 0.04 * dt;
        } else if (obs.movementPattern === 'spider') {
          obs.y = h / 2 + Math.sin(worldOffset.current * 0.012 + obs.phase) * (h * 0.36);
        } else if (obs.movementPattern === 'sway') {
          const anchor = obs.baseY ?? h / 2;
          obs.y = Math.max(60, Math.min(h - 60, anchor + Math.sin(worldOffset.current * 0.02 + obs.phase) * 58));
          obs.rotation += 0.025 * dt;
        } else if (obs.movementPattern === 'wave-top') {
          const anchor = obs.baseY ?? 90;
          obs.y = anchor + Math.sin(worldOffset.current * 0.02 + obs.phase) * 44;
          obs.rotation += 0.03 * dt;
        } else if (obs.movementPattern === 'wave-bottom') {
          const anchor = obs.baseY ?? h - 90;
          obs.y = anchor - Math.sin(worldOffset.current * 0.02 + obs.phase) * 44;
          obs.rotation -= 0.03 * dt;
        } else if (obs.movementPattern === 'laser') {
          obs.laserTimer = (obs.laserTimer || 0) + dt;
          const cycle = obs.laserTimer % 180;
          obs.laserState = cycle < 95 ? 'warning' : 'active';
        }

        // Scoring when passing obstacle group
        if (!obs.passed && obs.x < leadBird.x && obs.type !== 'powerup') {
          obs.passed = true;
          if (!scoredGroups.current.has(obs.groupId)) {
            scoredGroups.current.add(obs.groupId);
            const gain = calculateScoreGain(activeMode.current, activeBirds.length);
            score.current += gain;
            sounds.playScore(gain);
            particles.current.emitScoreExplosion(leadBird.x + 20, leadBird.y, activeMode.current);
            if (gain > 1) {
              particles.current.emitFloatingText(
                leadBird.x + 18,
                leadBird.y - 26,
                `+${gain}`,
                activeMode.current === ActiveMode.GRAVITY
                  ? '#fb923c'
                  : activeMode.current === ActiveMode.MIRROR
                    ? '#c084fc'
                    : '#60a5fa',
                1.05
              );
            }
            emitHud(true);
          }
        }

        activeBirds.forEach(bird => {
          const effectiveBirdR = BIRD_RADIUS * Math.max(0.95, 1 - bird.vel * 0.035);
          const dx = bird.x - obs.x;
          const dy = bird.y - obs.y;
          const dist = Math.hypot(dx, dy);

          // Track nearest hazard distance for Echo Engine proximity tension
          if (obs.type !== 'powerup' && obs.type !== 'portal' && obs.x + obs.width > bird.x - 40) {
            if (dist < closestHazardDist) closestHazardDist = dist;
          }

          // Power-up collection
          if (obs.type === 'powerup' && !obs.passed) {
            if (checkCircleCollision(bird.x, bird.y, effectiveBirdR, obs.x, obs.y, obs.width / 2 + 4)) {
              obs.passed = true;
              obs.x = -3000;
              if (obs.powerUpType === 'shield') {
                hasShield.current = true;
                sounds.playPowerUp();
                particles.current.emitPowerUpPickup(bird.x, bird.y, 'shield');
                particles.current.emitFloatingText(bird.x, bird.y - 24, 'SHIELD', '#38bdf8', 1.0);
              } else if (obs.powerUpType === 'slowmo') {
                slowMoTimer.current = 360;
                sounds.playSlowMo();
                particles.current.emitPowerUpPickup(bird.x, bird.y, 'slowmo');
                particles.current.emitFloatingText(bird.x, bird.y - 24, 'CHRONOS', '#34d399', 1.0);
              } else if (obs.powerUpType === 'star') {
                score.current += 50;
                sounds.playStarCollect();
                particles.current.emitPowerUpPickup(bird.x, bird.y, 'star');
                particles.current.emitFloatingText(bird.x, bird.y - 24, '+50', '#fbbf24', 1.25);
              }
              emitHud(true);
            }
            return;
          }

          if (obs.type === 'portal') {
            if (!obs.passed && checkCircleCollision(bird.x, bird.y, effectiveBirdR, obs.x, obs.y, obs.width / 2)) {
              const prevMode = activeMode.current;
              const nextMode = obs.portalType ?? ActiveMode.NORMAL;
              activeMode.current = nextMode;
              portalShifts.current += 1;
              obs.passed = true;
              obs.x = -3000;

              let portalRgba = 'rgba(255, 255, 255, ';
              let flashHex = '#ffffff';
              if (nextMode === ActiveMode.SPLIT) {
                portalRgba = 'rgba(59, 130, 246, ';
                flashHex = '#3b82f6';
              } else if (nextMode === ActiveMode.MIRROR) {
                portalRgba = 'rgba(168, 85, 247, ';
                flashHex = '#a855f7';
              } else if (nextMode === ActiveMode.GRAVITY) {
                portalRgba = 'rgba(249, 115, 22, ';
                flashHex = '#f97316';
              }

              sounds.playPortalShift();
              triggerFlash(flashHex, 0.35);
              screenShake.current = 6;
              particles.current.emitCollisionImpact(bird.x, bird.y, true, portalRgba);
              particles.current.emitFloatingText(bird.x, bird.y - 30, `${nextMode}!`, flashHex, 1.2);

              if (nextMode === ActiveMode.SPLIT && prevMode !== ActiveMode.SPLIT) {
                const spread = Math.min(160, h * 0.23);
                const centerY = Math.max(spread + 40, Math.min(h - spread - 40, bird.y));
                birds.current = [
                  { x: bird.x, y: centerY - spread, vel: bird.vel * 0.5, active: true, trail: [] },
                  { x: bird.x + 56, y: centerY, vel: bird.vel * 0.5, active: true, trail: [] },
                  { x: bird.x, y: centerY + spread, vel: bird.vel * 0.5, active: true, trail: [] }
                ];
              } else if (nextMode === ActiveMode.NORMAL && birds.current.length > 1) {
                birds.current = [{ ...bird, active: true, trail: [] }];
              }
              emitHud(true);
            }
            return;
          }

          if (invincibilityFrames.current > 0) return;

          if (obs.type === 'pillar') {
            if (checkCircleRectCollision(bird.x, bird.y, effectiveBirdR - 2, obs.x, obs.y, obs.width, obs.height)) {
              particles.current.emitCollisionImpact(bird.x, bird.y, false);
              handleCollision(bird);
            }
          } else if (obs.type === 'laser') {
            if (
              obs.laserState === 'active' &&
              checkCircleRectCollision(bird.x, bird.y, effectiveBirdR - 2, obs.x, obs.y, obs.width, obs.height)
            ) {
              particles.current.emitCollisionImpact(bird.x, bird.y, false);
              handleCollision(bird);
            }
          } else {
            const obsR = obs.width / 2 - 9;
            if (checkCircleCollision(bird.x, bird.y, effectiveBirdR - 2, obs.x, obs.y, obsR)) {
              particles.current.emitCollisionImpact(bird.x, bird.y, false);
              handleCollision(bird);
            } else if (
              !obs.nearMissed &&
              checkCircleCollision(bird.x, bird.y, effectiveBirdR + 18, obs.x, obs.y, obsR) &&
              obs.x < bird.x
            ) {
              obs.nearMissed = true;
              nearMissCount.current += 1;
              sounds.playNearMiss();
              particles.current.emitFloatingText(bird.x + 12, bird.y - 26, 'CLOSE!', '#fde047', 0.9);
            }
          }
        });
      });

      particles.current.update(dt);
      obstacles.current = obstacles.current.filter(obs => obs.x + 900 > 0);

      // Update continuous Echo Engine soundscape vector at ~8Hz
      const nowMs = performance.now();
      if (nowMs - lastAtmosphereEmitTime.current > 125) {
        lastAtmosphereEmitTime.current = nowMs;
        const proximity = Math.max(0, Math.min(1, 1 - (closestHazardDist - 60) / 360));
        const progression = Math.min(1, score.current / 120);
        const modeInstability =
          activeMode.current === ActiveMode.GRAVITY
            ? 0.72
            : activeMode.current === ActiveMode.MIRROR
              ? 0.58
              : activeMode.current === ActiveMode.SPLIT
                ? 0.45
                : 0.22;
        sounds.updateAtmosphere({
          tension: Math.min(1, 0.18 + progression * 0.45 + proximity * 0.4),
          instability: modeInstability,
          progression,
          proximity
        });
      }

      if (slowMoTimer.current > 0) {
        emitHud(false);
      }
    };

    const drawScene = (now: number) => {
      const { w, h } = viewSizeRef.current;

      ctx.save();

      // Subtle decaying screen shake
      if (screenShake.current > 0.1) {
        const sx = (Math.random() - 0.5) * screenShake.current;
        const sy = (Math.random() - 0.5) * screenShake.current;
        ctx.translate(sx, sy);
        screenShake.current *= 0.85;
      } else {
        screenShake.current = 0;
      }

      // Apply horizontal mirror dimension transform ONLY to world entities
      const shouldMirror = stateRef.current !== GameState.MENU && activeMode.current === ActiveMode.MIRROR;
      ctx.save();
      if (shouldMirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }

      drawBackground(ctx, w, h, worldOffset.current);

      if (stateRef.current === GameState.MENU) {
        // Atmospheric idle demo flight on menu backdrop
        const idleY = h * 0.46 + Math.sin(now * 0.0024) * 28;
        const idleX = Math.max(84, Math.min(w * 0.25, 260));
        drawBird(ctx, idleX, idleY, BIRD_RADIUS, Math.cos(now * 0.0024) * 2, ActiveMode.NORMAL, 0.9, false);
        ctx.restore();
        ctx.restore();
        return;
      }

      // Safe eye-tracking anchor for shadow monsters
      const activeBirds = birds.current.filter(b => b.active);
      const trackTarget = activeBirds[0] || birds.current[0] || { x: w * 0.25, y: h / 2 };

      birds.current.forEach(bird => {
        if (bird.active || bird.trail.length > 0) {
          drawTrail(ctx, bird.trail, BIRD_RADIUS, activeMode.current);
        }
      });

      obstacles.current.forEach(obs => {
        if (obs.type === 'pillar') {
          drawPillar(ctx, obs.x, obs.y, obs.width, obs.height, obs.y === 0);
        } else if (obs.type === 'portal') {
          drawPortal(ctx, obs.x, obs.y, obs.width / 2, obs.portalType ?? ActiveMode.NORMAL);
        } else if (obs.type === 'powerup') {
          drawPowerUp(ctx, obs.x, obs.y, obs.width / 2, obs.powerUpType || 'star');
        } else if (obs.type === 'laser') {
          drawLaser(ctx, obs.x, obs.y, obs.width, obs.height, obs.laserState || 'active');
        } else {
          drawMonster(
            ctx,
            obs.x,
            obs.y,
            obs.width / 2,
            obs.rotation,
            trackTarget.x,
            trackTarget.y,
            obs.monsterType,
            obs.type === 'spider'
          );
        }
      });

      birds.current.forEach(bird => {
        if (bird.active) {
          const opacity =
            invincibilityFrames.current > 0 && Math.floor(now / 90) % 2 === 0 ? 0.35 : 1.0;
          drawBird(ctx, bird.x, bird.y, BIRD_RADIUS, bird.vel, activeMode.current, opacity, hasShield.current);
        }
      });

      particles.current.draw(ctx);
      ctx.restore(); // End mirror transform so floating text reads correctly!

      // Draw floating text cleanly outside MIRROR transform (mirror X anchor when flipped)
      particles.current.drawFloatingTexts(ctx, shouldMirror ? w : undefined);

      // Subtle screen flash on portal shift / shield break / fatal hit
      if (flashAlpha.current > 0.01) {
        ctx.save();
        ctx.globalAlpha = flashAlpha.current;
        ctx.fillStyle = flashColor.current;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        flashAlpha.current *= 0.86;
      } else {
        flashAlpha.current = 0;
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const elapsed = lastFrameTimeRef.current ? now - lastFrameTimeRef.current : 16.6667;
      lastFrameTimeRef.current = now;
      const dt = normalizeDelta(elapsed);

      if (stateRef.current === GameState.MENU) {
        worldOffset.current += 1.4 * dt;
      } else if (stateRef.current === GameState.PLAYING) {
        updatePlaying(dt);
      }

      drawScene(now);
      requestRef.current = requestAnimationFrame(tick);
    };

    lastFrameTimeRef.current = performance.now();
    requestRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(requestRef.current);
    };
  }, [emitHud]);

  // Clean up music on unmount
  useEffect(() => {
    return () => {
      sounds.stopBackgroundMusic();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block touch-none cursor-pointer"
      onPointerDown={handlePointerDown}
      aria-label="ShadowFlap Game Canvas"
    />
  );
};

export default GameCanvas;
