import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DxBall3DCanvas } from './components/DxBall3DCanvas';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallUI';
import {
  countLevelBricks,
  INITIAL_LIVES_PER_LEVEL,
  LEVELS,
  POINTS_PER_BRICK_HIT,
} from './game/levels';
import { soundEngine } from './game/sound';
import type {
  FpsLimitOption,
  GameStatus,
  HudSnapshot,
  PlayerCount,
} from './game/types';

const HIGH_SCORE_STORAGE_KEY = 'dxball_tr_high_score';

function readStoredHighScore(): number {
  try {
    const raw = localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveStoredHighScore(score: number): void {
  try {
    localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(score));
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [status, setStatus] = useState<GameStatus>('TITLE_MENU');
  const [playerCount, setPlayerCount] = useState<PlayerCount>(2);
  const [levelIndex, setLevelIndex] = useState<number>(0);
  const [selectedStartLevel, setSelectedStartLevel] = useState<number>(0);
  const [runNonce, setRunNonce] = useState<number>(1);
  const [muted, setMuted] = useState<boolean>(false);
  const [fpsLimit, setFpsLimit] = useState<FpsLimitOption>('auto');
  const [highScore, setHighScore] = useState<number>(() => readStoredHighScore());

  const initialTotalBricks = countLevelBricks(LEVELS[0]);
  const [hud, setHud] = useState<HudSnapshot>({
    playerCount: 2,
    score: 0,
    p1Score: 0,
    p2Score: 0,
    lives: INITIAL_LIVES_PER_LEVEL * 2,
    p1Lives: INITIAL_LIVES_PER_LEVEL,
    p2Lives: INITIAL_LIVES_PER_LEVEL,
    levelIndex: 0,
    totalLevels: LEVELS.length,
    levelName: LEVELS[0].name,
    remainingBricks: initialTotalBricks,
    totalBricksInLevel: initialTotalBricks,
    ballAttached: true,
    fps: 60,
    alienActive: false,
    alienCountdown: 10,
    lastAlienPowerLabel: null,
    activeEffects: {
      expandRemaining: 0,
      fireballRemaining: 0,
      slowRemaining: 0,
      laserRemaining: 0,
      shieldRemaining: 0,
    },
  });

  const updateHighScoreIfNeeded = useCallback((score: number) => {
    setHighScore((prev) => {
      if (score > prev) {
        saveStoredHighScore(score);
        return score;
      }
      return prev;
    });
  }, []);

  const handleHudUpdate = useCallback(
    (snapshot: HudSnapshot) => {
      setHud(snapshot);
      updateHighScoreIfNeeded(snapshot.score);
    },
    [updateHighScoreIfNeeded]
  );

  const handleLevelWon = useCallback(
    (finalScore: number) => {
      updateHighScoreIfNeeded(finalScore);
      if (levelIndex >= LEVELS.length - 1) {
        setStatus('GAME_WON');
      } else {
        setStatus('LEVEL_WON');
      }
    },
    [levelIndex, updateHighScoreIfNeeded]
  );

  const handleGameOver = useCallback(
    (finalScore: number) => {
      updateHighScoreIfNeeded(finalScore);
      setStatus('GAME_OVER');
    },
    [updateHighScoreIfNeeded]
  );

  const startGame = useCallback(
    (startIdx = selectedStartLevel) => {
      setLevelIndex(startIdx);
      setRunNonce((n) => n + 1);
      setStatus('PLAYING');
    },
    [selectedStartLevel]
  );

  const goToNextLevel = useCallback(() => {
    setLevelIndex((prev) => Math.min(LEVELS.length - 1, prev + 1));
    setStatus('PLAYING');
  }, []);

  const retryCurrentLevel = useCallback(() => {
    setRunNonce((n) => n + 1);
    setStatus('PLAYING');
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const togglePause = useCallback(() => {
    setStatus((prev) => {
      if (prev === 'PLAYING') return 'PAUSED';
      if (prev === 'PAUSED') return 'PLAYING';
      return prev;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        if (status === 'PLAYING' || status === 'PAUSED') {
          e.preventDefault();
          togglePause();
        }
      } else if (e.key === 'Enter') {
        if (status === 'TITLE_MENU') {
          e.preventDefault();
          startGame(selectedStartLevel);
        } else if (status === 'LEVEL_WON') {
          e.preventDefault();
          goToNextLevel();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, togglePause, startGame, selectedStartLevel, goToNextLevel]);

  const activeEffectsList: string[] = [];
  if (hud.activeEffects.fireballRemaining > 0) {
    activeEffectsList.push(`Ateş Topu ${hud.activeEffects.fireballRemaining}s`);
  }
  if (hud.activeEffects.laserRemaining > 0) {
    activeEffectsList.push(`Lazer ${hud.activeEffects.laserRemaining}s`);
  }
  if (hud.activeEffects.shieldRemaining > 0) {
    activeEffectsList.push(`Alt Kalkan ${hud.activeEffects.shieldRemaining}s`);
  }
  if (hud.activeEffects.expandRemaining > 0) {
    activeEffectsList.push(`Geniş Raket ${hud.activeEffects.expandRemaining}s`);
  }
  if (hud.activeEffects.slowRemaining > 0) {
    activeEffectsList.push(`Yavaş Top ${hud.activeEffects.slowRemaining}s`);
  }

  const nextLevel =
    levelIndex < LEVELS.length - 1 ? LEVELS[levelIndex + 1] : null;
  const maxP1Dots = Math.max(INITIAL_LIVES_PER_LEVEL, hud.p1Lives);
  const maxP2Dots = Math.max(INITIAL_LIVES_PER_LEVEL, hud.p2Lives);

  const twoPlayerWinnerText =
    hud.p1Score > hud.p2Score
      ? 'Mavi Takım (WASD) önde!'
      : hud.p2Score > hud.p1Score
        ? 'Kırmızı Takım (Oklar) önde!'
        : 'Skorlar eşit, berabere!';

  return (
    <div className="min-h-screen bg-[#090E1A] text-slate-100 flex flex-col justify-between">
      {/* Top Arcade Header & Live HUD */}
      <header className="w-full border-b border-slate-800/80 bg-[#0D1424]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand Zone */}
          <button
            type="button"
            onClick={() => setStatus('TITLE_MENU')}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-white hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
          >
            DX-Ball 3D
          </button>

          {/* Center HUD Metrics */}
          <div className="hidden md:flex items-center gap-4 text-sm">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-slate-400">Seviye</span>
              <span className="font-mono font-bold tabular-nums text-white">
                {hud.levelIndex + 1}/{hud.totalLevels}
              </span>
            </div>

            <span className="text-slate-700" aria-hidden="true">
              ·
            </span>

            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-slate-400">Tuğla</span>
              <span className="font-mono font-bold tabular-nums text-amber-300">
                {hud.remainingBricks}/{hud.totalBricksInLevel}
              </span>
            </div>

            <span className="text-slate-700" aria-hidden="true">
              ·
            </span>

            {playerCount === 2 ? (
              <>
                <div className="flex items-center gap-2 whitespace-nowrap">
                  <span className="font-semibold text-blue-400">Mavi</span>
                  <span className="font-mono font-bold tabular-nums text-blue-200">
                    {hud.p1Score}
                  </span>
                  <div
                    className="flex items-center gap-1"
                    aria-label={`Mavi kalan hak: ${hud.p1Lives}`}
                  >
                    {Array.from({ length: maxP1Dots }).map((_, i) => (
                      <span
                        key={i}
                        className={`inline-block w-2.5 h-2.5 rounded-full border ${
                          i < hud.p1Lives
                            ? 'bg-blue-400 border-blue-200'
                            : 'bg-slate-800 border-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>

                <div className="flex items-center gap-2 whitespace-nowrap">
                  <span className="font-semibold text-rose-400">Kırmızı</span>
                  <span className="font-mono font-bold tabular-nums text-rose-200">
                    {hud.p2Score}
                  </span>
                  <div
                    className="flex items-center gap-1"
                    aria-label={`Kırmızı kalan hak: ${hud.p2Lives}`}
                  >
                    {Array.from({ length: maxP2Dots }).map((_, i) => (
                      <span
                        key={i}
                        className={`inline-block w-2.5 h-2.5 rounded-full border ${
                          i < hud.p2Lives
                            ? 'bg-rose-400 border-rose-200'
                            : 'bg-slate-800 border-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-2 whitespace-nowrap">
                  <span className="text-slate-400">Puan</span>
                  <span className="font-mono font-bold tabular-nums text-cyan-300">
                    {hud.score}
                  </span>
                </div>

                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>

                <div className="flex items-center gap-2 whitespace-nowrap">
                  <span className="text-slate-400">Hak</span>
                  <div
                    className="flex items-center gap-1.5"
                    aria-label={`Kalan hak: ${hud.p1Lives}`}
                  >
                    {Array.from({ length: maxP1Dots }).map((_, i) => (
                      <span
                        key={i}
                        className={`inline-block w-3 h-3 rounded-full border ${
                          i < hud.p1Lives
                            ? 'bg-blue-400 border-blue-200'
                            : 'bg-slate-800 border-slate-700'
                        }`}
                      />
                    ))}
                    <span className="font-mono font-bold tabular-nums text-slate-200 ml-0.5">
                      {hud.p1Lives}
                    </span>
                  </div>
                </div>
              </>
            )}

            <span className="text-slate-700" aria-hidden="true">
              ·
            </span>

            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-slate-400">Rekor</span>
              <span className="font-mono font-bold tabular-nums text-slate-200">
                {highScore}
              </span>
            </div>
          </div>

          {/* Right Controls (including PWA Install) */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Sesi Aç' : 'Sesi Kapat'}
              className="h-10 px-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 hover:bg-slate-700/80 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span className="hidden sm:inline">{muted ? 'Sessiz' : 'Ses'}</span>
            </button>

            {(status === 'PLAYING' || status === 'PAUSED') && (
              <button
                type="button"
                onClick={togglePause}
                className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 hover:bg-slate-700/80 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {status === 'PAUSED' ? (
                  <>
                    <Play className="w-4 h-4 text-cyan-400" />
                    <span>Devam Et</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-4 h-4" />
                    <span>Duraklat</span>
                  </>
                )}
              </button>
            )}

            {status !== 'TITLE_MENU' && (
              <button
                type="button"
                onClick={() => startGame(0)}
                className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Yeniden</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact Mobile HUD Strip */}
        <div className="md:hidden border-t border-slate-800/70 px-4 py-2 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="font-mono tabular-nums text-slate-200">
              S{hud.levelIndex + 1}/{hud.totalLevels}
            </span>
            <span className="text-slate-600">·</span>
            <span className="font-mono tabular-nums text-amber-300">
              Tuğla {hud.remainingBricks}
            </span>
          </div>
          {playerCount === 2 ? (
            <div className="flex items-center gap-2.5 font-mono tabular-nums">
              <span className="text-blue-300">
                Mavi {hud.p1Score} ({hud.p1Lives})
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-rose-300">
                Kırmızı {hud.p2Score} ({hud.p2Lives})
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 font-mono tabular-nums">
              <span className="text-cyan-300">{hud.score} Puan</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-200">Hak {hud.p1Lives}</span>
            </div>
          )}
        </div>
      </header>

      {/* Main 3D Arena Stage */}
      <main className="flex-1 flex flex-col items-center justify-center px-3 sm:px-6 py-4">
        <div className="w-full max-w-[960px]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5 px-1 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-200">{hud.levelName}</span>
              <span aria-hidden="true">·</span>
              <span>Her tuğla +{POINTS_PER_BRICK_HIT} puan</span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-mono tabular-nums ${
                  hud.alienActive
                    ? 'text-emerald-400 font-semibold'
                    : 'text-emerald-300/90'
                }`}
              >
                {hud.alienActive
                  ? 'Yeşil Uzaylı Sahnede!'
                  : `Uzaylı: ${hud.alienCountdown}s`}
              </span>
            </div>

            <div className="flex items-center gap-3">
              {activeEffectsList.length > 0 && (
                <span className="font-mono tabular-nums text-cyan-300">
                  {activeEffectsList.join(' · ')}
                </span>
              )}

              <div className="flex items-center gap-1.5">
                <span className="font-mono tabular-nums text-slate-300">
                  {hud.fps} FPS
                </span>
                <div
                  className="inline-flex items-center p-0.5 rounded-lg bg-slate-900 border border-slate-800"
                  role="group"
                  aria-label="FPS Limiti"
                >
                  {(['auto', 60, 120] as FpsLimitOption[]).map((opt) => {
                    const active = fpsLimit === opt;
                    return (
                      <button
                        key={String(opt)}
                        type="button"
                        onClick={() => setFpsLimit(opt)}
                        className={`px-2 py-1 rounded-md text-[11px] font-mono transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-slate-700 text-white font-semibold'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt === 'auto' ? 'Oto' : `${opt}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* 3D WebGL Viewport */}
          <div className="relative w-full aspect-[960/600] rounded-2xl p-1.5 bg-gradient-to-b from-slate-700/60 via-slate-800/70 to-slate-900 shadow-2xl border border-slate-700/60">
            <div className="relative w-full h-full rounded-xl overflow-hidden bg-[#090E1A]">
              <DxBall3DCanvas
                status={status}
                playerCount={playerCount}
                levelIndex={levelIndex}
                runNonce={runNonce}
                fpsLimit={fpsLimit}
                onHudUpdate={handleHudUpdate}
                onLevelWon={handleLevelWon}
                onGameOver={handleGameOver}
              />

              {/* TITLE MENU OVERLAY (No backdrop-blur over WebGL for smooth FPS) */}
              {status === 'TITLE_MENU' && (
                <div className="absolute inset-0 bg-[#090E1A]/85 flex items-center justify-center p-4 sm:p-8 overflow-y-auto">
                  <div className="w-full max-w-xl bg-[#11192C] border border-slate-700/80 rounded-2xl p-5 sm:p-7 shadow-2xl">
                    <div className="flex items-center justify-between gap-4 mb-2">
                      <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                        DX-Ball 3D: Tuğla Kırma
                      </h1>
                      <span className="font-mono text-xs text-cyan-300 tabular-nums whitespace-nowrap">
                        Rekor: {highScore}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
                      3 boyutlu arenada Mavi (WASD) ve Kırmızı (Oklar) top fırlatma
                      makineleriyle kırmızı ateş izli topları sektir, 10 saniyede bir
                      uçan 3D yeşil uzaylıyı vurarak güçlü yetenekler kazan.
                    </p>

                    <div className="mb-4">
                      <div className="text-xs font-medium text-slate-400 mb-2">
                        Oyuncu Modu
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPlayerCount(2)}
                          className={`px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            playerCount === 2
                              ? 'bg-cyan-600/20 border-cyan-400 text-white'
                              : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-xs sm:text-sm font-semibold whitespace-nowrap">
                            2 Oyuncu (İki Makine)
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5">
                            <span className="text-blue-400 font-medium">Mavi: WASD</span> ·{' '}
                            <span className="text-rose-400 font-medium">Kırmızı: Oklar</span>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPlayerCount(1)}
                          className={`px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            playerCount === 1
                              ? 'bg-cyan-600/20 border-cyan-400 text-white'
                              : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-xs sm:text-sm font-semibold whitespace-nowrap">
                            1 Oyuncu (Tekli)
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Fare, WASD veya Ok Tuşları
                          </div>
                        </button>
                      </div>
                    </div>

                    <div className="mb-5">
                      <div className="text-xs font-medium text-slate-400 mb-2">
                        Başlangıç Seviyesi
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {LEVELS.map((lvl, idx) => {
                          const bricksCount = countLevelBricks(lvl);
                          const isSelected = selectedStartLevel === idx;
                          return (
                            <button
                              key={lvl.id}
                              type="button"
                              onClick={() => setSelectedStartLevel(idx)}
                              className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                                isSelected
                                  ? 'bg-cyan-600/20 border-cyan-400 text-white'
                                  : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                              }`}
                            >
                              <div className="text-xs font-semibold whitespace-nowrap">
                                Seviye {lvl.id}
                              </div>
                              <div className="font-mono text-xs text-amber-300 tabular-nums mt-0.5 whitespace-nowrap">
                                {bricksCount} Tuğla
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-800/80">
                      <div className="text-xs text-slate-400 space-y-0.5">
                        {playerCount === 2 ? (
                          <>
                            <div>
                              <span className="text-blue-400 font-semibold">Mavi Tahta:</span>{' '}
                              W A S D (W ile fırlat)
                            </div>
                            <div>
                              <span className="text-rose-400 font-semibold">
                                Kırmızı Tahta:
                              </span>{' '}
                              ↑ ← ↓ → (↑ ile fırlat)
                            </div>
                          </>
                        ) : (
                          <>
                            <div>Kontrol: Fare imleci veya ← / → / A / D</div>
                            <div>Fırlatma / Lazer: Sol tık veya Boşluk</div>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => startGame(selectedStartLevel)}
                        className="px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                      >
                        Oyuna Başla
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* PAUSED OVERLAY */}
              {status === 'PAUSED' && (
                <div className="absolute inset-0 bg-[#090E1A]/80 flex items-center justify-center p-6">
                  <div className="w-full max-w-sm bg-[#11192C] border border-slate-700/80 rounded-2xl p-6 text-center shadow-2xl">
                    <h2 className="font-display text-2xl font-bold text-white mb-2">
                      Oyun Duraklatıldı
                    </h2>
                    <p className="text-sm text-slate-300 mb-6">
                      Seviye {hud.levelIndex + 1} · Kalan Tuğla: {hud.remainingBricks} ·
                      Toplam Puan: {hud.score}
                    </p>
                    <div className="flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={togglePause}
                        className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Devam Et
                      </button>
                      <button
                        type="button"
                        onClick={retryCurrentLevel}
                        className="px-5 py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium text-sm transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Seviyeyi Sıfırla
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* LEVEL WON OVERLAY — Displays "KAZANDIN!" */}
              {status === 'LEVEL_WON' && (
                <div className="absolute inset-0 bg-[#090E1A]/85 flex items-center justify-center p-6">
                  <div className="w-full max-w-md bg-[#11192C] border border-emerald-500/40 rounded-2xl p-7 text-center shadow-2xl">
                    <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center mx-auto mb-4">
                      <Trophy className="w-6 h-6 text-emerald-400" />
                    </div>
                    <h2 className="font-display text-4xl font-extrabold tracking-tight text-emerald-400 mb-2">
                      KAZANDIN!
                    </h2>
                    <p className="text-sm text-slate-300 mb-5">
                      {hud.levelName} bölümündeki tüm tuğlalar kırıldı.
                      {playerCount === 2 ? ` ${twoPlayerWinnerText}` : ''}
                    </p>

                    <div className="flex items-center justify-center gap-5 py-3 px-4 rounded-xl bg-slate-900/70 border border-slate-800 mb-6 text-sm">
                      {playerCount === 2 ? (
                        <>
                          <div>
                            <div className="text-xs text-blue-400">Mavi Puan</div>
                            <div className="font-mono font-bold text-lg text-blue-200 tabular-nums">
                              {hud.p1Score}
                            </div>
                          </div>
                          <div className="h-8 w-px bg-slate-800" />
                          <div>
                            <div className="text-xs text-rose-400">Kırmızı Puan</div>
                            <div className="font-mono font-bold text-lg text-rose-200 tabular-nums">
                              {hud.p2Score}
                            </div>
                          </div>
                          <div className="h-8 w-px bg-slate-800" />
                          <div>
                            <div className="text-xs text-slate-400">Sıradaki</div>
                            <div className="font-mono font-bold text-lg text-amber-300 tabular-nums">
                              {nextLevel ? `${countLevelBricks(nextLevel)} Tuğla` : '-'}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <div className="text-xs text-slate-400">Toplam Puan</div>
                            <div className="font-mono font-bold text-lg text-cyan-300 tabular-nums">
                              {hud.score}
                            </div>
                          </div>
                          <div className="h-8 w-px bg-slate-800" />
                          <div>
                            <div className="text-xs text-slate-400">Sıradaki Seviye</div>
                            <div className="font-mono font-bold text-lg text-amber-300 tabular-nums">
                              {nextLevel ? `${countLevelBricks(nextLevel)} Tuğla` : '-'}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={goToNextLevel}
                        className="px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Sonraki Seviye
                      </button>
                      <button
                        type="button"
                        onClick={() => startGame(0)}
                        className="px-5 py-3 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium text-sm transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Baştan Başla
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* FINAL VICTORY OVERLAY — Displays "KAZANDIN!" */}
              {status === 'GAME_WON' && (
                <div className="absolute inset-0 bg-[#090E1A]/88 flex items-center justify-center p-6">
                  <div className="w-full max-w-md bg-[#11192C] border border-amber-400/40 rounded-2xl p-7 text-center shadow-2xl">
                    <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center mx-auto mb-4">
                      <Trophy className="w-6 h-6 text-amber-400" />
                    </div>
                    <h2 className="font-display text-4xl font-extrabold tracking-tight text-amber-300 mb-2">
                      KAZANDIN!
                    </h2>
                    <p className="text-sm text-slate-300 mb-6">
                      Tüm DX-Ball 3D seviyeleri tamamlandı!
                      {playerCount === 2 ? ` ${twoPlayerWinnerText}` : ''}
                    </p>

                    <div className="flex items-center justify-center gap-6 py-3 px-4 rounded-xl bg-slate-900/70 border border-slate-800 mb-6 text-sm">
                      {playerCount === 2 ? (
                        <>
                          <div>
                            <div className="text-xs text-blue-400">Mavi Puan</div>
                            <div className="font-mono font-bold text-xl text-blue-200 tabular-nums">
                              {hud.p1Score}
                            </div>
                          </div>
                          <div className="h-8 w-px bg-slate-800" />
                          <div>
                            <div className="text-xs text-rose-400">Kırmızı Puan</div>
                            <div className="font-mono font-bold text-xl text-rose-200 tabular-nums">
                              {hud.p2Score}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <div className="text-xs text-slate-400">Final Puanı</div>
                            <div className="font-mono font-bold text-xl text-cyan-300 tabular-nums">
                              {hud.score}
                            </div>
                          </div>
                          <div className="h-8 w-px bg-slate-800" />
                          <div>
                            <div className="text-xs text-slate-400">En Yüksek Puan</div>
                            <div className="font-mono font-bold text-xl text-amber-300 tabular-nums">
                              {highScore}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => startGame(0)}
                      className="px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Tekrar Oyna
                    </button>
                  </div>
                </div>
              )}

              {/* GAME OVER OVERLAY */}
              {status === 'GAME_OVER' && (
                <div className="absolute inset-0 bg-[#090E1A]/88 flex items-center justify-center p-6">
                  <div className="w-full max-w-md bg-[#11192C] border border-rose-500/40 rounded-2xl p-7 text-center shadow-2xl">
                    <h2 className="font-display text-3xl font-extrabold tracking-tight text-rose-400 mb-2">
                      Oyun Bitti
                    </h2>
                    <p className="text-sm text-slate-300 mb-6">
                      Seviye {hud.levelIndex + 1} için haklar tükendi. Kalan tuğla:{' '}
                      <span className="font-mono font-bold text-amber-300 tabular-nums">
                        {hud.remainingBricks}
                      </span>
                    </p>

                    <div className="flex items-center justify-center gap-6 py-3 px-4 rounded-xl bg-slate-900/70 border border-slate-800 mb-6 text-sm">
                      {playerCount === 2 ? (
                        <>
                          <div>
                            <div className="text-xs text-blue-400">Mavi Puan</div>
                            <div className="font-mono font-bold text-xl text-blue-200 tabular-nums">
                              {hud.p1Score}
                            </div>
                          </div>
                          <div className="h-8 w-px bg-slate-800" />
                          <div>
                            <div className="text-xs text-rose-400">Kırmızı Puan</div>
                            <div className="font-mono font-bold text-xl text-rose-200 tabular-nums">
                              {hud.p2Score}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <div className="text-xs text-slate-400">Puanın</div>
                            <div className="font-mono font-bold text-xl text-cyan-300 tabular-nums">
                              {hud.score}
                            </div>
                          </div>
                          <div className="h-8 w-px bg-slate-800" />
                          <div>
                            <div className="text-xs text-slate-400">En Yüksek</div>
                            <div className="font-mono font-bold text-xl text-slate-200 tabular-nums">
                              {highScore}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={retryCurrentLevel}
                        className="px-5 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-sm transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Bu Seviyeyi Tekrar Dene
                      </button>
                      <button
                        type="button"
                        onClick={() => startGame(0)}
                        className="px-5 py-3 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium text-sm transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Seviye 1
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Control Legend Strip below arena */}
          <div className="hidden sm:flex items-center justify-between px-1 mt-2.5 text-xs text-slate-400">
            {playerCount === 2 ? (
              <>
                <div className="flex items-center gap-3">
                  <span className="text-blue-400 font-semibold">
                    Mavi Tahta: W · A · S · D
                  </span>
                  <span className="text-slate-700" aria-hidden="true">
                    |
                  </span>
                  <span className="text-rose-400 font-semibold">
                    Kırmızı Tahta: ↑ · ← · ↓ · →
                  </span>
                </div>
                <div>Fırlatma: W / ↑ / Boşluk · Duraklat: P</div>
              </>
            ) : (
              <>
                <div>Kontrol: Fare İmleci veya A / D · ← / →</div>
                <div>Fırlatma: Sol Tık / Boşluk · Duraklat: P</div>
              </>
            )}
          </div>

          {/* Touch-friendly virtual arrow keys for mobile/tablet users */}
          <div className="mt-3 flex sm:hidden items-center justify-between gap-3">
            <button
              type="button"
              onTouchStart={() => {
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
              }}
              onTouchEnd={() => {
                window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft' }));
              }}
              onTouchCancel={() => {
                window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft' }));
              }}
              onMouseDown={() => {
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
              }}
              onMouseUp={() => {
                window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft' }));
              }}
              onMouseLeave={() => {
                window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft' }));
              }}
              className="flex-1 h-12 rounded-xl bg-slate-800/90 border border-slate-700 flex items-center justify-center text-slate-100 active:bg-slate-700 select-none"
              aria-label="Sola Hareket"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
              }}
              className="px-5 h-12 rounded-xl bg-cyan-600 text-white font-semibold text-sm active:bg-cyan-500 whitespace-nowrap"
            >
              Fırlat
            </button>
            <button
              type="button"
              onTouchStart={() => {
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
              }}
              onTouchEnd={() => {
                window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
              }}
              onTouchCancel={() => {
                window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
              }}
              onMouseDown={() => {
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
              }}
              onMouseUp={() => {
                window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
              }}
              onMouseLeave={() => {
                window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
              }}
              className="flex-1 h-12 rounded-xl bg-slate-800/90 border border-slate-700 flex items-center justify-center text-slate-100 active:bg-slate-700 select-none"
              aria-label="Sağa Hareket"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>
        </div>
      </main>

      <OfflineIndicator />
    </div>
  );
}
