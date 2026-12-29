import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  authFetch,
  captureLegacyTokenFromUrl,
  clearPendingLegacyToken,
  getCurrentFirebaseUser,
  getPendingLegacyToken,
  initAuth,
  isAuthReady,
  isFirebaseConfigured,
  subscribeAuthState
} from '../../lib/auth';
import {
  getOrPickGuestCommonAvatar,
  getStoredActiveAvatar,
  setStoredActiveAvatar
} from '../../lib/arena';
import type {
  ArenaStatusResponse,
  ArenaSubmitResponse,
  BootstrapResponse,
  CatalogItem,
  PullRecord
} from '../../lib/types';
import CosmicMatch from './CosmicMatch';

export default function ArenaApp() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [pulls, setPulls] = useState<PullRecord[]>([]);
  const [arenaStatus, setArenaStatus] = useState<ArenaStatusResponse | null>(null);
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [selectedAvatarId, setSelectedAvatarId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [savingDefault, setSavingDefault] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [legacyToken, setLegacyToken] = useState<string | null>(null);
  const latestRequestRef = useRef(0);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('cs_theme', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const loadArenaData = useCallback(async (overrideToken?: string | null) => {
    const reqId = ++latestRequestRef.current;
    const tokenToUse =
      overrideToken !== undefined
        ? overrideToken
        : legacyToken ?? getPendingLegacyToken();

    const query = !getCurrentFirebaseUser() && tokenToUse
      ? `?u=${encodeURIComponent(tokenToUse)}`
      : '';

    try {
      const [bootRes, statusRes] = await Promise.all([
        authFetch(`/api/bootstrap${query}`),
        authFetch(`/api/arena/status${query}`)
      ]);

      if (reqId !== latestRequestRef.current) return;

      let nextCatalog: CatalogItem[] = [];
      let nextPulls: PullRecord[] = [];
      let nextStatus: ArenaStatusResponse | null = null;

      if (bootRes.ok) {
        const bootData = (await bootRes.json()) as BootstrapResponse;
        if (reqId !== latestRequestRef.current) return;
        nextCatalog = Array.isArray(bootData.catalog) ? bootData.catalog : [];
        nextPulls = Array.isArray(bootData.pulls) ? bootData.pulls : [];
        setCatalog(nextCatalog);
        setPulls(nextPulls);
      }

      if (statusRes.ok) {
        nextStatus = (await statusRes.json()) as ArenaStatusResponse;
        if (reqId !== latestRequestRef.current) return;
        setArenaStatus(nextStatus);
        setFeedback('');
      } else {
        const errData = (await statusRes.json().catch(() => ({}))) as { error?: string };
        if (reqId !== latestRequestRef.current) return;
        setFeedback(errData.error || 'Unable to load arena games right now.');
      }

      const params = new URLSearchParams(window.location.search);
      const urlAvatar = params.get('avatar')?.trim() || null;
      const storedAvatar = getStoredActiveAvatar();
      const companionFlag = Boolean(nextStatus?.features?.equippedCompanion);

      if (!companionFlag) {
        setSelectedAvatarId(null);
      } else if (!nextStatus || nextStatus.guest) {
        const guestPick = getOrPickGuestCommonAvatar(nextCatalog);
        setSelectedAvatarId(guestPick?.id || null);
      } else {
        const unlockedSet = new Set(nextStatus.unlockedItemIds);
        const latestPullId = nextPulls[0]?.catalog_item_id || null;
        const candidate = [urlAvatar, nextStatus.defaultAvatarId, storedAvatar, latestPullId].find(
          (id): id is string => Boolean(id && unlockedSet.has(id))
        );

        if (candidate) {
          setSelectedAvatarId(candidate);
          setStoredActiveAvatar(candidate);
        } else {
          // Signed-in user with 0 unlocked pulls yet: fall back to a locked common preview
          const guestPick = getOrPickGuestCommonAvatar(nextCatalog);
          setSelectedAvatarId(guestPick?.id || null);
        }
      }
    } catch {
      if (reqId !== latestRequestRef.current) return;
      setFeedback('Unable to load arena data right now.');
    } finally {
      if (reqId === latestRequestRef.current) {
        setLoading(false);
      }
    }
  }, [legacyToken]);

  useEffect(() => {
    const initialTheme =
      document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    setTheme(initialTheme);

    const captured = captureLegacyTokenFromUrl();
    if (captured) setLegacyToken(captured);

    let disposed = false;
    let authResolved = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;

    const unsubscribe = subscribeAuthState(async (firebaseUser) => {
      if (disposed) return;
      authResolved = true;
      if (fallbackTimer !== undefined) {
        clearTimeout(fallbackTimer);
        fallbackTimer = undefined;
      }

      if (firebaseUser) {
        const pendingLegacy = getPendingLegacyToken();
        if (pendingLegacy) {
          try {
            const linkRes = await authFetch('/api/auth/link-legacy', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ legacyToken: pendingLegacy })
            });
            if (linkRes.ok) {
              setLegacyToken(null);
              clearPendingLegacyToken();
              if (window.location.search.includes('u=')) {
                history.replaceState({}, '', window.location.pathname);
              }
            }
          } catch (err) {
            console.warn('Legacy account link error:', err);
          }
        }
        if (!disposed) {
          await loadArenaData(null);
        }
      } else {
        await loadArenaData(captured);
      }
    });

    if (isFirebaseConfigured()) {
      if (!isAuthReady()) {
        fallbackTimer = setTimeout(() => {
          if (!disposed && !authResolved) {
            void loadArenaData(captured);
          }
        }, 1500);
      }

      initAuth().catch((err) => {
        console.warn('Auth init skipped:', err);
        if (!disposed && !authResolved) {
          void loadArenaData(captured);
        }
      });
    } else {
      void loadArenaData(captured);
    }

    return () => {
      disposed = true;
      if (fallbackTimer !== undefined) {
        clearTimeout(fallbackTimer);
      }
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isGuest = !arenaStatus || arenaStatus.guest;
  const dailyRewardsEnabled = Boolean(arenaStatus?.features?.dailyArenaRewards);
  const companionEnabled = Boolean(arenaStatus?.features?.equippedCompanion);
  const unlockedSet = useMemo(
    () => new Set(arenaStatus?.unlockedItemIds || []),
    [arenaStatus]
  );

  const catalogById = useMemo(
    () => new Map(catalog.map((item) => [item.id, item])),
    [catalog]
  );

  const unlockedItems = useMemo(() => {
    return catalog.filter((item) => unlockedSet.has(item.id));
  }, [catalog, unlockedSet]);

  const equippedAvatar = companionEnabled && selectedAvatarId ? catalogById.get(selectedAvatarId) || null : null;
  const avatarLocked = isGuest || (selectedAvatarId ? !unlockedSet.has(selectedAvatarId) : true);
  const canPickAvatar = companionEnabled && !isGuest && unlockedItems.length > 0;

  const handleSetDefaultAvatar = useCallback(
    async (itemId: string) => {
      if (!canPickAvatar || !unlockedSet.has(itemId)) return;
      setSavingDefault(true);
      setFeedback('');

      const query = !getCurrentFirebaseUser() && legacyToken
        ? `?u=${encodeURIComponent(legacyToken)}`
        : '';

      try {
        const res = await authFetch(`/api/arena/avatar${query}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemId })
        });
        const data = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          defaultAvatarId?: string;
          error?: string;
        };
        if (!res.ok) {
          setFeedback(data.error || 'Could not save default avatar.');
          return;
        }
        setSelectedAvatarId(itemId);
        setStoredActiveAvatar(itemId);
        setArenaStatus((prev) =>
          prev ? { ...prev, defaultAvatarId: itemId } : prev
        );
        setFeedback('Default avatar updated.');
      } catch {
        setFeedback('Could not reach server to save default avatar.');
      } finally {
        setSavingDefault(false);
      }
    },
    [canPickAvatar, legacyToken, unlockedSet]
  );

  const handleSubmitScore = useCallback(
    async (score: number): Promise<ArenaSubmitResponse | null> => {
      if (isGuest) return null;
      const query = !getCurrentFirebaseUser() && legacyToken
        ? `?u=${encodeURIComponent(legacyToken)}`
        : '';

      const res = await authFetch(`/api/arena/submit${query}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: 'cosmic_match',
          mode: 'solo',
          score,
          avatarItemId: companionEnabled && !avatarLocked ? selectedAvatarId : null
        })
      });

      const data = (await res.json().catch(() => ({}))) as ArenaSubmitResponse;
      if (!res.ok) {
        return { error: data.error || 'Failed to save score.' };
      }

      setArenaStatus((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          starPoints: data.starPoints ?? prev.starPoints,
          dailyXp: data.dailyXp ?? prev.dailyXp,
          bestScores: {
            ...prev.bestScores,
            cosmic_match: data.bestScore ?? prev.bestScores.cosmic_match ?? score
          }
        };
      });

      return data;
    },
    [avatarLocked, isGuest, legacyToken, selectedAvatarId]
  );

  const appBackHref = !getCurrentFirebaseUser() && legacyToken
    ? `/app?u=${encodeURIComponent(legacyToken)}`
    : '/app';

  const dailyXp = arenaStatus?.dailyXp;
  const globalPct =
    dailyXp && dailyXp.cap > 0
      ? Math.min(100, Math.round((dailyXp.earned / dailyXp.cap) * 100))
      : 0;
  const soloEarned = dailyXp?.modeEarned?.solo ?? 0;
  const soloCap = dailyXp?.modeCap?.solo ?? 1000;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-line bg-sidebar px-4 py-3 backdrop-blur-md sm:px-6">
        <a href={appBackHref} className="flex items-center gap-3 text-main no-underline">
          <div className="brand-mark" aria-hidden="true">✦</div>
          <div>
            <div className="text-[0.98rem] font-bold tracking-tight">Mini-Game Arena</div>
            <div className="text-xs text-muted">Celestial Snacks • Series 1</div>
          </div>
        </a>

        <div className="flex items-center gap-2">
          {!isGuest && dailyRewardsEnabled && (
            <span className="pill pill-accent" title="Lifetime Star Points">
              ★ {(arenaStatus?.starPoints ?? 0).toLocaleString()} pts
            </span>
          )}
          <a href={appBackHref} className="icon-btn no-underline">
            <span>← Collection</span>
          </a>
          <button
            type="button"
            className="icon-btn"
            aria-label="Toggle light or dark theme"
            onClick={toggleTheme}
          >
            {theme === 'light' ? (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            )}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-280 flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
        {loading ? (
          <div className="panel p-8 text-center text-[0.95rem] text-muted">
            Loading Mini-Game Arena...
          </div>
        ) : activeGameId === 'cosmic_match' ? (
          <CosmicMatch
            catalog={catalog}
            equippedAvatar={equippedAvatar}
            avatarLocked={avatarLocked}
            companionEnabled={companionEnabled}
            isGuest={isGuest}
            dailyRewardsEnabled={dailyRewardsEnabled}
            bestScore={arenaStatus?.bestScores?.cosmic_match ?? 0}
            dailyXp={dailyRewardsEnabled ? (dailyXp ?? null) : null}
            onExit={() => setActiveGameId(null)}
            onSwitchAvatar={() => {
              setActiveGameId(null);
              if (canPickAvatar) setPickerOpen(true);
            }}
            onSubmitScore={handleSubmitScore}
          />
        ) : (
          <>
            {/* Companion + Daily XP Overview */}
            {(companionEnabled || dailyRewardsEnabled) && (
              <section
                className={[
                  'grid grid-cols-1 gap-5',
                  companionEnabled && dailyRewardsEnabled ? 'md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''
                ].join(' ')}
              >
                {companionEnabled && (
                  <div className="panel flex items-center gap-4 p-5">
                <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-line bg-white">
                  {equippedAvatar?.poster && (
                    <img
                      src={equippedAvatar.poster}
                      alt={equippedAvatar.name}
                      className={[
                        'h-full w-full object-cover',
                        avatarLocked ? 'contrast-70 brightness-85 grayscale' : ''
                      ].join(' ')}
                    />
                  )}
                  {avatarLocked && (
                    <span className="absolute bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/85 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-[0.04em] text-white">
                      Locked
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="text-[0.72rem] font-bold uppercase tracking-[0.06em] text-accent-gold">
                      Equipped Companion
                    </span>
                    {equippedAvatar && (
                      <span className={`rarity-tag ${equippedAvatar.rarity}`}>
                        {equippedAvatar.rarity}
                      </span>
                    )}
                    {!isGuest && equippedAvatar && arenaStatus?.defaultAvatarId === equippedAvatar.id && (
                      <span className="pill pill-muted">Default</span>
                    )}
                  </div>
                  <h1 className="truncate text-xl font-bold tracking-tight">
                    {equippedAvatar ? equippedAvatar.name : 'No Companion Yet'}
                  </h1>
                  <p className="mt-0.5 text-[0.82rem] text-muted">
                    {isGuest
                      ? dailyRewardsEnabled
                        ? 'Guest preview — sign in to unlock figurine selection and save your Star Points.'
                        : 'Guest preview — sign in to unlock figurine selection and save your high scores.'
                      : unlockedItems.length === 0
                        ? 'Unbox your first figurine to unlock companion selection.'
                        : `${unlockedItems.length} unlocked figurine${unlockedItems.length === 1 ? '' : 's'} available.`}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {canPickAvatar ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setPickerOpen((prev) => !prev)}
                          className="btn-secondary px-3.5 py-2 text-[0.84rem]"
                        >
                          {pickerOpen ? 'Close Picker' : 'Switch Avatar'}
                        </button>
                        {equippedAvatar && arenaStatus?.defaultAvatarId !== equippedAvatar.id && (
                          <button
                            type="button"
                            disabled={savingDefault}
                            onClick={() => void handleSetDefaultAvatar(equippedAvatar.id)}
                            className="btn-primary px-3.5 py-2 text-[0.84rem]"
                          >
                            {savingDefault ? 'Saving...' : 'Set as Default'}
                          </button>
                        )}
                      </>
                    ) : (
                      <a href={appBackHref} className="btn-secondary px-3.5 py-2 text-[0.84rem] no-underline">
                        {isGuest ? 'Sign In to Choose Avatar' : 'Unbox a Figurine'}
                      </a>
                    )}
                  </div>
                </div>
              </div>
                )}

              {dailyRewardsEnabled && (
                <div className="panel flex flex-col justify-between gap-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[0.72rem] font-bold uppercase tracking-[0.06em] text-sub">
                        Daily Arena Rewards
                      </div>
                      <div className="mt-0.5 text-lg font-bold tracking-tight">
                        Daily XP: {(dailyXp?.earned ?? 0).toLocaleString()} / {(dailyXp?.cap ?? 3000).toLocaleString()}
                      </div>
                    </div>
                    <span
                      className={[
                        'pill',
                        !isGuest && dailyXp?.bonusAvailable ? 'pill-accent' : 'pill-muted'
                      ].join(' ')}
                    >
                      {isGuest
                        ? 'Sign In for XP'
                        : dailyXp?.bonusAvailable
                          ? `+${dailyXp.bonusAmount} First Win Bonus`
                          : 'Daily Bonus Claimed'}
                    </span>
                  </div>

                  <div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full border border-line bg-input">
                      <div
                        className="h-full rounded-full bg-linear-to-r from-accent-indigo to-accent-gold transition-[width] duration-350"
                        style={{ width: `${globalPct}%` }}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap justify-between gap-2 text-[0.78rem] text-muted">
                      <span>Solo Arena: {soloEarned.toLocaleString()} / {soloCap.toLocaleString()} XP</span>
                      <span>
                        Resets at {dailyXp?.timeZone && dailyXp.timeZone !== 'UTC' ? `${dailyXp.timeZone} midnight` : 'UTC midnight'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </section>
            )}

            {feedback && (
              <div className="text-[0.86rem] font-medium text-accent-gold">{feedback}</div>
            )}

            {/* Avatar Picker (Unlocked Figurines Only) */}
            {pickerOpen && canPickAvatar && (
              <section className="panel animate-view-enter p-5">
                <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold">Choose Unlocked Companion</h2>
                  <span className="text-[0.8rem] text-muted">
                    Only unlocked figurines from your Vault can be equipped
                  </span>
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3">
                  {unlockedItems.map((item) => {
                    const isSelected = selectedAvatarId === item.id;
                    const isDefault = arenaStatus?.defaultAvatarId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={[
                          'flex flex-col gap-2 rounded-xl border p-2.5 transition-all',
                          isSelected
                            ? 'border-accent-purple bg-surface-elevated'
                            : 'border-line bg-input hover:border-line-strong'
                        ].join(' ')}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAvatarId(item.id);
                            setStoredActiveAvatar(item.id);
                            setFeedback(`Equipped ${item.name}.`);
                          }}
                          className="cursor-pointer border-0 bg-transparent p-0 text-left"
                        >
                          <div className="relative aspect-square overflow-hidden rounded-lg border border-line bg-white">
                            {item.poster && (
                              <img
                                src={item.poster}
                                alt={item.name}
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            )}
                            {isDefault && (
                              <span className="absolute right-1 top-1 rounded-full bg-accent-indigo px-1.5 py-0.5 text-[0.6rem] font-bold text-white">
                                Default
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 truncate text-[0.8rem] font-semibold text-main">
                            {item.name}
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={savingDefault || isDefault}
                          onClick={() => void handleSetDefaultAvatar(item.id)}
                          className="btn-secondary w-full px-2 py-1 text-[0.72rem]"
                        >
                          {isDefault ? 'Default' : 'Set Default'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Game Cards */}
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-bold tracking-tight">Games</h2>
                {dailyRewardsEnabled && (
                  <span className="text-[0.8rem] text-muted">
                    Mode caps keep daily Star Points fair across solo &amp; future rooms
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {(arenaStatus?.games || []).map((game) => {
                  const isActive = game.status === 'active';
                  const best = arenaStatus?.bestScores?.[game.id] ?? 0;
                  return (
                    <article
                      key={game.id}
                      className="panel flex flex-col justify-between gap-4 p-5"
                    >
                      <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <h3 className="text-base font-bold">{game.name}</h3>
                          <span className={isActive ? 'pill pill-accent' : 'pill pill-muted'}>
                            {isActive ? 'Playable' : 'Coming Soon'}
                          </span>
                        </div>
                        <p className="text-[0.86rem] leading-relaxed text-muted">
                          {game.description}
                        </p>
                        {isActive && best > 0 && !isGuest && (
                          <p className="mt-2.5 text-[0.8rem] text-sub">
                            Personal Best: <strong>{best.toLocaleString()}</strong>
                          </p>
                        )}
                      </div>

                      {isActive ? (
                        <button
                          type="button"
                          onClick={() => setActiveGameId(game.id)}
                          className="btn-primary w-full"
                        >
                          Play {game.name}
                        </button>
                      ) : (
                        <button type="button" disabled className="btn-secondary w-full opacity-60">
                          Coming Soon
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
