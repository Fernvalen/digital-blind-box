import { useEffect } from 'react';

interface GameRulesSheetProps {
  open: boolean;
  onClose: () => void;
  pairCount: number;
  baseScore: number;
  minBaseScore: number;
  wrongMatchPenalty: number;
  bonusTimeLimitSec: number;
  timeBonusPerSec: number;
  dailyRewardsEnabled: boolean;
}

export default function GameRulesSheet({
  open,
  onClose,
  pairCount,
  baseScore,
  minBaseScore,
  wrongMatchPenalty,
  bonusTimeLimitSec,
  timeBonusPerSec,
  dailyRewardsEnabled
}: GameRulesSheetProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const maxTimeBonus = bonusTimeLimitSec * timeBonusPerSec;

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-rules-title"
        onClick={(event) => event.stopPropagation()}
        className="animate-sheet-up flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-line-strong bg-surface p-5 shadow-2xl sm:rounded-2xl sm:p-6"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong sm:hidden"
        />

        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 id="game-rules-title" className="text-lg font-bold tracking-tight text-main">
                Cosmic Match Rules
              </h3>
              <span className="pill pill-accent px-2 py-0.5 text-[0.68rem]">Extreme</span>
            </div>
            <p className="mt-0.5 text-[0.82rem] text-muted">
              Match figurines across two separate {pairCount}-tile boards.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close game rules"
            className="icon-btn shrink-0 px-2.5 py-1.5 text-sm leading-none"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-col gap-2.5 overflow-y-auto pr-1 text-[0.88rem] text-sub">
          <div className="rounded-xl border border-line bg-surface-elevated p-3">
            <div className="font-semibold text-main">Objective — Two Boards</div>
            <p className="mt-0.5 text-[0.84rem] text-muted">
              Find all <strong className="text-main">{pairCount} matching pairs</strong> across{' '}
              <strong className="text-main">Board A</strong> ({pairCount} tiles, Gold/Indigo) and{' '}
              <strong className="text-main">Board B</strong> ({pairCount} tiles, Teal/Cyan). There
              are <strong className="text-main">no matches on the same board</strong>.
            </p>
          </div>

          <div className="rounded-xl border border-line bg-surface-elevated p-3">
            <div className="font-semibold text-main">Swap Board</div>
            <p className="mt-0.5 text-[0.84rem] text-muted">
              Flip a card on one board, tap <strong className="text-main">Swap Board</strong>, and
              flip a card on the other board to test the pair. Picking two cards on the same board
              counts as a mismatch (<strong className="text-accent-red">-{wrongMatchPenalty}</strong>{' '}
              pts) and flips both cards back down.
            </p>
          </div>

          <div className="rounded-xl border border-line bg-surface-elevated p-3">
            <div className="font-semibold text-main">Scoring</div>
            <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4 text-[0.84rem] text-muted">
              <li>
                <strong className="text-main">Base Score:</strong> Start with{' '}
                <strong className="text-main">{baseScore.toLocaleString()}</strong> points.
              </li>
              <li>
                <strong className="text-main">Wrong Match Penalty:</strong>{' '}
                <strong className="text-accent-red">-{wrongMatchPenalty}</strong> points per mismatch
                (minimum base score: {minBaseScore}).
              </li>
              <li>
                <strong className="text-main">Time Bonus:</strong>{' '}
                <strong className="text-accent-gold">+{timeBonusPerSec}</strong> points per second
                left on the <strong className="text-main">{bonusTimeLimitSec}s</strong> timer (up to
                +{maxTimeBonus.toLocaleString()} pts).
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-line bg-surface-elevated p-3">
            <div className="font-semibold text-main">High Scores &amp; Progress</div>
            <p className="mt-0.5 text-[0.84rem] text-muted">
              {dailyRewardsEnabled
                ? 'Signed-in collectors save their personal best score and earn Daily XP. Guests can play full matches without saving.'
                : 'Signed-in collectors save their personal best score. Guests can play full matches without saving.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="btn-primary mt-5 w-full"
        >
          Got It
        </button>
      </div>
    </div>
  );
}
