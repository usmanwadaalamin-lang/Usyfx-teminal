import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CandlestickChart,
  CheckCircle2,
  ExternalLink,
  Info,
  KeyRound,
  LogOut,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trophy,
  X,
} from 'lucide-react';
import { DISCLAIMER_TEXT, Lang, UI_COPY } from '../lib/i18n';
import {
  AccountSummary,
  CompetitionStanding,
  DemoTradeItem,
  PartnerFilterOption,
  PropSessionState,
} from '../types';

interface Props {
  lang: Lang;
  account: AccountSummary | null;
  standings: CompetitionStanding[];
  partners?: PartnerFilterOption[];
  selectedPartnerId?: string;
  onSelectPartner?: (partnerId: string) => void;
  isSignedIn: boolean;
  onSignIn: () => void;
  onCloseTrade: (tradeId: string) => Promise<void>;
  onModifyTrade: (tradeId: string, stopLoss: number | null, takeProfit: number | null) => Promise<void>;
  onCancelPending: (tradeId: string) => Promise<void>;
  onChangeLeverage: (leverage: number) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onStartChallenge: (accountSize: number) => Promise<void>;
  onOpenChart: (symbol?: string) => void;
  propSession?: PropSessionState | null;
  onOpenPropLogin?: () => void;
  onLogoutPropAccount?: () => void;
}

const CHALLENGE_SIZES = [1000, 5000, 10000, 25000, 50000, 100000];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatChallengeDate(raw?: string | null): string {
  if (!raw) return '-';
  const d = new Date(raw.length === 10 ? `${raw}T00:00:00Z` : raw);
  if (Number.isNaN(d.getTime())) return '-';
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mmm = SHORT_MONTHS[d.getUTCMonth()];
  const yy = String(d.getUTCFullYear()).slice(-2);
  return `${dd}-${mmm}-${yy}`;
}

function Mt5PlatformIcon() {
  return (
    <svg viewBox="0 0 28 28" className="w-6 h-6 shrink-0" aria-label="MT5 platform">
      <circle cx="14" cy="7.5" r="4.5" fill="#F59E0B" />
      <circle cx="8.5" cy="18" r="4.5" fill="#10B981" />
      <circle cx="19.5" cy="18" r="4.5" fill="#2563EB" />
      <circle cx="14" cy="14.5" r="5" fill="#131720" />
      <text
        x="14"
        y="17.8"
        textAnchor="middle"
        fontSize="9"
        fontWeight="800"
        fill="#FFFFFF"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        5
      </text>
    </svg>
  );
}

function renderMiniEquityCurve(points: Array<{ equity: number }>, accountSize: number) {
  if (points.length < 2) {
    return null;
  }
  const values = points.map((p) => p.equity);
  const minVal = Math.min(...values, accountSize * 0.99);
  const maxVal = Math.max(...values, accountSize * 1.01);
  const span = Math.max(1, maxVal - minVal);
  const width = 320;
  const height = 64;
  const coords = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - ((v - minVal) / span) * (height - 8) - 4;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const isUp = values[values.length - 1] >= accountSize;
  const stroke = isUp ? '#089981' : '#F23645';

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-16 overflow-visible">
      <line
        x1="0"
        x2={width}
        y1={height - ((accountSize - minVal) / span) * (height - 8) - 4}
        y2={height - ((accountSize - minVal) / span) * (height - 8) - 4}
        stroke="#3F3F46"
        strokeDasharray="4 4"
        strokeWidth="1"
      />
      <polyline fill="none" stroke={stroke} strokeWidth="2" points={coords} strokeLinejoin="round" />
    </svg>
  );
}

