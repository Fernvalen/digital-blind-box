import React, { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { authFetch, getCurrentFirebaseUser } from '../../lib/auth';
import { buildArenaUrl, setStoredActiveAvatar } from '../../lib/arena';
import { formatClaimCode } from '../../lib/code-input';
import { reportClientError } from '../../lib/telemetry';
import type { CatalogItem, DailyFreePullStatus, PullRecord } from '../../lib/types';
import { useCollector } from '../app/CollectorContext';

function formatTimeUntilReset(nextResetUtc: string | null): string {
  if (!nextResetUtc) return '';
  const diffMs = Math.max(0, new Date(nextResetUtc).getTime() - Date.now());
  if (diffMs <= 0) return '';
  const totalMinutes = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`;
}

type StageMode = 'form' | 'suspense' | 'reveal';

interface PullApiResponse {
  error?: string;
  item?: CatalogItem;
  pull?: PullRecord;
  dailyFreePull?: DailyFreePullStatus;
}

export default function UnboxView() {
  const {
    pityCount,
    pityThreshold,
    equippedCompanionEnabled,
    user,
    dailyFreePull,
    setDailyFreePull,
    pulls,
    catalogById,
    legacyToken,
    statusMsg,
    statusType,
    setStatus,
    openAuthModal,
    recordPull,
    setActiveTab
  } = useCollector();

  const [codeValue, setCodeValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [dailyBusy, setDailyBusy] = useState(false);
  const [stageMode, setStageMode] = useState<StageMode>('form');
  const [boxAnim, setBoxAnim] = useState<'idle' | 'shake' | 'burst'>('idle');
  const [pendingItem, setPendingItem] = useState<CatalogItem | null>(null);
  const [pendingPull, setPendingPull] = useState<PullRecord | null>(null);
  const [pendingCodeLabel, setPendingCodeLabel] = useState('');
  const [videoFailed, setVideoFailed] = useState(false);
  const [countdownText, setCountdownText] = useState('');

  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  // Daily free pull countdown timer
  useEffect(() => {
    if (!dailyFreePull || !dailyFreePull.eligible || dailyFreePull.available) {
      setCountdownText('');
      return;
    }

    const midnightLabel =
      dailyFreePull.timeZone && dailyFreePull.timeZone !== 'UTC'
        ? `${dailyFreePull.timeZone} midnight`
        : 'UTC midnight';

    const tick = () => {
      const remaining = formatTimeUntilReset(dailyFreePull.nextResetUtc);
      if (
        !remaining &&
        dailyFreePull.nextResetUtc &&
        new Date(dailyFreePull.nextResetUtc).getTime() <= Date.now()
      ) {
        setDailyFreePull({ ...dailyFreePull, available: true, claimedToday: false });
        return;
      }
      setCountdownText(
        remaining
          ? `You already claimed today's free pull. Resets in ${remaining} (${midnightLabel}).`
          : `You already claimed today's free pull. Come back after midnight!`
      );
    };

    tick();
    const interval = window.setInterval(tick, 30000);
    return () => window.clearInterval(interval);
  }, [dailyFreePull, setDailyFreePull]);

  const applyFormattedCode = (rawValue: string, cleanCharsBeforeCursor: number) => {
    const formatted = formatClaimCode(rawValue, { trailingDash: true });
    setCodeValue(formatted);

    requestAnimationFrame(() => {
      const input = codeInputRef.current;
      if (!input) return;
      let seen = 0;
      let nextPos = formatted.length;
      for (let i = 0; i < formatted.length; i++) {
        if (seen >= cleanCharsBeforeCursor) {
          nextPos = i;
          break;
        }
        if (formatted[i] !== '-') seen++;
      }
      if (formatted[nextPos] === '-') nextPos++;
      input.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleCodeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const el = event.target;
    const cursorPos = el.selectionStart ?? el.value.length;
    const cleanCharsBeforeCursor = el.value
      .slice(0, cursorPos)
      .replace(/[^a-zA-Z0-9]/g, '').length;
    applyFormattedCode(el.value, cleanCharsBeforeCursor);
  };

  const handleCodeKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !submitting) {
      void startClaimProcess();
      return;
    }

    const el = codeInputRef.current;
    if (
      el &&
      event.key === 'Backspace' &&
      el.selectionStart === el.selectionEnd &&
      (el.selectionStart ?? 0) > 0 &&
      el.value[(el.selectionStart ?? 0) - 1] === '-'
    ) {
      event.preventDefault();
      const pos = el.selectionStart ?? 0;
      const rawBefore = el.value.slice(0, pos - 1);
      const rawAfter = el.value.slice(pos);
      const updated = rawBefore.slice(0, -1) + rawAfter;
      const cleanCountBefore = rawBefore.slice(0, -1).replace(/[^a-zA-Z0-9]/g, '').length;
      applyFormattedCode(updated, cleanCountBefore);
    }
  };

  const executePullRequest = async (
    endpoint: string,
    body: Record<string, string> | null,
    claimCodeLabel: string,
    defaultError: string
  ): Promise<PullApiResponse | null> => {
    let response: Response;
    try {
      response = await authFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch {
      setStatus('Unable to reach the server. Please check your connection and try again.', 'error');
      return null;
    }

    try {
      const rawText = await response.text();
      const data = (rawText ? JSON.parse(rawText) : {}) as PullApiResponse;

      if (!response.ok) {
        const fallbackMessage =
          response.status === 404
            ? 'Invalid claim code.'
            : response.status >= 500
              ? 'Server error. Please try again later.'
              : defaultError;
        setStatus(data.error || fallbackMessage, 'error');
        if (response.status === 409 && endpoint === '/api/pull/daily-free' && dailyFreePull) {
          setDailyFreePull({ ...dailyFreePull, available: false, claimedToday: true });
        }
        return null;
      }

      if (!data.item) {
        setStatus('Unexpected server response. Please try again.', 'error');
        return null;
      }

      setPendingItem(data.item);
      setPendingPull(data.pull || null);
      setPendingCodeLabel(claimCodeLabel);
      setVideoFailed(false);
      setBoxAnim('idle');
      setStageMode('suspense');
      return data;
    } catch {
      setStatus('Something went wrong while processing the response. Please try again.', 'error');
      return null;
    }
  };

  const startClaimProcess = async () => {
    const code = formatClaimCode(codeValue, { trailingDash: false });
    setCodeValue(code);
    setStatus('');

    if (!code) {
      setStatus('Please enter a claim code.', 'error');
      return;
    }

    setSubmitting(true);
    let endpoint = '/api/pull';
    if (!getCurrentFirebaseUser() && legacyToken) {
      endpoint += `?u=${encodeURIComponent(legacyToken)}`;
    }

    const res = await executePullRequest(endpoint, { code }, code, 'Failed to claim code.');
    if (!res) setSubmitting(false);
  };

  const handleDailyFreeClick = async () => {
    setStatus('');
    if (!dailyFreePull || !dailyFreePull.eligible) {
      const isGuest = Boolean(user?.isAnonymous || getCurrentFirebaseUser()?.isAnonymous);
      openAuthModal(isGuest ? 'upgrade' : 'signin');
      return;
    }
    if (!dailyFreePull.available) return;

    setDailyBusy(true);
    const data = await executePullRequest(
      '/api/pull/daily-free',
      null,
      'DAILY_FREE',
      'Could not claim daily free pull.'
    );
    if (data?.dailyFreePull) {
      setDailyFreePull(data.dailyFreePull);
    }
    setDailyBusy(false);
  };

  const openBox = () => {
    if (boxAnim !== 'idle' || !pendingItem) return;
    setBoxAnim('shake');

    const t1 = window.setTimeout(() => {
      setBoxAnim('burst');
      const t2 = window.setTimeout(() => {
        const rarity = (pendingItem.rarity || 'common').toLowerCase();
        if (pendingPull) {
          recordPull(pendingPull, rarity);
        }
        if (equippedCompanionEnabled) {
          setStoredActiveAvatar(pendingItem.id);
        }
        setStageMode('reveal');

        if (rarity === 'rare') {
          confetti({ particleCount: 50, spread: 65, origin: { y: 0.65 } });
        } else if (rarity === 'secret' || rarity === 'chase') {
          confetti({
            particleCount: 120,
            spread: 100,
            origin: { y: 0.6 },
            colors: ['#fbbf24', '#ec4899', '#8b5cf6', '#ffffff']
          });
        } else {
          confetti({ particleCount: 20, spread: 40, origin: { y: 0.7 } });
        }
      }, 450);
      timersRef.current.push(t2);
    }, 1100);
    timersRef.current.push(t1);
  };

  const resetForm = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setBoxAnim('idle');
    setSubmitting(false);
    setPendingItem(null);
    setPendingPull(null);
    setPendingCodeLabel('');
    setVideoFailed(false);
    setCodeValue('');
    setStatus('');
    setStageMode('form');
  };

  const revealRarity = (pendingItem?.rarity || 'common').toLowerCase();
  const sparkDots = useMemo(() => {
    if (stageMode !== 'reveal' || !pendingItem) return [];
    const count = revealRarity === 'secret' || revealRarity === 'chase' ? 24 : revealRarity === 'rare' ? 16 : 10;
    return Array.from({ length: count }, (_, i) => {
      const angle = (Math.PI * 2 * i) / count;
      const distance = 65 + Math.random() * 75;
      return {
        id: i,
        tx: `${Math.round(Math.cos(angle) * distance)}px`,
        ty: `${Math.round(Math.sin(angle) * distance)}px`
      };
    });
  }, [stageMode, pendingItem, revealRarity]);

  const pityPct = Math.min(100, Math.round((pityCount / pityThreshold) * 100));
  const latestPull = pulls[0];
  const latestItem = latestPull ? catalogById.get(latestPull.catalog_item_id) : null;

  return (
    <div className="animate-view-enter grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.85fr)]">
      {/* Primary Interactive Stage */}
      <div className="panel p-6 text-center">
        {stageMode === 'form' && (
          <div className="animate-view-enter">
            <div className="mx-auto mb-5 flex max-w-105 flex-col gap-3 rounded-[0.9rem] border border-line-strong bg-surface-elevated p-4 text-left">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="pill pill-accent">Daily Bonus</span>
                  <span className="text-[0.78rem] font-semibold text-muted">
                    {!dailyFreePull || !dailyFreePull.eligible
                      ? 'Sign-In Required'
                      : dailyFreePull.available
                        ? 'Ready'
                        : 'Claimed Today'}
                  </span>
                </div>
                <p className="text-[0.85rem] leading-snug text-sub">
                  {!dailyFreePull || !dailyFreePull.eligible
                    ? user?.isAnonymous
                      ? 'Upgrade your guest session to a registered account to unlock 1 free pull every day.'
                      : 'Sign in with Google or Email to unlock 1 free blind box pull every day.'
                    : dailyFreePull.available
                      ? 'Your daily free blind box is ready to open!'
                      : countdownText}
                </p>
              </div>
              <button
                type="button"
                disabled={dailyBusy || Boolean(dailyFreePull?.eligible && !dailyFreePull.available)}
                onClick={() => void handleDailyFreeClick()}
                className={
                  dailyFreePull?.eligible && dailyFreePull.available
                    ? 'btn-primary w-full'
                    : 'btn-secondary w-full'
                }
              >
                {dailyBusy
                  ? 'Opening...'
                  : dailyFreePull?.eligible && dailyFreePull.available
                    ? 'Claim Daily Free Pull'
                    : dailyFreePull?.eligible
                      ? 'Claimed Today'
                      : 'Daily Free Pull'}
              </button>
            </div>

            <div className="mx-auto mb-4 flex max-w-90 items-center gap-3 text-xs uppercase tracking-[0.08em] text-muted">
              <span className="h-px flex-1 bg-line" />
              <span>or redeem a code</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <div className="mb-1.5 inline-block text-[0.72rem] font-bold uppercase tracking-[0.08em] text-accent-gold">
              One-Time Claim Code
            </div>
            <h2 className="mb-1.5 text-2xl font-bold tracking-tight">Redeem &amp; Reveal</h2>
            <p className="mb-6 text-[0.9rem] text-muted">
              Enter your blind box code below to roll a Celestial Snack-Animal figurine.
            </p>
            <div className="mx-auto flex max-w-90 flex-col gap-3.5">
              <input
                ref={codeInputRef}
                type="text"
                value={codeValue}
                onChange={handleCodeChange}
                onKeyDown={handleCodeKeyDown}
                placeholder="BOX-SOPH-5B8C66"
                maxLength={20}
                autoComplete="off"
                aria-label="Claim code"
                className="w-full rounded-xl border border-line-strong bg-input px-4 py-3.5 text-center text-base font-semibold uppercase tracking-[0.08em] text-main outline-none transition-[border-color,box-shadow] focus:border-accent-purple focus:shadow-[0_0_0_3px_rgba(139,92,246,0.25)]"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => void startClaimProcess()}
                className="btn-primary w-full"
              >
                {submitting ? 'Validating...' : 'Claim & Open'}
              </button>
            </div>
          </div>
        )}

        {statusMsg && (
          <div
            role="status"
            aria-live="polite"
            className={[
              'mt-4 min-h-5 text-[0.9rem]',
              statusType === 'error'
                ? 'text-accent-red'
                : statusType === 'success'
                  ? 'text-accent-green'
                  : 'text-sub'
            ].join(' ')}
          >
            {statusMsg}
          </div>
        )}

        {stageMode === 'suspense' && (
          <div
            role="button"
            tabIndex={0}
            aria-label="Tap to open your mystery box"
            onClick={openBox}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openBox();
              }
            }}
            className="animate-view-enter my-8 cursor-pointer perspective-midrange"
          >
            <div
              className={[
                'blind-box',
                boxAnim === 'shake' ? 'shake' : '',
                boxAnim === 'burst' ? 'burst-open' : ''
              ].join(' ')}
            >
              🎁
            </div>
            <div className="tap-hint mt-3.5 text-[0.88rem] font-semibold text-accent-gold">
              {boxAnim === 'idle' ? 'Tap to open your box!' : 'Unboxing...'}
            </div>
          </div>
        )}

        {stageMode === 'reveal' && pendingItem && (
          <div className="animate-view-enter flex flex-col items-center gap-3.5">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {Boolean(pendingPull?.is_new_unlock) && (
                <span className="unlock-badge">NEW UNLOCK</span>
              )}
              <span className={`rarity-tag ${revealRarity}`}>{pendingItem.rarity}</span>
            </div>
            <h2 className="text-[1.35rem] font-bold tracking-tight">{pendingItem.name}</h2>

            <div
              className={[
                'relative aspect-square w-full max-w-90 overflow-hidden rounded-2xl border-2 border-transparent bg-white shadow-[0_10px_28px_rgba(0,0,0,0.35)]',
                revealRarity === 'rare' ? 'glow-rare' : '',
                revealRarity === 'secret' || revealRarity === 'chase' ? 'glow-secret' : ''
              ].join(' ')}
            >
              {pendingItem.media && !videoFailed ? (
                <video
                  src={pendingItem.media}
                  poster={pendingItem.poster}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="auto"
                  className="block h-full w-full bg-white object-contain"
                  onError={() => {
                    reportClientError({
                      type: 'media_load_error',
                      itemId: pendingItem.id,
                      media: pendingItem.media,
                      code: pendingCodeLabel
                    });
                    setVideoFailed(true);
                  }}
                >
                  Your browser does not support HTML video playback.
                </video>
              ) : pendingItem.poster ? (
                <img
                  src={pendingItem.poster}
                  alt={pendingItem.name}
                  className="block h-full w-full bg-white object-contain"
                />
              ) : null}

              {revealRarity !== 'common' && (
                <div className="scanline-overlay" aria-hidden="true" />
              )}

              <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                {sparkDots.map((dot) => (
                  <span
                    key={dot.id}
                    className="spark-dot"
                    style={
                      {
                        '--tx': dot.tx,
                        '--ty': dot.ty
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>
            </div>

            <div className="mt-1.5 flex w-full max-w-90 flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (equippedCompanionEnabled) {
                    setStoredActiveAvatar(pendingItem.id);
                    window.location.href = buildArenaUrl(pendingItem.id, legacyToken);
                  } else {
                    window.location.href = buildArenaUrl(undefined, legacyToken);
                  }
                }}
                className="btn-primary w-full"
              >
                {equippedCompanionEnabled
                  ? `Play with ${pendingItem.name}`
                  : 'Play in Arena'}
              </button>
              <div className="grid w-full grid-cols-2 gap-3">
                <button type="button" onClick={resetForm} className="btn-secondary w-full">
                  Open Another Box
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('VAULT')}
                  className="btn-secondary w-full"
                >
                  View in Vault
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Secondary Info Panel */}
      <aside className="panel flex flex-col gap-5 p-6">
        <div className="border-b border-line pb-4">
          <div className="mb-1.5 text-[0.85rem] font-bold uppercase tracking-wider text-sub">
            Pity Protection
          </div>
          <p className="mb-2.5 text-[0.84rem] leading-relaxed text-muted">
            Every <strong>{pityThreshold} pulls</strong> without a Rare or Secret figurine guarantees a Rare or Secret tier drop.
          </p>
          <div className="h-1.75 w-full overflow-hidden rounded-full border border-line bg-input">
            <div
              className="h-full rounded-full bg-linear-to-r from-accent-blue to-accent-gold transition-[width] duration-350 ease-out"
              style={{ width: `${pityPct}%` }}
            />
          </div>
          <div className="mt-1.5 text-[0.78rem] text-muted">
            {pityCount} / {pityThreshold} pulls toward guarantee
          </div>
        </div>

        <div className="border-b border-line pb-4">
          <div className="mb-2 text-[0.85rem] font-bold uppercase tracking-wider text-sub">
            Series 1 Odds
          </div>
          <ul className="flex flex-col gap-1.5">
            <li className="flex justify-between rounded-lg border border-line bg-input px-2.5 py-1.5 text-[0.85rem]">
              <span>Common</span>
              <strong>60.0%</strong>
            </li>
            <li className="flex justify-between rounded-lg border border-line bg-input px-2.5 py-1.5 text-[0.85rem]">
              <span>Rare (Elemental)</span>
              <strong>30.0%</strong>
            </li>
            <li className="flex justify-between rounded-lg border border-line bg-input px-2.5 py-1.5 text-[0.85rem]">
              <span>Secret / Chase</span>
              <strong>10.0%</strong>
            </li>
          </ul>
        </div>

        <div>
          <div className="mb-2 text-[0.85rem] font-bold uppercase tracking-wider text-sub">
            Latest Pull
          </div>
          {!latestPull ? (
            <div className="text-[0.84rem] text-muted">No pulls yet in this session.</div>
          ) : (
            <div className="flex items-center gap-3">
              {latestItem?.poster && (
                <img
                  src={latestItem.poster}
                  alt={latestItem.name}
                  className="h-13 w-13 rounded-[0.65rem] border border-line bg-white object-cover"
                />
              )}
              <div>
                <div className="mb-0.5 text-[0.9rem] font-bold">
                  {latestItem ? latestItem.name : latestPull.catalog_item_id}
                </div>
                <span className={`rarity-tag ${(latestPull.rarity || 'common').toLowerCase()}`}>
                  {(latestPull.rarity || 'common').toLowerCase()}
                </span>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
