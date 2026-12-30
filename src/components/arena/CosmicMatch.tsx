import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import type { ArenaDailyXp, ArenaSubmitResponse, CatalogItem } from '../../lib/types';
import GameRulesSheet from './GameRulesSheet';
import ReadyButton from './ReadyButton';

type GamePhase = 'ready' | 'countdown' | 'playing' | 'finished';

interface DeckCard {
  key: string;
  item: CatalogItem;
  flipped: boolean;
  matched: boolean;
}

interface CosmicMatchProps {
  catalog: CatalogItem[];
  equippedAvatar: CatalogItem | null;
  avatarLocked: boolean;
  companionEnabled: boolean;
  isGuest: boolean;
  dailyRewardsEnabled: boolean;
  bestScore: number;
  dailyXp: ArenaDailyXp | null;
  theme?: 'dark' | 'light';
  collectionHref?: string;
  onToggleTheme?: () => void;
  onExit: () => void;
  onSwitchAvatar: () => void;
  onSubmitScore: (score: number) => Promise<ArenaSubmitResponse | null>;
}

interface ScoreBreakdown {
  basePoints: number;
  wrongMatches: number;
  penalty: number;
  baseScore: number;
  timeBonus: number;
  totalScore: number;
  remainingSec: number;
}

const PAIR_COUNT = 6; // 12-card 4x3 / 3x4 responsive grid
const BASE_SCORE = 1500;
const WRONG_MATCH_PENALTY = 65;
const BONUS_TIME_LIMIT_SEC = 30;
const TIME_BONUS_PER_SEC = 20;
const COUNTDOWN_START_SEC = 3;

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildDeck(catalog: CatalogItem[], equippedAvatar: CatalogItem | null): DeckCard[] {
  const withPosters = catalog.filter((item) => Boolean(item.poster));
  const pool = withPosters.length >= PAIR_COUNT ? withPosters : catalog;
  const chosen: CatalogItem[] = [];

  if (equippedAvatar && pool.some((item) => item.id === equippedAvatar.id)) {
    chosen.push(equippedAvatar);
  }

  const remaining = shuffle(pool.filter((item) => !chosen.some((c) => c.id === item.id)));
  for (const item of remaining) {
    if (chosen.length >= PAIR_COUNT) break;
    chosen.push(item);
  }

  const doubled = chosen.flatMap((item) => [
    { key: `${item.id}_a`, item, flipped: false, matched: false },
    { key: `${item.id}_b`, item, flipped: false, matched: false }
  ]);
  return shuffle(doubled);
}

function computeScore(wrongMatches: number, elapsedSec: number): ScoreBreakdown {
  const penalty = Math.max(0, wrongMatches) * WRONG_MATCH_PENALTY;
  const baseScore = Math.max(100, BASE_SCORE - penalty);
  const remainingSec = Math.max(0, BONUS_TIME_LIMIT_SEC - elapsedSec);
  const timeBonus = remainingSec * TIME_BONUS_PER_SEC;
  const totalScore = Math.min(5000, Math.round(baseScore + timeBonus));
  return {
    basePoints: BASE_SCORE,
    wrongMatches: Math.max(0, wrongMatches),
    penalty,
    baseScore,
    timeBonus,
    totalScore,
    remainingSec
  };
}

