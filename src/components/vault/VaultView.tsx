import { useMemo, useRef, useState } from 'react';
import type { VaultFilter } from '../../lib/types';
import { useCollector } from '../app/CollectorContext';
import VaultViewerModal, { type VaultEntry } from './VaultViewerModal';

const FILTERS: { id: VaultFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'common', label: 'Common' },
  { id: 'rare', label: 'Rare' },
  { id: 'secret', label: 'Secret' },
  { id: 'owned', label: 'Owned' }
];

export default function VaultView() {
  const { catalog, pulls, vaultFilter, setVaultFilter } = useCollector();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const pull of pulls) {
      map.set(pull.catalog_item_id, (map.get(pull.catalog_item_id) || 0) + 1);
    }
    return map;
  }, [pulls]);

  const filtered = useMemo(() => {
    return catalog.filter((item) => {
      const owned = counts.get(item.id) || 0;
      if (vaultFilter === 'owned') return owned > 0;
      if (vaultFilter === 'all') return true;
      return item.rarity === vaultFilter;
    });
  }, [catalog, counts, vaultFilter]);

  const unlockedEntries: VaultEntry[] = useMemo(() => {
    return filtered
      .filter((item) => (counts.get(item.id) || 0) > 0)
      .map((item) => ({ item, ownedCount: counts.get(item.id) || 0 }));
  }, [filtered, counts]);

  const unlockedIndexById = useMemo(() => {
    return new Map(unlockedEntries.map((entry, idx) => [entry.item.id, idx]));
  }, [unlockedEntries]);

  const handleCloseViewer = () => {
    setViewerIndex(null);
    if (lastTriggerRef.current) {
      lastTriggerRef.current.focus();
      lastTriggerRef.current = null;
    }
  };

  return (
    <div className="animate-view-enter">
      <div className="mb-4.5 flex flex-wrap items-center justify-between gap-4">
        <div className="text-[0.95rem]">
          <strong>
            {counts.size} of {catalog.length} Figurines Unlocked
          </strong>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter vault by rarity">
          {FILTERS.map((filter) => {
            const active = vaultFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => setVaultFilter(filter.id)}
                className={[
                  'cursor-pointer rounded-full border px-3.5 py-1.5 text-[0.8rem] font-semibold transition-all duration-150 active:scale-[0.97]',
                  active
                    ? 'border-accent-indigo bg-accent-indigo text-white'
                    : 'border-line bg-surface text-muted hover:border-line-strong hover:text-main'
                ].join(' ')}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center text-[0.92rem] text-muted">
          No figurines match this filter yet.
        </div>
      ) : (
        <div
          key={vaultFilter}
          className="animate-view-enter grid grid-cols-[repeat(auto-fill,minmax(175px,1fr))] gap-4"
        >
          {filtered.map((item) => {
            const ownedCount = counts.get(item.id) || 0;
            const locked = ownedCount === 0;
            const viewerIdx = unlockedIndexById.get(item.id);

            const thumbContent = (
              <div className="relative aspect-square overflow-hidden rounded-xl border border-line bg-white">
                {item.poster && (
                  <img
                    src={item.poster}
                    alt={item.name}
                    loading="lazy"
                    className={[
                      'h-full w-full object-cover transition-transform duration-200',
                      locked ? 'contrast-70 brightness-85 grayscale' : 'group-hover:scale-[1.04]'
                    ].join(' ')}
                  />
                )}
                {ownedCount > 0 && (
                  <span
                    title={`${ownedCount} owned`}
                    aria-label={`${ownedCount} owned`}
                    className={[
                      'absolute right-1.5 top-1.5 rounded-full px-2 py-0.5 text-[0.72rem] font-extrabold text-white',
                      ownedCount > 1 ? 'vault-count-multiple' : 'bg-slate-900/85'
                    ].join(' ')}
                  >
                    x{ownedCount}
                  </span>
                )}
              </div>
            );

            return (
              <article
                key={item.id}
                className={[
                  'flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3.5 transition-[transform,border-color] duration-150 hover:-translate-y-0.5 hover:border-line-strong',
                  locked ? 'opacity-65' : ''
                ].join(' ')}
              >
                {ownedCount > 0 && viewerIdx !== undefined ? (
                  <button
                    type="button"
                    aria-label={`View ${item.name} full screen`}
                    onClick={(e) => {
                      lastTriggerRef.current = e.currentTarget;
                      setViewerIndex(viewerIdx);
                    }}
                    className="group block w-full cursor-zoom-in rounded-xl border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-purple"
                  >
                    {thumbContent}
                  </button>
                ) : (
                  thumbContent
                )}

                <div className="text-[0.86rem] font-bold leading-tight">{item.name}</div>
                <div className="mt-auto flex items-center justify-between gap-1.5">
                  <span className="text-[0.74rem] text-muted">{item.sign || 'Series 1'}</span>
                  <span className={`rarity-tag ${item.rarity}`}>{item.rarity}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {viewerIndex !== null && (
        <VaultViewerModal
          entries={unlockedEntries}
          activeIndex={viewerIndex}
          onChangeIndex={setViewerIndex}
          onClose={handleCloseViewer}
        />
      )}
    </div>
  );
}
