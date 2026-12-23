export enum GameMode {
  RANDOM = 'RANDOM',
  DAILY = 'DAILY',
  MASTER = 'MASTER'
}

export enum Difficulty {
  EASY = 'EASY',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD'
}

export enum GameState {
  MENU = 'MENU',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  GAMEOVER = 'GAMEOVER'
}

export enum ActiveMode {
  NORMAL = 'NORMAL',
  SPLIT = 'SPLIT',
  MIRROR = 'MIRROR',
  GRAVITY = 'GRAVITY'
}

export interface Point {
  x: number;
  y: number;
}

export type MonsterType = 'saw' | 'gear' | 'bloat' | 'square' | 'chaser' | 'blade';

export type PowerUpType = 'shield' | 'slowmo' | 'star';

export type ObstacleType = 'pillar' | 'monster' | 'spider' | 'portal' | 'powerup' | 'laser';

export type MovementPattern = 'static' | 'orbit' | 'spider' | 'sway' | 'wave-top' | 'wave-bottom' | 'laser';

export interface ActivePowerUps {
  hasShield: boolean;
  slowMoRemaining: number;
}

export interface Obstacle {
  id: string;
  groupId: string;
  type: ObstacleType;
  movementPattern?: MovementPattern;
  portalType?: ActiveMode;
  monsterType?: MonsterType;
  powerUpType?: PowerUpType;
  laserState?: 'warning' | 'active';
  laserTimer?: number;
  x: number;
  y: number;
  baseY?: number;
  width: number;
  height: number;
  speedX: number;
  speedY: number;
  phase: number;
  rotation: number;
  passed: boolean;
  nearMissed?: boolean;
  orbitCenter?: Point;
  orbitRadius?: number;
  orbitAngle?: number;
  orbitSpeed?: number;
  isPulsing?: boolean;
}

export interface GameSettings {
  gravity: number;
  flapStrength: number;
  speed: number;
  gapSize: number;
}

export interface DifficultyParams {
  speed: number;
  speedMult: number;
  gapBase: number;
  gapShrinkRate: number;
  spawnInterval: number;
  gravity: number;
  flap: number;
}

export interface HudSnapshot {
  score: number;
  activeMode: ActiveMode;
  activeBirdCount: number;
  hasShield: boolean;
  slowMoRemaining: number; // seconds
  nearMissCount: number;
  portalShifts: number;
  seedLabel: string;
}

export interface RunSummary {
  score: number;
  nearMisses: number;
  portalShifts: number;
  mode: GameMode;
  difficulty: Difficulty;
}
