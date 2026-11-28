import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Pause,
  Play,
  RotateCw,
  Volume2,
  VolumeX,
  ArrowDownToLine,
  Sparkles,
} from 'lucide-react';
import { BlockPreviewSvg } from './components/BlockPreviewSvg';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { MATERIAL_CONFIG } from './game/blocks';
import { sound } from './game/sound';
import { TowerCanvas, type TowerCanvasHandle } from './game/TowerCanvas';
import {
  DIFFICULTIES,
  type DifficultyId,
  type GameState,
  type HudSnapshot,
  type LeaderboardEntry,
  type RunSummary,
} from './game/types';

type ActiveTab = 'play' | 'leaderboard' | 'rules';

const INITIAL_HUD: HudSnapshot = {
  timeRemaining: 60,
  score: 0,
  heightMeters: 0,
  peakHeightMeters: 0,
  minSurvivalHeightMeters: 0,
  blocksPlaced: 0,
  fallenBlocks: 0,
  combo: 1,
  maxCombo: 1,
  towerLevel: 1,
  instability: 0,
  isSlowMo: false,
  windForce: 0,
  jellyCooldownRemaining: 0,
  jellyMaxCooldown: 7.5,
  jellyActive: false,
  nextBlock: {
    material: 'wood',
    shape: 'slab',
    width: 88,
    height: 36,
    rotationSteps: 0,
    label: 'Wide Slab',
  },
  currentBlock: {
    material: 'wood',
    shape: 'beam',
    width: 126,
    height: 28,
    rotationSteps: 0,
    label: 'Starter Beam',
  },
  lastEventText: null,
};

