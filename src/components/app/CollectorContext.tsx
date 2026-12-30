import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react';
import {
  authFetch,
  captureLegacyTokenFromUrl,
  clearPendingLegacyToken,
  getCurrentFirebaseUser,
  getPendingLegacyToken,
  initAuth,
  isFirebaseConfigured,
  signOutUser,
  subscribeAuthState
} from '../../lib/auth';
import {
  getTabPageTitle,
  parseTabFromSearch,
  updateSearchWithTab
} from '../../lib/nav';
import type {
  ActiveTab,
  AuthModalMode,
  BootstrapResponse,
  CatalogItem,
  DailyFreePullStatus,
  PullRecord,
  ThemeMode,
  UserRecord,
  VaultFilter
} from '../../lib/types';

interface CollectorContextValue {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  vaultFilter: VaultFilter;
  setVaultFilter: (filter: VaultFilter) => void;
  seriesName: string;
  pityThreshold: number;
  pityCount: number;
  equippedCompanionEnabled: boolean;
  user: UserRecord | null;
  isFirebaseSignedIn: boolean;
  isFirebaseReady: boolean;
  dailyFreePull: DailyFreePullStatus | null;
  setDailyFreePull: (next: DailyFreePullStatus | null) => void;
  catalog: CatalogItem[];
  catalogById: Map<string, CatalogItem>;
  pulls: PullRecord[];
  legacyToken: string | null;
  sessionLabel: string;
  statusMsg: string;
  statusType: '' | 'error' | 'success';
  setStatus: (msg: string, type?: '' | 'error' | 'success') => void;
  ratesOpen: boolean;
  setRatesOpen: (open: boolean) => void;
  authModalOpen: boolean;
  authModalMode: AuthModalMode;
  openAuthModal: (mode?: AuthModalMode) => void;
  closeAuthModal: () => void;
  recordPull: (pull: PullRecord, rarity: string) => void;
  bootstrapSession: () => Promise<void>;
  handleSignOut: () => Promise<void>;
}

const CollectorContext = createContext<CollectorContextValue | null>(null);

