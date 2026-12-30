import type { ThemeMode } from '../../lib/types';

interface ThemeToggleButtonProps {
  theme: ThemeMode;
  onToggle: () => void;
  className?: string;
  label?: string;
}

export default function ThemeToggleButton({
  theme,
  onToggle,
  className = 'icon-btn',
  label
}: ThemeToggleButtonProps) {
  return (
    <button
      type="button"
      className={className}
      aria-label="Toggle light or dark theme"
      title="Toggle theme"
      onClick={onToggle}
    >
      {theme === 'light' ? (
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      ) : (
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
      )}
      {label && <span>{label}</span>}
    </button>
  );
}
