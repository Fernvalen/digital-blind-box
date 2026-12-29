import { useCollector } from '../app/CollectorContext';

export default function HistoryView() {
  const { pulls, catalogById, legacyToken } = useCollector();

  return (
    <div className="animate-view-enter">
      <div className="mb-4.5 flex flex-wrap items-center justify-between gap-4">
        <strong className="text-[0.95rem]">
          {pulls.length} Redemption{pulls.length === 1 ? '' : 's'}
        </strong>
      </div>

      {pulls.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center text-[0.92rem] text-muted">
          {legacyToken
            ? 'No boxes opened yet. Head to Unbox to redeem your first code!'
            : 'Open a box or visit with your collector link (?u=...) to view history.'}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {pulls.map((pull) => {
            const item = catalogById.get(pull.catalog_item_id);
            const rarity = (pull.rarity || 'common').toLowerCase();
            const dateLabel = pull.created_at_utc
              ? new Date(pull.created_at_utc).toLocaleString()
              : '';
            const sourceLabel =
              pull.claim_code === 'DAILY_FREE' ? 'Daily Free Pull' : pull.claim_code;

            return (
              <div
                key={pull.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[0.95rem] border border-line bg-surface px-4 py-3.5"
              >
                <div className="flex items-center gap-3.5">
                  {item?.poster && (
                    <img
                      src={item.poster}
                      alt={item.name}
                      className="h-12 w-12 rounded-[0.65rem] border border-line bg-white object-cover"
                    />
                  )}
                  <div>
                    <div className="text-[0.92rem] font-bold">
                      {item ? item.name : pull.catalog_item_id}
                    </div>
                    <div className="mt-0.5 text-[0.78rem] text-muted">
                      {sourceLabel ? `${sourceLabel} • ${dateLabel}` : dateLabel}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {Boolean(pull.is_new_unlock) && <span className="unlock-badge">NEW</span>}
                  <span className={`rarity-tag ${rarity}`}>{rarity}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
