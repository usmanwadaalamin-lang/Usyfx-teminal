import React, { useCallback, useEffect, useRef, useState } from 'react';
import { computeInstrumentPnlUsd } from '../shared/instruments.ts';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Bookmark,
  CandlestickChart,
  Menu,
  MessageSquare,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { CommunityTab } from './components/CommunityTab';
import { CompeteTab } from './components/CompeteTab';
import { MenuHubTab, MenuSection } from './components/MenuHubTab';
import { PropFirmLoginModal } from './components/PropFirmLoginModal';
import { TradingChartTab } from './components/TradingChartTab';
import { WatchlistTab } from './components/WatchlistTab';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import { Lang, UI_COPY } from './lib/i18n';
import { STARTER_COURSES, STARTER_SIGNALS, STARTER_SPOTS } from './lib/starterData';
import {
  AcademySpotItem,
  AccountSummary,
  CandlePoint,
  CommunityMessageItem,
  CompetitionStanding,
  CourseItem,
  MarketQuote,
  PartnerFilterOption,
  PropSessionState,
  SignalItem,
  UserProfileDoc,
} from './types';

type NavTab = 'watchlist' | 'chart' | 'compete' | 'community' | 'menu';

export default function App() {
  const isOnline = useOnlineStatus();
  const [lang, setLang] = useState<Lang>('en');

  // Default directly to live TradingView-synced Chart & Competition terminal
  const [activeTab, setActiveTab] = useState<NavTab>('chart');
  const [menuSection, setMenuSection] = useState<MenuSection>('home');

  // Firebase Auth Gate
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileDoc | null>(null);
  const signInPendingRef = useRef(false);

  // Market & Chart State
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('EUR/USD');
  const [timeframe, setTimeframe] = useState<string>('5m');
  const [candles, setCandles] = useState<CandlePoint[]>([]);

  // Server Authoritative Demo & Competition State
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [standings, setStandings] = useState<CompetitionStanding[]>([]);
  const [leaderboardPartners, setLeaderboardPartners] = useState<PartnerFilterOption[]>([]);
  const [leaderboardPartnerId, setLeaderboardPartnerId] = useState<string>('all');
  // Verified Prop Firm Trader Session (persisted via secure HttpOnly cookie; JS token held in memory only)
  const [propSession, setPropSession] = useState<PropSessionState | null>(null);
  const [propSessionChecked, setPropSessionChecked] = useState(false);
  const propSessionRef = useRef<PropSessionState | null>(null);
  useEffect(() => {
    propSessionRef.current = propSession;
  }, [propSession]);
  const [prefillLoginId, setPrefillLoginId] = useState<string>(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get('loginId') || '';
      const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
      return cleaned.length >= 4 ? cleaned : '';
    } catch {
      return '';
    }
  });
  const [showPropLoginModal, setShowPropLoginModal] = useState(false);
  const [loginGateError, setLoginGateError] = useState<string | null>(null);

  // Firestore Collections
  const [courses, setCourses] = useState<CourseItem[]>(STARTER_COURSES);
  const [signals, setSignals] = useState<SignalItem[]>(STARTER_SIGNALS);
  const [spots, setSpots] = useState<AcademySpotItem[]>(STARTER_SPOTS);
  const [messages, setMessages] = useState<CommunityMessageItem[]>([]);

  const t = UI_COPY[lang];
  const isAdmin =
    userProfile?.role === 'admin' ||
    user?.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
  const isAdminUser = Boolean(
    user && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase(),
  );
  const isTraderSignedIn = Boolean(propSession || isAdminUser);

  const getFirebaseAdminToken = useCallback(async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (propSession?.token) return propSession.token;
    if (auth.currentUser) return auth.currentUser.getIdToken();
    return null;
  }, [propSession]);

  const fetchAccountAndLeaderboard = useCallback(async (retry = true, tokenOverride?: string) => {
    const activeToken =
      tokenOverride ||
      propSessionRef.current?.token ||
      (auth.currentUser ? await auth.currentUser.getIdToken() : null) ||
      null;
    const hasCookieSession = Boolean(propSessionRef.current);
    if (!activeToken && !hasCookieSession) {
      setAccount(null);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }
    try {
      const headers: Record<string, string> = {
        'X-Requested-With': 'fetch',
        ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
      };
      const lbQuery =
        leaderboardPartnerId && leaderboardPartnerId !== 'all'
          ? `?partnerId=${encodeURIComponent(leaderboardPartnerId)}`
          : '';
      const [accRes, lbRes] = await Promise.all([
        fetch('/api/account/summary', { credentials: 'include', headers }),
        fetch(`/api/competition/leaderboard${lbQuery}`, { credentials: 'include', headers }),
      ]);
      if (accRes.status === 401 && propSessionRef.current) {
        setPropSession(null);
        setAccount(null);
        return;
      }
      if (accRes.ok) {
        const accData = (await accRes.json()) as AccountSummary;
        setAccount(accData);
      }
      if (lbRes.ok) {
        const lbData = (await lbRes.json()) as {
          standings: CompetitionStanding[];
          partners?: PartnerFilterOption[];
        };
        setStandings(lbData.standings || []);
        if (Array.isArray(lbData.partners)) {
          setLeaderboardPartners(lbData.partners);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('Load failed')) {
        console.warn('Account summary temporarily unreachable; retrying shortly.');
        if (retry) {
          window.setTimeout(() => void fetchAccountAndLeaderboard(false, tokenOverride), 3000);
        }
        return;
      }
      console.error('Failed to load account summary:', err);
    }
  }, [leaderboardPartnerId]);

  // Verify persistent HttpOnly trader session from Firestore at startup (never create fake $10k fallback)
  useEffect(() => {
    try {
      localStorage.removeItem('usyfx_prac_session');
    } catch {
      // ignore storage errors
    }
    let active = true;
    const checkSession = async () => {
      try {
        const res = await fetch('/api/propfirm/me', {
          credentials: 'include',
          headers: { 'X-Requested-With': 'fetch' },
        });
        if (!active) return;
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            account?: {
              loginId: string;
              traderName: string;
              accountSize: number;
              competitionName: string;
              partnerId?: string;
              partnerName?: string;
            };
            summary?: AccountSummary;
          };
          if (data.ok && data.account) {
            setPropSession({
              token: '',
              loginId: data.account.loginId,
              traderName: data.account.traderName,
              accountSize: data.account.accountSize,
              competitionName: data.account.competitionName,
              partnerId: data.account.partnerId,
              partnerName: data.account.partnerName,
            });
            if (data.summary) {
              setAccount(data.summary);
            }
          } else {
            setPropSession(null);
            setAccount(null);
          }
        } else {
          setPropSession(null);
          if (!auth.currentUser) {
            setAccount(null);
          }
        }
      } catch {
        // Keep unauthenticated if backend cannot verify session
      } finally {
        if (active) setPropSessionChecked(true);
      }
    };
    void checkSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (isTraderSignedIn) {
      void fetchAccountAndLeaderboard(false);
    }
  }, [leaderboardPartnerId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auth State Subscription & User Profile Initialization
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        setUserProfile(null);
        if (!propSessionRef.current) {
          setAccount(null);
        }
        return;
      }

      if (
        firebaseUser.email?.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase() &&
        !propSessionRef.current
      ) {
        setUser(null);
        setUserProfile(null);
        setAccount(null);
        setLoginGateError(
          lang === 'ha'
            ? 'Ba a yarda da asusun kyauta ba. Sayi asusun Prop Firm sannan ka shiga da Login ID da Password dinka.'
            : 'Free accounts are disabled. Please purchase a Prop Firm account and log in with your Login ID and Password.',
        );
        void signOut(auth).catch(() => {});
        return;
      }

      const userPath = `users/${firebaseUser.uid}`;
      try {
        const userRef = doc(db, 'users', firebaseUser.uid);
        const snap = await getDoc(userRef);
        const bootstrapAdmin = firebaseUser.email === BOOTSTRAP_ADMIN_EMAIL;

        if (!snap.exists()) {
          const newDoc = {
            uid: firebaseUser.uid,
            displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Trader').slice(0, 80),
            photoURL: (firebaseUser.photoURL || '').slice(0, 500),
            language: lang,
            role: bootstrapAdmin ? 'admin' : 'student',
            isVIP: bootstrapAdmin,
            walletBalance: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, newDoc);
          await setDoc(doc(db, 'users', firebaseUser.uid, 'private', 'pii'), {
            email: (firebaseUser.email || '').slice(0, 160),
            phone: '',
            updatedAt: serverTimestamp(),
          });
          setUserProfile({
            uid: newDoc.uid,
            displayName: newDoc.displayName,
            photoURL: newDoc.photoURL,
            language: newDoc.language,
            role: newDoc.role as 'student' | 'admin',
            isVIP: newDoc.isVIP,
            walletBalance: 0,
          });
        } else {
          const existing = snap.data() as UserProfileDoc;
          setUserProfile(existing);
          setLang('en');
          localStorage.setItem('usyfx_lang', 'en');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const code = (err as { code?: string } | null)?.code;
        if (
          code === 'unavailable' ||
          msg.includes('unavailable') ||
          msg.includes('client is offline')
        ) {
          console.warn('Firestore temporarily unreachable; continuing with cached/offline state.');
        } else {
          handleFirestoreError(err, OperationType.GET, userPath);
        }
      }

      void fetchAccountAndLeaderboard();
    });
    return unsub;
  }, [fetchAccountAndLeaderboard]);

  // Poll live TradingView-synced market quotes every 1 second (non-overlapping)
  useEffect(() => {
    let active = true;
    let inFlight = false;
    const loadQuotes = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const res = await fetch('/api/market/quotes');
        if (!res.ok) return;
        const data = (await res.json()) as { quotes: MarketQuote[] };
        if (active && Array.isArray(data.quotes)) {
          setQuotes(data.quotes);
        }
      } catch {
        // Keep cached quotes on offline blip
      } finally {
        inFlight = false;
      }
    };
    void loadQuotes();
    const timer = window.setInterval(() => void loadQuotes(), 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Load Candlestick History cleanly with per-view cache; never overwrite full history with a tiny fallback
  const candleCacheRef = useRef<Record<string, CandlePoint[]>>({});
  useEffect(() => {
    let active = true;
    let inFlight = false;
    const key = `${selectedSymbol}:${timeframe}`;
    const cachedView = candleCacheRef.current[key];
    setCandles(cachedView && cachedView.length > 0 ? cachedView : []);

    const loadCandles = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(
          `/api/market/candles?symbol=${encodeURIComponent(selectedSymbol)}&timeframe=${encodeURIComponent(
            timeframe,
          )}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as { candles: CandlePoint[] };
        if (active && Array.isArray(data.candles) && data.candles.length > 0) {
          const prev = candleCacheRef.current[key] || [];
          if (data.candles.length <= 3 && prev.length > 10) {
            return;
          }
          candleCacheRef.current[key] = data.candles;
          setCandles(data.candles);
        }
      } catch {
        // Ignore offline error; keep cached candles visible
      } finally {
        inFlight = false;
      }
    };
    void loadCandles();
    const timer = window.setInterval(() => void loadCandles(), 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [selectedSymbol, timeframe]);

  // Refresh open positions P&L when quotes tick & auto-sync server when SL/TP or pending triggers hit
  useEffect(() => {
    if ((!authReady && !propSession) || (!user && !propSession) || !account || quotes.length === 0) return;
    const quoteMap = Object.fromEntries(quotes.map((q) => [q.symbol, q]));

    let triggerHit = false;
    for (const tr of account.openTrades) {
      const q = quoteMap[tr.symbol];
      if (!q) continue;
      const checkPx = tr.side === 'BUY' ? q.bid : q.ask;
      if (tr.side === 'BUY') {
        if ((tr.stopLoss && checkPx <= tr.stopLoss) || (tr.takeProfit && checkPx >= tr.takeProfit)) {
          triggerHit = true;
          break;
        }
      } else {
        if ((tr.stopLoss && checkPx >= tr.stopLoss) || (tr.takeProfit && checkPx <= tr.takeProfit)) {
          triggerHit = true;
          break;
        }
      }
    }
    if (!triggerHit && account.pendingOrders) {
      for (const p of account.pendingOrders) {
        const q = quoteMap[p.symbol];
        if (!q) continue;
        if (
          (p.orderType === 'BUY_LIMIT' && q.ask <= p.entryPrice) ||
          (p.orderType === 'BUY_STOP' && q.ask >= p.entryPrice) ||
          (p.orderType === 'SELL_LIMIT' && q.bid >= p.entryPrice) ||
          (p.orderType === 'SELL_STOP' && q.bid <= p.entryPrice)
        ) {
          triggerHit = true;
          break;
        }
      }
    }
    if (triggerHit) {
      void fetchAccountAndLeaderboard();
      return;
    }

    if (account.openTrades.length === 0) return;
    setAccount((prev) => {
      if (!prev) return prev;
      let floatingTotal = 0;
      const updatedOpen = prev.openTrades.map((tr) => {
        const q = quoteMap[tr.symbol];
        const px = q ? (tr.side === 'BUY' ? q.bid : q.ask) : (tr.currentPrice ?? tr.entryPrice);
        const pnl = computeInstrumentPnlUsd(tr.symbol, tr.side, tr.lotSize, tr.entryPrice, px);
        const rounded = Number(pnl.toFixed(2));
        floatingTotal += rounded;
        return { ...tr, currentPrice: px, floatingPnlUsd: rounded };
      });
      const equity = Number((prev.demoBalanceUsd + floatingTotal).toFixed(2));
      const used = prev.usedMarginUsd ?? 0;
      const updatedPf = prev.propFirm
        ? {
            ...prev.propFirm,
            dailyLossUsedUsd: Number(
              Math.max(0, prev.propFirm.dailyStartEquityUsd - equity).toFixed(2),
            ),
            overallDrawdownUsedUsd: Number(
              Math.max(0, prev.propFirm.accountSize - equity).toFixed(2),
            ),
          }
        : undefined;
      return {
        ...prev,
        demoEquityUsd: equity,
        freeMarginUsd: Number((equity - used).toFixed(2)),
        marginLevelPct: used > 0 ? Number(((equity / used) * 100).toFixed(1)) : null,
        propFirm: updatedPf,
        openTrades: updatedOpen,
      };
    });
  }, [quotes, authReady, user, fetchAccountAndLeaderboard]);

  // Firestore Real-time Subscriptions (strictly gated on authReady && user)
  useEffect(() => {
    if (!authReady || !user) return;

    const msgPath = 'community_messages';
    const msgQuery = query(
      collection(db, msgPath),
      where('published', '==', true),
      orderBy('createdAt', 'asc'),
      limit(50),
    );
    const unsubMessages = onSnapshot(
      msgQuery,
      (snap) => {
        const list: CommunityMessageItem[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CommunityMessageItem, 'id'>),
        }));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, msgPath),
    );

    const coursesPath = 'courses';
    const unsubCourses = onSnapshot(
      query(collection(db, coursesPath), where('published', '==', true), limit(30)),
      (snap) => {
        if (!snap.empty) {
          const list: CourseItem[] = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<CourseItem, 'id'>) }))
            .sort((a, b) => a.order - b.order);
          setCourses(list);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, coursesPath),
    );

    const signalsPath = 'signals';
    const unsubSignals = onSnapshot(
      query(collection(db, signalsPath), where('published', '==', true), limit(25)),
      (snap) => {
        if (!snap.empty) {
          const list: SignalItem[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SignalItem, 'id'>),
          }));
          setSignals(list);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, signalsPath),
    );

    const spotsPath = 'academy_spots';
    const unsubSpots = onSnapshot(
      query(collection(db, spotsPath), where('published', '==', true), limit(20)),
      (snap) => {
        if (!snap.empty) {
          const list: AcademySpotItem[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AcademySpotItem, 'id'>),
          }));
          setSpots(list);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, spotsPath),
    );

    return () => {
      unsubMessages();
      unsubCourses();
      unsubSignals();
      unsubSpots();
    };
  }, [authReady, user]);

  const handleSignIn = async () => {
    if (signInPendingRef.current) return;
    signInPendingRef.current = true;
    setLoginGateError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user.email?.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
        await signOut(auth);
        setLoginGateError(
          lang === 'ha'
            ? 'Wannan shigar Google ta Admin ce kawai. Sayi asusun Prop Firm ka shiga da Login ID da Password dinka.'
            : 'Google sign-in is reserved for Admin only. Purchase a Prop Firm account and log in with your Login ID and Password.',
        );
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'auth/cancelled-popup-request' || code === 'auth/popup-closed-by-user') {
        return;
      }
      console.error('Google Sign-In error:', err);
    } finally {
      signInPendingRef.current = false;
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleChangeLang = async (_nextLang: Lang) => {
    setLang('en');
    localStorage.setItem('usyfx_lang', 'en');
    if (user) {
      const path = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          language: 'en',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }
  };

  const handlePlaceTrade = async (payload: {
    symbol: string;
    side: 'BUY' | 'SELL';
    lotSize: number;
    stopLoss: number | null;
    takeProfit: number | null;
    orderType?: 'MARKET' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';
    targetPrice?: number | null;
  }) => {
    const token = await getIdToken();
    const res = await fetch('/api/demo/trade', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'fetch',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { error?: string };
    if (res.status === 401 && propSessionRef.current) {
      setPropSession(null);
      setAccount(null);
    }
    if (!res.ok) throw new Error(data.error || 'Order execution failed.');
    await fetchAccountAndLeaderboard(true, token || undefined);
  };

  const handleModifyTrade = async (
    tradeId: string,
    stopLoss: number | null,
    takeProfit: number | null,
  ) => {
    const token = await getIdToken();
    const res = await fetch('/api/demo/modify', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'fetch',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ tradeId, stopLoss, takeProfit }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(data.error || 'Failed to update SL/TP.');
    await fetchAccountAndLeaderboard();
  };

  const handleCancelPending = async (tradeId: string) => {
    const token = await getIdToken();
    const res = await fetch('/api/demo/cancel', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'fetch',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ tradeId }),
    });
    if (res.ok) {
      await fetchAccountAndLeaderboard();
    }
  };

  const handleChangeLeverage = async (leverage: number) => {
    const token = await getIdToken();
    const res = await fetch('/api/account/leverage', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'fetch',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ leverage }),
    });
    if (res.ok) {
      await fetchAccountAndLeaderboard();
    }
  };

  const handleCloseTrade = async (tradeId: string) => {
    const token = await getIdToken();
    const res = await fetch('/api/demo/close', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'fetch',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ tradeId }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to close trade.');
    }
    await fetchAccountAndLeaderboard();
  };

  const handleResetDemo = async () => {
    setShowPropLoginModal(true);
  };

  const handleStartChallenge = async (_accountSize: number) => {
    setShowPropLoginModal(true);
  };

  const handleSendCommunityMessage = async (
    channel: 'general' | 'hausa' | 'setups' | 'vip',
    text: string,
  ) => {
    if (!user) return;
    const msgPath = 'community_messages';
    try {
      await addDoc(collection(db, msgPath), {
        authorUid: user.uid,
        authorName: (userProfile?.displayName || user.displayName || 'Trader').slice(0, 80),
        authorAvatar: (user.photoURL || '').slice(0, 500),
        authorIsVIP: Boolean(userProfile?.isVIP),
        channel,
        text: text.slice(0, 1000),
        published: true,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, msgPath);
    }
  };

  const handleDeleteCommunityMessage = async (messageId: string) => {
    const msgPath = `community_messages/${messageId}`;
    try {
      await deleteDoc(doc(db, 'community_messages', messageId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, msgPath);
    }
  };

  const handleSeedStarterCatalog = async () => {
    if (!user || !isAdmin) return;
    try {
      for (const c of STARTER_COURSES) {
        await setDoc(doc(db, 'courses', c.id), {
          title: c.title,
          titleHa: c.titleHa,
          description: c.description,
          descriptionHa: c.descriptionHa,
          category: c.category,
          level: c.level,
          youtubeId: c.youtubeId,
          duration: c.duration,
          isVIP: c.isVIP,
          order: c.order,
          published: true,
          createdAt: serverTimestamp(),
        });
      }
      for (const s of STARTER_SIGNALS) {
        await setDoc(doc(db, 'signals', s.id), {
          pair: s.pair,
          direction: s.direction,
          entryPrice: s.entryPrice,
          stopLoss: s.stopLoss,
          takeProfit: s.takeProfit,
          timeframe: s.timeframe,
          analysis: s.analysis,
          analysisHa: s.analysisHa,
          isVIP: s.isVIP,
          status: s.status,
          published: true,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
      for (const h of STARTER_SPOTS) {
        await setDoc(doc(db, 'academy_spots', h.id), {
          name: h.name,
          city: h.city,
          address: h.address,
          lat: h.lat,
          lng: h.lng,
          schedule: h.schedule,
          published: true,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'courses');
    }
  };

  const handlePublishSignal = async (payload: {
    pair: string;
    direction: 'BUY' | 'SELL';
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    timeframe: string;
    analysis: string;
    analysisHa: string;
    isVIP: boolean;
  }) => {
    if (!user || !isAdmin) return;
    const sigPath = 'signals';
    try {
      await addDoc(collection(db, sigPath), {
        ...payload,
        status: 'active',
        published: true,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, sigPath);
    }
  };

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'watchlist', label: t.tabs.watchlist, icon: <Bookmark className="w-5 h-5" /> },
    { id: 'chart', label: t.tabs.chart, icon: <CandlestickChart className="w-5 h-5" /> },
    { id: 'compete', label: t.tabs.compete, icon: <Trophy className="w-5 h-5" /> },
    { id: 'community', label: t.tabs.community, icon: <MessageSquare className="w-5 h-5" /> },
    { id: 'menu', label: t.tabs.menu, icon: <Menu className="w-5 h-5" /> },
  ];

  const activePartnerBrand =
    (propSession?.partnerName && propSession.partnerName.trim()) ||
    (account?.partnerName && account.partnerName.trim()) ||
    '';
  const activeBrandName = activePartnerBrand || t.brand;

  useEffect(() => {
    document.title = activePartnerBrand
      ? `${activePartnerBrand} — Trading Terminal`
      : 'Savannah — Forex & Trading Platform';
  }, [activePartnerBrand]);

  if (!propSessionChecked || !authReady) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#090C11] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#089981]/30 border-t-[#089981] animate-spin" />
      </div>
    );
  }

  if (!propSession && !isAdminUser) {
    return (
      <PropFirmLoginModal
        lang={lang}
        standalone
        externalError={loginGateError}
        initialLoginId={prefillLoginId}
        onAdminSignIn={() => void handleSignIn()}
        onSuccess={(session) => {
          setLoginGateError(null);
          setPropSession(session);
          setPrefillLoginId('');
          setActiveTab('compete');
          void fetchAccountAndLeaderboard(true, session.token);
        }}
      />
    );
  }

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-black text-slate-100">
      {/* Compact Top Bar (44px) — hidden on mobile chart view to maximize analysis canvas */}
      <header
        className={`shrink-0 z-30 h-11 w-full border-b border-zinc-900 bg-black/95 backdrop-blur-md ${
          activeTab === 'chart' ? 'hidden md:block' : ''
        }`}
      >
        <div className="h-full max-w-6xl mx-auto px-3 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('chart')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 text-left"
          >
            <img
              src="/src/assets/images/usy_fx_logo_mark_1797495998483.jpg"
              alt={activeBrandName}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-lg object-cover border border-zinc-800"
            />
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-white">
              {activeBrandName}
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-6">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'menu') setMenuSection('home');
                }}
                className={`text-xs sm:text-sm font-medium transition whitespace-nowrap shrink-0 py-1 border-b-2 ${
                  activeTab === item.id
                    ? 'text-[#089981] border-[#089981]'
                    : 'text-zinc-300 border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleChangeLang(lang === 'ha' ? 'en' : 'ha')}
              className="min-h-[32px] px-2.5 rounded-lg border border-zinc-800 bg-zinc-950 text-[11px] font-mono font-semibold text-zinc-200 hover:border-[#089981] whitespace-nowrap shrink-0"
            >
              {lang === 'ha' ? 'HA / EN' : 'EN / HA'}
            </button>

            {propSession ? (
              <button
                type="button"
                onClick={() => setActiveTab('compete')}
                className="min-h-[32px] px-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs font-mono font-bold text-amber-300 hover:bg-amber-500/25 whitespace-nowrap shrink-0"
              >
                {propSession.loginId}
              </button>
            ) : user ? (
              <button
                type="button"
                onClick={() => setActiveTab('compete')}
                className="min-h-[32px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-semibold text-white hover:bg-zinc-800 whitespace-nowrap shrink-0 max-w-[110px] truncate"
              >
                {userProfile?.displayName || user.displayName || 'Trader'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="min-h-[32px] px-3 rounded-lg bg-[#089981] text-xs font-bold text-white hover:opacity-90 whitespace-nowrap shrink-0"
              >
                {t.signInGoogle}
              </button>
            )}
          </div>
        </div>
      </header>

      {!isOnline && (
        <div className="shrink-0 bg-amber-500/15 border-b border-amber-500/30 px-4 py-1 text-xs text-amber-200 flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>{t.offlineNotice}</span>
        </div>
      )}

      {/* Main Content */}
      <main
        className={
          activeTab === 'chart'
            ? 'flex-1 min-h-0 w-full flex flex-col overflow-hidden'
            : 'flex-1 min-h-0 w-full overflow-y-auto'
        }
      >
        {activeTab === 'chart' && (
          <TradingChartTab
            lang={lang}
            quotes={quotes}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={setSelectedSymbol}
            timeframe={timeframe}
            onSelectTimeframe={setTimeframe}
            candles={candles}
            account={account}
            isSignedIn={isTraderSignedIn}
            onSignIn={() => setShowPropLoginModal(true)}
            onPlaceTrade={handlePlaceTrade}
            onModifyTrade={handleModifyTrade}
            onCancelPending={handleCancelPending}
            onChangeLeverage={handleChangeLeverage}
            onCloseTrade={handleCloseTrade}
            onOpenCompete={() => setActiveTab('compete')}
          />
        )}

        {activeTab === 'watchlist' && (
          <WatchlistTab
            lang={lang}
            quotes={quotes}
            selectedSymbol={selectedSymbol}
            onSelectPairAndOpenChart={(sym) => {
              setSelectedSymbol(sym);
              setActiveTab('chart');
            }}
          />
        )}

        {activeTab === 'compete' && (
          <CompeteTab
            lang={lang}
            account={account}
            standings={standings}
            partners={leaderboardPartners}
            selectedPartnerId={leaderboardPartnerId}
            onSelectPartner={setLeaderboardPartnerId}
            isSignedIn={isTraderSignedIn}
            onSignIn={() => setShowPropLoginModal(true)}
            onCloseTrade={handleCloseTrade}
            onModifyTrade={handleModifyTrade}
            onCancelPending={handleCancelPending}
            onChangeLeverage={handleChangeLeverage}
            onResetDemo={handleResetDemo}
            onStartChallenge={handleStartChallenge}
            propSession={propSession}
            onOpenPropLogin={() => setShowPropLoginModal(true)}
            onLogoutPropAccount={() => {
              void fetch('/api/propfirm/logout', {
                method: 'POST',
                credentials: 'include',
                headers: { 'X-Requested-With': 'fetch' },
              }).finally(() => {
                setPropSession(null);
                setAccount(null);
              });
            }}
            onOpenChart={(sym) => {
              if (sym) setSelectedSymbol(sym);
              setActiveTab('chart');
            }}
          />
        )}

        {activeTab === 'community' && (
          <div className="max-w-4xl mx-auto px-3.5 sm:px-6 pt-4">
            <CommunityTab
              lang={lang}
              messages={messages}
              currentUid={user?.uid || null}
              isAdmin={isAdmin}
              onSignIn={() => void handleSignIn()}
              onSendMessage={handleSendCommunityMessage}
              onDeleteMessage={handleDeleteCommunityMessage}
            />
          </div>
        )}

        {activeTab === 'menu' && (
          <MenuHubTab
            lang={lang}
            section={menuSection}
            onChangeSection={setMenuSection}
            onChangeLang={(next) => void handleChangeLang(next)}
            isSignedIn={Boolean(user)}
            userEmail={user?.email || null}
            isAdmin={isAdmin}
            account={account}
            propSession={propSession}
            onOpenPropLogin={() => setShowPropLoginModal(true)}
            onLogoutPropAccount={() => {
              setPropSession(null);
              setAccount(null);
              void fetchAccountAndLeaderboard(false);
            }}
            getAdminToken={getFirebaseAdminToken}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            courses={courses}
            signals={signals}
            spots={spots}
            onSeedStarterCatalog={handleSeedStarterCatalog}
            onPublishSignal={handlePublishSignal}
          />
        )}
      </main>

      {/* Non-Overlapping Mobile 5-Tab Bottom Navigation Bar (54px) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden shrink-0 z-40 h-[54px] pb-safe bg-black border-t border-zinc-900 grid grid-cols-5 items-center"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                if (item.id === 'menu') setMenuSection('home');
              }}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition ${
                active ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {item.icon}
              <span className="text-[10px] font-medium tracking-tight whitespace-nowrap truncate max-w-[68px]">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {showPropLoginModal && (
        <PropFirmLoginModal
          lang={lang}
          initialLoginId={prefillLoginId}
          onClose={() => setShowPropLoginModal(false)}
          onSuccess={(session) => {
            setPropSession(session);
            setPrefillLoginId('');
            setShowPropLoginModal(false);
            setActiveTab('compete');
            void fetchAccountAndLeaderboard(true, session.token);
          }}
        />
      )}
    </div>
  );
}
