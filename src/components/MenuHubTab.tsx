import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Building2,
  ChevronRight,
  Copy,
  Eye,
  GraduationCap,
  KeyRound,
  RefreshCw,
  RotateCw,
  Send,
  Shield,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DISCLAIMER_TEXT, Lang, UI_COPY } from '../lib/i18n';
import {
  AcademySpotItem,
  AccountSummary,
  CourseItem,
  IssuedPropAccountSummary,
  PartnerFilterOption,
  PropFirmPartnerSummary,
  PropSessionState,
  SignalItem,
  TradeMirrorEventItem,
} from '../types';
import { AcademyTab } from './AcademyTab';
import { PWAInstallButton } from './PWAInstallButton';

export type MenuSection = 'home' | 'academy' | 'admin';

interface Props {
  lang: Lang;
  section: MenuSection;
  onChangeSection: (sec: MenuSection) => void;
  onChangeLang: (lang: Lang) => void;
  isSignedIn: boolean;
  userEmail: string | null;
  isAdmin: boolean;
  account: AccountSummary | null;
  propSession?: PropSessionState | null;
  onOpenPropLogin?: () => void;
  onLogoutPropAccount?: () => void;
  getAdminToken?: () => Promise<string | null>;
  onSignIn: () => void;
  onSignOut: () => void;
  courses: CourseItem[];
  signals: SignalItem[];
  spots: AcademySpotItem[];
  onSeedStarterCatalog: () => Promise<void>;
  onPublishSignal: (payload: {
    pair: string;
    direction: 'BUY' | 'SELL';
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    timeframe: string;
    analysis: string;
    analysisHa: string;
    isVIP: boolean;
  }) => Promise<void>;
}

