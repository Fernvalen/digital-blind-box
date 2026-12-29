import type { ActiveTab } from '../../lib/types';
import { buildArenaUrl } from '../../lib/arena';
import { useCollector } from './CollectorContext';

const NAV_ITEMS: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
  {
    id: 'UNBOX',
    label: 'Unbox',
    icon: (
      <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5" />
        <path d="M12 22V12" />
      </svg>
    )
  },
  {
    id: 'VAULT',
    label: 'Vault',
    icon: (
      <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </svg>
    )
  },
  {
    id: 'HISTORY',
    label: 'History',
    icon: (
      <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
        <path d="M3 3v5h5" />
        <path d="M12 7v5l4 2" />
      </svg>
    )
  }
];

export default function Sidebar() {
  const { activeTab, setActiveTab, catalog, pulls, legacyToken } = useCollector();
  const totalCatalog = catalog.length || 36;
  const uniqueOwned = new Set(pulls.map((p) => p.catalog_item_id)).size;
  const pct = totalCatalog > 0 ? Math.round((uniqueOwned / totalCatalog) * 100) : 0;

  return (
    <aside
      className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-line bg-sidebar px-4 py-6 backdrop-blur-md md:flex"
      aria-label="Primary Navigation"
    >
      <a
        href="/"
        className="flex items-center gap-3 border-b border-line px-2 pb-6 pt-1 text-main no-underline"
      >
        <div
          className="brand-mark"
          aria-hidden="true"
          style={{ viewTransitionName: 'brand-mark' }}
        >
          ✦
        </div>
        <div>
          <div
            className="text-[0.98rem] font-bold tracking-tight"
            style={{ viewTransitionName: 'brand-title' }}
          >
            Celestial Snacks
          </div>
          <div className="text-xs text-muted">Series 1 • Zodiac</div>
        </div>
      </a>

      <nav className="mt-5 flex flex-1 flex-col gap-1.5" role="tablist" aria-label="Dashboard sections">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(item.id)}
              className={[
                'flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-[0.92rem] font-semibold transition-all duration-150',
                isActive
                  ? 'border-line-strong bg-surface-elevated text-main shadow-[0_4px_12px_rgba(99,102,241,0.15)]'
                  : 'border-transparent bg-transparent text-muted hover:bg-surface-elevated hover:text-main'
              ].join(' ')}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.id === 'VAULT' && (
                <span className="ml-auto rounded-full border border-line bg-input px-2 py-0.5 text-[0.72rem] font-bold text-sub">
                  {uniqueOwned}/{totalCatalog}
                </span>
              )}
              {item.id === 'HISTORY' && (
                <span className="ml-auto rounded-full border border-line bg-input px-2 py-0.5 text-[0.72rem] font-bold text-sub">
                  {pulls.length}
                </span>
              )}
            </button>
          );
        })}

        <a
          href={buildArenaUrl(undefined, legacyToken)}
          className="mt-1 flex w-full items-center gap-3 rounded-xl border border-transparent bg-transparent px-3.5 py-3 text-left text-[0.92rem] font-semibold text-muted no-underline transition-all duration-150 hover:bg-surface-elevated hover:text-main"
        >
          <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="2" y="6" width="20" height="12" rx="3" />
            <path d="M6 12h4M8 10v4" />
            <path d="M15 11h.01M18 13h.01" />
          </svg>
          <span>Arena</span>
          <span className="ml-auto rounded-full border border-line bg-input px-2 py-0.5 text-[0.68rem] font-bold uppercase tracking-[0.04em] text-accent-gold">
            Play
          </span>
        </a>
      </nav>

      <div className="border-t border-line pt-4">
        <div className="rounded-[0.85rem] border border-line bg-surface-elevated p-3.5">
          <div className="mb-2 flex justify-between text-[0.78rem] text-muted">
            <span>Collection</span>
            <strong className="text-main">{pct}%</strong>
          </div>
          <div className="h-[7px] w-full overflow-hidden rounded-full border border-line bg-input">
            <div
              className="h-full rounded-full bg-gradient-to-r from-accent-indigo to-accent-purple transition-[width] duration-350 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </aside>
  );
}
