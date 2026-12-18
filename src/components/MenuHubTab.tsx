import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Copy, GraduationCap, KeyRound, RefreshCw, Shield } from 'lucide-react';
import { DISCLAIMER_TEXT, Lang, UI_COPY } from '../lib/i18n';
import {
  AcademySpotItem,
  AccountSummary,
  CourseItem,
  IssuedPropAccountSummary,
  PropSessionState,
  SignalItem,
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
  const [sigAnalysisHa, setSigAnalysisHa] = useState('Kasuwa ta karya tsarin sama a jadawalin H1 tare da alamar tashi.');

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

  useEffect(() => {
    if (section === 'admin' && isAdmin) {
      void loadIssuedAccounts();
    }
  }, [section, isAdmin, loadIssuedAccounts]);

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
              placeholder="English analysis"
              className="w-full min-h-[40px] rounded-lg border border-zinc-700 bg-black px-3 text-xs text-white"
            />
            <input
              type="text"
              value={sigAnalysisHa}
              onChange={(e) => setSigAnalysisHa(e.target.value)}
              placeholder="Hausa analysis"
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
                  analysisHa: sigAnalysisHa,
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
                      <div className="min-w-0">
                        <p className="text-white font-bold">
                          {acct.loginId} · {acct.traderName}
                        </p>
                        <p className="text-[10px] text-zinc-400">
                          ${acct.accountSize.toLocaleString('en-US')} · {acct.phase} · Eq ${acct.equityUsd.toLocaleString('en-US')} ({acct.profitPct >= 0 ? '+' : ''}{acct.profitPct}%) · {acct.status.toUpperCase()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 font-sans">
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

      {/* Language & PWA Install */}
      <div className="rounded-2xl border border-zinc-800 bg-[#0A0D12] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">{lang === 'ha' ? 'Harshe:' : 'Language:'}</span>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-black border border-zinc-800">
            <button
              type="button"
              onClick={() => onChangeLang('ha')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                lang === 'ha' ? 'bg-[#089981] text-white' : 'text-zinc-400'
              }`}
            >
              Hausa
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                lang === 'en' ? 'bg-[#089981] text-white' : 'text-zinc-400'
              }`}
            >
              English
            </button>
          </div>
        </div>
        <PWAInstallButton lang={lang} compact />
      </div>

      <p className="text-xs text-zinc-500 text-center px-2">{DISCLAIMER_TEXT[lang]}</p>
    </div>
  );
};
