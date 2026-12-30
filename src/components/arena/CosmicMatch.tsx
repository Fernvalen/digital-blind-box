import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import type { ArenaDailyXp, ArenaSubmitResponse, CatalogItem } from '../../lib/types';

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
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [finalBreakdown, setFinalBreakdown] = useState<ScoreBreakdown | null>(null);
  const finalScore = finalBreakdown?.totalScore ?? null;
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<ArenaSubmitResponse | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [lockBoard, setLockBoard] = useState(false);
  const [recentMatchKeys, setRecentMatchKeys] = useState<string[]>([]);
  const [mismatchKeys, setMismatchKeys] = useState<string[]>([]);
  const mismatchTimerRef = useRef<number | null>(null);
  const matchAnimTimerRef = useRef<number | null>(null);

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

  // Game clock
  useEffect(() => {
    if (!started || finished) return;
    const interval = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [started, finished]);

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
    setElapsedSec(0);
    setStarted(false);
    setFinished(false);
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
      setFinished(true);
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
    if (lockBoard || finished) return;
    const target = deck.find((c) => c.key === clickedKey);
    if (!target || target.flipped || target.matched) return;

    if (!started) setStarted(true);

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
  const bonusExpired = started && remainingSec === 0;
  const bonusWarning = started && remainingSec > 0 && remainingSec <= 10;

  return (
    <div className="animate-view-enter flex flex-col gap-5">
      {/* Top Game HUD */}
      <div className="panel flex flex-col gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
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
          <div className="flex items-center gap-3">
            <span className="shrink-0 text-[0.75rem] font-semibold uppercase tracking-[0.05em] text-muted">
              Time Bonus
            </span>
            {remainingSec === 0 ? (
              <span className="text-[0.8rem] font-semibold text-muted">0 points</span>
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
        <div className="rounded-xl border border-line-strong bg-surface-elevated px-4 py-3 text-[0.85rem] text-sub">
          {dailyRewardsEnabled
            ? 'Playing as Guest — you can play full matches right away, but high scores and Daily XP are only saved for signed-in collectors. '
            : 'Playing as Guest — you can play full matches right away, but high scores are only saved for signed-in collectors. '}
          <a href="/app" className="font-semibold text-accent-gold underline">
            Sign in in Collector App
          </a>
        </div>
      )}

      {/* Match Grid */}
      {!finished ? (
        <div className="panel p-4 sm:p-6">
          <div className="mx-auto grid max-w-[680px] grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-3.5">
            {deck.map((card) => {
              const revealed = card.flipped || card.matched;
              const isRecentMatch = recentMatchKeys.includes(card.key);
              const isMismatch = mismatchKeys.includes(card.key);
              return (
                <button
                  key={card.key}
                  type="button"
                  disabled={card.matched}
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
        </div>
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
        </div>
      )}
    </div>
  );
}
