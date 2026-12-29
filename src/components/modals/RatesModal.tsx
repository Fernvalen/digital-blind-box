import { useEffect } from 'react';
import { useCollector } from '../app/CollectorContext';

export default function RatesModal() {
  const { ratesOpen, setRatesOpen, pityThreshold } = useCollector();

  useEffect(() => {
    if (!ratesOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRatesOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [ratesOpen, setRatesOpen]);

  if (!ratesOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rates-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setRatesOpen(false);
      }}
      className="animate-modal-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-[#0b0a1a]/80 p-5 backdrop-blur-sm"
    >
      <div className="animate-modal-card w-full max-w-[410px] rounded-[1.25rem] border border-line-strong bg-surface p-6 shadow-[0_25px_50px_rgba(0,0,0,0.55)]">
        <div className="mb-3 flex items-center justify-between">
          <h3 id="rates-modal-title" className="text-lg font-bold">
            Offering Rates
          </h3>
          <button
            type="button"
            aria-label="Close modal"
            onClick={() => setRatesOpen(false)}
            className="cursor-pointer border-0 bg-transparent text-2xl leading-none text-sub hover:text-main"
          >
            &times;
          </button>
        </div>

        <p className="text-[0.85rem] text-muted">
          Official drop rates for Celestial Snack-Animals Series 1 (36 figurines across 12 zodiac signs):
        </p>

        <ul className="my-4 flex flex-col gap-2.5">
          <li className="flex items-center justify-between rounded-[0.65rem] border border-line bg-input px-3.5 py-2.5 text-[0.88rem]">
            <span>🟢 Common Tier (12 designs)</span>
            <strong>60.0%</strong>
          </li>
          <li className="flex items-center justify-between rounded-[0.65rem] border border-line bg-input px-3.5 py-2.5 text-[0.88rem]">
            <span>🔵 Rare Tier — Elemental (12 designs)</span>
            <strong>30.0%</strong>
          </li>
          <li className="flex items-center justify-between rounded-[0.65rem] border border-line bg-input px-3.5 py-2.5 text-[0.88rem]">
            <span>⭐ Secret / Chase Tier (12 designs)</span>
            <strong>10.0%</strong>
          </li>
        </ul>

        <p className="text-[0.78rem] leading-snug text-muted">
          Pity Guarantee: If {pityThreshold - 1} consecutive pulls are Common, your {pityThreshold}th pull is guaranteed to be Rare or Secret.
        </p>
      </div>
    </div>
  );
}
