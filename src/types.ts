export interface MarketQuote {
  symbol: string;
  name: string;
  nameHa: string;
  category: 'forex' | 'metals' | 'indices' | 'crypto';
  subGroup?: 'majors' | 'crosses' | 'exotics' | 'metals' | 'energy' | 'indices' | 'crypto';
  price: number;
  changeAbs: number;
  changePct: number;
  bid: number;
  ask: number;
  spreadPips: number;
  decimals: number;
  source: string;
}

export interface CandlePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface DemoTradeItem {
  id: string;
  uid: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType?: 'MARKET' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';
  lotSize: number;
  entryPrice: number;
  exitPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  pnlUsd: number;
  floatingPnlUsd?: number;
  currentPrice?: number;
  status: 'open' | 'closed' | 'pending' | 'cancelled';
  closeReason?: 'MANUAL' | 'SL' | 'TP' | 'STOP_OUT';
  createdAt: string;
  closedAt: string | null;
}

export interface WalletTransactionItem {
  id: string;
  type: 'paystack_topup' | 'vip_upgrade' | 'vtu_debit' | 'vtu_refund';
  amountNgn: number;
  status: 'success' | 'failed' | 'refunded';
  reference: string;
  description: string;
  createdAt: string;
}

export interface VtuOrderItem {
  id: string;
  requestId: string;
  serviceType: 'airtime' | 'data';
  network: string;
  phone: string;
  planLabel: string;
  amountNgn: number;
  status: 'success' | 'failed_refunded';
  providerMessage: string;
  createdAt: string;
}

export type ChallengePhase = 'PHASE_1' | 'PHASE_2' | 'FUNDED' | 'BREACHED';

export interface EquityPoint {
  time: string;
  equity: number;
}

export interface PropFirmStatus {
  accountSize: number;
  phase: ChallengePhase;
  breachReason: 'MAX_DAILY_LOSS' | 'MAX_DRAWDOWN' | null;
  profitTargetPct: number;
  profitTargetUsd: number;
  phase1TargetPct?: number;
  phase2TargetPct?: number;
  maxDailyLossPct?: number;
  maxDrawdownPct?: number;
  dailyStartEquityUsd: number;
  dailyLossLimitUsd: number;
  dailyLossUsedUsd: number;
  maxDrawdownLimitUsd: number;
  overallDrawdownUsedUsd: number;
  tradingDaysCount: number;
  minTradingDays: number;
  fundedAt: string | null;
  startedAt?: string | null;
  equityCurve: EquityPoint[];
  competitionName?: string;
  partnerName?: string;
}

export interface AccountSummary {
  uid: string;
  displayName?: string;
  loginId?: string | null;
  competitionName?: string | null;
  partnerName?: string | null;
  isPropAccount?: boolean;
  walletBalanceNgn: number;
  isVIP: boolean;
  vipPriceNgn: number;
  leverage?: number;
  demoBalanceUsd: number;
  demoEquityUsd: number;
  usedMarginUsd?: number;
  freeMarginUsd?: number;
  marginLevelPct?: number | null;
  propFirm?: PropFirmStatus;
  openTrades: DemoTradeItem[];
  pendingOrders?: DemoTradeItem[];
  closedTrades: DemoTradeItem[];
  transactions: WalletTransactionItem[];
  vtuOrders: VtuOrderItem[];
}

export interface PropFirmPartnerSummary {
  id: string;
  name: string;
  slug: string;
  loginPrefix: string;
  secretPreview: string;
  status: 'active' | 'revoked';
  defaultCompetitionName: string;
  accountsCount: number;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface PartnerFilterOption {
  id: string;
  name: string;
}

export interface IssuedPropAccountSummary {
  accountId: string;
  loginId: string;
  traderName: string;
  traderEmail: string;
  competitionName: string;
  partnerId?: string;
  partnerName?: string;
  accountSize: number;
  phase: ChallengePhase;
  status: 'active' | 'suspended';
  equityUsd: number;
  profitPct: number;
  paymentReference: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  isMirrored?: boolean;
  rules: {
    profitTargetPct: number;
    phase2TargetPct: number;
    maxDailyLossPct: number;
    maxDrawdownPct: number;
    minTradingDays: number;
  };
}

export type TradeMirrorEventAction =
  | 'OPEN_MARKET'
  | 'PENDING_PLACED'
  | 'PENDING_TRIGGERED'
  | 'MODIFY_SLTP'
  | 'CLOSE_MANUAL'
  | 'CLOSE_AUTO'
  | 'CANCEL_PENDING'
  | 'BLOCKED_SHORT_HOLD';

export interface TradeMirrorEventItem {
  id: string;
  action: TradeMirrorEventAction;
  accountId: string;
  loginId: string;
  traderName: string;
  partnerId?: string;
  partnerName?: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';
  lotSize: number;
  entryPrice: number;
  exitPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  pnlUsd: number | null;
  durationSec: number | null;
  closeReason: 'MANUAL' | 'SL' | 'TP' | 'STOP_OUT' | null;
  isMirrored: boolean;
  flaggedShortHold: boolean;
  telegramSent: boolean;
  createdAt: string;
}

export interface PropSessionState {
  token: string;
  loginId: string;
  traderName: string;
  accountSize: number;
  competitionName: string;
  partnerId?: string;
  partnerName?: string;
}

export interface CompetitionStanding {
  userId: string;
  displayName: string;
  equityUsd: number;
  profitPct: number;
  winRate: number;
  tradesCount: number;
  tradingDaysCount?: number;
  challengeAccountSize?: number;
  challengePhase?: ChallengePhase;
  partnerId?: string;
  partnerName?: string;
  isVIP: boolean;
}

export interface CourseItem {
  id: string;
  title: string;
  titleHa: string;
  description: string;
  descriptionHa: string;
  category: 'basics' | 'technical' | 'risk' | 'vip_strategy';
  level: 'beginner' | 'intermediate' | 'pro';
  youtubeId: string;
  duration: string;
  isVIP: boolean;
  order: number;
  published: boolean;
}

export interface SignalItem {
  id: string;
  pair: string;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  timeframe: string;
  analysis: string;
  analysisHa: string;
  isVIP: boolean;
  status: 'active' | 'tp_hit' | 'sl_hit' | 'closed';
  published: boolean;
}

export interface CommunityMessageItem {
  id: string;
  authorUid: string;
  authorName: string;
  authorAvatar?: string;
  authorIsVIP: boolean;
  channel: 'general' | 'hausa' | 'setups' | 'vip';
  text: string;
  imageUrl?: string;
  published: boolean;
  createdAt?: { seconds: number };
}

export interface AcademySpotItem {
  id: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  schedule: string;
  published: boolean;
}

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  photoURL?: string;
  language: 'en' | 'ha';
  role: 'student' | 'admin';
  isVIP: boolean;
  walletBalance: number;
  bio?: string;
}