export default function App() {
  const canvasRef = useRef<TowerCanvasHandle | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('play');
  const [difficultyId, setDifficultyId] = useState<DifficultyId>('normal');
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [muted, setMuted] = useState(false);

  // Leaderboard state
  const [lbEntries, setLbEntries] = useState<LeaderboardEntry[]>([]);
  const [lbLoading, setLbLoading] = useState(true);
  const [lbError, setLbError] = useState<string | null>(null);
  const [lbFilter, setLbFilter] = useState<DifficultyId | 'all'>('all');
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('wobble_player_name') || '';
    } catch {
      return '';
    }
  });
  const [submittingScore, setSubmittingScore] = useState(false);
  const [submittedRank, setSubmittedRank] = useState<number | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const difficulty = DIFFICULTIES[difficultyId];

  const fetchLeaderboard = useCallback(async (filter: DifficultyId | 'all') => {
    setLbLoading(true);
    setLbError(null);
    try {
      const res = await fetch(`/api/leaderboard?difficulty=${encodeURIComponent(filter)}`);
      if (!res.ok) throw new Error('Failed to load standings');
      const data = await res.json();
      setLbEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch {
      setLbError('Unable to reach leaderboard right now.');
    } finally {
      setLbLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLeaderboard(lbFilter);
  }, [lbFilter, fetchLeaderboard]);

  const toggleMute = () => {
    const next = !muted;
    sound.muted = next;
    setMuted(next);
  };

  const startNewRun = (selectedDiffId?: DifficultyId) => {
    if (selectedDiffId) {
      setDifficultyId(selectedDiffId);
    }
    sound.unlock();
    setRunSummary(null);
    setSubmittedRank(null);
    setSubmittedId(null);
    setSubmitError(null);
    setActiveTab('play');
    canvasRef.current?.resetRun();
    setGameState('PLAYING');
  };

  const handleGameOver = useCallback((summary: RunSummary) => {
    setRunSummary(summary);
    setGameState('GAME_OVER');
  }, []);

  const handleTogglePause = useCallback(() => {
    setGameState((prev) => {
      if (prev === 'PLAYING') return 'PAUSED';
      if (prev === 'PAUSED') return 'PLAYING';
      return prev;
    });
  }, []);

  // Pause shortcut (Escape / P)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        handleTogglePause();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleTogglePause]);

  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runSummary || submittingScore || submittedId) return;

    const cleanName = playerName.trim() || 'Builder';
    try {
      localStorage.setItem('wobble_player_name', cleanName);
    } catch {
      // ignore storage failure
    }

    setSubmittingScore(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerName: cleanName,
          score: runSummary.score,
          heightMeters: runSummary.peakHeightMeters,
          blocksPlaced: runSummary.blocksPlaced,
          maxCombo: runSummary.maxCombo,
          difficulty: runSummary.difficulty,
          appLevel: runSummary.towerLevel,
          outcome: runSummary.reason,
        }),
      });
      if (!res.ok) throw new Error('Save failed');
      const data = await res.json();
      setSubmittedRank(data.rank ?? null);
      setSubmittedId(data.entry?.id ?? null);
      await fetchLeaderboard(lbFilter);
    } catch {
      setSubmitError('Could not save score. Please try again.');
    } finally {
      setSubmittingScore(false);
    }
  };

  const currentMat = MATERIAL_CONFIG[hud.currentBlock.material];
  const nextMat = MATERIAL_CONFIG[hud.nextBlock.material];
  const jellyReady = hud.jellyCooldownRemaining <= 0.05 && !hud.jellyActive;
  const jellyPct =
    hud.jellyMaxCooldown > 0
      ? Math.max(0, Math.min(100, (1 - hud.jellyCooldownRemaining / hud.jellyMaxCooldown) * 100))
      : 100;

  return (
    <div className="min-h-dvh flex flex-col bg-[#F4F6FB] text-[#0F172A]">
      {/* Top Bar: strict 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 lg:px-6 h-12 lg:h-14 flex items-center justify-between gap-4 lg:gap-8">
        <button
          type="button"
          onClick={() => {
            setActiveTab('play');
            if (gameState !== 'PLAYING') setGameState('TITLE_MENU');
          }}
          className="font-display text-lg lg:text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Wobble Tower
        </button>

        <nav className="flex items-center gap-4 lg:gap-6 text-xs lg:text-sm font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('play')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'play'
                ? 'border-[#FF5A36] text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Play
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('leaderboard');
              fetchLeaderboard(lbFilter);
            }}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'leaderboard'
                ? 'border-[#FF5A36] text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Leaderboard
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'rules'
                ? 'border-[#FF5A36] text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Rules
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => startNewRun()}
            className="px-3.5 py-1.5 lg:px-4 lg:py-2 text-xs font-bold text-white bg-[#FF5A36] hover:bg-[#E84925] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Run
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 py-2 lg:px-6 lg:py-4 flex flex-col">
        {activeTab === 'leaderboard' ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 lg:p-6 shadow-xs">
            <LeaderboardPanel
              entries={lbEntries}
              loading={lbLoading}
              error={lbError}
              filter={lbFilter}
              onFilterChange={setLbFilter}
              highlightId={submittedId}
            />
          </section>
        ) : activeTab === 'rules' ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-5 lg:p-8 shadow-xs max-w-3xl mx-auto w-full space-y-6">
            <div>
              <h1 className="font-display text-2xl font-extrabold text-slate-900">
                How to Play Wobble Tower
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Tetris meets Jenga with live rigid-body physics. Build as high as you can in 60 seconds without tipping over.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Controls
                </h2>
                <ul className="mt-2 space-y-1.5 text-sm text-slate-600">
                  <li>Touch & drag on the arena (or Arrow keys / A & D) to position the block.</li>
                  <li>Lift finger, tap, or press Space / Down to drop.</li>
                  <li>Press W / Up / R or tap Rotate to spin blocks 90 degrees.</li>
                  <li>Press J / E or tap Jelly Push to stabilize a leaning tower.</li>
                </ul>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Scoring & Survival
                </h2>
                <ul className="mt-2 space-y-1.5 text-sm text-slate-600">
                  <li>You have 60 seconds per run. Surviving all 60s awards a height bonus.</li>
                  <li>Every placed block displays its earned score directly on the block face.</li>
                  <li>Centered, level landings score Perfect Bonus and stack up to an 8× combo.</li>
                  <li>Game ends if 3 blocks tumble off or the tower falls below the red Min line.</li>
                </ul>
              </div>
            </div>

            <div>
              <h2 className="font-display text-base font-bold text-slate-900 mb-3">
                Special Block Physics
              </h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(['wood', 'ice', 'anvil', 'rubber'] as const).map((matKey) => {
                  const mat = MATERIAL_CONFIG[matKey];
                  return (
                    <div
                      key={matKey}
                      className="p-3.5 rounded-xl border border-slate-200 bg-white flex items-start gap-3"
                    >
                      <span
                        className="w-4 h-4 rounded-sm mt-0.5 shrink-0 border"
                        style={{ backgroundColor: mat.fill, borderColor: mat.stroke }}
                      />
                      <div>
                        <div className="text-sm font-bold text-slate-900">{mat.label}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {mat.shortTag} · {mat.scoreMultiplier}× pts
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => startNewRun()}
                className="px-5 py-2.5 text-sm font-bold text-white bg-[#FF5A36] hover:bg-[#E84925] rounded-xl transition-colors cursor-pointer"
              >
                Start Building
              </button>
            </div>
          </section>
        ) : (
          /* PLAY VIEW */
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-3 lg:gap-5 items-stretch min-h-0">
            {/* Left / Main Arena Column */}
            <div className="flex flex-col min-h-[calc(100dvh-70px)] lg:min-h-[640px] lg:h-[calc(100dvh-96px)] gap-2">
              {/* Compact HUD Bar */}
              <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2 shadow-2xs shrink-0">
                <div className="flex items-center gap-3 sm:gap-5 overflow-x-auto">
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">TIME</div>
                    <div
                      className={`font-mono-num text-base sm:text-lg font-bold leading-tight ${
                        hud.timeRemaining <= 10 ? 'text-red-600' : 'text-slate-900'
                      }`}
                    >
                      {hud.timeRemaining.toFixed(1)}s
                    </div>
                  </div>

                  <div className="h-6 w-px bg-slate-200 shrink-0" />

                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">SCORE</div>
                    <div className="font-mono-num text-base sm:text-lg font-bold text-slate-900 leading-tight">
                      {hud.score.toLocaleString()}
                    </div>
                  </div>

                  <div className="h-6 w-px bg-slate-200 shrink-0" />

                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">HEIGHT</div>
                    <div className="font-mono-num text-base sm:text-lg font-bold text-blue-600 leading-tight">
                      {hud.heightMeters.toFixed(1)}m
                    </div>
                  </div>

                  <div className="h-6 w-px bg-slate-200 shrink-0" />

                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">COMBO</div>
                    <div className="font-mono-num text-base sm:text-lg font-bold text-[#FF5A36] leading-tight">
                      ×{hud.combo}
                    </div>
                  </div>

                  <div className="hidden sm:block h-6 w-px bg-slate-200 shrink-0" />

                  <div className="hidden sm:block">
                    <div className="text-[10px] font-semibold text-slate-500">TIER</div>
                    <div className="font-mono-num text-base font-bold text-slate-900 leading-tight">
                      Lv {hud.towerLevel}
                    </div>
                  </div>
                </div>

                {/* Utility buttons + Next block mini indicator on mobile */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="flex lg:hidden items-center gap-1.5 pr-1">
                    <BlockPreviewSvg blueprint={hud.nextBlock} size={34} />
                  </div>
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  {gameState === 'PLAYING' || gameState === 'PAUSED' ? (
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      aria-label={gameState === 'PAUSED' ? 'Resume game' : 'Pause game'}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      {gameState === 'PAUSED' ? (
                        <Play className="w-4 h-4" />
                      ) : (
                        <Pause className="w-4 h-4" />
                      )}
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Physics Canvas Wrapper */}
              <div className="relative flex-1 min-h-[340px]">
                <TowerCanvas
                  ref={canvasRef}
                  gameState={gameState}
                  difficulty={difficulty}
                  onHudUpdate={setHud}
                  onGameOver={handleGameOver}
                />

                {/* Top Floating Status Strip Inside Canvas (Current Material & Event Alert) */}
                {gameState === 'PLAYING' && (
                  <div className="pointer-events-none absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2">
                    <div className="bg-white/90 backdrop-blur-xs border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 shadow-2xs">
                      {currentMat.label} · {currentMat.shortTag}
                    </div>

                    <div className="flex items-center gap-2">
                      {hud.isSlowMo && (
                        <div className="bg-red-600 text-white rounded-lg px-2.5 py-1 text-xs font-bold shadow-xs">
                          SLOW-MO WOBBLE
                        </div>
                      )}
                      {hud.lastEventText && !hud.isSlowMo && (
                        <div className="bg-slate-900/90 text-white rounded-lg px-2.5 py-1 text-xs font-bold shadow-xs">
                          {hud.lastEventText}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TITLE_MENU Overlay */}
                {gameState === 'TITLE_MENU' && (
                  <div className="absolute inset-0 z-20 bg-slate-900/35 backdrop-blur-xs rounded-2xl flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 max-w-md w-full shadow-xl space-y-4">
                      <div>
                        <p className="text-xs font-semibold text-[#FF5A36]">
                          60-Second Physics Stacker
                        </p>
                        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-0.5 text-balance">
                          Wobble Tower
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-600 mt-1">
                          Drop heavy, slippery, and bouncy blocks. Balance combos, trigger Jelly Assist, and survive the wobble.
                        </p>
                      </div>

                      <div>
                        <div className="text-xs font-bold text-slate-700 mb-2">
                          Choose App Level & Hardiness
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {(Object.keys(DIFFICULTIES) as DifficultyId[]).map((id) => {
                            const item = DIFFICULTIES[id];
                            const selected = difficultyId === id;
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() => setDifficultyId(id)}
                                className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                                  selected
                                    ? 'border-[#FF5A36] bg-orange-50/70'
                                    : 'border-slate-200 bg-white hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-xs font-bold text-slate-900 truncate">
                                    {item.name}
                                  </span>
                                  <span className="font-mono-num text-[11px] font-bold text-[#FF5A36] shrink-0">
                                    {item.scoreMultiplier}×
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                                  {item.tagline}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-500 border-t border-slate-100 pt-3">
                        Timber · Glacier Ice (Slippery) · Forged Iron (Heavy) · Spring Rubber (Bouncy) · Jelly Helper
                      </div>

                      <button
                        type="button"
                        onClick={() => startNewRun()}
                        className="w-full h-12 rounded-xl bg-[#FF5A36] hover:bg-[#E84925] text-white font-display text-base font-bold transition-colors cursor-pointer"
                      >
                        Start Game
                      </button>
                    </div>
                  </div>
                )}

                {/* PAUSED Overlay */}
                {gameState === 'PAUSED' && (
                  <div className="absolute inset-0 z-20 bg-slate-900/40 backdrop-blur-xs rounded-2xl flex items-center justify-center p-4">
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-xs w-full text-center shadow-xl space-y-4">
                      <h2 className="font-display text-2xl font-extrabold text-slate-900">
                        Paused
                      </h2>
                      <p className="text-xs text-slate-500">
                        {difficulty.name} · {hud.timeRemaining.toFixed(1)}s left
                      </p>
                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => setGameState('PLAYING')}
                          className="w-full h-11 rounded-xl bg-[#FF5A36] hover:bg-[#E84925] text-white text-sm font-bold cursor-pointer"
                        >
                          Resume
                        </button>
                        <button
                          type="button"
                          onClick={() => startNewRun()}
                          className="w-full h-11 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
                        >
                          Restart Run
                        </button>
                        <button
                          type="button"
                          onClick={() => setGameState('TITLE_MENU')}
                          className="w-full h-10 text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Change Level
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* GAME_OVER Overlay */}
                {gameState === 'GAME_OVER' && runSummary && (
                  <div className="absolute inset-0 z-20 bg-slate-900/45 backdrop-blur-xs rounded-2xl flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 max-w-md w-full shadow-xl space-y-4">
                      <div>
                        <p className="text-xs font-semibold text-[#FF5A36]">
                          {DIFFICULTIES[runSummary.difficulty].name} · Tier {runSummary.towerLevel}
                        </p>
                        <h2 className="font-display text-2xl font-extrabold text-slate-900 mt-0.5 text-balance">
                          {runSummary.reason === 'TIME_UP'
                            ? 'Time Up — Tower Survived!'
                            : runSummary.reason === 'HEIGHT_LOST'
                            ? 'Tower Fell Below Minimum Height'
                            : 'Timber! Tower Collapsed'}
                        </h2>
                      </div>

                      <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div>
                          <div className="text-[11px] text-slate-500">Final Score</div>
                          <div className="font-mono-num text-lg font-bold text-slate-900">
                            {runSummary.score.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Peak Height</div>
                          <div className="font-mono-num text-lg font-bold text-blue-600">
                            {runSummary.peakHeightMeters.toFixed(1)}m
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Max Combo</div>
                          <div className="font-mono-num text-lg font-bold text-[#FF5A36]">
                            ×{runSummary.maxCombo}
                          </div>
                        </div>
                      </div>

                      <div className="text-xs text-slate-500">
                        {runSummary.blocksPlaced} blocks stacked · {runSummary.perfectCount} perfect landings
                        {runSummary.stabilityBonus > 0
                          ? ` · +${runSummary.stabilityBonus} survival bonus`
                          : ''}
                      </div>

                      {/* Save to Leaderboard */}
                      {submittedId ? (
                        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                          Score saved to the leaderboard{submittedRank ? ` at Rank #${submittedRank}` : ''}.
                        </div>
                      ) : (
                        <form onSubmit={handleSubmitScore} className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={20}
                            value={playerName}
                            onChange={(e) => setPlayerName(e.target.value)}
                            placeholder="Your builder name"
                            aria-label="Builder name for leaderboard"
                            className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#FF5A36]"
                          />
                          <button
                            type="submit"
                            disabled={submittingScore}
                            className="h-11 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {submittingScore ? 'Saving...' : 'Save Score'}
                          </button>
                        </form>
                      )}
                      {submitError && (
                        <p className="text-xs text-red-600">{submitError}</p>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => startNewRun()}
                          className="flex-1 h-11 rounded-xl bg-[#FF5A36] hover:bg-[#E84925] text-white text-sm font-bold cursor-pointer"
                        >
                          Play Again
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            canvasRef.current?.resetRun();
                            setGameState('TITLE_MENU');
                          }}
                          className="h-11 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
                        >
                          Levels
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile / Touch Arcade Controls Bar (Thumb Zone) */}
              <div className="bg-white border border-slate-200 rounded-xl p-2 grid grid-cols-5 gap-1.5 shadow-2xs shrink-0 touch-game-surface">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    canvasRef.current?.setMoveLeft(true);
                  }}
                  onPointerUp={() => canvasRef.current?.setMoveLeft(false)}
                  onPointerLeave={() => canvasRef.current?.setMoveLeft(false)}
                  onPointerCancel={() => canvasRef.current?.setMoveLeft(false)}
                  aria-label="Move block left"
                  className="min-h-[48px] rounded-lg bg-slate-100 active:bg-slate-200 text-slate-800 flex items-center justify-center cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => canvasRef.current?.rotatePending()}
                  aria-label="Rotate block 90 degrees"
                  className="min-h-[48px] rounded-lg bg-slate-100 active:bg-slate-200 text-slate-800 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span className="text-[10px] font-bold">Rotate</span>
                </button>

                <button
                  type="button"
                  onClick={() => canvasRef.current?.dropPending()}
                  aria-label="Drop block"
                  className="min-h-[48px] rounded-lg bg-[#FF5A36] active:bg-[#D94321] text-white flex flex-col items-center justify-center gap-0.5 font-bold cursor-pointer"
                >
                  <ArrowDownToLine className="w-4 h-4" />
                  <span className="text-[11px] font-bold">DROP</span>
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    canvasRef.current?.setMoveRight(true);
                  }}
                  onPointerUp={() => canvasRef.current?.setMoveRight(false)}
                  onPointerLeave={() => canvasRef.current?.setMoveRight(false)}
                  onPointerCancel={() => canvasRef.current?.setMoveRight(false)}
                  aria-label="Move block right"
                  className="min-h-[48px] rounded-lg bg-slate-100 active:bg-slate-200 text-slate-800 flex items-center justify-center cursor-pointer"
                >
                  <ArrowRight className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  disabled={!jellyReady}
                  onClick={() => canvasRef.current?.triggerJelly()}
                  aria-label="Activate Jelly Helper"
                  className={`relative overflow-hidden min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 font-bold transition-colors cursor-pointer ${
                    jellyReady
                      ? 'bg-emerald-600 active:bg-emerald-700 text-white'
                      : 'bg-slate-100 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {!jellyReady && (
                    <span
                      className="absolute bottom-0 left-0 h-1 bg-emerald-500 transition-all"
                      style={{ width: `${jellyPct}%` }}
                    />
                  )}
                  <Sparkles className="w-4 h-4" />
                  <span className="font-mono-num text-[10px] font-bold">
                    {jellyReady
                      ? 'Jelly'
                      : `${Math.ceil(hud.jellyCooldownRemaining)}s`}
                  </span>
                </button>
              </div>
            </div>

            {/* Right Sidebar (Desktop: Telemetry, Next Block, Jelly & Leaderboard) */}
            <aside className="hidden lg:flex flex-col gap-4">
              {/* Next Block + Jelly Helper Status */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">
                      NEXT BLOCK
                    </div>
                    <div className="font-display text-base font-bold text-slate-900 mt-0.5">
                      {nextMat.label}
                    </div>
                    <div className="text-xs text-slate-500">
                      {hud.nextBlock.label} · {nextMat.shortTag}
                    </div>
                  </div>
                  <BlockPreviewSvg blueprint={hud.nextBlock} size={56} />
                </div>

                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Tower Wobble</span>
                    <span className="font-mono-num font-bold text-slate-900">
                      {Math.round(hud.instability * 100)}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        hud.instability > 0.72
                          ? 'bg-red-500'
                          : hud.instability > 0.42
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.round(hud.instability * 100))}%` }}
                    />
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Jelly Helper (J)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {jellyReady
                        ? 'Ready to push & steady wobbling blocks'
                        : `Recharging · ${hud.jellyCooldownRemaining.toFixed(1)}s`}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!jellyReady || gameState !== 'PLAYING'}
                    onClick={() => canvasRef.current?.triggerJelly()}
                    className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                      jellyReady && gameState === 'PLAYING'
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    {jellyReady ? 'Push' : `${Math.ceil(hud.jellyCooldownRemaining)}s`}
                  </button>
                </div>

                <div className="border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                  {difficulty.name} · Move: A/D or Drag · Rotate: W/R · Drop: Space
                </div>
              </div>

              {/* Compact Leaderboard Card */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex-1 min-h-[260px]">
                <LeaderboardPanel
                  entries={lbEntries}
                  loading={lbLoading}
                  error={lbError}
                  filter={lbFilter}
                  onFilterChange={setLbFilter}
                  highlightId={submittedId}
                  compact
                />
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
