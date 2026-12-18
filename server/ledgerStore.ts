import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface WalletTransaction {
  id: string;
  uid: string;
  type: 'paystack_topup' | 'vip_upgrade' | 'vtu_debit' | 'vtu_refund';
  amountNgn: number;
  status: 'success' | 'failed' | 'refunded';
  reference: string;
  description: string;
  createdAt: string;
}

export interface VtuOrder {
  id: string;
  requestId: string;
  uid: string;
  serviceType: 'airtime' | 'data';
  network: string;
  phone: string;
  planLabel: string;
  amountNgn: number;
  status: 'success' | 'failed_refunded';
  providerMessage: string;
  createdAt: string;
}

export interface ServerDemoTrade {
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
  status: 'open' | 'closed' | 'pending' | 'cancelled';
  closeReason?: 'MANUAL' | 'SL' | 'TP' | 'STOP_OUT';
  createdAt: string;
  closedAt: string | null;
}

export type ServerChallengePhase = 'PHASE_1' | 'PHASE_2' | 'FUNDED' | 'BREACHED';

export interface ServerEquityPoint {
  time: string;
  equity: number;
}

export interface PropAccountRules {
  profitTargetPct: number;
  phase2TargetPct: number;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  minTradingDays: number;
}

export interface IssuedPropAccount {
  accountId: string;
  loginId: string;
  passwordHash: string;
  passwordSalt: string;
  traderName: string;
  traderEmail: string;
  competitionName: string;
  accountSize: number;
  paymentReference: string | null;
  status: 'active' | 'suspended';
  createdAt: string;
  lastLoginAt: string | null;
  rules: PropAccountRules;
}

export interface UserLedger {
  uid: string;
  displayName: string;
  email: string;
  walletBalanceNgn: number;
  isVIP: boolean;
  vipActivatedAt: string | null;
  leverage?: number;
  loginId?: string | null;
  competitionName?: string | null;
  isPropAccount?: boolean;
  propRules?: PropAccountRules;
  challengeAccountSize?: number;
  challengePhase?: ServerChallengePhase;
  breachReason?: 'MAX_DAILY_LOSS' | 'MAX_DRAWDOWN' | null;
  dailyStartDate?: string;
  dailyStartEquityUsd?: number;
  tradingDays?: string[];
  fundedAt?: string | null;
  equityCurve?: ServerEquityPoint[];
  demoBalanceUsd: number;
  demoTrades: ServerDemoTrade[];
  transactions: WalletTransaction[];
  vtuOrders: VtuOrder[];
}

interface PendingPaystackIntent {
  reference: string;
  uid: string;
  purpose: 'wallet_topup' | 'vip_upgrade';
  expectedAmountNgn: number;
  createdAt: string;
}

interface StoreShape {
  users: Record<string, UserLedger>;
  issuedAccounts: Record<string, IssuedPropAccount>;
  processedReferences: Record<string, boolean>;
  pendingIntents: Record<string, PendingPaystackIntent>;
}

const DATA_DIR = path.resolve(process.cwd(), '.usy_data');
const DATA_FILE = path.join(DATA_DIR, 'ledger.json');

const DEFAULT_RULES: PropAccountRules = {
  profitTargetPct: 8,
  phase2TargetPct: 5,
  maxDailyLossPct: 5,
  maxDrawdownPct: 10,
  minTradingDays: 3,
};

const DEFAULT_STORE: StoreShape = {
  users: {},
  issuedAccounts: {},
  processedReferences: {},
  pendingIntents: {},
};

let storeCache: StoreShape | null = null;

function ensureStore(): StoreShape {
  if (storeCache) return storeCache;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as StoreShape;
      storeCache = {
        users: parsed.users || {},
        issuedAccounts: parsed.issuedAccounts || {},
        processedReferences: parsed.processedReferences || {},
        pendingIntents: parsed.pendingIntents || {},
      };
      return storeCache;
    }
  } catch (err) {
    console.error('Failed to read ledger store, initializing fresh state:', err);
  }
  storeCache = structuredClone(DEFAULT_STORE);
  persistStore();
  return storeCache;
}