function formatClock(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export default function CosmicMatch({
  catalog,
  equippedAvatar,
  avatarLocked,
  companionEnabled,
  isGuest,
  dailyRewardsEnabled,
  bestScore,
  dailyXp,
  theme = 'dark',
  collectionHref = '/app',
  onToggleTheme,
  onExit,
  onSwitchAvatar,
  onSubmitScore
}: CosmicMatchProps) {
  const [deck, setDeck] = useState<DeckCard[]>(() => buildDeck(catalog, equippedAvatar));
  const [flippedKeys, setFlippedKeys] = useState<string[]>([]);
  const [moves, setMoves] = useState(0);
  const [wrongMatches, setWrongMatches] = useState(0);
  const [showPenaltyFlash, setShowPenaltyFlash] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [phase, setPhase] = useState<GamePhase>('ready');
  const [countdownSec, setCountdownSec] = useState(COUNTDOWN_START_SEC);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [finalBreakdown, setFinalBreakdown] = useState<ScoreBreakdown | null>(null);
  const finalScore = finalBreakdown?.totalScore ?? null;
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<ArenaSubmitResponse | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [lockBoard, setLockBoard] = useState(false);
  const [recentMatchKeys, setRecentMatchKeys] = useState<string[]>([]);
  const [mismatchKeys, setMismatchKeys] = useState<string[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const mismatchTimerRef = useRef<number | null>(null);
  const matchAnimTimerRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const matchedPairs = useMemo(
    () => deck.filter((card) => card.matched).length / 2,
    [deck]
  );

  // Clean up animation timers
  useEffect(() => {
    return () => {
      if (mismatchTimerRef.current !== null) {
        window.clearTimeout(mismatchTimerRef.current);
      }
      if (matchAnimTimerRef.current !== null) {
        window.clearTimeout(matchAnimTimerRef.current);
      }
    };
  }, []);

  // Close mobile overflow menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  // 3-second pre-game countdown
  useEffect(() => {
    if (phase !== 'countdown') return;
    const timeout = window.setTimeout(() => {
      if (countdownSec <= 1) {
        setElapsedSec(0);
        setPhase('playing');
      } else {
        setCountdownSec((prev) => prev - 1);
      }
    }, 1000);
    return () => window.clearTimeout(timeout);
  }, [phase, countdownSec]);

  // Game clock
  useEffect(() => {
    if (phase !== 'playing') return;
    const interval = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase]);

  const startCountdown = useCallback(() => {
    setRulesOpen(false);
    setMenuOpen(false);
    setElapsedSec(0);
    setCountdownSec(COUNTDOWN_START_SEC);
    setPhase('countdown');
  }, []);

  const restartGame = useCallback(() => {
    if (mismatchTimerRef.current !== null) {
      window.clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
    if (matchAnimTimerRef.current !== null) {
      window.clearTimeout(matchAnimTimerRef.current);
      matchAnimTimerRef.current = null;
    }
    setDeck(buildDeck(catalog, equippedAvatar));
    setFlippedKeys([]);
    setMoves(0);
    setWrongMatches(0);
    setShowPenaltyFlash(false);
    setRecentMatchKeys([]);
    setMismatchKeys([]);
    setMenuOpen(false);
    setRulesOpen(false);
    setElapsedSec(0);
    setCountdownSec(COUNTDOWN_START_SEC);
    setPhase('ready');
    setFinalBreakdown(null);
    setSubmitting(false);
    setSubmitResult(null);
    setSubmitError('');
    setLockBoard(false);
  }, [catalog, equippedAvatar]);

  const finishGame = useCallback(
    async (totalWrongMatches: number, totalSec: number) => {
      const breakdown = computeScore(totalWrongMatches, totalSec);
      setFinalBreakdown(breakdown);
      setPhase('finished');
      confetti({ particleCount: 70, spread: 75, origin: { y: 0.6 } });

      if (isGuest) return;
      setSubmitting(true);
      setSubmitError('');
      try {
        const res = await onSubmitScore(breakdown.totalScore);
        if (res && res.success) {
          setSubmitResult(res);
        } else if (res?.error) {
          setSubmitError(res.error);
        }
      } catch {
        setSubmitError('Could not sync score right now.');
      } finally {
        setSubmitting(false);
      }
    },
    [isGuest, onSubmitScore]
  );

  const handleCardClick = (clickedKey: string) => {
    if (phase !== 'playing' || lockBoard) return;
    const target = deck.find((c) => c.key === clickedKey);
    if (!target || target.flipped || target.matched) return;

    const nextDeck = deck.map((card) =>
      card.key === clickedKey ? { ...card, flipped: true } : card
    );
    const nextFlipped = [...flippedKeys, clickedKey];
    setDeck(nextDeck);
    setFlippedKeys(nextFlipped);

    if (nextFlipped.length < 2) return;

    const nextMoves = moves + 1;
    setMoves(nextMoves);

    const first = nextDeck.find((c) => c.key === nextFlipped[0]);
    const second = nextDeck.find((c) => c.key === nextFlipped[1]);
    if (!first || !second) return;

    if (first.item.id === second.item.id) {
      const matchedDeck = nextDeck.map((card) =>
        card.item.id === first.item.id ? { ...card, matched: true } : card
      );
      setDeck(matchedDeck);
      setFlippedKeys([]);
      setRecentMatchKeys([first.key, second.key]);
      if (matchAnimTimerRef.current !== null) {
        window.clearTimeout(matchAnimTimerRef.current);
      }
      matchAnimTimerRef.current = window.setTimeout(() => {
        setRecentMatchKeys([]);
        matchAnimTimerRef.current = null;
      }, 450);

      const allMatched = matchedDeck.every((card) => card.matched);
      if (allMatched) {
        void finishGame(wrongMatches, elapsedSec);
      } else {
        confetti({
          particleCount: 14,
          spread: 45,
          startVelocity: 22,
          origin: { y: 0.55 },
          disableForReducedMotion: true
        });
      }
    } else {
      setWrongMatches((prev) => prev + 1);
      setShowPenaltyFlash(true);
      setMismatchKeys(nextFlipped);
      setLockBoard(true);
      mismatchTimerRef.current = window.setTimeout(() => {
        setDeck((prev) =>
          prev.map((card) =>
            nextFlipped.includes(card.key) ? { ...card, flipped: false } : card
          )
        );
        setFlippedKeys([]);
        setShowPenaltyFlash(false);
        setMismatchKeys([]);
        setLockBoard(false);
        mismatchTimerRef.current = null;
      }, 650);
    }
  };

  const effectiveDailyXp = submitResult?.dailyXp || dailyXp;
  const globalPct =
    effectiveDailyXp && effectiveDailyXp.cap > 0
      ? Math.min(100, Math.round((effectiveDailyXp.earned / effectiveDailyXp.cap) * 100))
      : 0;
  const soloEarned = effectiveDailyXp?.modeEarned?.solo ?? 0;
  const soloCap = effectiveDailyXp?.modeCap?.solo ?? 1000;
  const remainingSec = Math.max(0, BONUS_TIME_LIMIT_SEC - elapsedSec);
  const bonusPct = Math.round((remainingSec / BONUS_TIME_LIMIT_SEC) * 100);
  const bonusExpired = phase === 'playing' && remainingSec === 0;
  const bonusWarning = phase === 'playing' && remainingSec > 0 && remainingSec <= 10;
  const finished = phase === 'finished';

  return (
    <div className="animate-view-enter flex flex-col gap-2.5 sm:gap-5">
      {/* Top Game HUD */}
      <div className="panel relative z-20 flex flex-col gap-2 px-3 py-2.5 sm:gap-3 sm:p-5">
        {/* Mobile Ultra-Compact Stats Strip */}
        <div className="flex items-center justify-between gap-1.5 sm:hidden">
          <button
            type="button"
            onClick={onExit}
            aria-label="Back to Arena Hub"
            className="icon-btn shrink-0 px-2 py-1.5 text-base leading-none"
          >
            ‹
          </button>

          <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
            <span className="pill pill-muted px-2 py-1 text-[0.72rem]">
              {matchedPairs}/{PAIR_COUNT}
            </span>
            <div className="relative">
              <span className="pill pill-muted px-2 py-1 text-[0.72rem]">
                Moves {moves}
              </span>
              {showPenaltyFlash && (
                <span
                  role="status"
                  aria-live="polite"
                  className="animate-penalty-float pointer-events-none absolute -top-3.5 right-0 rounded-full border border-accent-red/60 bg-accent-red/20 px-1.5 py-0.5 text-[0.68rem] font-bold text-accent-red"
                >
                  -{WRONG_MATCH_PENALTY}
                </span>
              )}
            </div>
            <span
              className={[
                'pill px-2 py-1 text-[0.72rem] transition-colors',
                bonusExpired
                  ? 'pill-muted opacity-80'
                  : bonusWarning
                    ? 'border border-accent-red/50 bg-accent-red/15 text-accent-red animate-pulse'
                    : 'pill-accent'
              ].join(' ')}
              title="Time left for bonus points"
            >
              {bonusExpired ? '0:00' : formatClock(remainingSec)}
            </span>
          </div>

          <div className="relative flex shrink-0 items-center gap-1" ref={menuRef}>
            <button
              type="button"
              onClick={restartGame}
              aria-label="Restart game"
              className="icon-btn px-2 py-1.5 text-sm leading-none"
            >
              ↻
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="More options"
              aria-expanded={menuOpen}
              className="icon-btn px-2 py-1.5 text-sm leading-none"
            >
              ⋯
            </button>

            {menuOpen && (
              <div className="animate-popover absolute right-0 top-full z-40 mt-2 w-56 rounded-xl border border-line-strong bg-surface-elevated p-2 shadow-card backdrop-blur-md">
                <div className="border-b border-line px-2.5 pb-2 pt-1">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-main">
                    <span>Cosmic Match</span>
                    <span className="pill pill-accent px-1.5 py-0 text-[0.62rem]">Solo</span>
                  </div>
                  <p className="mt-0.5 text-[0.72rem] text-muted">
                    Pair all 6 celestial snack-animals
                  </p>
                </div>

                {isGuest && (
                  <a
                    href={collectionHref}
                    className="mt-1.5 block rounded-lg border border-line bg-input px-2.5 py-2 text-[0.74rem] text-sub no-underline hover:border-accent-gold"
                  >
                    Guest mode — <span className="font-semibold text-accent-gold underline">Sign in</span> to save scores
                  </a>
                )}

                <div className="mt-1.5 flex flex-col gap-1">
                  {onToggleTheme && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleTheme();
                        setMenuOpen(false);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-[0.8rem] font-medium text-main hover:bg-input"
                    >
                      <span>Theme</span>
                      <span className="text-xs text-muted">
                        {theme === 'light' ? 'Light' : 'Dark'}
                      </span>
                    </button>
                  )}
                  <a
                    href={collectionHref}
                    className="block rounded-lg px-2.5 py-2 text-[0.8rem] font-medium text-main no-underline hover:bg-input"
                  >
                    ← Collection
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onExit();
                    }}
                    className="w-full cursor-pointer rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-[0.8rem] font-medium text-main hover:bg-input"
                  >
                    Back to Hub
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Desktop Header Row */}
        <div className="hidden flex-wrap items-center justify-between gap-4 sm:flex">
          <div className="flex items-center gap-2">
            {companionEnabled && equippedAvatar?.poster && (
              <img
                src={equippedAvatar.poster}
                alt={equippedAvatar.name}
                className={[
                  'h-12 w-12 rounded-xl border border-line bg-white object-cover',
                  avatarLocked ? 'contrast-70 brightness-85 grayscale' : ''
                ].join(' ')}
              />
            )}
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight">Cosmic Match</h2>
                <span className="pill pill-accent">Solo</span>
              </div>
              <p className="text-[0.8rem] text-muted">
                {companionEnabled && equippedAvatar
                  ? `Companion: ${equippedAvatar.name}${avatarLocked ? ' (Guest)' : ''}`
                  : 'Pair all 6 celestial snack-animals'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="pill pill-muted">Pairs: {matchedPairs}/{PAIR_COUNT}</span>
            <div className="relative">
              <span className="pill pill-muted">Moves: {moves}</span>
              {showPenaltyFlash && (
                <span
                  role="status"
                  aria-live="polite"
                  className="animate-penalty-float pointer-events-none absolute -top-3.5 right-0 rounded-full border border-accent-red/60 bg-accent-red/20 px-1.5 py-0.5 text-[0.7rem] font-bold text-accent-red"
                >
                  -{WRONG_MATCH_PENALTY}
                </span>
              )}
            </div>
            <span
              className={[
                'pill transition-colors',
                bonusExpired
                  ? 'pill-muted opacity-80'
                  : bonusWarning
                    ? 'border border-accent-red/50 bg-accent-red/15 text-accent-red animate-pulse'
                    : 'pill-accent'
              ].join(' ')}
              title="Time left for bonus points"
            >
              {bonusExpired ? 'Bonus: 0:00 (Expired)' : `Bonus: ${formatClock(remainingSec)}`}
            </span>
            <button type="button" onClick={restartGame} className="icon-btn">
              Restart
            </button>
            <button type="button" onClick={onExit} className="icon-btn">
              Hub
            </button>
          </div>
        </div>

        {!finished && (
          <div className="flex items-center gap-2.5 sm:gap-3">
            <span className="shrink-0 text-[0.68rem] font-semibold uppercase tracking-[0.05em] text-muted sm:text-[0.75rem]">
              Time Bonus
            </span>
            {remainingSec === 0 ? (
              <span className="text-[0.75rem] font-semibold text-muted sm:text-[0.8rem]">0 points</span>
            ) : (
              <div
                className="h-1.5 flex-1 overflow-hidden rounded-full border border-line bg-input"
                aria-hidden="true"
              >
                <div
                  className={[
                    'h-full rounded-full transition-[width] duration-1000 ease-linear',
                    bonusWarning
                      ? 'bg-accent-red'
                      : 'bg-linear-to-r from-accent-indigo to-accent-gold'
                  ].join(' ')}
                  style={{ width: `${bonusPct}%` }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {isGuest && (
        <div className="hidden rounded-xl border border-line-strong bg-surface-elevated px-4 py-3 text-[0.85rem] text-sub sm:block">
          {dailyRewardsEnabled
            ? 'Playing as Guest — you can play full matches right away, but high scores and Daily XP are only saved for signed-in collectors. '
            : 'Playing as Guest — you can play full matches right away, but high scores are only saved for signed-in collectors. '}
          <a href={collectionHref} className="font-semibold text-accent-gold underline">
            Sign in in Collector App
          </a>
        </div>
      )}

      {/* Match Grid */}
      {!finished ? (
        <>
          <div className="panel relative overflow-hidden p-2 sm:p-6">
            <div
              className={[
                'mx-auto grid max-w-[min(100%,calc((100dvh-176px)*0.75))] grid-cols-3 gap-2 transition-[filter,opacity] duration-200 sm:max-w-[680px] sm:grid-cols-4 sm:gap-3.5',
                phase === 'ready' || phase === 'countdown'
                  ? 'pointer-events-none select-none opacity-45 blur-[1.5px]'
                  : ''
              ].join(' ')}
            >
              {deck.map((card) => {
                const revealed = card.flipped || card.matched;
                const isRecentMatch = recentMatchKeys.includes(card.key);
                const isMismatch = mismatchKeys.includes(card.key);
                return (
                  <button
                    key={card.key}
                    type="button"
                    disabled={phase !== 'playing' || card.matched}
                    aria-label={revealed ? card.item.name : 'Hidden card'}
                    onClick={() => handleCardClick(card.key)}
                    className={[
                      'group relative aspect-square cursor-pointer overflow-hidden rounded-2xl border transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-accent-purple',
                      card.matched
                        ? [
                            'border-accent-green/70 bg-white opacity-95 shadow-[0_0_0_2px_rgba(74,222,128,0.25)]',
                            isRecentMatch ? 'animate-match-pop' : ''
                          ].join(' ')
                        : isMismatch
                          ? 'animate-mismatch-shake border-accent-red bg-white shadow-[0_0_0_2px_rgba(248,113,113,0.35)]'
                          : revealed
                            ? 'border-line-strong bg-white shadow-[0_8px_20px_rgba(0,0,0,0.25)]'
                            : 'border-line-strong bg-surface-elevated hover:-translate-y-0.5 hover:border-accent-purple'
                    ].join(' ')}
                  >
                    {revealed ? (
                      card.item.poster ? (
                        <img
                          src={card.item.poster}
                          alt={card.item.name}
                          className="h-full w-full bg-white object-cover"
                        />
                      ) : (
                        <span className="text-xs font-bold text-slate-800">{card.item.name}</span>
                      )
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted">
                        <span className="text-2xl text-accent-gold transition-transform duration-150 group-hover:scale-110">
                          ✦
                        </span>
                      </div>
                    )}
                    {card.matched && (
                      <span
                        aria-hidden="true"
                        className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent-green text-[0.7rem] font-bold text-slate-950 shadow-sm"
                      >
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Start Screen Overlay */}
            {phase === 'ready' && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-bg/55 p-4 backdrop-blur-[2px]">
                <div className="animate-modal-card flex w-full max-w-xs flex-col items-center gap-3.5 rounded-2xl border border-line-strong bg-surface/95 p-6 text-center shadow-2xl">
                  <span className="pill pill-accent px-2.5 py-0.5 text-[0.7rem]">Classic</span>
                  <h3 className="text-2xl font-extrabold tracking-tight text-main">
                    Cosmic Match
                  </h3>
                  <p className="text-[0.86rem] text-muted">
                    Match all {PAIR_COUNT} pairs before the {BONUS_TIME_LIMIT_SEC}s bonus runs out.
                  </p>
                  <ReadyButton
                    mode="solo"
                    status="idle"
                    onToggleReady={startCountdown}
                    className="mt-1 w-full"
                  />
                  <button
                    type="button"
                    onClick={() => setRulesOpen(true)}
                    className="cursor-pointer border-0 bg-transparent p-1 text-[0.86rem] font-semibold text-accent-gold underline underline-offset-4 transition-opacity hover:opacity-85"
                  >
                    Game Rules
                  </button>
                </div>
              </div>
            )}

            {/* 3-Second Countdown Overlay */}
            {phase === 'countdown' && (
              <div
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-bg/50 backdrop-blur-[2px]"
                aria-live="assertive"
                aria-atomic="true"
              >
                <span
                  key={countdownSec}
                  className="animate-countdown-pop flex h-24 w-24 items-center justify-center rounded-full border-2 border-accent-gold/70 bg-surface/95 text-5xl font-extrabold text-accent-gold shadow-2xl"
                >
                  {countdownSec}
                </span>
                <span className="text-[0.82rem] font-semibold uppercase tracking-[0.1em] text-main">
                  Get Ready
                </span>
              </div>
            )}
          </div>

          {/* Bottom Controls Section */}
          <div className="panel px-4 py-3 text-center">
            <h3 className="text-sm font-bold uppercase tracking-[0.08em] text-main">
              Classic
            </h3>
          </div>
        </>
      ) : (
        <div className="panel mx-auto flex w-full max-w-[560px] flex-col items-center gap-4 p-6 text-center sm:p-8">
          <span className="pill pill-accent">Match Complete</span>
          <h3 className="text-2xl font-extrabold tracking-tight">
            Score: {finalScore?.toLocaleString() ?? 0}
          </h3>
          <p className="text-[0.9rem] text-muted">
            Cleared in <strong>{moves} moves</strong> and <strong>{formatClock(elapsedSec)}</strong>.
            {bestScore > 0 && !isGuest && (
              <> Best: <strong>{Math.max(bestScore, finalScore ?? 0).toLocaleString()}</strong>.</>
            )}
          </p>

          {finalBreakdown && (
            <div className="grid w-full grid-cols-2 gap-3 rounded-xl border border-line bg-surface-elevated p-3 text-center text-[0.82rem] sm:grid-cols-4">
              <div>
                <div className="text-muted">Base</div>
                <div className="mt-0.5 text-base font-bold text-main">
                  {finalBreakdown.basePoints.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-muted">Wrong Matches</div>
                <div
                  className={[
                    'mt-0.5 text-base font-bold',
                    finalBreakdown.penalty > 0 ? 'text-accent-red' : 'text-main'
                  ].join(' ')}
                >
                  {finalBreakdown.penalty > 0
                    ? `-${finalBreakdown.penalty.toLocaleString()}`
                    : '0'}
                </div>
                {finalBreakdown.wrongMatches > 0 && (
                  <div className="text-[0.72rem] text-muted">
                    ({finalBreakdown.wrongMatches}{' '}
                    {finalBreakdown.wrongMatches === 1 ? 'miss' : 'misses'})
                  </div>
                )}
              </div>
              <div>
                <div className="text-muted">Time Bonus</div>
                <div
                  className={[
                    'mt-0.5 text-base font-bold',
                    finalBreakdown.timeBonus > 0 ? 'text-accent-gold' : 'text-muted'
                  ].join(' ')}
                >
                  {finalBreakdown.timeBonus > 0
                    ? `+${finalBreakdown.timeBonus.toLocaleString()}`
                    : '+0 (Expired)'}
                </div>
              </div>
              <div>
                <div className="text-muted">Total</div>
                <div className="mt-0.5 text-base font-bold text-main">
                  {finalBreakdown.totalScore.toLocaleString()}
                </div>
              </div>
            </div>
          )}

          {!isGuest && (submitting || submitError || (dailyRewardsEnabled && submitResult)) && (
            <div className="w-full rounded-xl border border-line bg-surface-elevated p-4 text-left">
              {submitting ? (
                <div className="text-center text-[0.88rem] text-muted">
                  {dailyRewardsEnabled ? 'Syncing score & Star Points...' : 'Saving score...'}
                </div>
              ) : submitError ? (
                <div className="text-center text-[0.88rem] text-accent-red">{submitError}</div>
              ) : dailyRewardsEnabled && submitResult ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[0.88rem] font-semibold text-main">
                      +{submitResult.pointsAwarded ?? 0} Star Points
                    </span>
                    <span className="text-[0.78rem] text-muted">
                      Base: +{submitResult.baseAwarded ?? 0}
                      {(submitResult.bonusAwarded ?? 0) > 0 && (
                        <> • Daily Bonus: +{submitResult.bonusAwarded}</>
                      )}
                    </span>
                  </div>
                  {(submitResult.cappedByMode || submitResult.cappedByGlobal) && (
                    <p className="text-[0.78rem] text-accent-gold">
                      Daily XP limit reached for {submitResult.cappedByGlobal ? 'today' : 'Solo Arena'}. Come back after midnight for more bonus XP!
                    </p>
                  )}
                  <div>
                    <div className="mb-1 flex justify-between text-[0.78rem] text-muted">
                      <span>Daily XP: {effectiveDailyXp?.earned.toLocaleString()} / {effectiveDailyXp?.cap.toLocaleString()}</span>
                      <span>Solo: {soloEarned.toLocaleString()} / {soloCap.toLocaleString()}</span>
                    </div>
                    <div className="h-[8px] w-full overflow-hidden rounded-full border border-line bg-input">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-accent-indigo to-accent-gold transition-[width] duration-350"
                        style={{ width: `${globalPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}

          <div className="mt-1 flex w-full flex-col gap-2.5 sm:flex-row">
            <button type="button" onClick={restartGame} className="btn-primary flex-1">
              Play Again
            </button>
            {!isGuest && companionEnabled && (
              <button type="button" onClick={onSwitchAvatar} className="btn-secondary flex-1">
                Switch Avatar
              </button>
            )}
            <button type="button" onClick={onExit} className="btn-secondary flex-1">
              Back to Hub
            </button>
          </div>

          {isGuest && (
            <p className="text-[0.8rem] text-muted sm:hidden">
              Guest mode —{' '}
              <a href={collectionHref} className="font-semibold text-accent-gold underline">
                Sign in in Collector App
              </a>{' '}
              to save high scores.
            </p>
          )}
        </div>
      )}

      <GameRulesSheet
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        pairCount={PAIR_COUNT}
        baseScore={BASE_SCORE}
        wrongMatchPenalty={WRONG_MATCH_PENALTY}
        bonusTimeLimitSec={BONUS_TIME_LIMIT_SEC}
        timeBonusPerSec={TIME_BONUS_PER_SEC}
        dailyRewardsEnabled={dailyRewardsEnabled}
      />
    </div>
  );
}
