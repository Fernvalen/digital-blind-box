import type { ActiveTab } from '../../lib/types';
import { buildArenaUrl } from '../../lib/arena';
import { APP_NAV_ITEMS, buildAppUrl, isPlainLeftClick } from '../../lib/nav';
import { useCollector } from './CollectorContext';

const TAB_ICONS: Record<ActiveTab, React.ReactNode> = {
  UNBOX: (
    <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <path d="m3.3 7 8.7 5 8.7-5" />
      <path d="M12 22V12" />
    </svg>
  ),
  VAULT: (
    <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  ),
  HISTORY: (
    <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>
  )
};

export default function BottomNav() {
  const { activeTab, setActiveTab, legacyToken, isFirebaseSignedIn } = useCollector();
  const navToken = !isFirebaseSignedIn ? legacyToken : null;

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-line bg-sidebar px-2 py-1.5 backdrop-blur-md md:hidden"
      aria-label="Mobile navigation"
    >
      {APP_NAV_ITEMS.map((item) => {
        const isActive = activeTab === item.id;
        return (
          <a
            key={item.id}
            href={buildAppUrl(item.id, navToken)}
            aria-current={isActive ? 'page' : undefined}
            onClick={(event) => {
              if (!isPlainLeftClick(event)) return;
              event.preventDefault();
              setActiveTab(item.id);
            }}
            className={[
              'flex flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2 text-[0.74rem] font-semibold no-underline transition-all duration-150',
              isActive
                ? 'border-line-strong bg-surface-elevated text-main'
                : 'border-transparent bg-transparent text-muted'
            ].join(' ')}
          >
            {TAB_ICONS[item.id]}
            <span>{item.label}</span>
          </a>
        );
      })}
      <a
        href={buildArenaUrl(undefined, legacyToken)}
        className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-transparent bg-transparent px-2 py-2 text-[0.74rem] font-semibold text-muted no-underline transition-all duration-150"
      >
        <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="2" y="6" width="20" height="12" rx="3" />
          <path d="M6 12h4M8 10v4" />
          <path d="M15 11h.01M18 13h.01" />
        </svg>
        <span>Arena</span>
      </a>
    </nav>
  );
}