function persistStore() {
  if (!storeCache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(storeCache, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error('Failed to persist ledger store:', err);
  }
}

function todayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function ensurePropFirmDefaults(user: UserLedger): void {
  const size = user.challengeAccountSize && user.challengeAccountSize >= 5000 ? user.challengeAccountSize : 10000;
  if (!user.challengeAccountSize) user.challengeAccountSize = size;
  if (!user.challengePhase) user.challengePhase = 'PHASE_1';
  if (user.breachReason === undefined) user.breachReason = null;
  if (!user.dailyStartDate) user.dailyStartDate = todayUtcKey();
  if (typeof user.dailyStartEquityUsd !== 'number' || !Number.isFinite(user.dailyStartEquityUsd)) {
    user.dailyStartEquityUsd = user.demoBalanceUsd;
  }
  if (!Array.isArray(user.tradingDays)) user.tradingDays = [];
  if (user.fundedAt === undefined) user.fundedAt = null;
  if (!Array.isArray(user.equityCurve)) {
    user.equityCurve = [{ time: new Date().toISOString(), equity: user.demoBalanceUsd }];
  }
}

export function getOrCreateUserLedger(uid: string, displayName?: string, email?: string): UserLedger {
  const store = ensureStore();
  if (!store.users[uid]) {
    const today = todayUtcKey();
    store.users[uid] = {
      uid,
      displayName: displayName || 'Trader',
      email: email || '',
      walletBalanceNgn: 0,
      isVIP: email === 'usmanwadaalamin@gmail.com',
      vipActivatedAt: email === 'usmanwadaalamin@gmail.com' ? new Date().toISOString() : null,
      leverage: 100,
      challengeAccountSize: 10000,
      challengePhase: 'PHASE_1',
      breachReason: null,
      dailyStartDate: today,
      dailyStartEquityUsd: 10000,
      tradingDays: [],
      fundedAt: null,
      equityCurve: [{ time: new Date().toISOString(), equity: 10000 }],
      demoBalanceUsd: 10000,
      demoTrades: [],
      transactions: [],
      vtuOrders: [],
    };
    persistStore();
  } else {
    let changed = false;
    ensurePropFirmDefaults(store.users[uid]);
    if (displayName && store.users[uid].displayName !== displayName) {
      store.users[uid].displayName = displayName;
      changed = true;
    }
    if (email && store.users[uid].email !== email) {
      store.users[uid].email = email;
      changed = true;
    }
    if (changed) persistStore();
  }
  return store.users[uid];
}

export function savePendingPaystackIntent(intent: PendingPaystackIntent) {
  const store = ensureStore();
  store.pendingIntents[intent.reference] = intent;
  persistStore();
}

export function getPendingPaystackIntent(reference: string): PendingPaystackIntent | undefined {
  const store = ensureStore();
  return store.pendingIntents[reference];
}

export function isReferenceProcessed(reference: string): boolean {
  const store = ensureStore();
  return Boolean(store.processedReferences[reference]);
}

export function completePaystackTopup(
  uid: string,
  reference: string,
  amountNgn: number,
  displayName?: string,
  email?: string,
) {
  const store = ensureStore();
  if (store.processedReferences[reference]) {
    return getOrCreateUserLedger(uid, displayName, email);
  }
  const user = getOrCreateUserLedger(uid, displayName, email);
  user.walletBalanceNgn = Number((user.walletBalanceNgn + amountNgn).toFixed(2));
  user.transactions.unshift({
    id: crypto.randomUUID(),
    uid,
    type: 'paystack_topup',
    amountNgn,
    status: 'success',
    reference,
    description: `Paystack wallet funding (NGN ${amountNgn.toLocaleString()})`,
    createdAt: new Date().toISOString(),
  });
  store.processedReferences[reference] = true;
  delete store.pendingIntents[reference];
  persistStore();
  return user;
}

export function completePaystackVipUpgrade(
  uid: string,
  reference: string,
  amountNgn: number,
  displayName?: string,
  email?: string,
) {
  const store = ensureStore();
  if (store.processedReferences[reference]) {
    return getOrCreateUserLedger(uid, displayName, email);
  }
  const user = getOrCreateUserLedger(uid, displayName, email);
  user.isVIP = true;
  user.vipActivatedAt = new Date().toISOString();
  user.transactions.unshift({
    id: crypto.randomUUID(),
    uid,
    type: 'vip_upgrade',
    amountNgn,
    status: 'success',
    reference,
    description: 'Usy FX Academy VIP Mentorship Access',
    createdAt: new Date().toISOString(),
  });
  store.processedReferences[reference] = true;
  delete store.pendingIntents[reference];
  persistStore();
  return user;
}

export function debitWalletForVtu(
  uid: string,
  amountNgn: number,
  requestId: string,
  description: string,
): { ok: true; balance: number } | { ok: false; error: string } {
  const user = getOrCreateUserLedger(uid);
  if (user.walletBalanceNgn < amountNgn) {
    return { ok: false, error: 'Insufficient NGN wallet balance' };
  }
  user.walletBalanceNgn = Number((user.walletBalanceNgn - amountNgn).toFixed(2));
  user.transactions.unshift({
    id: crypto.randomUUID(),
    uid,
    type: 'vtu_debit',
    amountNgn,
    status: 'success',
    reference: requestId,
    description,
    createdAt: new Date().toISOString(),
  });
  persistStore();
  return { ok: true, balance: user.walletBalanceNgn };
}

export function recordVtuResultAndRefundIfFailed(
  uid: string,
  order: VtuOrder,
) {
  const user = getOrCreateUserLedger(uid);
  if (order.status === 'failed_refunded') {
    user.walletBalanceNgn = Number((user.walletBalanceNgn + order.amountNgn).toFixed(2));
    user.transactions.unshift({
      id: crypto.randomUUID(),
      uid,
      type: 'vtu_refund',
      amountNgn: order.amountNgn,
      status: 'refunded',
      reference: `REFUND-${order.requestId}`,
      description: `Auto-refund for failed ${order.network} ${order.serviceType} (${order.phone})`,
      createdAt: new Date().toISOString(),
    });
  }
  user.vtuOrders.unshift(order);
  if (user.vtuOrders.length > 50) user.vtuOrders = user.vtuOrders.slice(0, 50);
  if (user.transactions.length > 80) user.transactions = user.transactions.slice(0, 80);
  persistStore();
  return user;
}

export function computeRequiredMarginUsd(
  symbol: string,
  lotSize: number,
  price: number,
  leverage = 100,
): number {
  const safeLev = Math.max(10, leverage || 100);
  const safePx = Math.max(0.0001, price);
  let notionalUsd = lotSize * 100000 * safePx;
  if (symbol === 'BTC/USD') notionalUsd = lotSize * 1 * safePx;
  else if (symbol === 'XAU/USD') notionalUsd = lotSize * 100 * safePx;
  else if (symbol === 'USD/JPY') notionalUsd = lotSize * 100000;
  else if (symbol === 'USD/NGN') notionalUsd = lotSize * 10000;
  return Number((notionalUsd / safeLev).toFixed(2));
}

export function setAccountLeverage(uid: string, leverage: number): UserLedger {
  const user = getOrCreateUserLedger(uid);
  user.leverage = [50, 100, 200, 500].includes(leverage) ? leverage : 100;
  persistStore();
  return user;
}

export function addDemoTrade(
  uid: string,
  trade: Omit<
    ServerDemoTrade,
    'id' | 'uid' | 'exitPrice' | 'pnlUsd' | 'status' | 'createdAt' | 'closedAt'
  > & { status?: 'open' | 'pending' },
  displayName?: string,
  email?: string,
): ServerDemoTrade {
  const user = getOrCreateUserLedger(uid, displayName, email);
  const newTrade: ServerDemoTrade = {
    id: crypto.randomUUID(),
    uid,
    symbol: trade.symbol,
    side: trade.side,
    orderType: trade.orderType || 'MARKET',
    lotSize: trade.lotSize,
    entryPrice: trade.entryPrice,
    exitPrice: null,
    stopLoss: trade.stopLoss,
    takeProfit: trade.takeProfit,
    pnlUsd: 0,
    status: trade.status || 'open',
    createdAt: new Date().toISOString(),
    closedAt: null,
  };
  user.demoTrades.unshift(newTrade);
  if (newTrade.status === 'open') {
    ensurePropFirmDefaults(user);
    const today = todayUtcKey();
    if (!user.tradingDays!.includes(today)) {
      user.tradingDays!.push(today);
    }
  }
  persistStore();
  return newTrade;
}

export function modifyDemoTradeLevels(
  uid: string,
  tradeId: string,
  stopLoss: number | null,
  takeProfit: number | null,
): ServerDemoTrade | null {
  const user = getOrCreateUserLedger(uid);
  const trade = user.demoTrades.find(
    (t) => t.id === tradeId && (t.status === 'open' || t.status === 'pending'),
  );
  if (!trade) return null;
  trade.stopLoss = stopLoss && stopLoss > 0 ? stopLoss : null;
  trade.takeProfit = takeProfit && takeProfit > 0 ? takeProfit : null;
  persistStore();
  return trade;
}

export function cancelPendingTrade(uid: string, tradeId: string): boolean {
  const user = getOrCreateUserLedger(uid);
  const trade = user.demoTrades.find((t) => t.id === tradeId && t.status === 'pending');
  if (!trade) return false;
  trade.status = 'cancelled';
  trade.closedAt = new Date().toISOString();
  persistStore();
  return true;
}

export function closeDemoTrade(
  uid: string,
  tradeId: string,
  exitPrice: number,
  pnlUsd: number,
  closeReason: 'MANUAL' | 'SL' | 'TP' | 'STOP_OUT' = 'MANUAL',
): ServerDemoTrade | null {
  const user = getOrCreateUserLedger(uid);
  const trade = user.demoTrades.find((t) => t.id === tradeId && t.status === 'open');
  if (!trade) return null;
  trade.exitPrice = exitPrice;
  trade.pnlUsd = Number(pnlUsd.toFixed(2));
  trade.status = 'closed';
  trade.closeReason = closeReason;
  trade.closedAt = new Date().toISOString();
  user.demoBalanceUsd = Number(Math.max(0, user.demoBalanceUsd + trade.pnlUsd).toFixed(2));
  ensurePropFirmDefaults(user);
  user.equityCurve!.push({ time: new Date().toISOString(), equity: user.demoBalanceUsd });
  if (user.equityCurve!.length > 40) user.equityCurve = user.equityCurve!.slice(-40);
  persistStore();
  return trade;
}

export const ALLOWED_CHALLENGE_SIZES = [5000, 10000, 25000, 50000, 100000] as const;

export function getPropFirmStatus(user: UserLedger, currentEquityUsd: number) {
  ensurePropFirmDefaults(user);
  const rules = user.propRules || DEFAULT_RULES;
  const accountSize = user.challengeAccountSize || 10000;
  const phase = user.challengePhase || 'PHASE_1';
  const profitTargetPct =
    phase === 'PHASE_1' ? rules.profitTargetPct : phase === 'PHASE_2' ? rules.phase2TargetPct : 0;
  const profitTargetUsd = Number(((accountSize * profitTargetPct) / 100).toFixed(2));
  const dailyStartEquityUsd = user.dailyStartEquityUsd ?? accountSize;
  const dailyLossLimitUsd = Number(((accountSize * rules.maxDailyLossPct) / 100).toFixed(2));
  const dailyLossUsedUsd = Number(Math.max(0, dailyStartEquityUsd - currentEquityUsd).toFixed(2));
  const maxDrawdownLimitUsd = Number(((accountSize * rules.maxDrawdownPct) / 100).toFixed(2));
  const overallDrawdownUsedUsd = Number(Math.max(0, accountSize - currentEquityUsd).toFixed(2));
  const tradingDaysCount = Array.isArray(user.tradingDays) ? user.tradingDays.length : 0;
  const minTradingDays = rules.minTradingDays;
  return {
    accountSize,
    phase,
    breachReason: user.breachReason || null,
    profitTargetPct,
    profitTargetUsd,
    dailyStartEquityUsd: Number(dailyStartEquityUsd.toFixed(2)),
    dailyLossLimitUsd,
    dailyLossUsedUsd,
    maxDrawdownLimitUsd,
    overallDrawdownUsedUsd,
    tradingDaysCount,
    minTradingDays,
    fundedAt: user.fundedAt || null,
    equityCurve: (user.equityCurve || []).slice(-30),
    competitionName: user.competitionName || undefined,
  };
}

function liquidateAllOpenPositions(
  user: UserLedger,
  quoteMap: Record<string, { bid: number; ask: number; price: number }>,
  reason: 'STOP_OUT',
): void {
  const nowIso = new Date().toISOString();
  for (const tr of user.demoTrades) {
    if (tr.status === 'pending') {
      tr.status = 'cancelled';
      tr.closedAt = nowIso;
      continue;
    }
    if (tr.status !== 'open') continue;
    const q = quoteMap[tr.symbol];
    const exitPx = q ? (tr.side === 'BUY' ? q.bid : q.ask) : tr.entryPrice;
    const pnl = computeTradePnlUsd(tr.symbol, tr.side, tr.lotSize, tr.entryPrice, exitPx);
    tr.exitPrice = exitPx;
    tr.pnlUsd = Number(pnl.toFixed(2));
    tr.status = 'closed';
    tr.closeReason = reason;
    tr.closedAt = nowIso;
    user.demoBalanceUsd = Number(Math.max(0, user.demoBalanceUsd + tr.pnlUsd).toFixed(2));
  }
}

export function evaluateMarketTriggers(
  quoteMap: Record<string, { bid: number; ask: number; price: number }>,
): void {
  const store = ensureStore();
  let mutated = false;
  const today = todayUtcKey();

  for (const user of Object.values(store.users)) {
    ensurePropFirmDefaults(user);
    const leverage = user.leverage || 100;

    // Skip execution checks for already breached accounts
    if (user.challengePhase === 'BREACHED') continue;

    // 1. Trigger pending Limit/Stop orders
    for (const tr of user.demoTrades) {
      if (tr.status !== 'pending') continue;
      const q = quoteMap[tr.symbol];
      if (!q) continue;

      let triggered = false;
      let fillPrice = tr.entryPrice;
      if (tr.orderType === 'BUY_LIMIT' && q.ask <= tr.entryPrice) {
        triggered = true;
        fillPrice = q.ask;
      } else if (tr.orderType === 'BUY_STOP' && q.ask >= tr.entryPrice) {
        triggered = true;
        fillPrice = q.ask;
      } else if (tr.orderType === 'SELL_LIMIT' && q.bid >= tr.entryPrice) {
        triggered = true;
        fillPrice = q.bid;
      } else if (tr.orderType === 'SELL_STOP' && q.bid <= tr.entryPrice) {
        triggered = true;
        fillPrice = q.bid;
      }

      if (triggered) {
        const usedMargin = user.demoTrades
          .filter((t) => t.status === 'open')
          .reduce((s, t) => s + computeRequiredMarginUsd(t.symbol, t.lotSize, t.entryPrice, leverage), 0);
        const reqMargin = computeRequiredMarginUsd(tr.symbol, tr.lotSize, fillPrice, leverage);
        if (user.demoBalanceUsd - usedMargin >= reqMargin) {
          tr.status = 'open';
          tr.entryPrice = fillPrice;
          if (!user.tradingDays!.includes(today)) {
            user.tradingDays!.push(today);
          }
          mutated = true;
        }
      }
    }

    // 2. Auto-close open trades on Stop Loss / Take Profit
    for (const tr of user.demoTrades) {
      if (tr.status !== 'open') continue;
      const q = quoteMap[tr.symbol];
      if (!q) continue;

      const checkPx = tr.side === 'BUY' ? q.bid : q.ask;
      let reason: 'SL' | 'TP' | null = null;
      let exitPx = checkPx;

      if (tr.side === 'BUY') {
        if (tr.stopLoss && checkPx <= tr.stopLoss) {
          reason = 'SL';
          exitPx = tr.stopLoss;
        } else if (tr.takeProfit && checkPx >= tr.takeProfit) {
          reason = 'TP';
          exitPx = tr.takeProfit;
        }
      } else {
        if (tr.stopLoss && checkPx >= tr.stopLoss) {
          reason = 'SL';
          exitPx = tr.stopLoss;
        } else if (tr.takeProfit && checkPx <= tr.takeProfit) {
          reason = 'TP';
          exitPx = tr.takeProfit;
        }
      }

      if (reason) {
        const pnl = computeTradePnlUsd(tr.symbol, tr.side, tr.lotSize, tr.entryPrice, exitPx);
        tr.exitPrice = exitPx;
        tr.pnlUsd = Number(pnl.toFixed(2));
        tr.status = 'closed';
        tr.closeReason = reason;
        tr.closedAt = new Date().toISOString();
        user.demoBalanceUsd = Number(Math.max(0, user.demoBalanceUsd + tr.pnlUsd).toFixed(2));
        user.equityCurve!.push({ time: new Date().toISOString(), equity: user.demoBalanceUsd });
        if (user.equityCurve!.length > 40) user.equityCurve = user.equityCurve!.slice(-40);
        mutated = true;
      }
    }

    // 3. Evaluate Prop Firm UTC daily rollover, drawdown breach & phase promotion
    let floating = 0;
    for (const tr of user.demoTrades) {
      if (tr.status !== 'open') continue;
      const q = quoteMap[tr.symbol];
      const cur = q ? (tr.side === 'BUY' ? q.bid : q.ask) : tr.entryPrice;
      floating += computeTradePnlUsd(tr.symbol, tr.side, tr.lotSize, tr.entryPrice, cur);
    }
    const equity = Number((user.demoBalanceUsd + floating).toFixed(2));
    const accountSize = user.challengeAccountSize || 10000;

    if (user.dailyStartDate !== today) {
      user.dailyStartDate = today;
      user.dailyStartEquityUsd = equity;
      mutated = true;
    }

    const rules = user.propRules || DEFAULT_RULES;
    const dailyLossLimit = (accountSize * rules.maxDailyLossPct) / 100;
    const maxDrawdownLimit = (accountSize * rules.maxDrawdownPct) / 100;
    const dailyLossUsed = (user.dailyStartEquityUsd ?? accountSize) - equity;
    const overallDrawdownUsed = accountSize - equity;

    if (dailyLossUsed >= dailyLossLimit) {
      liquidateAllOpenPositions(user, quoteMap, 'STOP_OUT');
      user.challengePhase = 'BREACHED';
      user.breachReason = 'MAX_DAILY_LOSS';
      user.equityCurve!.push({ time: new Date().toISOString(), equity: user.demoBalanceUsd });
      mutated = true;
      continue;
    }
    if (overallDrawdownUsed >= maxDrawdownLimit) {
      liquidateAllOpenPositions(user, quoteMap, 'STOP_OUT');
      user.challengePhase = 'BREACHED';
      user.breachReason = 'MAX_DRAWDOWN';
      user.equityCurve!.push({ time: new Date().toISOString(), equity: user.demoBalanceUsd });
      mutated = true;
      continue;
    }

    const profitPct = ((equity - accountSize) / accountSize) * 100;
    const daysCount = user.tradingDays?.length || 0;

    if (
      user.challengePhase === 'PHASE_1' &&
      profitPct >= rules.profitTargetPct &&
      daysCount >= rules.minTradingDays
    ) {
      if (rules.phase2TargetPct <= 0) {
        user.challengePhase = 'FUNDED';
        user.fundedAt = new Date().toISOString();
        user.equityCurve!.push({ time: new Date().toISOString(), equity });
      } else {
        liquidateAllOpenPositions(user, quoteMap, 'STOP_OUT');
        user.challengePhase = 'PHASE_2';
        user.demoBalanceUsd = accountSize;
        user.dailyStartEquityUsd = accountSize;
        user.dailyStartDate = today;
        user.tradingDays = [];
        user.equityCurve = [{ time: new Date().toISOString(), equity: accountSize }];
      }
      mutated = true;
    } else if (
      user.challengePhase === 'PHASE_2' &&
      profitPct >= rules.phase2TargetPct &&
      daysCount >= rules.minTradingDays
    ) {
      user.challengePhase = 'FUNDED';
      user.fundedAt = new Date().toISOString();
      user.equityCurve!.push({ time: new Date().toISOString(), equity });
      mutated = true;
    }
  }

  if (mutated) {
    persistStore();
  }
}

export function startPropFirmChallenge(uid: string, requestedSize?: number): UserLedger {
  const user = getOrCreateUserLedger(uid);
  const size =
    requestedSize && (ALLOWED_CHALLENGE_SIZES as readonly number[]).includes(requestedSize)
      ? requestedSize
      : user.challengeAccountSize || 10000;
  const nowIso = new Date().toISOString();
  user.challengeAccountSize = size;
  user.challengePhase = 'PHASE_1';
  user.breachReason = null;
  user.dailyStartDate = todayUtcKey();
  user.dailyStartEquityUsd = size;
  user.tradingDays = [];
  user.fundedAt = null;
  user.equityCurve = [{ time: nowIso, equity: size }];
  user.demoBalanceUsd = size;
  user.demoTrades = [];
  persistStore();
  return user;
}

export function resetDemoAccount(uid: string): UserLedger {
  return startPropFirmChallenge(uid);
}

const PHASE_RANK: Record<ServerChallengePhase, number> = {
  FUNDED: 3,
  PHASE_2: 2,
  PHASE_1: 1,
  BREACHED: 0,
};

export function getServerCompetitionStandings(
  liveQuotes: Record<string, { bid: number; ask: number; price: number }>,
) {
  const store = ensureStore();
  const entries = Object.values(store.users).map((u) => {
    ensurePropFirmDefaults(u);
    const size = u.challengeAccountSize || 10000;
    const phase = u.challengePhase || 'PHASE_1';
    let floating = 0;
    let closedWins = 0;
    let closedCount = 0;
    for (const t of u.demoTrades) {
      if (t.status === 'open') {
        const q = liveQuotes[t.symbol];
        const px = q ? (t.side === 'BUY' ? q.bid : q.ask) : t.entryPrice;
        floating += computeTradePnlUsd(t.symbol, t.side, t.lotSize, t.entryPrice, px);
      } else if (t.status === 'closed') {
        closedCount += 1;
        if (t.pnlUsd > 0) closedWins += 1;
      }
    }
    const equityUsd = Number((u.demoBalanceUsd + floating).toFixed(2));
    const profitPct = Number((((equityUsd - size) / size) * 100).toFixed(2));
    const winRate = closedCount > 0 ? Math.round((closedWins / closedCount) * 100) : 0;
    return {
      userId: u.uid,
      displayName: u.displayName || 'Trader',
      equityUsd,
      profitPct,
      winRate,
      tradesCount: u.demoTrades.filter((t) => t.status === 'open' || t.status === 'closed').length,
      tradingDaysCount: u.tradingDays?.length || 0,
      challengeAccountSize: size,
      challengePhase: phase,
      isVIP: u.isVIP,
    };
  });

  entries.sort((a, b) => {
    const rankDiff = (PHASE_RANK[b.challengePhase] || 0) - (PHASE_RANK[a.challengePhase] || 0);
    if (rankDiff !== 0) return rankDiff;
    return b.profitPct - a.profitPct;
  });
  return entries.slice(0, 25);
}

export function computeTradePnlUsd(
  symbol: string,
  side: 'BUY' | 'SELL',
  lotSize: number,
  entryPrice: number,
  currentPrice: number,
): number {
  const diff = side === 'BUY' ? currentPrice - entryPrice : entryPrice - currentPrice;
  if (symbol === 'BTC/USD') {
    return Number((diff * lotSize * 1).toFixed(2));
  }
  if (symbol === 'XAU/USD') {
    return Number((diff * lotSize * 100).toFixed(2));
  }
  if (symbol === 'USD/JPY') {
    return Number(((diff / currentPrice) * lotSize * 100000).toFixed(2));
  }
  if (symbol === 'USD/NGN') {
    return Number(((diff / currentPrice) * lotSize * 10000).toFixed(2));
  }
  // Standard XXX/USD pairs (EUR/USD, GBP/USD, AUD/USD)
  return Number((diff * lotSize * 100000).toFixed(2));
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function generateLoginId(existing: Record<string, IssuedPropAccount>): string {
  for (let i = 0; i < 20; i += 1) {
    const digits = crypto.randomInt(100000, 999999);
    const id = `UFX-${digits}`;
    if (!existing[id]) return id;
  }
  return `UFX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 10; i += 1) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

export interface IssuePropAccountInput {
  accountSize: number;
  traderName?: string;
  traderEmail?: string;
  competitionName?: string;
  paymentReference?: string | null;
  customPassword?: string;
  rules?: Partial<PropAccountRules>;
}

export function issuePropFirmAccount(input: IssuePropAccountInput): {
  alreadyProvisioned: boolean;
  loginId: string;
  password: string | null;
  account: IssuedPropAccount;
} {
  const store = ensureStore();
  const cleanRef =
    typeof input.paymentReference === 'string' && input.paymentReference.trim()
      ? input.paymentReference.trim().slice(0, 100)
      : null;

  if (cleanRef) {
    const existing = Object.values(store.issuedAccounts).find(
      (a) => a.paymentReference === cleanRef,
    );
    if (existing) {
      return {
        alreadyProvisioned: true,
        loginId: existing.loginId,
        password: null,
        account: existing,
      };
    }
  }

  const size = Math.round(Number(input.accountSize));
  const safeSize = Number.isFinite(size) && size >= 1000 && size <= 500000 ? size : 10000;
  const rules: PropAccountRules = {
    profitTargetPct: clampNum(input.rules?.profitTargetPct, 1, 50, DEFAULT_RULES.profitTargetPct),
    phase2TargetPct: clampNum(input.rules?.phase2TargetPct, 0, 50, DEFAULT_RULES.phase2TargetPct),
    maxDailyLossPct: clampNum(input.rules?.maxDailyLossPct, 1, 20, DEFAULT_RULES.maxDailyLossPct),
    maxDrawdownPct: clampNum(input.rules?.maxDrawdownPct, 2, 30, DEFAULT_RULES.maxDrawdownPct),
    minTradingDays: Math.round(clampNum(input.rules?.minTradingDays, 0, 30, DEFAULT_RULES.minTradingDays)),
  };

  const loginId = generateLoginId(store.issuedAccounts);
  const plainPassword =
    typeof input.customPassword === 'string' && input.customPassword.trim().length >= 6
      ? input.customPassword.trim().slice(0, 64)
      : generateStrongPassword();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasswordScrypt(plainPassword, salt);
  const accountId = `prop_${loginId.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const nowIso = new Date().toISOString();
  const traderName = (input.traderName || 'Competition Trader').trim().slice(0, 80) || 'Competition Trader';
  const traderEmail = (input.traderEmail || '').trim().slice(0, 160);
  const competitionName = (input.competitionName || 'Usy FX Competition').trim().slice(0, 80) || 'Usy FX Competition';

  const issued: IssuedPropAccount = {
    accountId,
    loginId,
    passwordHash: hash,
    passwordSalt: salt,
    traderName,
    traderEmail,
    competitionName,
    accountSize: safeSize,
    paymentReference: cleanRef,
    status: 'active',
    createdAt: nowIso,
    lastLoginAt: null,
    rules,
  };

  store.issuedAccounts[loginId] = issued;
  store.users[accountId] = {
    uid: accountId,
    displayName: `${traderName} (${loginId})`,
    email: traderEmail,
    walletBalanceNgn: 0,
    isVIP: true,
    vipActivatedAt: nowIso,
    leverage: 100,
    loginId,
    competitionName,
    isPropAccount: true,
    propRules: rules,
    challengeAccountSize: safeSize,
    challengePhase: 'PHASE_1',
    breachReason: null,
    dailyStartDate: todayUtcKey(),
    dailyStartEquityUsd: safeSize,
    tradingDays: [],
    fundedAt: null,
    equityCurve: [{ time: nowIso, equity: safeSize }],
    demoBalanceUsd: safeSize,
    demoTrades: [],
    transactions: [],
    vtuOrders: [],
  };

  persistStore();
  return {
    alreadyProvisioned: false,
    loginId,
    password: plainPassword,
    account: issued,
  };
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function verifyPropFirmCredentials(
  loginIdRaw: string,
  passwordRaw: string,
): { ok: true; account: IssuedPropAccount } | { ok: false; error: string; statusCode: number } {
  const store = ensureStore();
  const key = loginIdRaw.trim().toUpperCase();
  const acct = store.issuedAccounts[key];
  if (!acct) {
    return { ok: false, error: 'Invalid Login ID or Password.', statusCode: 401 };
  }
  const candidate = Buffer.from(hashPasswordScrypt(passwordRaw, acct.passwordSalt), 'hex');
  const stored = Buffer.from(acct.passwordHash, 'hex');
  if (candidate.length !== stored.length || !crypto.timingSafeEqual(candidate, stored)) {
    return { ok: false, error: 'Invalid Login ID or Password.', statusCode: 401 };
  }
  if (acct.status === 'suspended') {
    return { ok: false, error: 'This competition account is currently suspended.', statusCode: 403 };
  }
  acct.lastLoginAt = new Date().toISOString();
  persistStore();
  return { ok: true, account: acct };
}

export function getIssuedPropFirmAccountById(accountId: string): IssuedPropAccount | null {
  const store = ensureStore();
  return Object.values(store.issuedAccounts).find((a) => a.accountId === accountId) || null;
}

export function listIssuedPropFirmAccounts(
  liveQuotes: Record<string, { bid: number; ask: number; price: number }>,
) {
  const store = ensureStore();
  return Object.values(store.issuedAccounts)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((a) => {
      const ledger = store.users[a.accountId];
      let floating = 0;
      if (ledger) {
        for (const tr of ledger.demoTrades) {
          if (tr.status !== 'open') continue;
          const q = liveQuotes[tr.symbol];
          const px = q ? (tr.side === 'BUY' ? q.bid : q.ask) : tr.entryPrice;
          floating += computeTradePnlUsd(tr.symbol, tr.side, tr.lotSize, tr.entryPrice, px);
        }
      }
      const equityUsd = ledger ? Number((ledger.demoBalanceUsd + floating).toFixed(2)) : a.accountSize;
      const profitPct = Number((((equityUsd - a.accountSize) / a.accountSize) * 100).toFixed(2));
      return {
        accountId: a.accountId,
        loginId: a.loginId,
        traderName: a.traderName,
        traderEmail: a.traderEmail,
        competitionName: a.competitionName,
        accountSize: a.accountSize,
        phase: ledger?.challengePhase || 'PHASE_1',
        status: a.status,
        equityUsd,
        profitPct,
        paymentReference: a.paymentReference,
        createdAt: a.createdAt,
        lastLoginAt: a.lastLoginAt,
        rules: a.rules,
      };
    });
}

export function updateIssuedPropFirmAccountStatus(
  loginIdRaw: string,
  action: 'suspend' | 'activate' | 'reset',
): { ok: true } | { ok: false; error: string } {
  const store = ensureStore();
  const key = loginIdRaw.trim().toUpperCase();
  const acct = store.issuedAccounts[key];
  if (!acct) {
    return { ok: false, error: 'Account not found.' };
  }
  if (action === 'suspend') {
    acct.status = 'suspended';
  } else if (action === 'activate') {
    acct.status = 'active';
  } else if (action === 'reset') {
    const ledger = store.users[acct.accountId];
    if (ledger) {
      const nowIso = new Date().toISOString();
      ledger.challengePhase = 'PHASE_1';
      ledger.breachReason = null;
      ledger.dailyStartDate = todayUtcKey();
      ledger.dailyStartEquityUsd = acct.accountSize;
      ledger.tradingDays = [];
      ledger.fundedAt = null;
      ledger.equityCurve = [{ time: nowIso, equity: acct.accountSize }];
      ledger.demoBalanceUsd = acct.accountSize;
      ledger.demoTrades = [];
    }
    acct.status = 'active';
  }
  persistStore();
  return { ok: true };
}

