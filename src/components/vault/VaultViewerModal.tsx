import { useEffect, useRef, useState } from 'react';
import { reportClientError } from '../../lib/telemetry';
import type { CatalogItem } from '../../lib/types';

export interface VaultEntry {
  item: CatalogItem;
  ownedCount: number;
}

interface Props {
  entries: VaultEntry[];
  activeIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}

export default function VaultViewerModal({ entries, activeIndex, onChangeIndex, onClose }: Props) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);

  const entry = entries[activeIndex];
  const canStep = entries.length > 1;

  useEffect(() => {
    setVideoFailed(false);
  }, [activeIndex]);

  useEffect(() => {
    closeBtnRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        onClose();
      } else if (event.key === 'ArrowLeft' && canStep) {
        onChangeIndex((activeIndex - 1 + entries.length) % entries.length);
      } else if (event.key === 'ArrowRight' && canStep) {
        onChangeIndex((activeIndex + 1) % entries.length);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, canStep, entries.length, onChangeIndex, onClose]);

  if (!entry) return null;

  const { item, ownedCount } = entry;
  const rarity = (item.rarity || 'common').toLowerCase();

  const toggleFullscreen = () => {
    if (!document.fullscreenEnabled || !cardRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      cardRef.current.requestFullscreen().catch(() => {});
    }
  };

  const handleClose = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-viewer-name"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="animate-modal-backdrop fixed inset-0 z-[120] flex items-center justify-center bg-[#0b0a1a]/80 p-4 backdrop-blur-sm"
    >
      <div
        ref={cardRef}
        className="lightbox-card animate-modal-card flex max-h-[92dvh] w-[min(94vw,760px)] flex-col gap-4 rounded-[1.25rem] border border-line-strong bg-surface px-5 pb-5 pt-4.5 shadow-[0_28px_60px_rgba(0,0,0,0.7)]"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 id="vault-viewer-name" className="mb-1.5 text-[1.1rem] font-bold">
              {item.name}
            </h3>
            <div className="flex items-center gap-2">
              <span className={`rarity-tag ${rarity}`}>{rarity}</span>
              <span className="pill pill-muted">x{ownedCount}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="icon-btn"
              aria-label="Toggle native fullscreen"
              title="Toggle Fullscreen"
              onClick={toggleFullscreen}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              </svg>
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              aria-label="Close viewer"
              onClick={handleClose}
              className="cursor-pointer border-0 bg-transparent text-2xl leading-none text-sub hover:text-main"
            >
              &times;
            </button>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={!canStep}
            aria-label="Previous unlocked figurine"
            onClick={() => onChangeIndex((activeIndex - 1 + entries.length) % entries.length)}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-surface-elevated text-2xl leading-none text-main transition-[transform,border-color] duration-150 hover:scale-105 hover:border-accent-purple disabled:cursor-not-allowed disabled:opacity-30"
          >
            &#8249;
          </button>

          <div
            key={item.id}
            className={[
              'lightbox-media animate-media-step relative aspect-square max-h-[70dvh] w-full max-w-[min(78vw,560px)] overflow-hidden rounded-2xl border-2 border-transparent bg-white shadow-[0_10px_28px_rgba(0,0,0,0.35)]',
              rarity === 'rare' ? 'glow-rare' : '',
              rarity === 'secret' || rarity === 'chase' ? 'glow-secret' : ''
            ].join(' ')}
          >
            {item.media && !videoFailed ? (
              <video
                src={item.media}
                poster={item.poster}
                controls
                autoPlay
                loop
                playsInline
                preload="auto"
                className="block h-full w-full bg-white object-contain"
                onError={() => {
                  reportClientError({
                    type: 'vault_media_load_error',
                    itemId: item.id,
                    media: item.media
                  });
                  setVideoFailed(true);
                }}
              >
                Your browser does not support HTML video playback.
              </video>
            ) : item.poster ? (
              <img
                src={item.poster}
                alt={item.name}
                className="block h-full w-full bg-white object-contain"
              />
            ) : null}
          </div>

          <button
            type="button"
            disabled={!canStep}
            aria-label="Next unlocked figurine"
            onClick={() => onChangeIndex((activeIndex + 1) % entries.length)}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-surface-elevated text-2xl leading-none text-main transition-[transform,border-color] duration-150 hover:scale-105 hover:border-accent-purple disabled:cursor-not-allowed disabled:opacity-30"
          >
            &#8250;
          </button>
        </div>
      </div>
    </div>
  );
}