export const CompeteTab: React.FC<Props> = ({
  lang,
  account,
  standings,
  partners = [],
  selectedPartnerId = 'all',
  onSelectPartner,
  isSignedIn,
  onSignIn,
  onCloseTrade,
  onModifyTrade,
  onCancelPending,
  onChangeLeverage,
  onResetDemo,
  onStartChallenge,
  onOpenChart,
  propSession,
  onOpenPropLogin,
  onLogoutPropAccount,
}) => {
  const t = UI_COPY[lang].trade;
  const [subTab, setSubTab] = useState<'open' | 'pending' | 'leaderboard' | 'history'>('open');
  const [showChallengeModal, setShowChallengeModal] = useState(false);
  const [startingChallenge, setStartingChallenge] = useState(false);
  const [editing, setEditing] = useState<DemoTradeItem | null>(null);
  const [editSL, setEditSL] = useState('');
  const [editTP, setEditTP] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [showDashboardDetails, setShowDashboardDetails] = useState(true);
  const [highlightDashboard, setHighlightDashboard] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const dashboardRef = useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!account?.openTrades?.length) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [account?.openTrades?.length]);

  const pf = account?.propFirm;
  const accountSize = pf?.accountSize ?? 10000;
  const phase = pf?.phase ?? 'PHASE_1';
  const equity = account?.demoEquityUsd ?? accountSize;
  const balance = account?.demoBalanceUsd ?? accountSize;
  const usedMargin = account?.usedMarginUsd ?? 0;
  const freeMargin = account?.freeMarginUsd ?? equity;
  const marginLevel = account?.marginLevelPct ?? null;
  const leverage = account?.leverage ?? 100;
  const profitUsd = equity - accountSize;
  const returnPct = (profitUsd / accountSize) * 100;
  const pendingOrders = account?.pendingOrders || [];

  const phase1TargetPct = pf?.phase1TargetPct ?? 8;
  const phase2TargetPct = pf?.phase2TargetPct ?? 5;
  const dailyMaxPct = pf?.maxDailyLossPct ?? 5;
  const maxDdPct = pf?.maxDrawdownPct ?? 10;
  const isOneStep = phase2TargetPct <= 0;

  const targetPct = pf?.profitTargetPct ?? (phase === 'PHASE_2' ? phase2TargetPct : phase === 'FUNDED' ? 0 : phase1TargetPct);
  const targetUsd = pf?.profitTargetUsd ?? (accountSize * targetPct) / 100;
  const profitProgress = targetUsd > 0 ? Math.min(100, Math.max(0, (profitUsd / targetUsd) * 100)) : 100;

  const dailyLimit = pf?.dailyLossLimitUsd ?? (accountSize * dailyMaxPct) / 100;
  const dailyUsed = pf?.dailyLossUsedUsd ?? 0;
  const dailyProgress = Math.min(100, (dailyUsed / Math.max(1, dailyLimit)) * 100);

  const maxDdLimit = pf?.maxDrawdownLimitUsd ?? (accountSize * maxDdPct) / 100;
  const maxDdUsed = pf?.overallDrawdownUsedUsd ?? 0;
  const maxDdProgress = Math.min(100, (maxDdUsed / Math.max(1, maxDdLimit)) * 100);

  const tradingDays = pf?.tradingDaysCount ?? 0;
  const minDays = pf?.minTradingDays ?? 3;

  const displayLoginId = propSession?.loginId || account?.loginId || '—';
  const partnerTagRaw =
    propSession?.partnerName ||
    account?.partnerName ||
    pf?.partnerName ||
    'SAV';
  const partnerShortTag = partnerTagRaw
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3);
  const statusPillLabel =
    phase === 'FUNDED'
      ? lang === 'ha'
        ? 'Passed · Funded'
        : 'Passed · Funded'
      : phase === 'BREACHED'
        ? lang === 'ha'
          ? 'Closed'
          : 'Closed'
        : lang === 'ha'
          ? 'On Going'
          : 'On Going';
  const phaseSubtitle =
    phase === 'PHASE_1'
      ? 'Phase 1'
      : phase === 'PHASE_2'
        ? 'Phase 2'
        : phase === 'FUNDED'
          ? 'Funded'
          : 'Closed (Breached)';
  const accountTypeLabel =
    propSession?.competitionName ||
    pf?.competitionName ||
    account?.competitionName ||
    (phase === 'FUNDED'
      ? 'Funded Trader Account'
      : isOneStep
        ? '1-Step Challenge (Phase 1)'
        : phase === 'PHASE_2'
          ? '2-Step Challenge (Phase 2)'
          : '2-Step Challenge (Phase 1)');
  const startDateLabel = formatChallengeDate(
    pf?.startedAt || pf?.equityCurve?.[0]?.time || new Date().toISOString(),
  );
  const endDateLabel = formatChallengeDate(pf?.fundedAt || null);
  const canStartNewTier = isSignedIn && !propSession && !account?.isPropAccount;

  const handleOpenDashboard = () => {
    setShowDashboardDetails(true);
    setHighlightDashboard(true);
    window.setTimeout(() => {
      dashboardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
    window.setTimeout(() => setHighlightDashboard(false), 1200);
  };

  return (
    <div className="max-w-4xl mx-auto px-3.5 sm:px-6 py-4 space-y-4 pb-8">
      {/* Challenge Section Header */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold tracking-tight text-white">
          {lang === 'ha' ? 'Challenge' : 'Challenge'}
        </h2>
        <button
          type="button"
          onClick={() => {
            if (canStartNewTier) {
              setShowChallengeModal(true);
            } else if (onOpenPropLogin) {
              onOpenPropLogin();
            } else {
              onSignIn();
            }
          }}
          className="min-h-[38px] px-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-[0.98] text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-blue-950/50 transition"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>{lang === 'ha' ? 'New Account' : 'New Account'}</span>
        </button>
      </div>

      {/* Prop Firm Challenge Account Card */}
      <section className="rounded-2xl border border-zinc-800/90 bg-[#131720] p-4 sm:p-5 space-y-4 shadow-xl shadow-black/40">
        {/* Top Row: Login ID | Partner Tag | Status Pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs text-zinc-400 shrink-0">Login ID</span>
            <span className="text-sm font-mono font-bold text-white truncate">
              {displayLoginId}
            </span>
            <span className="text-zinc-700">|</span>
            <span className="text-xs font-mono text-zinc-400 truncate max-w-[44px]">
              {partnerShortTag ? `${partnerShortTag}...` : 'USY...'}
            </span>
          </div>
          <span
            className={`shrink-0 px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
              phase === 'FUNDED'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : phase === 'BREACHED'
                  ? 'bg-[#F23645]/15 text-[#F23645] border-[#F23645]/30'
                  : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
            }`}
          >
            {statusPillLabel}
          </span>
        </div>

        {/* Platform Row */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-400">Platform</span>
          <Mt5PlatformIcon />
        </div>

        {/* Balance & Start Date */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <span className="block text-xs text-zinc-400">
              {lang === 'ha' ? 'Initial Balance' : 'Initial Balance'}
            </span>
            <span className="block text-lg font-mono font-bold tabular-nums text-white">
              ${accountSize.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="space-y-1">
            <span className="block text-xs text-zinc-400">
              {lang === 'ha' ? 'Start Date' : 'Start Date'}
            </span>
            <span className="block text-base font-mono font-bold text-white">
              {startDateLabel}
            </span>
          </div>
        </div>

        {/* Account Type & End Date */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1 min-w-0">
            <span className="block text-xs text-zinc-400">
              {lang === 'ha' ? 'Account Type' : 'Account Type'}
            </span>
            <p className="text-sm font-bold leading-snug text-white">
              {accountTypeLabel}
            </p>
            <p className="text-xs font-semibold text-blue-400">{phaseSubtitle}</p>
          </div>
          <div className="space-y-1">
            <span className="block text-xs text-zinc-400">
              {lang === 'ha' ? 'End Date' : 'End Date'}
            </span>
            <span className="block text-sm font-mono font-semibold text-white">
              {endDateLabel}
            </span>
          </div>
        </div>

        {/* Card Action Bar: Key Button + Blue Dashboard Button */}
        <div className="pt-3 border-t border-zinc-800/80 flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (onOpenPropLogin) {
                onOpenPropLogin();
              } else {
                onSignIn();
              }
            }}
            aria-label={lang === 'ha' ? 'Shiga da Login ID' : 'Account Credentials / Login ID'}
            title={lang === 'ha' ? 'Shiga da Login ID' : 'Connect Prop Firm Login ID'}
            className="h-11 w-14 shrink-0 rounded-xl border border-zinc-700/90 bg-zinc-900/70 hover:bg-zinc-800 text-sky-400 flex items-center justify-center transition"
          >
            <KeyRound className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleOpenDashboard}
            className="flex-1 h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-lg shadow-blue-950/50 transition"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{lang === 'ha' ? 'Dashboard' : 'Dashboard'}</span>
          </button>
        </div>
      </section>

      {/* Prop Firm Evaluation Dashboard */}
      {showDashboardDetails && (
      <section
        ref={dashboardRef}
        id="challenge-dashboard"
        className={`rounded-2xl border bg-[#0A0D12] p-4 space-y-3.5 transition-colors ${
          highlightDashboard ? 'border-blue-500/80' : 'border-zinc-800'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold tracking-wide ${
                  phase === 'FUNDED'
                    ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                    : phase === 'BREACHED'
                      ? 'bg-[#F23645]/20 text-[#F23645] border border-[#F23645]/40'
                      : phase === 'PHASE_2'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                        : 'bg-[#089981]/20 text-[#089981] border border-[#089981]/40'
                }`}
              >
                {phase === 'FUNDED' ? (
                  <Award className="w-3 h-3" />
                ) : phase === 'BREACHED' ? (
                  <AlertTriangle className="w-3 h-3" />
                ) : (
                  <ShieldCheck className="w-3 h-3" />
                )}
                {phase === 'PHASE_1'
                  ? lang === 'ha'
                    ? 'MATSAYI 1 (PHASE 1)'
                    : 'PHASE 1 EVALUATION'
                  : phase === 'PHASE_2'
                    ? lang === 'ha'
                      ? 'MATSAYI 2 (PHASE 2)'
                      : 'PHASE 2 VERIFICATION'
                    : phase === 'FUNDED'
                      ? 'FUNDED TRADER'
                      : lang === 'ha'
                        ? 'AN KARYA DOKA (BREACHED)'
                        : 'CHALLENGE BREACHED'}
              </span>
              <span className="text-[11px] font-mono text-zinc-400">
                ${accountSize.toLocaleString('en-US')} {lang === 'ha' ? 'Asusun Gasa' : 'Account'}
              </span>
            </div>

            <p className="text-2xl font-bold font-mono tabular-nums text-white">
              ${equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="text-xs font-mono tabular-nums text-zinc-400">
              {t.demoBalance}: ${balance.toLocaleString('en-US', { minimumFractionDigits: 2 })} ·{' '}
              <span className={returnPct >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}>
                {returnPct >= 0 ? '+' : ''}
                {returnPct.toFixed(2)}% ({profitUsd >= 0 ? '+' : '-'}${Math.abs(profitUsd).toFixed(2)})
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => onOpenChart()}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#089981] text-white text-xs font-bold flex items-center gap-1.5 hover:opacity-90 transition"
            >
              <CandlestickChart className="w-4 h-4" />
              <span>{lang === 'ha' ? 'Terminal / Chart' : 'Open Terminal'}</span>
            </button>
            {propSession && onLogoutPropAccount && (
              <button
                type="button"
                onClick={onLogoutPropAccount}
                className="min-h-[40px] px-3 rounded-xl border border-zinc-700 bg-zinc-900 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 hover:bg-zinc-800 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{lang === 'ha' ? 'Fita daga ID' : 'Exit ID'}</span>
              </button>
            )}
            {canStartNewTier && (
              <button
                type="button"
                onClick={() => setShowChallengeModal(true)}
                className="min-h-[40px] px-3 rounded-xl border border-zinc-700 bg-zinc-900 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 hover:bg-zinc-800 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === 'ha' ? 'Sabon Gasa' : 'Reset / Size'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Breach / Phase Passed / Funded Banner */}
        {phase === 'BREACHED' && (
          <div className="rounded-xl border border-[#F23645]/50 bg-[#F23645]/12 p-3.5 space-y-2 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#F23645] mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="font-bold text-red-100">
                  {lang === 'ha'
                    ? 'Asusun Ya Rufe da Kansa (An Karya Doka)'
                    : 'Account Closed Automatically (Rule Breached)'}
                </p>
                <p className="text-red-200/90 leading-relaxed">
                  {pf?.breachReason === 'MAX_DAILY_LOSS'
                    ? lang === 'ha'
                      ? `An karya dokar asarar rana (${dailyMaxPct}% Max Daily Loss = $${dailyLimit.toFixed(0)}). Dukkan trades an rufe su, pending orders an soke su, kuma an kulle ciniki a wannan asusun.`
                      : `Daily loss limit breached (${dailyMaxPct}% Max Daily Loss = $${dailyLimit.toFixed(0)}). All open trades were auto-closed, pending orders cancelled, and trading is now locked.`
                    : lang === 'ha'
                      ? `An karya dokar babbar asara (${maxDdPct}% Max Drawdown = $${maxDdLimit.toFixed(0)}). Dukkan trades an rufe su, pending orders an soke su, kuma an kulle ciniki a wannan asusun.`
                      : `Maximum drawdown breached (${maxDdPct}% Max Drawdown = $${maxDdLimit.toFixed(0)}). All open trades were auto-closed, pending orders cancelled, and trading is now locked.`}
                </p>
                {(propSession || account?.isPropAccount) && (
                  <p className="text-[11px] text-red-200/75">
                    {lang === 'ha'
                      ? `Don fara sabuwar jarabawa, sai ka koma dashboard din ${partnerTagRaw} ka sayi sabon asusu.`
                      : `To try again, please purchase a new challenge account from your ${partnerTagRaw} dashboard.`}
                  </p>
                )}
              </div>
            </div>
            {canStartNewTier && (
              <button
                type="button"
                onClick={() => void onResetDemo()}
                className="min-h-[34px] px-3 rounded-lg bg-[#F23645] text-white font-bold"
              >
                {lang === 'ha' ? 'Sake Farawa' : 'Retry Challenge'}
              </button>
            )}
          </div>
        )}

        {phase === 'PHASE_2' && (
          <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-3 flex items-start gap-2.5 text-xs text-sky-100">
            <Award className="w-4 h-4 shrink-0 text-sky-300 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold text-sky-100">
                {lang === 'ha'
                  ? 'Taya Murna! Ka Ci Phase 1!'
                  : 'Congratulations! Phase 1 Passed!'}
              </p>
              <p className="text-sky-200/90 leading-relaxed">
                {lang === 'ha'
                  ? `Yanzu kana Phase 2. Manufarka: +${phase2TargetPct}% riba ($${targetUsd.toFixed(0)}) cikin a kalla kwanaki ${minDays}.`
                  : `You are now in Phase 2. Target: +${phase2TargetPct}% profit ($${targetUsd.toFixed(0)}) across at least ${minDays} trading days.`}
              </p>
            </div>
          </div>
        )}

        {phase === 'FUNDED' && (
          <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/12 p-3.5 flex items-start gap-2.5 text-xs text-emerald-100">
            <CheckCircle2 className="w-5 h-5 shrink-0 text-[#089981] mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold text-emerald-100">
                {lang === 'ha'
                  ? 'Taya Murna! Ka Ci Jarabawar!'
                  : 'Congratulations! You Passed the Challenge!'}
              </p>
              <p className="text-emerald-200/90 leading-relaxed">
                {lang === 'ha'
                  ? isOneStep
                    ? `Ka cika dokokin asusun ka — yanzu kana matsayin Funded Trader a ${partnerTagRaw}.`
                    : `Ka ci Phase 1 da Phase 2 — yanzu kana matsayin Funded Trader a ${partnerTagRaw}.`
                  : isOneStep
                    ? `You met your evaluation target and earned Funded Trader status with ${partnerTagRaw}.`
                    : `You passed Phase 1 & Phase 2 and earned Funded Trader status with ${partnerTagRaw}.`}
              </p>
            </div>
          </div>
        )}

        {/* Prop Firm Evaluation Rules Progress Bars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-zinc-900 text-xs">
          <div className="rounded-xl bg-black border border-zinc-800/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between font-mono tabular-nums">
              <span className="text-zinc-400">
                {phase === 'FUNDED'
                  ? lang === 'ha'
                    ? 'Matsayin Riba'
                    : 'Total Profit'
                  : `${lang === 'ha' ? 'Manufar Riba' : 'Profit Target'} (+${targetPct}%)`}
              </span>
              <span className={profitUsd >= 0 ? 'text-[#089981] font-bold' : 'text-zinc-300 font-bold'}>
                ${Math.max(0, profitUsd).toFixed(0)} / {phase === 'FUNDED' ? '∞' : `$${targetUsd.toFixed(0)}`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
              <div
                className="h-full bg-[#089981] transition-all"
                style={{ width: `${profitProgress}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl bg-black border border-zinc-800/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between font-mono tabular-nums">
              <span className="text-zinc-400">
                {lang === 'ha'
                  ? `Asarar Rana (${dailyMaxPct}% Max)`
                  : `Daily Loss (${dailyMaxPct}% Max)`}
              </span>
              <span className={dailyProgress >= 75 ? 'text-[#F23645] font-bold' : 'text-zinc-200 font-bold'}>
                ${dailyUsed.toFixed(0)} / ${dailyLimit.toFixed(0)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  dailyProgress >= 75 ? 'bg-[#F23645]' : dailyProgress >= 40 ? 'bg-amber-400' : 'bg-sky-400'
                }`}
                style={{ width: `${dailyProgress}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl bg-black border border-zinc-800/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between font-mono tabular-nums">
              <span className="text-zinc-400">
                {lang === 'ha'
                  ? `Babbar Asara (${maxDdPct}% Max)`
                  : `Max Drawdown (${maxDdPct}%)`}
              </span>
              <span className={maxDdProgress >= 75 ? 'text-[#F23645] font-bold' : 'text-zinc-200 font-bold'}>
                ${maxDdUsed.toFixed(0)} / ${maxDdLimit.toFixed(0)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  maxDdProgress >= 75 ? 'bg-[#F23645]' : maxDdProgress >= 40 ? 'bg-amber-400' : 'bg-sky-400'
                }`}
                style={{ width: `${maxDdProgress}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl bg-black border border-zinc-800/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between font-mono tabular-nums">
              <span className="text-zinc-400">
                {lang === 'ha' ? 'Kwanakin Ciniki' : 'Trading Days'}
              </span>
              <span className={tradingDays >= minDays ? 'text-[#089981] font-bold' : 'text-zinc-200 font-bold'}>
                {tradingDays} / {minDays} {lang === 'ha' ? 'kwanaki' : 'days'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all"
                style={{ width: `${Math.min(100, (tradingDays / minDays) * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Mini Equity Curve */}
        {pf?.equityCurve && pf.equityCurve.length >= 2 && (
          <div className="rounded-xl bg-black border border-zinc-800/80 p-3 space-y-1">
            <p className="text-[10px] font-mono text-zinc-500 uppercase">
              {lang === 'ha' ? 'Taswirar Ci Gaban Equity' : 'Equity Curve'}
            </p>
            {renderMiniEquityCurve(pf.equityCurve, accountSize)}
          </div>
        )}

        {/* Margin, Free Margin, Margin Level & Leverage Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-zinc-900 text-xs font-mono tabular-nums">
          <div className="rounded-xl bg-black border border-zinc-800/80 p-2.5">
            <span className="block text-[10px] text-zinc-500">
              {lang === 'ha' ? 'Margin da ke Aiki' : 'Used Margin'}
            </span>
            <span className="text-sm font-bold text-white">${usedMargin.toFixed(2)}</span>
          </div>
          <div className="rounded-xl bg-black border border-zinc-800/80 p-2.5">
            <span className="block text-[10px] text-zinc-500">
              {lang === 'ha' ? 'Ragowar Margin' : 'Free Margin'}
            </span>
            <span className="text-sm font-bold text-[#089981]">${freeMargin.toFixed(2)}</span>
          </div>
          <div className="rounded-xl bg-black border border-zinc-800/80 p-2.5">
            <span className="block text-[10px] text-zinc-500">
              {lang === 'ha' ? 'Matakin Margin' : 'Margin Level'}
            </span>
            <span className="text-sm font-bold text-white">
              {marginLevel !== null ? `${marginLevel.toFixed(1)}%` : '—'}
            </span>
          </div>
          <div className="rounded-xl bg-black border border-zinc-800/80 p-2.5 flex items-center justify-between gap-2">
            <div>
              <span className="block text-[10px] text-zinc-500">Leverage</span>
              <span className="text-sm font-bold text-amber-300">1:{leverage}</span>
            </div>
            {isSignedIn && (
              <select
                aria-label="Leverage"
                value={leverage}
                onChange={(e) => void onChangeLeverage(Number(e.target.value))}
                className="rounded bg-zinc-900 border border-zinc-700 text-[11px] px-1.5 py-1 text-white"
              >
                <option value={50}>1:50</option>
                <option value={100}>1:100</option>
                <option value={200}>1:200</option>
                <option value={500}>1:500</option>
              </select>
            )}
          </div>
        </div>
      </section>
      )}

      {!isSignedIn && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-amber-200">{t.signInToTrade}</p>
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-[40px] px-4 rounded-xl bg-[#089981] text-white text-xs font-bold"
          >
            {UI_COPY[lang].signInGoogle}
          </button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
        <button
          type="button"
          onClick={() => setSubTab('open')}
          className={`min-h-[40px] rounded-lg text-[11px] sm:text-xs font-semibold transition ${
            subTab === 'open' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
          }`}
        >
          {t.openPositions} ({account?.openTrades.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('pending')}
          className={`min-h-[40px] rounded-lg text-[11px] sm:text-xs font-semibold transition ${
            subTab === 'pending' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
          }`}
        >
          {lang === 'ha' ? 'Jira' : 'Pending'} ({pendingOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('leaderboard')}
          className={`min-h-[40px] rounded-lg text-[11px] sm:text-xs font-semibold transition flex items-center justify-center gap-1 ${
            subTab === 'leaderboard' ? 'bg-zinc-800 text-amber-300' : 'text-zinc-400'
          }`}
        >
          <Trophy className="w-3.5 h-3.5" />
          <span>{t.leaderboard}</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('history')}
          className={`min-h-[40px] rounded-lg text-[11px] sm:text-xs font-semibold transition ${
            subTab === 'history' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
          }`}
        >
          {t.tradeHistory}
        </button>
      </div>

      {/* Open Positions */}
      {subTab === 'open' && (
        <div className="space-y-2">
          {closeError && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
              <span>{closeError}</span>
              <button
                type="button"
                onClick={() => setCloseError(null)}
                className="text-[10px] font-bold text-amber-300 hover:text-white shrink-0"
              >
                OK
              </button>
            </div>
          )}
          {!account || account.openTrades.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-[#0A0D12] p-6 text-center space-y-3">
              <p className="text-sm text-zinc-400">{t.noPositions}</p>
              <button
                type="button"
                onClick={() => onOpenChart()}
                className="min-h-[42px] px-4 rounded-xl bg-zinc-800 text-xs font-semibold text-white hover:bg-zinc-700"
              >
                {lang === 'ha' ? 'Je zuwa Chart' : 'Open Live Chart'}
              </button>
            </div>
          ) : (
            account.openTrades.map((tr) => {
              const pnl = tr.floatingPnlUsd ?? 0;
              const isGreen = pnl >= 0;
              return (
                <div
                  key={tr.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#0A0D12] p-3.5"
                >
                  <button
                    type="button"
                    onClick={() => onOpenChart(tr.symbol)}
                    className="min-w-0 text-left"
                  >
                    <p className="text-sm font-bold text-white">
                      {tr.symbol} ·{' '}
                      <span className={tr.side === 'BUY' ? 'text-[#089981]' : 'text-[#F23645]'}>
                        {tr.side}
                      </span>{' '}
                      <span className="font-mono text-xs text-zinc-400">{tr.lotSize} lot</span>
                    </p>
                    <p className="text-xs font-mono tabular-nums text-zinc-400">
                      Entry {tr.entryPrice} → Now {tr.currentPrice ?? tr.entryPrice}
                      {tr.stopLoss ? ` · SL ${tr.stopLoss}` : ''}
                      {tr.takeProfit ? ` · TP ${tr.takeProfit}` : ''}
                    </p>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-sm font-mono font-bold tabular-nums ${
                        isGreen ? 'text-[#089981]' : 'text-[#F23645]'
                      }`}
                    >
                      {isGreen ? '+' : ''}${pnl.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(tr);
                        setEditSL(tr.stopLoss ? String(tr.stopLoss) : '');
                        setEditTP(tr.takeProfit ? String(tr.takeProfit) : '');
                        setEditError(null);
                      }}
                      className="min-h-[38px] px-2.5 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-semibold text-amber-300 hover:bg-zinc-800"
                    >
                      SL/TP
                    </button>
                    {(() => {
                      const openedMs = Date.parse(tr.createdAt);
                      const heldSec = Number.isFinite(openedMs) ? Math.max(0, Math.floor((nowMs - openedMs) / 1000)) : 180;
                      const rem = Math.max(0, 180 - heldSec);
                      const remLabel = rem >= 60 ? `${Math.floor(rem / 60)}m ${rem % 60}s` : `${rem}s`;
                      return (
                        <button
                          type="button"
                          onClick={async () => {
                            setCloseError(null);
                            try {
                              await onCloseTrade(tr.id);
                            } catch (err) {
                              setCloseError(
                                err instanceof Error
                                  ? err.message
                                  : lang === 'ha'
                                    ? 'Ba za a iya rufe ciniki yanzu ba.'
                                    : 'Unable to close trade right now.',
                              );
                            }
                          }}
                          className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition ${
                            rem > 0
                              ? 'bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                              : 'bg-zinc-800 text-white hover:bg-zinc-700'
                          }`}
                          title={
                            rem > 0
                              ? `3-minute minimum trade hold rule (${remLabel} remaining)`
                              : t.closeTrade
                          }
                        >
                          {rem > 0 ? remLabel : t.closeTrade}
                        </button>
                      );
                    })()}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Pending Limit / Stop Orders */}
      {subTab === 'pending' && (
        <div className="space-y-2">
          {pendingOrders.length === 0 ? (
            <p className="text-sm text-zinc-400 py-6 text-center">
              {lang === 'ha'
                ? 'Babu odar Limit ko Stop da ke jira yanzu.'
                : 'No pending Limit or Stop orders active.'}
            </p>
          ) : (
            pendingOrders.map((po) => (
              <div
                key={po.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#0A0D12] p-3.5 text-xs"
              >
                <div>
                  <p className="font-bold text-white">
                    {po.symbol} · {(po.orderType || po.side).replace('_', ' ')} · {po.lotSize} lot
                  </p>
                  <p className="font-mono tabular-nums text-zinc-400">
                    Trigger @ {po.entryPrice}
                    {po.stopLoss ? ` · SL ${po.stopLoss}` : ''}
                    {po.takeProfit ? ` · TP ${po.takeProfit}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onCancelPending(po.id)}
                  className="min-h-[38px] px-3 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                >
                  {lang === 'ha' ? 'Soke' : 'Cancel'}
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Prop Firm Hall of Fame Leaderboard */}
      {subTab === 'leaderboard' && (
        <div className="space-y-2">
          {partners.length > 1 && onSelectPartner && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => onSelectPartner('all')}
                className={`min-h-[32px] px-3 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 transition ${
                  selectedPartnerId === 'all'
                    ? 'bg-[#089981] border-[#089981] text-white'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {lang === 'ha' ? 'Duka Apps' : 'All Brands'}
              </button>
              {partners.map((pt) => (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => onSelectPartner(pt.id)}
                  className={`min-h-[32px] px-3 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 transition ${
                    selectedPartnerId === pt.id
                      ? 'bg-[#089981] border-[#089981] text-white'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {pt.name}
                </button>
              ))}
            </div>
          )}
          {standings.length === 0 ? (
            <p className="text-sm text-zinc-400 py-6 text-center">
              {lang === 'ha'
                ? 'Shiga da Google kuma ka bude oda don shiga jerin masu gasar Prop Firm.'
                : 'Sign in and trade to appear on the Prop Firm leaderboard.'}
            </p>
          ) : (
            standings.map((entry, idx) => {
              const p = entry.challengePhase || 'PHASE_1';
              return (
                <div
                  key={entry.userId}
                  className="flex items-center justify-between rounded-xl border border-zinc-800 bg-[#0A0D12] p-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                        idx === 0
                          ? 'bg-amber-400 text-slate-950'
                          : idx === 1
                            ? 'bg-zinc-300 text-slate-950'
                            : idx === 2
                              ? 'bg-amber-700 text-white'
                              : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{entry.displayName}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold shrink-0 ${
                            p === 'FUNDED'
                              ? 'bg-amber-400/20 text-amber-300'
                              : p === 'BREACHED'
                                ? 'bg-[#F23645]/20 text-[#F23645]'
                                : p === 'PHASE_2'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : 'bg-[#089981]/20 text-[#089981]'
                          }`}
                        >
                          {p === 'FUNDED' ? 'FUNDED' : p === 'PHASE_2' ? 'P2' : p === 'BREACHED' ? 'OUT' : 'P1'}
                        </span>
                      </p>
                      <p className="text-[11px] text-zinc-400 font-mono tabular-nums truncate">
                        ${((entry.challengeAccountSize ?? 10000) / 1000).toFixed(0)}k · Win {entry.winRate}% ·{' '}
                        {entry.tradingDaysCount ?? 0}d
                        {entry.partnerName && partners.length > 1 ? ` · ${entry.partnerName}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono font-bold tabular-nums text-white">
                      ${entry.equityUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </p>
                    <p
                      className={`text-xs font-mono tabular-nums ${
                        entry.profitPct >= 0 ? 'text-[#089981]' : 'text-[#F23645]'
                      }`}
                    >
                      {entry.profitPct >= 0 ? '+' : ''}
                      {entry.profitPct.toFixed(2)}%
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Closed History */}
      {subTab === 'history' && (
        <div className="space-y-2">
          {!account || account.closedTrades.length === 0 ? (
            <p className="text-sm text-zinc-400 py-6 text-center">
              {lang === 'ha' ? 'Babu rufaffen ciniki tukuna.' : 'No closed trades yet.'}
            </p>
          ) : (
            account.closedTrades.map((tr) => {
              const isWin = tr.pnlUsd >= 0;
              return (
                <div
                  key={tr.id}
                  className="flex items-center justify-between rounded-xl border border-zinc-800 bg-[#0A0D12] p-3.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-zinc-100">
                      {tr.symbol} · {tr.side} · {tr.lotSize} lot
                      {tr.closeReason && tr.closeReason !== 'MANUAL' ? ` · ${tr.closeReason}` : ''}
                    </p>
                    <p className="font-mono tabular-nums text-zinc-400">
                      {tr.entryPrice} → {tr.exitPrice}
                    </p>
                  </div>
                  <span
                    className={`text-sm font-mono font-bold tabular-nums ${
                      isWin ? 'text-[#089981]' : 'text-[#F23645]'
                    }`}
                  >
                    {isWin ? '+' : ''}${tr.pnlUsd.toFixed(2)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Transparent Educational & Prop Firm Rules Notice */}
      <section className="rounded-2xl border border-zinc-800 bg-[#0A0D12] p-4 flex items-start gap-3">
        <Info className="w-4 h-4 text-[#089981] shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs text-zinc-300 leading-relaxed">
          <p className="font-semibold text-white">
            {lang === 'ha'
              ? 'Dokokin Gasar Prop Firm (Savannah)'
              : 'Prop Firm Evaluation Rules (Simulated)'}
          </p>
          <p className="text-zinc-400">
            {lang === 'ha'
              ? isOneStep
                ? `Dokokin wannan asusu: sami +${phase1TargetPct}% riba cikin a kalla kwanaki ${minDays}. Kar ka wuce ${dailyMaxPct}% asarar rana ko ${maxDdPct}% babbar asara — idan an karya doka asusun zai rufe da kansa.`
                : `Dokokin wannan asusu: Phase 1 sami +${phase1TargetPct}% riba cikin a kalla kwanaki ${minDays}. Phase 2 sami +${phase2TargetPct}% riba. Kar ka wuce ${dailyMaxPct}% asarar rana ko ${maxDdPct}% babbar asara — idan an karya doka asusun zai rufe da kansa.`
              : isOneStep
                ? `Account rules: reach +${phase1TargetPct}% profit across at least ${minDays} trading days. Never exceed ${dailyMaxPct}% daily loss or ${maxDdPct}% max drawdown — breaching automatically closes the account.`
                : `Account rules: Phase 1 reach +${phase1TargetPct}% profit across at least ${minDays} trading days. Phase 2 reach +${phase2TargetPct}%. Never exceed ${dailyMaxPct}% daily loss or ${maxDdPct}% max drawdown — breaching automatically closes the account.`}
          </p>
        </div>
      </section>

      {/* Start New Prop Firm Challenge Modal */}
      {showChallengeModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-[#0D1117] p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {lang === 'ha' ? 'Zabi Girman Asusun Prop Firm' : 'Choose Prop Firm Account Size'}
              </h3>
              <button
                type="button"
                onClick={() => setShowChallengeModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              {lang === 'ha'
                ? `Fara sabon Phase 1 tare da Target +${phase1TargetPct}%, Daily Loss ${dailyMaxPct}%, Max Drawdown ${maxDdPct}%.`
                : `Starts a fresh Phase 1 evaluation with +${phase1TargetPct}% target, ${dailyMaxPct}% daily loss, and ${maxDdPct}% max drawdown.`}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CHALLENGE_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  disabled={startingChallenge}
                  onClick={async () => {
                    setStartingChallenge(true);
                    try {
                      await onStartChallenge(sz);
                      setShowChallengeModal(false);
                    } finally {
                      setStartingChallenge(false);
                    }
                  }}
                  className={`min-h-[54px] rounded-xl border p-2.5 text-center transition ${
                    sz === accountSize
                      ? 'border-[#089981] bg-[#089981]/15 text-white'
                      : 'border-zinc-800 bg-black text-zinc-200 hover:border-zinc-600'
                  }`}
                >
                  <span className="block text-sm font-mono font-bold">${(sz / 1000).toFixed(0)}k</span>
                  <span className="block text-[10px] text-zinc-400">Target ${((sz * phase1TargetPct) / 100).toFixed(0)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit SL / TP Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-[#0D1117] p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editing.symbol} · {editing.side} {editing.lotSize} (SL / TP)
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="block text-[11px] text-amber-400">{t.stopLoss}</span>
                <input
                  type="number"
                  step="any"
                  value={editSL}
                  onChange={(e) => setEditSL(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-zinc-700 bg-black px-3 text-sm font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-sky-400">{t.takeProfit}</span>
                <input
                  type="number"
                  step="any"
                  value={editTP}
                  onChange={(e) => setEditTP(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-zinc-700 bg-black px-3 text-sm font-mono text-white"
                />
              </label>
            </div>
            {editError && <p className="text-xs text-[#F23645]">{editError}</p>}
            <button
              type="button"
              disabled={savingEdit}
              onClick={async () => {
                setSavingEdit(true);
                setEditError(null);
                try {
                  await onModifyTrade(
                    editing.id,
                    editSL ? Number(editSL) : null,
                    editTP ? Number(editTP) : null,
                  );
                  setEditing(null);
                } catch (err) {
                  setEditError(err instanceof Error ? err.message : 'Failed to update SL / TP.');
                } finally {
                  setSavingEdit(false);
                }
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#089981] text-sm font-bold text-white disabled:opacity-50"
            >
              {lang === 'ha' ? 'Sabunta SL / TP' : 'Update SL / TP'}
            </button>
          </div>
        </div>
      )}

      <p className="text-xs text-zinc-500 text-center px-2">{DISCLAIMER_TEXT[lang]}</p>
    </div>
  );
};
