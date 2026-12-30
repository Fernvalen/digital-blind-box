export type ReadyButtonStatus = 'idle' | 'ready' | 'starting' | 'disabled';

interface ReadyButtonProps {
  mode?: 'solo' | 'ranked_1v1' | 'party';
  status?: ReadyButtonStatus;
  readyCount?: number;
  totalPlayers?: number;
  label?: string;
  onToggleReady: () => void;
  className?: string;
}

export default function ReadyButton({
  mode = 'solo',
  status = 'idle',
  readyCount,
  totalPlayers,
  label,
  onToggleReady,
  className = ''
}: ReadyButtonProps) {
  const isToggleable = mode === 'ranked_1v1' || mode === 'party';
  const isReady = status === 'ready';
  const isStarting = status === 'starting';
  const isDisabled = status === 'disabled' || isStarting;
  const showCount =
    isToggleable &&
    typeof readyCount === 'number' &&
    typeof totalPlayers === 'number' &&
    totalPlayers > 0;

  const displayLabel =
    label ??
    (isStarting ? 'Starting...' : isReady ? 'Ready ✓' : 'Ready');

  const baseClass = isReady
    ? 'btn-secondary border-accent-green/60 text-accent-green hover:border-accent-green'
    : 'btn-primary';

  return (
    <button
      type="button"
      onClick={onToggleReady}
      disabled={isDisabled}
      aria-busy={isStarting || undefined}
      aria-pressed={isToggleable ? isReady : undefined}
      className={[
        baseClass,
        'inline-flex items-center justify-center gap-2',
        status === 'disabled' ? 'opacity-60' : '',
        className
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span>{displayLabel}</span>
      {showCount && (
        <span className="rounded-full border border-current/25 bg-black/15 px-2 py-0.5 text-[0.72rem] font-bold leading-none">
          {readyCount}/{totalPlayers}
        </span>
      )}
    </button>
  );
}