export const MenuHubTab: React.FC<Props> = ({
  lang,
  section,
  onChangeSection,
  onChangeLang,
  isSignedIn,
  userEmail,
  isAdmin,
  account,
  propSession,
  onOpenPropLogin,
  onLogoutPropAccount,
  getAdminToken,
  onSignIn,
  onSignOut,
  courses,
  signals,
  spots,
  onSeedStarterCatalog,
  onPublishSignal,
}) => {
  const m = UI_COPY[lang].menu;

  const [adminMsg, setAdminMsg] = useState<string | null>(null);
  const [sigPair, setSigPair] = useState('EUR/USD');
  const [sigDir, setSigDir] = useState<'BUY' | 'SELL'>('BUY');
  const [sigEntry, setSigEntry] = useState('1.0700');
  const [sigSL, setSigSL] = useState('1.0670');
  const [sigTP, setSigTP] = useState('1.0760');
  const [sigAnalysis, setSigAnalysis] = useState('Bullish break of structure on H1 with liquidity sweep.');

  // Admin: Issue & Manage Competition Accounts
  const [issuedList, setIssuedList] = useState<IssuedPropAccountSummary[]>([]);
  const [issueName, setIssueName] = useState('');
  const [issueEmail, setIssueEmail] = useState('');
  const [issueComp, setIssueComp] = useState('Usy FX Monthly Cup');
  const [issueSize, setIssueSize] = useState('10000');
  const [issuePass, setIssuePass] = useState('');
  const [issueTarget, setIssueTarget] = useState('8');
  const [issuePhase2, setIssuePhase2] = useState('5');
  const [issueDaily, setIssueDaily] = useState('5');
  const [issueMaxDd, setIssueMaxDd] = useState('10');
  const [issueMinDays, setIssueMinDays] = useState('3');
  const [lastIssued, setLastIssued] = useState<{
    loginId: string;
    password: string;
    accountSize: number;
    competitionName: string;
  } | null>(null);

  // Admin: Live Trade Mirror & Telegram Alerts
  const [adminSubTab, setAdminSubTab] = useState<'manage' | 'mirror' | 'partners'>('manage');
  const [mirrorEvents, setMirrorEvents] = useState<TradeMirrorEventItem[]>([]);
  const [mirrorPartners, setMirrorPartners] = useState<PartnerFilterOption[]>([]);
  const [mirrorPartnerFilter, setMirrorPartnerFilter] = useState('all');
  const [mirrorOnlyWatched, setMirrorOnlyWatched] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [telegramConfigured, setTelegramConfigured] = useState(false);
  const [mirrorStatusMsg, setMirrorStatusMsg] = useState<string | null>(null);
  const [mirrorBusy, setMirrorBusy] = useState(false);
  const [togglingLoginId, setTogglingLoginId] = useState<string | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const initialMirrorFetchDoneRef = useRef(false);

  // Admin: Multi-Partner Prop Firm Apps (per-app x-propfirm-secret keys)
  const [partnerList, setPartnerList] = useState<PropFirmPartnerSummary[]>([]);
  const [masterSecretConfigured, setMasterSecretConfigured] = useState(false);
  const [issuePartnerId, setIssuePartnerId] = useState('default');
  const [newPartnerName, setNewPartnerName] = useState('');
  const [newPartnerPrefix, setNewPartnerPrefix] = useState('');
  const [newPartnerComp, setNewPartnerComp] = useState('');
  const [partnerBusy, setPartnerBusy] = useState(false);
  const [partnerMsg, setPartnerMsg] = useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<{
    partnerName: string;
    loginPrefix: string;
    apiSecret: string;
    defaultComp: string;
  } | null>(null);

  const playMirrorChime = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(660, now);
      gain1.gain.setValueAtTime(0.08, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc1.connect(gain1).connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.17);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(880, now + 0.1);
      gain2.gain.setValueAtTime(0.07, now + 0.1);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc2.connect(gain2).connect(ctx.destination);
      osc2.start(now + 0.1);
      osc2.stop(now + 0.32);

      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 450);
    } catch {
      // browser autoplay policy may block audio until user interacts
    }
  }, []);

  const loadIssuedAccounts = useCallback(async () => {
    if (!getAdminToken || !isAdmin) return;
    try {
      const token = await getAdminToken();
      if (!token) return;
      const res = await fetch('/api/admin/propfirm/accounts', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { accounts?: IssuedPropAccountSummary[] };
        setIssuedList(data.accounts || []);
      }
    } catch {
      // ignore blip
    }
  }, [getAdminToken, isAdmin]);

  const loadPartners = useCallback(async () => {
    if (!getAdminToken || !isAdmin) return;
    try {
      const token = await getAdminToken();
      if (!token) return;
      const res = await fetch('/api/admin/partners', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          partners?: PropFirmPartnerSummary[];
          masterSecretConfigured?: boolean;
        };
        setPartnerList(data.partners || []);
        setMasterSecretConfigured(Boolean(data.masterSecretConfigured));
      }
    } catch {
      // ignore blip
    }
  }, [getAdminToken, isAdmin]);

  const loadMirrorEvents = useCallback(async () => {
    if (!getAdminToken || !isAdmin) return;
    try {
      const token = await getAdminToken();
      if (!token) return;
      const qs = new URLSearchParams({
        limit: '100',
        onlyMirrored: mirrorOnlyWatched ? 'true' : 'false',
      });
      if (mirrorPartnerFilter && mirrorPartnerFilter !== 'all') {
        qs.set('partnerId', mirrorPartnerFilter);
      }
      const res = await fetch(`/api/admin/mirror/events?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        events?: TradeMirrorEventItem[];
        partners?: PartnerFilterOption[];
        telegramConfigured?: boolean;
      };
      const incoming = data.events || [];
      setTelegramConfigured(Boolean(data.telegramConfigured));
      if (Array.isArray(data.partners)) {
        setMirrorPartners(data.partners);
      }

      let hasNewEvent = false;
      for (const ev of incoming) {
        if (!seenEventIdsRef.current.has(ev.id)) {
          seenEventIdsRef.current.add(ev.id);
          if (initialMirrorFetchDoneRef.current) {
            hasNewEvent = true;
          }
        }
      }
      initialMirrorFetchDoneRef.current = true;
      setMirrorEvents(incoming);

      if (hasNewEvent && soundEnabled) {
        playMirrorChime();
      }
    } catch {
      // ignore transient network blip during polling
    }
  }, [getAdminToken, isAdmin, mirrorOnlyWatched, mirrorPartnerFilter, playMirrorChime, soundEnabled]);

  useEffect(() => {
    if (section === 'admin' && isAdmin) {
      void loadIssuedAccounts();
      void loadPartners();
    }
  }, [section, isAdmin, loadIssuedAccounts, loadPartners]);

  useEffect(() => {
    if (section !== 'admin' || !isAdmin || adminSubTab !== 'mirror') return;
    void loadMirrorEvents();
    const id = window.setInterval(() => {
      void loadMirrorEvents();
    }, 3500);
    return () => window.clearInterval(id);
  }, [section, isAdmin, adminSubTab, loadMirrorEvents]);

  if (section !== 'home') {
    return (
      <div className="max-w-4xl mx-auto px-3.5 sm:px-6 pt-3 pb-8">
        <button
          type="button"
          onClick={() => onChangeSection('home')}
          className="min-h-[40px] mb-3 px-3 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 hover:bg-zinc-800"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{m.backToMenu}</span>
        </button>

        {section === 'academy' && (
          <AcademyTab
            lang={lang}
            courses={courses}
            signals={signals}
            spots={spots}
          />
        )}

        {section === 'admin' && isAdmin && (
          <section className="rounded-2xl border border-amber-500/40 bg-[#0A0D12] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-amber-300 flex items-center gap-2">
                <Shield className="w-4 h-4" />
                <span>{lang === 'ha' ? 'Sashen Gudanarwa (Admin)' : 'Admin Console'}</span>
              </h3>
              <button
                type="button"
                onClick={async () => {
                  await onSeedStarterCatalog();
                  setAdminMsg('Starter Courses, Signals & Academy Hubs published to Firestore.');
                }}
                className="min-h-[38px] px-3 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold hover:bg-amber-300"
              >
                Seed Starter Catalog
              </button>
            </div>

            {/* Sub-tab Switcher */}
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-black border border-zinc-800 p-1">
              <button
                type="button"
                onClick={() => setAdminSubTab('manage')}
                className={`min-h-[38px] rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition px-1 ${
                  adminSubTab === 'manage'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{lang === 'ha' ? 'Asusu' : 'Accounts'}</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminSubTab('mirror')}
                className={`min-h-[38px] rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition px-1 ${
                  adminSubTab === 'mirror'
                    ? 'bg-[#089981] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Activity className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Mirror</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminSubTab('partners')}
                className={`min-h-[38px] rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition px-1 ${
                  adminSubTab === 'partners'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{lang === 'ha' ? 'Partner Apps' : 'Partners'}</span>
              </button>
            </div>

            {adminSubTab === 'manage' && (
              <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={sigPair}
                onChange={(e) => setSigPair(e.target.value)}
                placeholder="Pair"
                className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs text-white"
              />
              <select
                value={sigDir}
                onChange={(e) => setSigDir(e.target.value as 'BUY' | 'SELL')}
                className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs text-white"
              >
                <option value="BUY">BUY</option>
                <option value="SELL">SELL</option>
              </select>
              <input
                type="number"
                step="any"
                value={sigEntry}
                onChange={(e) => setSigEntry(e.target.value)}
                placeholder="Entry"
                className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs font-mono text-white"
              />
              <input
                type="number"
                step="any"
                value={sigSL}
                onChange={(e) => setSigSL(e.target.value)}
                placeholder="Stop Loss"
                className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs font-mono text-white"
              />
              <input
                type="number"
                step="any"
                value={sigTP}
                onChange={(e) => setSigTP(e.target.value)}
                placeholder="Take Profit"
                className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs font-mono text-white"
              />
            </div>
            <input
              type="text"
              value={sigAnalysis}
              onChange={(e) => setSigAnalysis(e.target.value)}
              placeholder="Analysis"
              className="w-full min-h-[40px] rounded-lg border border-zinc-700 bg-black px-3 text-xs text-white"
            />
            <button
              type="button"
              onClick={async () => {
                await onPublishSignal({
                  pair: sigPair,
                  direction: sigDir,
                  entryPrice: Number(sigEntry),
                  stopLoss: Number(sigSL),
                  takeProfit: Number(sigTP),
                  timeframe: '1H',
                  analysis: sigAnalysis,
                  analysisHa: sigAnalysis,
                  isVIP: false,
                });
                setAdminMsg(`Published ${sigPair} ${sigDir} setup to Firestore.`);
              }}
              className="min-h-[42px] px-4 rounded-xl bg-zinc-800 border border-zinc-700 text-xs font-semibold text-white hover:bg-zinc-700"
            >
              Publish Educational Signal
            </button>
            {adminMsg && <p className="text-xs text-[#089981]">{adminMsg}</p>}

            {/* Issue Competition Login ID + Password */}
            <div className="pt-4 mt-2 border-t border-zinc-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#089981]" />
                  <span>
                    {lang === 'ha'
                      ? 'Bada Asusun Gasa (Login ID + Password)'
                      : 'Issue Competition Account (Login + Password)'}
                  </span>
                </h4>
                <button
                  type="button"
                  onClick={() => void loadIssuedAccounts()}
                  className="min-h-[34px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={issueName}
                  onChange={(e) => setIssueName(e.target.value)}
                  placeholder="Trader Name"
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs text-white"
                />
                <input
                  type="email"
                  value={issueEmail}
                  onChange={(e) => setIssueEmail(e.target.value)}
                  placeholder="Trader Email"
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs text-white"
                />
                <input
                  type="text"
                  value={issueComp}
                  onChange={(e) => setIssueComp(e.target.value)}
                  placeholder="Competition Name"
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs text-white col-span-2 sm:col-span-1"
                />
                <select
                  value={issuePartnerId}
                  onChange={(e) => setIssuePartnerId(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs text-white"
                >
                  <option value="default">Usy FX Academy (UFX-)</option>
                  {partnerList
                    .filter((p) => p.status === 'active')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.loginPrefix}-)
                      </option>
                    ))}
                </select>
                <select
                  value={issueSize}
                  onChange={(e) => setIssueSize(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs font-mono text-white"
                >
                  <option value="5000">$5,000</option>
                  <option value="10000">$10,000</option>
                  <option value="25000">$25,000</option>
                  <option value="50000">$50,000</option>
                  <option value="100000">$100,000</option>
                </select>
                <input
                  type="text"
                  value={issuePass}
                  onChange={(e) => setIssuePass(e.target.value)}
                  placeholder="Password (blank=auto)"
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs font-mono text-white"
                />
                <input
                  type="number"
                  value={issueTarget}
                  onChange={(e) => setIssueTarget(e.target.value)}
                  placeholder="P1 Target %"
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs font-mono text-white"
                />
                <input
                  type="number"
                  value={issuePhase2}
                  onChange={(e) => setIssuePhase2(e.target.value)}
                  placeholder="P2 Target % (0=1-step)"
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs font-mono text-white"
                />
                <input
                  type="number"
                  value={issueDaily}
                  onChange={(e) => setIssueDaily(e.target.value)}
                  placeholder="Max Daily %"
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs font-mono text-white"
                />
                <input
                  type="number"
                  value={issueMaxDd}
                  onChange={(e) => setIssueMaxDd(e.target.value)}
                  placeholder="Max DD %"
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs font-mono text-white"
                />
                <input
                  type="number"
                  value={issueMinDays}
                  onChange={(e) => setIssueMinDays(e.target.value)}
                  placeholder="Min Days"
                  className="min-h-[40px] rounded-lg border border-zinc-700 bg-black px-2.5 text-xs font-mono text-white"
                />
              </div>

              <button
                type="button"
                onClick={async () => {
                  if (!getAdminToken) return;
                  try {
                    const token = await getAdminToken();
                    if (!token) return;
                    const res = await fetch('/api/admin/propfirm/issue', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify({
                        accountSize: Number(issueSize),
                        traderName: issueName || 'Competition Trader',
                        traderEmail: issueEmail,
                        competitionName: issueComp,
                        partnerId: issuePartnerId,
                        customPassword: issuePass.trim() || undefined,
                        profitTargetPct: Number(issueTarget),
                        phase2TargetPct: Number(issuePhase2),
                        maxDailyLossPct: Number(issueDaily),
                        maxDrawdownPct: Number(issueMaxDd),
                        minTradingDays: Number(issueMinDays),
                      }),
                    });
                    const data = (await res.json()) as {
                      error?: string;
                      loginId?: string;
                      password?: string;
                      accountSize?: number;
                      competitionName?: string;
                    };
                    if (!res.ok || !data.loginId || !data.password) {
                      setAdminMsg(data.error || 'Could not issue account.');
                      return;
                    }
                    setLastIssued({
                      loginId: data.loginId,
                      password: data.password,
                      accountSize: data.accountSize || Number(issueSize),
                      competitionName: data.competitionName || issueComp,
                    });
                    setIssueName('');
                    setIssueEmail('');
                    setIssuePass('');
                    setAdminMsg(`Issued ${data.loginId} ($${(data.accountSize || Number(issueSize)).toLocaleString('en-US')}). Copy credentials now — password is only shown once.`);
                    await loadIssuedAccounts();
                  } catch {
                    setAdminMsg('Failed to issue account.');
                  }
                }}
                className="min-h-[42px] px-4 rounded-xl bg-[#089981] text-xs font-bold text-white hover:opacity-95"
              >
                {lang === 'ha' ? 'Ƙirƙiri Login ID & Password' : 'Issue Login ID & Password'}
              </button>

              {lastIssued && (
                <div className="rounded-xl border border-[#089981]/50 bg-[#089981]/10 p-3 space-y-2 text-xs font-mono">
                  <p className="font-sans font-bold text-[#089981]">
                    Credentials Ready (shown once — copy & send to trader)
                  </p>
                  <div className="text-white space-y-0.5">
                    <p>Login ID: <strong className="text-amber-300">{lastIssued.loginId}</strong></p>
                    <p>Password: <strong className="text-amber-300">{lastIssued.password}</strong></p>
                    <p>Tier: ${lastIssued.accountSize.toLocaleString('en-US')} · {lastIssued.competitionName}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const text = `Usy FX Academy Competition Login\nCompetition: ${lastIssued.competitionName}\nAccount Size: $${lastIssued.accountSize.toLocaleString('en-US')}\nLogin ID: ${lastIssued.loginId}\nPassword: ${lastIssued.password}`;
                      try {
                        await navigator.clipboard.writeText(text);
                        setAdminMsg('Credentials copied to clipboard.');
                      } catch {
                        setAdminMsg('Select and copy credentials above.');
                      }
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] font-sans font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Login & Password</span>
                  </button>
                </div>
              )}

              {/* External Registration App Integration Note */}
              <div className="rounded-xl border border-zinc-800 bg-black p-3 space-y-1 text-[11px] text-zinc-400">
                <p className="font-bold text-zinc-200">External App API Endpoint (Server-to-Server)</p>
                <p className="font-mono text-[#089981]">POST /api/propfirm/provision</p>
                <p className="font-mono text-[10px] text-zinc-400">
                  Header: x-propfirm-secret (set PROPFIRM_API_SECRET on server)
                </p>
                <p className="text-[10px] text-zinc-500">
                  Body JSON: accountSize, traderName, traderEmail, competitionName, paymentReference, profitTargetPct, phase2TargetPct, maxDailyLossPct, maxDrawdownPct, minTradingDays
                </p>
              </div>

              {/* Issued Accounts List */}
              {issuedList.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold text-zinc-400 uppercase">
                    Issued Accounts ({issuedList.length})
                  </p>
                  {issuedList.map((acct) => (
                    <div
                      key={acct.loginId}
                      className="rounded-xl border border-zinc-800 bg-black p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-white font-bold">
                            {acct.loginId} · {acct.traderName}
                          </p>
                          {acct.partnerName && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[9px] font-sans font-semibold text-zinc-200">
                              {acct.partnerName}
                            </span>
                          )}
                          {acct.isMirrored && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#089981]/20 border border-[#089981]/50 text-[9px] font-sans font-bold text-[#089981]">
                              <Eye className="w-2.5 h-2.5" />
                              MIRROR
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-zinc-400">
                          ${acct.accountSize.toLocaleString('en-US')} · {acct.phase} · Eq ${acct.equityUsd.toLocaleString('en-US')} ({acct.profitPct >= 0 ? '+' : ''}{acct.profitPct}%) · {acct.status.toUpperCase()}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0 font-sans">
                        <button
                          type="button"
                          disabled={togglingLoginId === acct.loginId}
                          onClick={async () => {
                            if (!getAdminToken) return;
                            const nextState = !acct.isMirrored;
                            setTogglingLoginId(acct.loginId);
                            try {
                              const token = await getAdminToken();
                              if (!token) return;
                              const res = await fetch('/api/admin/propfirm/mirror', {
                                method: 'POST',
                                headers: {
                                  'Content-Type': 'application/json',
                                  Authorization: `Bearer ${token}`,
                                },
                                body: JSON.stringify({
                                  loginId: acct.loginId,
                                  isMirrored: nextState,
                                }),
                              });
                              if (res.ok) {
                                setIssuedList((prev) =>
                                  prev.map((item) =>
                                    item.loginId === acct.loginId
                                      ? { ...item, isMirrored: nextState }
                                      : item,
                                  ),
                                );
                                setAdminMsg(
                                  `${acct.loginId} mirror watch ${nextState ? 'ENABLED' : 'DISABLED'}.`,
                                );
                              } else {
                                const errData = (await res.json().catch(() => ({}))) as { error?: string };
                                setAdminMsg(errData.error || 'Could not update mirror toggle.');
                              }
                            } finally {
                              setTogglingLoginId(null);
                            }
                          }}
                          className={`min-h-[30px] px-2.5 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50 ${
                            acct.isMirrored
                              ? 'bg-[#089981]/20 border-[#089981] text-[#089981]'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                          }`}
                          title="Watch / Mirror Trades"
                        >
                          <span
                            className={`w-5 h-3 rounded-full relative transition-colors ${
                              acct.isMirrored ? 'bg-[#089981]' : 'bg-zinc-700'
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 w-2 h-2 rounded-full bg-white transition-all ${
                                acct.isMirrored ? 'left-2.5' : 'left-0.5'
                              }`}
                            />
                          </span>
                          <span>{acct.isMirrored ? 'Watching' : 'Watch / Mirror'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!getAdminToken) return;
                            const token = await getAdminToken();
                            if (!token) return;
                            await fetch('/api/admin/propfirm/status', {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${token}`,
                              },
                              body: JSON.stringify({
                                loginId: acct.loginId,
                                action: acct.status === 'active' ? 'suspend' : 'activate',
                              }),
                            });
                            await loadIssuedAccounts();
                          }}
                          className="min-h-[30px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[10px] font-semibold text-zinc-200"
                        >
                          {acct.status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!getAdminToken) return;
                            const token = await getAdminToken();
                            if (!token) return;
                            await fetch('/api/admin/propfirm/status', {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${token}`,
                              },
                              body: JSON.stringify({ loginId: acct.loginId, action: 'reset' }),
                            });
                            await loadIssuedAccounts();
                          }}
                          className="min-h-[30px] px-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-[10px] font-semibold text-amber-300"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
              </div>
            )}

            {adminSubTab === 'mirror' && (
              <div className="space-y-3">
                {/* Telegram Status & Sound Controls */}
                <div className="rounded-xl border border-zinc-800 bg-black p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                          telegramConfigured
                            ? 'bg-[#089981]/20 border-[#089981]/50 text-[#089981]'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        <Send className="w-3 h-3" />
                        <span>
                          Telegram: {telegramConfigured ? 'Configured' : 'Not Configured'}
                        </span>
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        Min hold rule: 3 min
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setSoundEnabled((v) => !v)}
                        className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 ${
                          soundEnabled
                            ? 'bg-[#089981]/15 border-[#089981]/50 text-[#089981]'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                        <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
                      </button>
                      {mirrorPartners.length > 1 && (
                        <select
                          value={mirrorPartnerFilter}
                          onChange={(e) => setMirrorPartnerFilter(e.target.value)}
                          className="min-h-[32px] px-2 rounded-lg border border-zinc-700 bg-zinc-900 text-[11px] font-semibold text-zinc-200"
                        >
                          <option value="all">{lang === 'ha' ? 'Duka Apps' : 'All Brands'}</option>
                          {mirrorPartners.map((pt) => (
                            <option key={pt.id} value={pt.id}>
                              {pt.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => setMirrorOnlyWatched((v) => !v)}
                        className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold ${
                          mirrorOnlyWatched
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-300'
                        }`}
                      >
                        {mirrorOnlyWatched ? 'Mirrored Only' : 'All Traders'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadMirrorEvents()}
                        className="min-h-[32px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-200 inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Refresh</span>
                      </button>
                      <button
                        type="button"
                        disabled={mirrorBusy}
                        onClick={async () => {
                          if (!getAdminToken) return;
                          setMirrorBusy(true);
                          setMirrorStatusMsg(null);
                          try {
                            const token = await getAdminToken();
                            if (!token) return;
                            const res = await fetch('/api/admin/mirror/test-telegram', {
                              method: 'POST',
                              headers: { Authorization: `Bearer ${token}` },
                            });
                            const data = (await res.json().catch(() => ({}))) as { error?: string };
                            if (res.ok) {
                              setMirrorStatusMsg('Test Telegram alert sent.');
                            } else {
                              setMirrorStatusMsg(data.error || 'Could not send Telegram test alert.');
                            }
                          } catch {
                            setMirrorStatusMsg('Network error sending Telegram test.');
                          } finally {
                            setMirrorBusy(false);
                          }
                        }}
                        className="min-h-[32px] px-2.5 rounded-lg bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                      >
                        Test Alert
                      </button>
                    </div>
                  </div>
                  {!telegramConfigured && (
                    <p className="text-[10px] text-zinc-500">
                      Set <span className="font-mono text-zinc-300">TELEGRAM_BOT_TOKEN</span> and{' '}
                      <span className="font-mono text-zinc-300">TELEGRAM_ADMIN_CHAT_ID</span> in server environment variables to receive instant alerts for mirrored accounts.
                    </p>
                  )}
                  {mirrorStatusMsg && (
                    <p className="text-[11px] text-amber-300">{mirrorStatusMsg}</p>
                  )}
                </div>

                {/* Live Feed */}
                {mirrorEvents.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-black p-6 text-center space-y-1">
                    <p className="text-xs font-semibold text-zinc-300">
                      {mirrorOnlyWatched
                        ? 'No events from mirrored accounts yet.'
                        : 'No trade mirror events recorded yet.'}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Market orders, pending limits/stops, SL/TP edits, closes, and short-hold blocks appear here live every 3.5s.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[520px] overflow-y-auto pr-0.5">
                    {mirrorEvents.map((ev) => {
                      const isBlocked = ev.action === 'BLOCKED_SHORT_HOLD' || ev.flaggedShortHold;
                      const isBuy = ev.side === 'BUY';
                      const durationLabel =
                        ev.durationSec !== null && ev.durationSec !== undefined
                          ? ev.durationSec >= 60
                            ? `${Math.floor(ev.durationSec / 60)}m ${ev.durationSec % 60}s`
                            : `${ev.durationSec}s`
                          : null;
                      const actionBadgeClass = isBlocked
                        ? 'bg-[#F23645]/20 border-[#F23645]/60 text-[#F23645]'
                        : ev.action === 'OPEN_MARKET' || ev.action === 'PENDING_TRIGGERED'
                          ? 'bg-[#089981]/20 border-[#089981]/50 text-[#089981]'
                          : ev.action === 'CLOSE_MANUAL' || ev.action === 'CLOSE_AUTO'
                            ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                            : 'bg-amber-500/15 border-amber-400/40 text-amber-300';

                      return (
                        <div
                          key={ev.id}
                          className={`rounded-xl border bg-black p-3 space-y-2 text-xs ${
                            isBlocked
                              ? 'border-[#F23645]/50'
                              : ev.isMirrored
                                ? 'border-[#089981]/40'
                                : 'border-zinc-800'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase ${actionBadgeClass}`}>
                                {ev.action.replace(/_/g, ' ')}
                              </span>
                              <span className="font-mono font-bold text-white">
                                {ev.loginId}
                              </span>
                              <span className="text-zinc-400 truncate max-w-[140px]">
                                {ev.traderName}
                              </span>
                              {ev.partnerName && (
                                <span className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[9px] font-semibold text-zinc-300">
                                  {ev.partnerName}
                                </span>
                              )}
                              {ev.isMirrored && (
                                <span className="px-1.5 py-0.5 rounded bg-[#089981]/20 text-[9px] font-bold text-[#089981]">
                                  MIRROR
                                </span>
                              )}
                              {ev.telegramSent && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-[9px] font-bold text-sky-300">
                                  TG Sent
                                </span>
                              )}
                              {isBlocked && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#F23645]/20 text-[9px] font-bold text-[#F23645]">
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  &lt; 3m Rule
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-mono text-zinc-500">
                              {new Date(ev.createdAt).toLocaleTimeString()}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono text-[11px] tabular-nums">
                            <div>
                              <span className="text-zinc-500 block text-[9px]">PAIR / TYPE</span>
                              <span className="text-white font-bold">{ev.symbol}</span>{' '}
                              <span className={isBuy ? 'text-[#089981]' : 'text-[#F23645]'}>
                                {ev.orderType === 'MARKET' ? ev.side : ev.orderType.replace('_', ' ')}
                              </span>
                            </div>
                            <div>
                              <span className="text-zinc-500 block text-[9px]">LOT / ENTRY</span>
                              <span className="text-zinc-200">{ev.lotSize} @ {ev.entryPrice}</span>
                            </div>
                            <div>
                              <span className="text-zinc-500 block text-[9px]">SL / TP</span>
                              <span className="text-amber-300">{ev.stopLoss ?? '—'}</span>
                              <span className="text-zinc-600"> / </span>
                              <span className="text-sky-300">{ev.takeProfit ?? '—'}</span>
                            </div>
                            <div>
                              <span className="text-zinc-500 block text-[9px]">
                                {ev.exitPrice !== null ? 'EXIT / P&L' : 'HOLD'}
                              </span>
                              <span className="text-zinc-200">
                                {ev.exitPrice !== null ? `${ev.exitPrice}` : durationLabel || '—'}
                              </span>
                              {ev.pnlUsd !== null && (
                                <span
                                  className={`ml-1 font-bold ${
                                    ev.pnlUsd >= 0 ? 'text-[#089981]' : 'text-[#F23645]'
                                  }`}
                                >
                                  ({ev.pnlUsd >= 0 ? '+' : ''}${ev.pnlUsd.toFixed(2)})
                                </span>
                              )}
                              {ev.exitPrice !== null && durationLabel && (
                                <span className="ml-1 text-[9px] text-zinc-500">{durationLabel}</span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const setupText = [
                                  `[${ev.action}] ${ev.loginId} (${ev.traderName})`,
                                  `Pair: ${ev.symbol} | ${ev.orderType === 'MARKET' ? ev.side : ev.orderType}`,
                                  `Lot: ${ev.lotSize} | Entry: ${ev.entryPrice}`,
                                  `SL: ${ev.stopLoss ?? 'None'} | TP: ${ev.takeProfit ?? 'None'}`,
                                  ev.exitPrice !== null ? `Exit: ${ev.exitPrice}` : null,
                                  ev.pnlUsd !== null ? `P/L: ${ev.pnlUsd >= 0 ? '+' : ''}$${ev.pnlUsd.toFixed(2)}` : null,
                                ]
                                  .filter(Boolean)
                                  .join('\n');
                                try {
                                  await navigator.clipboard.writeText(setupText);
                                  setMirrorStatusMsg(`Copied ${ev.symbol} setup.`);
                                } catch {
                                  setMirrorStatusMsg('Unable to copy automatically.');
                                }
                              }}
                              className="min-h-[28px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[10px] font-semibold text-zinc-200 inline-flex items-center gap-1 hover:bg-zinc-800"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy Setup</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <p className="text-[10px] text-zinc-500 text-center">
                  {DISCLAIMER_TEXT[lang]}
                </p>
              </div>
            )}

            {adminSubTab === 'partners' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-zinc-800 bg-black p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-amber-300" />
                        <span>
                          {lang === 'ha'
                            ? 'Haɗa Sauran Prop Firm Apps'
                            : 'Connected Partner Prop Firm Apps'}
                        </span>
                      </h4>
                      <p className="text-[11px] text-zinc-400">
                        {lang === 'ha'
                          ? 'Kowane app yana samun nasa x-propfirm-secret da lambar Login ID daban.'
                          : 'Give each external prop firm app its own API key, Login ID prefix, and separate leaderboard.'}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                        masterSecretConfigured
                          ? 'bg-[#089981]/20 border-[#089981]/50 text-[#089981]'
                          : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                      }`}
                    >
                      Master Key: {masterSecretConfigured ? 'Set' : 'Not Set'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newPartnerName}
                      onChange={(e) => setNewPartnerName(e.target.value)}
                      placeholder="Brand Name (e.g. Apex Naija)"
                      className="min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={newPartnerPrefix}
                      onChange={(e) =>
                        setNewPartnerPrefix(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5))
                      }
                      placeholder="ID Prefix (e.g. APX)"
                      className="min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-mono uppercase text-white"
                    />
                    <input
                      type="text"
                      value={newPartnerComp}
                      onChange={(e) => setNewPartnerComp(e.target.value)}
                      placeholder="Default Competition Name"
                      className="min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-white"
                    />
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={partnerBusy || newPartnerName.trim().length < 2}
                      onClick={async () => {
                        if (!getAdminToken) return;
                        setPartnerBusy(true);
                        setPartnerMsg(null);
                        try {
                          const token = await getAdminToken();
                          if (!token) return;
                          const res = await fetch('/api/admin/partners', {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${token}`,
                            },
                            body: JSON.stringify({
                              name: newPartnerName.trim(),
                              loginPrefix: newPartnerPrefix.trim() || undefined,
                              defaultCompetitionName: newPartnerComp.trim() || undefined,
                            }),
                          });
                          const data = (await res.json().catch(() => ({}))) as {
                            error?: string;
                            apiSecret?: string;
                            partner?: PropFirmPartnerSummary;
                          };
                          if (!res.ok || !data.apiSecret || !data.partner) {
                            setPartnerMsg(data.error || 'Could not create partner app.');
                            return;
                          }
                          setRevealedSecret({
                            partnerName: data.partner.name,
                            loginPrefix: data.partner.loginPrefix,
                            apiSecret: data.apiSecret,
                            defaultComp: data.partner.defaultCompetitionName,
                          });
                          setNewPartnerName('');
                          setNewPartnerPrefix('');
                          setNewPartnerComp('');
                          setPartnerMsg(
                            `Created ${data.partner.name}. Copy the API secret now — it is hashed and shown only once.`,
                          );
                          await loadPartners();
                        } finally {
                          setPartnerBusy(false);
                        }
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-[#089981] text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
                    >
                      {lang === 'ha' ? 'Ƙirƙiri Partner & API Key' : 'Create Partner & API Key'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadPartners()}
                      className="min-h-[40px] px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-zinc-200 inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {partnerMsg && <p className="text-[11px] text-amber-300">{partnerMsg}</p>}
                </div>

                {revealedSecret && (
                  <div className="rounded-xl border border-[#089981]/50 bg-[#089981]/10 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-[#089981]">
                        {revealedSecret.partnerName} API Key Ready (Shown Once)
                      </p>
                      <button
                        type="button"
                        onClick={() => setRevealedSecret(null)}
                        className="text-[10px] font-bold text-zinc-300 hover:text-white"
                      >
                        Dismiss
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-300">
                      Store this strictly in the partner app&apos;s <strong className="text-white">server environment variables</strong> (never in frontend code):
                    </p>
                    <div className="rounded-lg bg-black border border-zinc-800 p-2 font-mono text-[11px] text-amber-300 break-all">
                      {revealedSecret.apiSecret}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const snippet = [
                          `# ${revealedSecret.partnerName} Server-to-Server Provisioning`,
                          `POST /api/propfirm/provision`,
                          `Header: x-propfirm-secret: ${revealedSecret.apiSecret}`,
                          `Body JSON: {`,
                          `  "accountSize": 10000,`,
                          `  "traderName": "Amina Bello",`,
                          `  "traderEmail": "amina@example.com",`,
                          `  "competitionName": "${revealedSecret.defaultComp}",`,
                          `  "paymentReference": "${revealedSecret.loginPrefix}_PAY_001",`,
                          `  "profitTargetPct": 8,`,
                          `  "phase2TargetPct": 5,`,
                          `  "maxDailyLossPct": 5,`,
                          `  "maxDrawdownPct": 10,`,
                          `  "minTradingDays": 3`,
                          `}`,
                        ].join('\n');
                        try {
                          await navigator.clipboard.writeText(snippet);
                          setPartnerMsg('Copied integration snippet with API secret.');
                        } catch {
                          setPartnerMsg('Select and copy the key manually above.');
                        }
                      }}
                      className="min-h-[34px] px-3 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Secret &amp; API Snippet</span>
                    </button>
                  </div>
                )}

                {partnerList.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-black p-5 text-center text-xs text-zinc-400">
                    {lang === 'ha'
                      ? 'Babu wani Partner App har yanzu. Ƙirƙiri ɗaya a sama don ba sabon app nasa secret key daban.'
                      : 'No extra partner apps created yet. Add one above to issue an isolated API key and custom Login ID prefix.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {partnerList.map((pt) => (
                      <div
                        key={pt.id}
                        className="rounded-xl border border-zinc-800 bg-black p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-white">{pt.name}</span>
                            <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 font-mono text-[9px] text-amber-300">
                              {pt.loginPrefix}-XXXXXX
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                pt.status === 'active'
                                  ? 'bg-[#089981]/20 text-[#089981]'
                                  : 'bg-[#F23645]/20 text-[#F23645]'
                              }`}
                            >
                              {pt.status}
                            </span>
                          </div>
                          <p className="text-[10px] font-mono text-zinc-400">
                            Key: ufx_live_••••{pt.secretPreview} · {pt.accountsCount} acct{pt.accountsCount === 1 ? '' : 's'}
                            {pt.lastUsedAt ? ` · Last used ${new Date(pt.lastUsedAt).toLocaleDateString()}` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={partnerBusy}
                            onClick={async () => {
                              if (!getAdminToken) return;
                              setPartnerBusy(true);
                              try {
                                const token = await getAdminToken();
                                if (!token) return;
                                const res = await fetch('/api/admin/partners/rotate', {
                                  method: 'POST',
                                  headers: {
                                    'Content-Type': 'application/json',
                                    Authorization: `Bearer ${token}`,
                                  },
                                  body: JSON.stringify({ partnerId: pt.id }),
                                });
                                const data = (await res.json().catch(() => ({}))) as {
                                  error?: string;
                                  apiSecret?: string;
                                };
                                if (res.ok && data.apiSecret) {
                                  setRevealedSecret({
                                    partnerName: pt.name,
                                    loginPrefix: pt.loginPrefix,
                                    apiSecret: data.apiSecret,
                                    defaultComp: pt.defaultCompetitionName,
                                  });
                                  setPartnerMsg(`Rotated API key for ${pt.name}. Old key is now invalid.`);
                                  await loadPartners();
                                } else {
                                  setPartnerMsg(data.error || 'Could not rotate key.');
                                }
                              } finally {
                                setPartnerBusy(false);
                              }
                            }}
                            className="min-h-[30px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[10px] font-semibold text-zinc-200 inline-flex items-center gap-1 hover:bg-zinc-800 disabled:opacity-50"
                          >
                            <RotateCw className="w-3 h-3" />
                            <span>Rotate</span>
                          </button>
                          <button
                            type="button"
                            disabled={partnerBusy}
                            onClick={async () => {
                              if (!getAdminToken) return;
                              const nextStatus = pt.status === 'active' ? 'revoked' : 'active';
                              setPartnerBusy(true);
                              try {
                                const token = await getAdminToken();
                                if (!token) return;
                                const res = await fetch('/api/admin/partners/status', {
                                  method: 'POST',
                                  headers: {
                                    'Content-Type': 'application/json',
                                    Authorization: `Bearer ${token}`,
                                  },
                                  body: JSON.stringify({ partnerId: pt.id, status: nextStatus }),
                                });
                                if (res.ok) {
                                  setPartnerMsg(`${pt.name} is now ${nextStatus.toUpperCase()}.`);
                                  await loadPartners();
                                }
                              } finally {
                                setPartnerBusy(false);
                              }
                            }}
                            className={`min-h-[30px] px-2.5 rounded-lg border text-[10px] font-semibold disabled:opacity-50 ${
                              pt.status === 'active'
                                ? 'bg-[#F23645]/15 border-[#F23645]/40 text-[#F23645]'
                                : 'bg-[#089981]/15 border-[#089981]/40 text-[#089981]'
                            }`}
                          >
                            {pt.status === 'active' ? 'Revoke' : 'Activate'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-[10px] text-zinc-500 text-center">
                  {DISCLAIMER_TEXT[lang]}
                </p>
              </div>
            )}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-3.5 sm:px-6 py-4 space-y-4 pb-8">
      <div className="rounded-2xl border border-zinc-800 bg-[#0A0D12] p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-white truncate">
            {userEmail || (lang === 'ha' ? 'Bako a Usy FX Academy' : 'Guest Trader')}
          </p>
          <p className="text-xs font-mono text-zinc-400">
            {lang === 'ha' ? 'Asusun Kasuwa' : 'Live Equity'}: $
            {(account?.demoEquityUsd ?? 10000).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
        </div>
        {isSignedIn ? (
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-3.5 rounded-xl border border-zinc-700 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 shrink-0"
          >
            {UI_COPY[lang].signOut}
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#089981] text-white text-xs font-bold shrink-0"
          >
            {UI_COPY[lang].signInGoogle}
          </button>
        )}
      </div>

      {/* Trading & Academy Cards (Zero API Keys Required) */}
      <div className="space-y-2.5">
        {onOpenPropLogin && (
          <button
            type="button"
            onClick={() => (propSession && onLogoutPropAccount ? onLogoutPropAccount() : onOpenPropLogin())}
            className="w-full rounded-2xl border border-amber-500/35 bg-[#0A0D12] p-4 flex items-center justify-between gap-3 text-left hover:border-amber-500/60 transition"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-300 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">
                  {propSession
                    ? `${propSession.loginId} · $${propSession.accountSize.toLocaleString('en-US')}`
                    : lang === 'ha'
                      ? 'Shiga Asusun Gasa (Login ID)'
                      : 'Competition Account Login (ID)'}
                </p>
                <p className="text-xs text-zinc-400 line-clamp-1">
                  {propSession
                    ? lang === 'ha'
                      ? `An haɗa (${propSession.competitionName}) — Danna don fita`
                      : `Connected (${propSession.competitionName}) — Tap to exit`
                    : lang === 'ha'
                      ? 'Shigar da Login ID da Password bayan biya a ɗayan app'
                      : 'Enter the Login ID & Password from your registration app'}
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onChangeSection('academy')}
          className="w-full rounded-2xl border border-zinc-800 bg-[#0A0D12] p-4 flex items-center justify-between gap-3 text-left hover:border-zinc-700 transition"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-[#089981] flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">{m.academyItem}</p>
              <p className="text-xs text-zinc-400 line-clamp-2">{m.academyDesc}</p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => onChangeSection('admin')}
            className="w-full rounded-2xl border border-amber-500/30 bg-[#0A0D12] p-4 flex items-center justify-between gap-3 text-left hover:border-amber-500/60 transition"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">
                  {lang === 'ha' ? 'Sashen Gudanarwa (Admin)' : 'Admin Console'}
                </p>
                <p className="text-xs text-zinc-400 line-clamp-1">
                  {lang === 'ha'
                    ? 'Sanya darussa da signals zuwa Firestore'
                    : 'Seed starter curriculum and publish chart setups'}
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
          </button>
        )}
      </div>

      {/* PWA Install */}
      <div className="rounded-2xl border border-zinc-800 bg-[#0A0D12] p-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-zinc-400">Install Usy FX Academy on your device</span>
        <PWAInstallButton lang="en" compact />
      </div>

      <p className="text-xs text-zinc-500 text-center px-2">{DISCLAIMER_TEXT[lang]}</p>
    </div>
  );
};
