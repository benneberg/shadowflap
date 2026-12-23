import React, { useState, useEffect, useCallback } from 'react';
import GameCanvas from './components/GameCanvas';
import {
  ActiveMode,
  Difficulty,
  GameMode,
  GameState,
  HudSnapshot,
  RunSummary
} from './types';
import { getRank } from './utils/gameLogic';
import { sounds } from './utils/sounds';
import {
  Trophy,
  Play,
  Calendar,
  RotateCcw,
  Zap,
  Check,
  Flame,
  Star,
  History,
  FastForward,
  Shield,
  Gauge,
  Pause,
  Volume2,
  VolumeX,
  Clock,
  Lock
} from 'lucide-react';

const HIGHSCORE_KEY = 'shadow_flap_highscore';
const RECENT_KEY = 'shadow_flap_recent';
const LEGACY_SEEDED_HIGHSCORE = 1500;

const SPLIT_UNLOCK = 30;
const MIRROR_UNLOCK = 120;
const GRAVITY_UNLOCK = 300;
const MASTER_UNLOCK = 500;

function readInt(key: string, fallback = 0): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function readRecentScores(): number[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0)
      .slice(0, 5);
  } catch {
    return [];
  }
}

function getDailyKey(): string {
  const d = new Date();
  return `daily_${d.getUTCFullYear()}_${d.getUTCMonth() + 1}_${d.getUTCDate()}`;
}

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  activeMode: ActiveMode.NORMAL,
  activeBirdCount: 1,
  hasShield: false,
  slowMoRemaining: 0,
  nearMissCount: 0,
  portalShifts: 0,
  seedLabel: ''
};

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>(GameState.MENU);
  const [gameMode, setGameMode] = useState<GameMode>(GameMode.RANDOM);
  const [difficulty, setDifficulty] = useState<Difficulty>(Difficulty.MEDIUM);
  const [selectedBonusMode, setSelectedBonusMode] = useState<ActiveMode>(ActiveMode.NORMAL);
  const [runCounter, setRunCounter] = useState(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [lastRun, setLastRun] = useState<RunSummary | null>(null);
  const [isNewRecord, setIsNewRecord] = useState(false);

  const [highScore, setHighScore] = useState(0);
  const [dailyHighScore, setDailyHighScore] = useState(0);
  const [recentScores, setRecentScores] = useState<number[]>([]);

  const [isMuted, setIsMuted] = useState(() => sounds.isMuted());
  const [volume, setVolume] = useState(() => sounds.getVolume());
  const [showAudioPopover, setShowAudioPopover] = useState(false);

  useEffect(() => {
    const savedHigh = readInt(HIGHSCORE_KEY, 0);
    const recent = readRecentScores();
    setRecentScores(recent);
    // Clean up legacy artificially-seeded 1500 score if user has no real runs beating it
    if (savedHigh === LEGACY_SEEDED_HIGHSCORE && !recent.some(s => s >= LEGACY_SEEDED_HIGHSCORE)) {
      setHighScore(0);
      try {
        localStorage.setItem(HIGHSCORE_KEY, '0');
      } catch {
        // Ignore
      }
    } else {
      setHighScore(savedHigh);
    }

    setDailyHighScore(readInt(getDailyKey(), 0));
  }, []);

  const handleToggleMute = useCallback(() => {
    const muted = sounds.toggleMute();
    setIsMuted(muted);
  }, []);

  const handleVolumeChange = useCallback((nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    sounds.setVolume(clamped);
    if (clamped > 0 && sounds.isMuted()) {
      sounds.setMuted(false);
      setIsMuted(false);
    }
  }, []);

  const startGame = useCallback((mode: GameMode) => {
    setGameMode(mode);
    setGameState(GameState.PLAYING);
    setShowAudioPopover(false);
    setIsNewRecord(false);
    setHud(INITIAL_HUD);
    setRunCounter(prev => prev + 1);
  }, []);

  const togglePause = useCallback(() => {
    setGameState(prev => {
      if (prev === GameState.PLAYING) return GameState.PAUSED;
      if (prev === GameState.PAUSED) return GameState.PLAYING;
      return prev;
    });
  }, []);

  const handleGameOver = useCallback(
    (summary: RunSummary) => {
      setLastRun(summary);
      setGameState(GameState.GAMEOVER);

      setRecentScores(prev => {
        const updated = [summary.score, ...prev].slice(0, 5);
        try {
          localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
        } catch {
          // Ignore
        }
        return updated;
      });

      if (summary.mode === GameMode.RANDOM || summary.mode === GameMode.MASTER) {
        if (summary.score > highScore && summary.score > 0) {
          setHighScore(summary.score);
          setIsNewRecord(true);
          try {
            localStorage.setItem(HIGHSCORE_KEY, summary.score.toString());
          } catch {
            // Ignore
          }
        }
      } else {
        const dKey = getDailyKey();
        if (summary.score > dailyHighScore && summary.score > 0) {
          setDailyHighScore(summary.score);
          setIsNewRecord(true);
          try {
            localStorage.setItem(dKey, summary.score.toString());
          } catch {
            // Ignore
          }
        }
      }
    },
    [highScore, dailyHighScore]
  );

  // Global keyboard shortcuts (Pause, Mute, Quick Restart)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        if (gameState === GameState.PLAYING || gameState === GameState.PAUSED) {
          e.preventDefault();
          togglePause();
        } else if (showAudioPopover) {
          setShowAudioPopover(false);
        }
      } else if (gameState === GameState.GAMEOVER && (e.code === 'Enter' || e.code === 'KeyR')) {
        e.preventDefault();
        startGame(gameMode);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, gameMode, handleToggleMute, togglePause, startGame, showAudioPopover]);

  const toggleBonusMode = (mode: ActiveMode) => {
    setSelectedBonusMode(prev => (prev === mode ? ActiveMode.NORMAL : mode));
  };

  const canSplit = highScore >= SPLIT_UNLOCK;
  const canMirror = highScore >= MIRROR_UNLOCK;
  const canGravity = highScore >= GRAVITY_UNLOCK;
  const canMaster = highScore >= MASTER_UNLOCK;

  const activeMultiplier =
    hud.activeMode === ActiveMode.SPLIT
      ? Math.max(1, hud.activeBirdCount)
      : hud.activeMode === ActiveMode.MIRROR
        ? 3
        : hud.activeMode === ActiveMode.GRAVITY
          ? 5
          : 1;

  const modeBadgeClass =
    hud.activeMode === ActiveMode.SPLIT
      ? 'bg-blue-500/20 border-blue-400/50 text-blue-300'
      : hud.activeMode === ActiveMode.MIRROR
        ? 'bg-purple-500/20 border-purple-400/50 text-purple-300'
        : hud.activeMode === ActiveMode.GRAVITY
          ? 'bg-orange-500/20 border-orange-400/50 text-orange-300'
          : '';

  const displayScore = lastRun?.score ?? hud.score;
  const rank = getRank(displayScore);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b0c12] font-sans text-white select-none">
      {/* Full-viewport live game canvas */}
      <div className="absolute inset-0 z-0">
        <GameCanvas
          mode={gameMode}
          state={gameState}
          difficulty={difficulty}
          runCounter={runCounter}
          onGameOver={handleGameOver}
          onHudUpdate={setHud}
          startingMode={selectedBonusMode}
        />
      </div>

      {/* Top-right global utility controls (Audio + Pause) */}
      <div className="absolute top-3 right-3 sm:top-4 sm:right-4 z-30 flex items-center gap-2 safe-pt">
        {showAudioPopover && (
          <div className="bg-black/85 backdrop-blur-md border border-white/15 rounded-xl px-3 py-2 flex items-center gap-2.5 shadow-2xl animate-fade-in">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Vol</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={e => handleVolumeChange(parseFloat(e.target.value))}
              aria-label="Master volume"
              className="w-20 accent-red-500 cursor-pointer"
            />
            <span className="text-[10px] font-mono text-gray-300 w-7 text-right">
              {Math.round((isMuted ? 0 : volume) * 100)}%
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowAudioPopover(prev => !prev)}
          onDoubleClick={handleToggleMute}
          aria-label={isMuted ? 'Audio muted — open volume controls' : 'Open volume controls'}
          className="w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer"
          title="Volume (M to mute)"
        >
          {isMuted ? (
            <VolumeX size={18} className="text-gray-400" />
          ) : (
            <Volume2 size={18} className="text-white" />
          )}
        </button>

        {(gameState === GameState.PLAYING || gameState === GameState.PAUSED) && (
          <button
            type="button"
            onClick={togglePause}
            aria-label={gameState === GameState.PAUSED ? 'Resume game' : 'Pause game'}
            className="w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer"
            title="Pause (P / Esc)"
          >
            {gameState === GameState.PAUSED ? (
              <Play size={17} className="fill-current text-white ml-0.5" />
            ) : (
              <Pause size={17} className="text-white" />
            )}
          </button>
        )}
      </div>

      {/* MENU SCREEN */}
      {gameState === GameState.MENU && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/55 backdrop-blur-[2px] safe-px safe-pt safe-pb text-center animate-fade-in overflow-y-auto">
          <div className="my-2 sm:my-4 flex flex-col items-center max-w-sm px-2">
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight uppercase italic drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)] leading-tight">
              Shadow<span className="text-red-500">Flap</span>
            </h1>
            <span className="text-[11px] uppercase tracking-[0.28em] text-red-400/90 font-bold mt-0.5">
              Monster Chase
            </span>
            <p className="text-gray-300/90 mt-2 text-xs sm:text-sm italic">
              “Shift dimensions, survive the swarm.”
            </p>
          </div>

          {/* Difficulty Selector */}
          <div className="w-full max-w-xs mb-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-gray-300 uppercase tracking-wider mb-1.5 px-1">
              <span className="flex items-center gap-1.5">
                <Gauge size={13} /> Difficulty
              </span>
              <span className="text-gray-400 text-[10px]">
                {difficulty === Difficulty.EASY && 'Wider Gaps & Slower'}
                {difficulty === Difficulty.MEDIUM && 'Standard Balance'}
                {difficulty === Difficulty.HARD && 'Hyper Speed & Tight Gaps'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 bg-black/50 p-1 rounded-xl border border-white/15 backdrop-blur-sm">
              {[
                { key: Difficulty.EASY, label: 'Easy', active: 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20' },
                { key: Difficulty.MEDIUM, label: 'Medium', active: 'bg-blue-500 text-white shadow-lg shadow-blue-500/20' },
                { key: Difficulty.HARD, label: 'Hard', active: 'bg-red-600 text-white shadow-lg shadow-red-600/25' }
              ].map(opt => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setDifficulty(opt.key)}
                  className={`py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                    difficulty === opt.key
                      ? opt.active
                      : 'text-gray-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mode Selection */}
          <div className="grid grid-cols-1 gap-2.5 w-full max-w-xs mb-3">
            <button
              type="button"
              onClick={() => startGame(GameMode.RANDOM)}
              className="group flex items-center justify-between bg-white text-black px-5 py-3 rounded-2xl font-bold text-base active:scale-95 hover:bg-gray-100 transition-all shadow-lg cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Play className="fill-current text-black" size={18} />
                <span>
                  {selectedBonusMode !== ActiveMode.NORMAL
                    ? `Start ${selectedBonusMode}`
                    : 'Endless Run'}
                </span>
              </div>
              <span className="text-[10px] opacity-60 font-black tracking-widest tabular-nums">
                BEST {highScore}
              </span>
            </button>

            <button
              type="button"
              onClick={() => startGame(GameMode.DAILY)}
              className="group flex items-center justify-between bg-black/75 text-white px-5 py-3 rounded-2xl font-bold text-base border border-white/15 active:scale-95 hover:bg-gray-900 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Calendar size={18} className="text-blue-400" />
                <span>Daily Track</span>
              </div>
              <span className="text-[10px] opacity-65 font-black tracking-widest tabular-nums">
                BEST {dailyHighScore}
              </span>
            </button>

            <button
              type="button"
              onClick={() => startGame(GameMode.MASTER)}
              disabled={!canMaster}
              className={`group flex items-center justify-between px-5 py-3 rounded-2xl font-bold text-base transition-all ${
                canMaster
                  ? 'bg-red-600 text-white active:scale-95 hover:bg-red-500 shadow-lg shadow-red-600/25 cursor-pointer'
                  : 'bg-black/50 text-gray-500 border border-white/10 opacity-65 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Flame size={18} className={canMaster ? 'text-yellow-300' : ''} />
                <span>Chaos Master</span>
              </div>
              <span className="text-[10px] uppercase font-black tracking-widest flex items-center gap-1">
                {canMaster ? (
                  'Chaos'
                ) : (
                  <>
                    <Lock size={10} /> {MASTER_UNLOCK}
                  </>
                )}
              </span>
            </button>
          </div>

          {/* Start Portal Practice Selection */}
          <div className="flex flex-col items-center w-full max-w-xs my-1.5">
            <span className="text-[9px] font-bold text-gray-400 mb-1.5 uppercase tracking-widest">
              Start Portal (Practice)
            </span>
            <div className="grid grid-cols-3 gap-2 w-full">
              {[
                {
                  mode: ActiveMode.SPLIT,
                  unlocked: canSplit,
                  req: SPLIT_UNLOCK,
                  activeClass: 'bg-blue-600 border-blue-400 ring-2 ring-blue-400/50',
                  idleClass: 'border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20',
                  iconClass: 'text-blue-400'
                },
                {
                  mode: ActiveMode.MIRROR,
                  unlocked: canMirror,
                  req: MIRROR_UNLOCK,
                  activeClass: 'bg-purple-600 border-purple-400 ring-2 ring-purple-400/50',
                  idleClass: 'border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20',
                  iconClass: 'text-purple-400'
                },
                {
                  mode: ActiveMode.GRAVITY,
                  unlocked: canGravity,
                  req: GRAVITY_UNLOCK,
                  activeClass: 'bg-orange-600 border-orange-400 ring-2 ring-orange-400/50',
                  idleClass: 'border-orange-500/40 bg-orange-500/10 hover:bg-orange-500/20',
                  iconClass: 'text-orange-400'
                }
              ].map(item => {
                const isSelected = selectedBonusMode === item.mode;
                return (
                  <button
                    key={item.mode}
                    type="button"
                    disabled={!item.unlocked}
                    onClick={() => toggleBonusMode(item.mode)}
                    className={`relative p-2.5 rounded-xl border flex flex-col items-center justify-center transition-all ${
                      item.unlocked
                        ? `${isSelected ? item.activeClass : item.idleClass} cursor-pointer`
                        : 'border-white/10 bg-black/45 opacity-45 cursor-not-allowed'
                    }`}
                  >
                    {isSelected && <Check size={12} className="absolute top-1 right-1 text-white" />}
                    {item.unlocked ? (
                      <Zap size={17} className={isSelected ? 'text-white' : item.iconClass} />
                    ) : (
                      <Lock size={14} className="text-gray-500" />
                    )}
                    <span className="text-[9px] font-bold mt-1 uppercase">{item.mode}</span>
                    {!item.unlocked && (
                      <span className="text-[8px] text-gray-500 font-mono">{item.req}+</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2 text-gray-400 text-[10px] font-semibold uppercase tracking-widest">
            <Trophy size={12} />
            <span>Tap / Space to Flap</span>
            <span className="text-white/25">•</span>
            <span>P Pause</span>
            <span className="text-white/25">•</span>
            <span>M Mute</span>
          </div>
        </div>
      )}

      {/* LIVE PLAYING HUD (un-mirrored React overlay) */}
      {(gameState === GameState.PLAYING || gameState === GameState.PAUSED) && (
        <>
          {/* Active Power-Up Badges (top-left) */}
          <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-20 flex flex-col gap-2 pointer-events-none safe-pt">
            {hud.hasShield && (
              <div className="flex items-center gap-1.5 bg-slate-950/80 border border-sky-400/70 px-3 py-1.5 rounded-lg text-sky-300 text-[11px] font-black uppercase tracking-wider shadow-lg backdrop-blur-sm">
                <Shield size={13} className="fill-sky-400/25" />
                <span>Shield Active</span>
              </div>
            )}
            {hud.slowMoRemaining > 0 && (
              <div className="bg-slate-950/80 border border-emerald-400/70 px-3 py-1.5 rounded-lg shadow-lg backdrop-blur-sm min-w-[132px]">
                <div className="flex items-center justify-between gap-2 text-emerald-300 text-[11px] font-black uppercase tracking-wider">
                  <span className="flex items-center gap-1">
                    <Clock size={12} /> Chronos
                  </span>
                  <span className="font-mono tabular-nums">{hud.slowMoRemaining.toFixed(1)}s</span>
                </div>
                <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden mt-1">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-100"
                    style={{ width: `${Math.min(100, (hud.slowMoRemaining / 6) * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Centered Score & Dimension Multiplier */}
          <div className="absolute top-0 inset-x-0 z-10 flex flex-col items-center pt-5 sm:pt-7 pointer-events-none safe-pt">
            <div className="bg-black/60 backdrop-blur-md px-6 py-1 rounded-full border border-white/20 shadow-xl">
              <span className="text-3xl sm:text-4xl font-black tabular-nums">{hud.score}</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-[9px] font-bold uppercase tracking-[0.22em] text-white/75">
              <span>
                {gameMode === GameMode.DAILY
                  ? 'Daily Track'
                  : gameMode === GameMode.MASTER
                    ? 'Chaos Track'
                    : 'Endless'}
              </span>
              <span className="text-white/35">•</span>
              <span
                className={
                  difficulty === Difficulty.HARD
                    ? 'text-red-400'
                    : difficulty === Difficulty.EASY
                      ? 'text-emerald-400'
                      : 'text-blue-400'
                }
              >
                {difficulty}
              </span>
            </div>
            {hud.activeMode !== ActiveMode.NORMAL && (
              <div
                className={`mt-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-widest backdrop-blur-sm ${modeBadgeClass}`}
              >
                {hud.activeMode} ×{activeMultiplier}
              </div>
            )}
          </div>

          {gameState === GameState.PLAYING && hud.score === 0 && (
            <div className="absolute bottom-14 sm:bottom-20 inset-x-0 flex flex-col items-center animate-pulse pointer-events-none opacity-75">
              <div className="w-10 h-10 border-2 border-white rounded-full flex items-center justify-center mb-1.5">
                <div className="w-2 h-2 bg-white rounded-full" />
              </div>
              <span className="text-[10px] font-bold uppercase tracking-widest">
                Tap or Press Space
              </span>
            </div>
          )}
        </>
      )}

      {/* PAUSE OVERLAY */}
      {gameState === GameState.PAUSED && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm p-6 text-center animate-fade-in">
          <div className="bg-[#11131d]/95 border border-white/15 rounded-2xl p-6 w-full max-w-xs shadow-2xl">
            <h2 className="text-2xl font-black uppercase tracking-widest mb-1">Paused</h2>
            <p className="text-xs text-gray-400 mb-5 tabular-nums">
              Current Score: <span className="text-white font-bold">{hud.score}</span>
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="flex items-center justify-center gap-2 bg-white text-black py-3 rounded-xl font-black uppercase tracking-wider hover:bg-gray-200 transition-colors cursor-pointer"
              >
                <Play size={16} className="fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={() => startGame(gameMode)}
                className="flex items-center justify-center gap-2 bg-white/10 text-white py-2.5 rounded-xl font-bold text-sm hover:bg-white/20 transition-colors cursor-pointer"
              >
                <RotateCcw size={15} />
                Restart Run
              </button>
              <button
                type="button"
                onClick={() => {
                  sounds.stopBackgroundMusic();
                  setGameState(GameState.MENU);
                }}
                className="py-2 text-gray-400 font-bold uppercase text-[11px] tracking-[0.2em] hover:text-white transition-colors cursor-pointer"
              >
                Return to Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAMEOVER SCREEN */}
      {gameState === GameState.GAMEOVER && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-between bg-black/88 backdrop-blur-md safe-px safe-pt safe-pb text-center animate-zoom-in">
          <div className="flex items-center gap-2 text-red-500 font-black text-base sm:text-lg uppercase tracking-widest pt-2">
            <Flame size={18} className="animate-pulse" />
            Run Terminated
          </div>

          <div className="relative p-4 sm:p-5 bg-white/5 rounded-2xl border border-white/10 w-full max-w-sm my-auto shadow-2xl">
            <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-[#0b0c12] px-3 py-0.5 rounded-full border border-white/20 text-[9px] font-bold uppercase tracking-widest text-gray-400 whitespace-nowrap">
              Performance Registry
            </div>

            <div className="grid grid-cols-2 gap-4 items-center">
              <div className="flex flex-col items-center justify-center border-r border-white/10 pr-2">
                <div className="text-gray-400 uppercase text-[9px] font-bold tracking-widest mb-0.5">
                  Score
                </div>
                <div className="text-5xl sm:text-6xl font-black tabular-nums leading-none tracking-tight my-1">
                  {displayScore}
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex items-center gap-1">
                    <span className="text-[8px] font-bold uppercase text-gray-500">Rank</span>
                    <span className={`text-xl font-black ${rank.color}`}>{rank.label}</span>
                  </div>
                  {isNewRecord && (
                    <div className="flex items-center gap-0.5 text-yellow-400 bg-yellow-400/10 px-1.5 py-0.5 rounded text-[8px] font-black uppercase">
                      <Star className="fill-current" size={10} />
                      <span>Record</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1.5 pl-1 text-left">
                <div className="flex justify-between items-center bg-white/5 px-2.5 py-1.5 rounded-lg border border-white/5">
                  <span className="text-[9px] text-gray-400 font-bold uppercase">Best</span>
                  <span className="text-sm font-black tabular-nums">{highScore}</span>
                </div>
                <div className="flex justify-between items-center bg-white/5 px-2.5 py-1.5 rounded-lg border border-white/5">
                  <span className="text-[9px] text-gray-400 font-bold uppercase">Daily</span>
                  <span className="text-sm font-black tabular-nums">{dailyHighScore}</span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-[9px] text-gray-300 mt-0.5">
                  <div className="bg-white/5 px-2 py-1 rounded-md text-center">
                    <span className="block text-[7px] text-gray-500 uppercase font-bold">Portals</span>
                    <span className="font-mono font-bold">{lastRun?.portalShifts ?? 0}</span>
                  </div>
                  <div className="bg-white/5 px-2 py-1 rounded-md text-center">
                    <span className="block text-[7px] text-gray-500 uppercase font-bold">Close</span>
                    <span className="font-mono font-bold">{lastRun?.nearMisses ?? 0}</span>
                  </div>
                </div>
              </div>
            </div>

            {recentScores.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 text-[8px] text-gray-500 uppercase font-bold tracking-wider shrink-0">
                  <History size={10} /> Recent
                </span>
                <div className="flex gap-1 overflow-hidden">
                  {recentScores.slice(0, 5).map((s, i) => (
                    <span
                      key={`${i}-${s}`}
                      className="bg-white/10 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded text-gray-300 tabular-nums"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-white/10">
              <div
                className={`p-2 rounded-xl border flex items-center gap-2 ${
                  displayScore >= 100
                    ? 'bg-yellow-500/10 border-yellow-500/40 text-yellow-400'
                    : 'bg-white/5 border-white/5 text-gray-600'
                }`}
              >
                <Trophy size={16} />
                <div className="text-left leading-none">
                  <div className="text-[9px] font-black uppercase">100 Streak</div>
                  <div className="text-[7px] opacity-75">Survivor Medal</div>
                </div>
              </div>
              <div
                className={`p-2 rounded-xl border flex items-center gap-2 ${
                  displayScore >= 25
                    ? 'bg-blue-500/10 border-blue-500/40 text-blue-400'
                    : 'bg-white/5 border-white/5 text-gray-600'
                }`}
              >
                <FastForward size={16} />
                <div className="text-left leading-none">
                  <div className="text-[9px] font-black uppercase">Velocity</div>
                  <div className="text-[7px] opacity-75">Score 25+</div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 w-full max-w-xs pb-1">
            <button
              type="button"
              onClick={() => startGame(gameMode)}
              className="flex items-center justify-center gap-2.5 bg-white text-black px-6 py-3.5 rounded-2xl font-black text-lg active:scale-95 hover:bg-gray-200 transition-all shadow-[0_0_25px_rgba(255,255,255,0.25)] cursor-pointer"
            >
              <RotateCcw size={20} />
              Redeploy
            </button>
            <button
              type="button"
              onClick={() => setGameState(GameState.MENU)}
              className="py-2 text-gray-400 font-bold uppercase text-[11px] tracking-[0.2em] hover:text-white transition-colors cursor-pointer"
            >
              Return to Interface
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