export function CollectorProvider({ children }: { children: React.ReactNode }) {
  const [activeTab, setActiveTabState] = useState<ActiveTab>(() =>
    typeof window !== 'undefined' ? parseTabFromSearch(window.location.search) : 'UNBOX'
  );
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [vaultFilter, setVaultFilter] = useState<VaultFilter>('all');
  const [seriesName, setSeriesName] = useState('Celestial Snack-Animals Series 1');
  const [pityThreshold, setPityThreshold] = useState(10);
  const [pityCount, setPityCount] = useState(0);
  const [equippedCompanionEnabled, setEquippedCompanionEnabled] = useState(false);
  const [user, setUser] = useState<UserRecord | null>(null);
  const [isFirebaseSignedIn, setIsFirebaseSignedIn] = useState(() =>
    Boolean(getCurrentFirebaseUser())
  );
  const [dailyFreePull, setDailyFreePull] = useState<DailyFreePullStatus | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [pulls, setPulls] = useState<PullRecord[]>([]);
  const [legacyToken, setLegacyToken] = useState<string | null>(null);
  const [sessionLabel, setSessionLabel] = useState('Guest Session');
  const [statusMsg, setStatusMsg] = useState('');
  const [statusType, setStatusType] = useState<'' | 'error' | 'success'>('');
  const [ratesOpen, setRatesOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin');

  const isFirebaseReady = useMemo(() => isFirebaseConfigured(), []);

  const catalogById = useMemo(
    () => new Map(catalog.map((item) => [item.id, item])),
    [catalog]
  );

  const setActiveTab = useCallback((nextTab: ActiveTab) => {
    setActiveTabState(nextTab);
    if (typeof window !== 'undefined') {
      const nextSearch = updateSearchWithTab(window.location.search, nextTab);
      if (nextSearch !== window.location.search) {
        window.history.pushState(
          {},
          '',
          `${window.location.pathname}${nextSearch}${window.location.hash}`
        );
      }
      document.title = getTabPageTitle(nextTab);
    }
  }, []);

  const setStatus = useCallback((msg: string, type: '' | 'error' | 'success' = '') => {
    setStatusMsg(msg);
    setStatusType(type);
  }, []);

  const applyTheme = useCallback((next: ThemeMode) => {
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('cs_theme', next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  }, [applyTheme, theme]);

  const openAuthModal = useCallback((mode: AuthModalMode = 'signin') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const bootstrapSession = useCallback(async (overrideToken?: string | null) => {
    let endpoint = '/api/bootstrap';
    const tokenToUse =
      overrideToken !== undefined
        ? overrideToken
        : legacyToken ?? getPendingLegacyToken();

    if (!getCurrentFirebaseUser() && tokenToUse) {
      endpoint += `?u=${encodeURIComponent(tokenToUse)}`;
    }

    try {
      const res = await authFetch(endpoint);
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        if (res.status === 403) {
          setSessionLabel('Invalid Token');
          setStatus(errData.error || 'Invalid user access token.', 'error');
        }
        return;
      }

      const data = (await res.json()) as BootstrapResponse;
      setSeriesName(data.seriesName || 'Celestial Snack-Animals Series 1');
      setPityThreshold(data.pityThreshold || 10);
      setCatalog(Array.isArray(data.catalog) ? data.catalog : []);
      setPulls(Array.isArray(data.pulls) ? data.pulls : []);
      setPityCount(Number.isFinite(data.pityCount) ? data.pityCount : 0);
      setEquippedCompanionEnabled(Boolean(data.features?.equippedCompanion));
      setUser(data.user || null);
      setDailyFreePull(data.dailyFreePull || null);

      const label = data.user
        ? data.user.isAnonymous
          ? 'Guest Account'
          : `Collector: ${data.user.displayName || data.user.email || data.user.id}`
        : 'Guest Session';
      setSessionLabel(label);
    } catch {
      // Keep UI interactive if bootstrap fails transiently
    }
  }, [legacyToken, setStatus]);

  const recordPull = useCallback((pull: PullRecord, rarity: string) => {
    setPulls((prev) => [pull, ...prev]);
    setPityCount((prev) => (rarity.toLowerCase() === 'common' ? prev + 1 : 0));
  }, []);

  const handleSignOut = useCallback(async () => {
    setLegacyToken(null);
    clearPendingLegacyToken();
    setUser(null);
    setDailyFreePull(null);
    setPulls([]);
    setPityCount(0);
    setSessionLabel('Guest Session');
    await signOutUser();
    window.location.href = '/';
  }, []);

  useEffect(() => {
    const initialTheme =
      document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    setTheme(initialTheme);

    const captured = captureLegacyTokenFromUrl();
    if (captured) {
      setLegacyToken(captured);
    }

    const unsubscribe = subscribeAuthState(async (firebaseUser) => {
      setIsFirebaseSignedIn(Boolean(firebaseUser));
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
                const params = new URLSearchParams(window.location.search);
                params.delete('u');
                const nextQuery = params.toString();
                history.replaceState(
                  {},
                  '',
                  `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`
                );
              }
            }
          } catch (err) {
            console.warn('Legacy account link error:', err);
          }
        }
        await bootstrapSession(null);
      } else {
        await bootstrapSession(captured);
      }
    });

    if (isFirebaseConfigured()) {
      initAuth().catch((err) => {
        console.warn('Auth init skipped:', err);
        void bootstrapSession(captured);
      });
    } else {
      void bootstrapSession(captured);
    }

    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.title = getTabPageTitle(activeTab);
    const handlePopState = () => {
      const nextTab = parseTabFromSearch(window.location.search);
      setActiveTabState(nextTab);
      document.title = getTabPageTitle(nextTab);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value: CollectorContextValue = {
    activeTab,
    setActiveTab,
    theme,
    toggleTheme,
    vaultFilter,
    setVaultFilter,
    seriesName,
    pityThreshold,
    pityCount,
    equippedCompanionEnabled,
    user,
    isFirebaseSignedIn,
    isFirebaseReady,
    dailyFreePull,
    setDailyFreePull,
    catalog,
    catalogById,
    pulls,
    legacyToken,
    sessionLabel,
    statusMsg,
    statusType,
    setStatus,
    ratesOpen,
    setRatesOpen,
    authModalOpen,
    authModalMode,
    openAuthModal,
    closeAuthModal,
    recordPull,
    bootstrapSession,
    handleSignOut
  };

  return <CollectorContext.Provider value={value}>{children}</CollectorContext.Provider>;
}

export function useCollector(): CollectorContextValue {
  const ctx = useContext(CollectorContext);
  if (!ctx) throw new Error('useCollector must be used within CollectorProvider');
  return ctx;
}
