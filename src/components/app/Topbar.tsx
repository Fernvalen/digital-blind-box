import { useEffect, useRef, useState } from 'react';
import { useCollector } from './CollectorContext';

export default function Topbar() {
  const {
    activeTab,
    seriesName,
    sessionLabel,
    pityCount,
    pityThreshold,
    theme,
    toggleTheme,
    setRatesOpen,
    user,
    isFirebaseSignedIn,
    openAuthModal,
    handleSignOut
  } = useCollector();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (menuWrapRef.current && !menuWrapRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    if (menuOpen) {
      document.addEventListener('click', handleOutsideClick);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('click', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const heading =
    activeTab === 'UNBOX'
      ? { title: 'Unbox Figurine', sub: seriesName }
      : activeTab === 'VAULT'
        ? { title: 'Collector Vault', sub: 'Track unlocked zodiac snacks & duplicates' }
        : { title: 'Redemption History', sub: 'Chronological ledger of claimed boxes' };

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-line bg-sidebar px-5 py-4 backdrop-blur-md">
      <div className="min-w-0">
        <a href="/" className="mb-0.5 block text-[0.82rem] font-bold text-sub no-underline md:hidden">
          ✦ Celestial Snacks
        </a>
        <h1 className="text-xl font-bold tracking-tight">{heading.title}</h1>
        <p className="text-[0.82rem] text-muted">{heading.sub}</p>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="pill pill-muted hidden sm:inline-flex" title="Active collector session">
          {sessionLabel}
        </span>
        <span
          className="pill pill-accent"
          title={`Guaranteed Rare or Secret every ${pityThreshold} pulls`}
        >
          Pity: {pityCount} / {pityThreshold}
        </span>
        <button
          type="button"
          className="icon-btn"
          title="View Drop Odds & Rates"
          onClick={() => setRatesOpen(true)}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4" />
            <path d="M12 8h.01" />
          </svg>
          <span className="hidden sm:inline">Odds</span>
        </button>

        <div className="relative" ref={menuWrapRef}>
          <button
            type="button"
            className="icon-btn"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            title="Menu"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M4 6h16" />
              <path d="M4 12h16" />
              <path d="M4 18h16" />
            </svg>
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="animate-popover absolute right-0 top-[calc(100%+0.5rem)] z-50 flex min-w-[190px] flex-col gap-0.5 rounded-[0.85rem] border border-line-strong bg-surface p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.28)] backdrop-blur-md"
            >
              <button
                type="button"
                role="menuitem"
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-[0.55rem] border-0 bg-transparent px-3 py-2 text-left text-[0.88rem] font-medium text-main hover:bg-surface-elevated"
                onClick={() => {
                  toggleTheme();
                  setMenuOpen(false);
                }}
              >
                {theme === 'light' ? (
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                  </svg>
                ) : (
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                  </svg>
                )}
                <span>Toggle Theme</span>
              </button>

              {!isFirebaseSignedIn && (
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[0.55rem] border-0 bg-transparent px-3 py-2 text-left text-[0.88rem] font-medium text-sub hover:bg-surface-elevated"
                  onClick={() => {
                    setMenuOpen(false);
                    openAuthModal('signin');
                  }}
                >
                  <span>Sign In</span>
                </button>
              )}

              {isFirebaseSignedIn && user?.isAnonymous && (
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[0.55rem] border-0 bg-transparent px-3 py-2 text-left text-[0.88rem] font-medium text-sub hover:bg-surface-elevated"
                  onClick={() => {
                    setMenuOpen(false);
                    openAuthModal('upgrade');
                  }}
                >
                  <span>Save Account</span>
                </button>
              )}

              {isFirebaseSignedIn && (
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[0.55rem] border-0 bg-transparent px-3 py-2 text-left text-[0.88rem] font-medium text-accent-red hover:bg-surface-elevated"
                  onClick={() => {
                    setMenuOpen(false);
                    void handleSignOut();
                  }}
                >
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
