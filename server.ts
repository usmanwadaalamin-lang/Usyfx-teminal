import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getAdminAuth } from './server/firebaseAdmin.ts';
import {
  DEFAULT_PARTNER_ID,
  DEFAULT_PARTNER_NAME,
  MIN_TRADE_HOLD_SECONDS,
  type TradeMirrorEvent,
  addDemoTrade,
  authenticatePropFirmPartnerSecret,
  cancelPendingTrade,
  closeDemoTrade,
  computeRequiredMarginUsd,
  computeTradePnlUsd,
  createPropFirmPartner,
  drainAutoMirrorEvents,
  evaluateMarketTriggers,
  findIssuedAccountByPaymentRefFromFirestore,
  flushLedgerWrites,
  getIssuedPropFirmAccountById,
  getOrCreateUserLedger,
  getPropFirmStatus,
  getServerCompetitionStandings,
  getStorageStatus,
  hasAnyActivePartner,
  initLedgerStore,
  issuePropFirmAccount,
  listIssuedPropFirmAccounts,
  listPartnerFilterOptions,
  listPropFirmPartners,
  listTradeMirrorEvents,
  markTradeEventTelegramSent,
  modifyDemoTradeLevels,
  recordTradeMirrorEvent,
  refreshIssuedAccountFromFirestore,
  resetDemoAccount,
  rotatePropFirmPartnerSecret,
  setAccountLeverage,
  setIssuedPropFirmAccountMirrored,
  setPropFirmPartnerStatus,
  startPropFirmChallenge,
  updateIssuedPropFirmAccountStatus,
  verifyPropFirmCredentials,
} from './server/ledgerStore.ts';
import { getLiveMarketQuotes, getSymbolCandles } from './server/marketService.ts';
import {
  isTelegramConfigured,
  sendTelegramRawMessage,
  sendTelegramTradeAlert,
} from './server/telegramAlert.ts';

function dispatchTelegramIfMirrored(ev: TradeMirrorEvent): void {
  if (!ev.isMirrored || !isTelegramConfigured()) return;
  void sendTelegramTradeAlert(ev)
    .then((result) => {
      if (result.sent) {
        markTradeEventTelegramSent(ev.id);
        void flushLedgerWrites().catch((err) => {
          console.error('Failed to persist telegramSent flag:', err);
        });
      }
    })
    .catch((err) => {
      console.error('Telegram dispatch error:', err);
    });
}

function flushAutoMirrorEvents(): void {
  const events = drainAutoMirrorEvents();
  for (const ev of events) {
    dispatchTelegramIfMirrored(ev);
  }
}

const ADMIN_EMAIL = 'usmanwadaalamin@gmail.com';
const CONFIGURED_SESSION_SECRET = (process.env.PROPFIRM_SESSION_SECRET || '').trim();
if (!CONFIGURED_SESSION_SECRET) {
  console.warn(
    '[Auth] PROPFIRM_SESSION_SECRET is not set. Using a temporary in-memory key; active UFX-XXXXXX login sessions will reset after server restarts. Set PROPFIRM_SESSION_SECRET in your environment.',
  );
}
const SESSION_SIGNING_KEY =
  CONFIGURED_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const PROP_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_RATE_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function signPropSessionToken(accountId: string, loginId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ accountId, loginId, exp: Date.now() + PROP_SESSION_TTL_MS }),
    'utf-8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  return `ufx.${payload}.${sig}`;
}

function verifyPropSessionToken(token: string): { accountId: string; loginId: string } | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'ufx') return null;
  const [, payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      accountId?: string;
      loginId?: string;
      exp?: number;
    };
    if (
      typeof parsed.accountId !== 'string' ||
      typeof parsed.loginId !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return { accountId: parsed.accountId, loginId: parsed.loginId };
  } catch {
    return null;
  }
}

function safeSecretEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= LOGIN_MAX_ATTEMPTS) return false;
  entry.count += 1;
  return true;
}

// In dev preview, bind strictly to port 3000 so a host proxy exporting PORT=8080 doesn't collide;
// in production (e.g. Render), honor process.env.PORT.
const PORT =
  process.env.NODE_ENV === 'production' ? Number(process.env.PORT) || 3000 : 3000;

interface AuthedUser {
  uid: string;
  email: string;
  name: string;
  isPropAccount?: boolean;
  loginId?: string;
  competitionName?: string;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const rawToken = match[1].trim();
  if (rawToken.startsWith('ufx.')) {
    const verified = verifyPropSessionToken(rawToken);
    if (!verified) {
      res.status(401).json({ error: 'Competition session expired. Please log in again.' });
      return;
    }
    const issued = getIssuedPropFirmAccountById(verified.accountId);
    if (!issued || issued.status === 'suspended') {
      res.status(403).json({ error: 'Competition account is unavailable or suspended.' });
      return;
    }
    req.user = {
      uid: issued.accountId,
      email: issued.traderEmail || '',
      name: `${issued.traderName} (${issued.loginId})`,
      isPropAccount: true,
      loginId: issued.loginId,
      competitionName: issued.competitionName,
    };
    next();
    return;
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(rawToken);
    req.user = {
      uid: decoded.uid,
      email: decoded.email || '',
      name: (decoded.name as string | undefined) || decoded.email?.split('@')[0] || 'Trader',
    };
    next();
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'unknown';
    console.error(`Firebase token verification failed (code=${code})`);
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
}

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match || match[1].trim().startsWith('ufx.')) {
    res.status(401).json({ error: 'Admin Google sign-in required.' });
    return;
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(match[1].trim());
    if (decoded.email !== ADMIN_EMAIL) {
      res.status(403).json({ error: 'Admin access denied.' });
      return;
    }
    req.user = {
      uid: decoded.uid,
      email: decoded.email || '',
      name: (decoded.name as string | undefined) || 'Admin',
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid admin session.' });
  }
}

async function startServer() {
  await initLedgerStore();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const storage = getStorageStatus();
    res.json({
      ok: true,
      brand: 'Usy FX Academy',
      mode: 'trading-no-api-keys',
      storage: storage.mode,
      sessionSecretConfigured: Boolean(CONFIGURED_SESSION_SECRET),
    });
  });

  // Live TradingView-Synced Market Quotes & Candles (No API key required)
  app.get('/api/market/quotes', async (_req, res) => {
    try {
      const quotes = await getLiveMarketQuotes();
      const qMap = Object.fromEntries(
        quotes.map((q) => [q.symbol, { bid: q.bid, ask: q.ask, price: q.price }]),
      );
      evaluateMarketTriggers(qMap);
      flushAutoMirrorEvents();
      res.json({ quotes, timestamp: Date.now() });
    } catch (err) {
      console.error('Market quotes error:', err);
      res.status(500).json({ error: 'Unable to fetch market quotes' });
    }
  });

  app.get('/api/market/candles', async (req, res) => {
    const symbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'EUR/USD';
    const timeframe = typeof req.query.timeframe === 'string' ? req.query.timeframe : '5m';
    try {
      const candles = await getSymbolCandles(symbol, timeframe);
      res.json({ symbol, timeframe, candles });
    } catch (err) {
      console.error('Market candles error:', err);
      res.status(500).json({ error: 'Unable to fetch chart candles' });
    }
  });

  // Authenticated Live-Market Account & Competition Ledger
  app.get('/api/account/summary', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = req.user!;
      const quotes = await getLiveMarketQuotes();
      const qMap = Object.fromEntries(
        quotes.map((q) => [q.symbol, { bid: q.bid, ask: q.ask, price: q.price }]),
      );
      evaluateMarketTriggers(qMap);
      flushAutoMirrorEvents();

      const ledger = getOrCreateUserLedger(user.uid, user.name, user.email);
      const quoteMap = Object.fromEntries(quotes.map((q) => [q.symbol, q]));
      const leverage = ledger.leverage || 100;

      const openTrades = ledger.demoTrades
        .filter((t) => t.status === 'open')
        .map((t) => {
          const q = quoteMap[t.symbol];
          const currentPrice = q ? (t.side === 'BUY' ? q.bid : q.ask) : t.entryPrice;
          return {
            ...t,
            currentPrice,
            floatingPnlUsd: computeTradePnlUsd(t.symbol, t.side, t.lotSize, t.entryPrice, currentPrice),
          };
        });
      const pendingOrders = ledger.demoTrades.filter((t) => t.status === 'pending');
      const closedTrades = ledger.demoTrades.filter((t) => t.status === 'closed').slice(0, 30);
      const floatingTotal = openTrades.reduce((sum, t) => sum + t.floatingPnlUsd, 0);
      const equity = Number((ledger.demoBalanceUsd + floatingTotal).toFixed(2));
      const usedMarginUsd = Number(
        openTrades
          .reduce((sum, t) => sum + computeRequiredMarginUsd(t.symbol, t.lotSize, t.entryPrice, leverage), 0)
          .toFixed(2),
      );
      const freeMarginUsd = Number((equity - usedMarginUsd).toFixed(2));
      const marginLevelPct = usedMarginUsd > 0 ? Number(((equity / usedMarginUsd) * 100).toFixed(1)) : null;
      const propFirm = getPropFirmStatus(ledger, equity);

      res.json({
        uid: ledger.uid,
        displayName: ledger.displayName,
        loginId: ledger.loginId || null,
        competitionName: ledger.competitionName || null,
        isPropAccount: Boolean(ledger.isPropAccount),
        walletBalanceNgn: ledger.walletBalanceNgn,
        isVIP: ledger.isVIP,
        vipPriceNgn: 0,
        leverage,
        demoBalanceUsd: ledger.demoBalanceUsd,
        demoEquityUsd: equity,
        usedMarginUsd,
        freeMarginUsd,
        marginLevelPct,
        propFirm,
        openTrades,
        pendingOrders,
        closedTrades,
        transactions: [],
        vtuOrders: [],
      });
    } catch (err) {
      console.error('Account summary error:', err);
      res.status(500).json({ error: 'Unable to load account summary right now.' });
    }
  });

  // Server-Validated Market & Pending Orders with Margin Verification
  app.post('/api/demo/trade', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { symbol, side, lotSize, stopLoss, takeProfit, orderType, targetPrice } = req.body as {
      symbol?: string;
      side?: 'BUY' | 'SELL';
      lotSize?: number;
      stopLoss?: number | null;
      takeProfit?: number | null;
      orderType?: 'MARKET' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';
      targetPrice?: number | null;
    };

    if (!symbol || (side !== 'BUY' && side !== 'SELL')) {
      res.status(400).json({ error: 'Valid symbol and side (BUY or SELL) are required.' });
      return;
    }
    const parsedLot = Number(lotSize);
    if (!Number.isFinite(parsedLot) || parsedLot < 0.01 || parsedLot > 5) {
      res.status(400).json({ error: 'Lot size must be between 0.01 and 5.00.' });
      return;
    }

    const quotes = await getLiveMarketQuotes();
    const quote = quotes.find((q) => q.symbol === symbol);
    if (!quote) {
      res.status(400).json({ error: 'Unsupported trading instrument.' });
      return;
    }

    const effectiveOrderType = orderType || 'MARKET';
    const isPending = effectiveOrderType !== 'MARKET';
    const entryPrice = isPending
      ? Number(targetPrice)
      : side === 'BUY'
        ? quote.ask
        : quote.bid;

    if (isPending && (!Number.isFinite(entryPrice) || entryPrice <= 0)) {
      res.status(400).json({ error: 'Valid entry price is required for pending orders.' });
      return;
    }

    const ledger = getOrCreateUserLedger(user.uid, user.name, user.email);
    if (ledger.challengePhase === 'BREACHED') {
      res.status(400).json({
        error: 'Prop Firm challenge breached. Start a new evaluation in the Compete tab to continue trading.',
      });
      return;
    }
    const leverage = ledger.leverage || 100;
    const activeCount = ledger.demoTrades.filter(
      (t) => t.status === 'open' || t.status === 'pending',
    ).length;
    if (activeCount >= 15) {
      res.status(400).json({ error: 'Maximum of 15 open or pending positions allowed.' });
      return;
    }

    const quoteMap = Object.fromEntries(quotes.map((q) => [q.symbol, q]));
    let floating = 0;
    let usedMargin = 0;
    for (const tr of ledger.demoTrades) {
      if (tr.status === 'open') {
        const q = quoteMap[tr.symbol];
        const cur = q ? (tr.side === 'BUY' ? q.bid : q.ask) : tr.entryPrice;
        floating += computeTradePnlUsd(tr.symbol, tr.side, tr.lotSize, tr.entryPrice, cur);
        usedMargin += computeRequiredMarginUsd(tr.symbol, tr.lotSize, tr.entryPrice, leverage);
      }
    }
    const freeMargin = ledger.demoBalanceUsd + floating - usedMargin;
    const requiredMargin = computeRequiredMarginUsd(symbol, parsedLot, entryPrice, leverage);
    if (!isPending && requiredMargin > freeMargin) {
      res.status(400).json({
        error: `Insufficient Free Margin ($${freeMargin.toFixed(2)} available, $${requiredMargin.toFixed(2)} required).`,
      });
      return;
    }

    const cleanSL = typeof stopLoss === 'number' && Number.isFinite(stopLoss) && stopLoss > 0 ? stopLoss : null;
    const cleanTP = typeof takeProfit === 'number' && Number.isFinite(takeProfit) && takeProfit > 0 ? takeProfit : null;
    if (side === 'BUY') {
      if (cleanSL !== null && cleanSL >= entryPrice) {
        res.status(400).json({ error: `Stop Loss for BUY must be below entry price (${entryPrice}).` });
        return;
      }
      if (cleanTP !== null && cleanTP <= entryPrice) {
        res.status(400).json({ error: `Take Profit for BUY must be above entry price (${entryPrice}).` });
        return;
      }
    } else {
      if (cleanSL !== null && cleanSL <= entryPrice) {
        res.status(400).json({ error: `Stop Loss for SELL must be above entry price (${entryPrice}).` });
        return;
      }
      if (cleanTP !== null && cleanTP >= entryPrice) {
        res.status(400).json({ error: `Take Profit for SELL must be below entry price (${entryPrice}).` });
        return;
      }
    }

    const trade = addDemoTrade(
      user.uid,
      {
        symbol,
        side,
        orderType: effectiveOrderType,
        lotSize: Number(parsedLot.toFixed(2)),
        entryPrice,
        stopLoss: cleanSL,
        takeProfit: cleanTP,
        status: isPending ? 'pending' : 'open',
      },
      user.name,
      user.email,
    );

    const mirrorEvent = recordTradeMirrorEvent({
      action: isPending ? 'PENDING_PLACED' : 'OPEN_MARKET',
      accountId: user.uid,
      loginId: user.isPropAccount ? user.loginId : 'DEMO',
      traderName: user.name,
      symbol: trade.symbol,
      side: trade.side,
      orderType: trade.orderType || effectiveOrderType,
      lotSize: trade.lotSize,
      entryPrice: trade.entryPrice,
      stopLoss: trade.stopLoss,
      takeProfit: trade.takeProfit,
    });

    try {
      await flushLedgerWrites();
      dispatchTelegramIfMirrored(mirrorEvent);
      res.json({ trade });
    } catch (err) {
      console.error('Failed to persist trade:', err);
      res.status(503).json({ error: 'Unable to save trade to database right now.' });
    }
  });

  app.post('/api/demo/modify', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { tradeId, stopLoss, takeProfit } = req.body as {
      tradeId?: string;
      stopLoss?: number | null;
      takeProfit?: number | null;
    };
    if (!tradeId || typeof tradeId !== 'string') {
      res.status(400).json({ error: 'tradeId is required.' });
      return;
    }
    const ledger = getOrCreateUserLedger(user.uid, user.name, user.email);
    const existing = ledger.demoTrades.find(
      (t) => t.id === tradeId && (t.status === 'open' || t.status === 'pending'),
    );
    if (!existing) {
      res.status(404).json({ error: 'Active or pending order not found.' });
      return;
    }

    const cleanSL = typeof stopLoss === 'number' && Number.isFinite(stopLoss) && stopLoss > 0 ? stopLoss : null;
    const cleanTP = typeof takeProfit === 'number' && Number.isFinite(takeProfit) && takeProfit > 0 ? takeProfit : null;

    const quotes = await getLiveMarketQuotes();
    const quote = quotes.find((q) => q.symbol === existing.symbol);
    const refPx =
      existing.status === 'open' && quote
        ? existing.side === 'BUY'
          ? quote.bid
          : quote.ask
        : existing.entryPrice;

    if (existing.side === 'BUY') {
      if (cleanSL !== null && cleanSL >= refPx) {
        res.status(400).json({ error: `Stop Loss for BUY must be below ${refPx}.` });
        return;
      }
      if (cleanTP !== null && cleanTP <= refPx) {
        res.status(400).json({ error: `Take Profit for BUY must be above ${refPx}.` });
        return;
      }
    } else {
      if (cleanSL !== null && cleanSL <= refPx) {
        res.status(400).json({ error: `Stop Loss for SELL must be above ${refPx}.` });
        return;
      }
      if (cleanTP !== null && cleanTP >= refPx) {
        res.status(400).json({ error: `Take Profit for SELL must be below ${refPx}.` });
        return;
      }
    }

    const updated = modifyDemoTradeLevels(user.uid, tradeId, cleanSL, cleanTP);
    const mirrorEvent = updated
      ? recordTradeMirrorEvent({
          action: 'MODIFY_SLTP',
          accountId: user.uid,
          loginId: user.isPropAccount ? user.loginId : 'DEMO',
          traderName: user.name,
          symbol: updated.symbol,
          side: updated.side,
          orderType: updated.orderType || 'MARKET',
          lotSize: updated.lotSize,
          entryPrice: updated.entryPrice,
          stopLoss: updated.stopLoss,
          takeProfit: updated.takeProfit,
        })
      : null;
    try {
      await flushLedgerWrites();
      if (mirrorEvent) dispatchTelegramIfMirrored(mirrorEvent);
      res.json({ trade: updated });
    } catch (err) {
      console.error('Failed to persist trade modification:', err);
      res.status(503).json({ error: 'Unable to save changes to database.' });
    }
  });

  app.post('/api/demo/cancel', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { tradeId } = req.body as { tradeId?: string };
    if (!tradeId || typeof tradeId !== 'string') {
      res.status(400).json({ error: 'tradeId is required.' });
      return;
    }
    const ledger = getOrCreateUserLedger(user.uid, user.name, user.email);
    const pendingSnapshot = ledger.demoTrades.find((t) => t.id === tradeId && t.status === 'pending');
    const ok = cancelPendingTrade(user.uid, tradeId);
    if (!ok) {
      res.status(404).json({ error: 'Pending order not found.' });
      return;
    }
    const mirrorEvent = pendingSnapshot
      ? recordTradeMirrorEvent({
          action: 'CANCEL_PENDING',
          accountId: user.uid,
          loginId: user.isPropAccount ? user.loginId : 'DEMO',
          traderName: user.name,
          symbol: pendingSnapshot.symbol,
          side: pendingSnapshot.side,
          orderType: pendingSnapshot.orderType || 'MARKET',
          lotSize: pendingSnapshot.lotSize,
          entryPrice: pendingSnapshot.entryPrice,
          stopLoss: pendingSnapshot.stopLoss,
          takeProfit: pendingSnapshot.takeProfit,
        })
      : null;
    try {
      await flushLedgerWrites();
      if (mirrorEvent) dispatchTelegramIfMirrored(mirrorEvent);
      res.json({ ok: true });
    } catch (err) {
      console.error('Failed to persist cancel order:', err);
      res.status(503).json({ error: 'Unable to save changes to database.' });
    }
  });

  app.post('/api/account/leverage', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { leverage } = req.body as { leverage?: number };
    const updated = setAccountLeverage(user.uid, Number(leverage));
    try {
      await flushLedgerWrites();
      res.json({ leverage: updated.leverage || 100 });
    } catch (err) {
      console.error('Failed to persist leverage update:', err);
      res.status(503).json({ error: 'Unable to save changes to database.' });
    }
  });

  app.post('/api/demo/close', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { tradeId } = req.body as { tradeId?: string };
    if (!tradeId || typeof tradeId !== 'string') {
      res.status(400).json({ error: 'tradeId is required.' });
      return;
    }
    const ledger = getOrCreateUserLedger(user.uid, user.name, user.email);
    const existing = ledger.demoTrades.find((t) => t.id === tradeId && t.status === 'open');
    if (!existing) {
      res.status(404).json({ error: 'Open trade not found.' });
      return;
    }

    const openedAtMs = Date.parse(existing.createdAt);
    const heldSec = Number.isFinite(openedAtMs)
      ? Math.max(0, Math.floor((Date.now() - openedAtMs) / 1000))
      : MIN_TRADE_HOLD_SECONDS;

    const quotes = await getLiveMarketQuotes();
    const quote = quotes.find((q) => q.symbol === existing.symbol);
    const exitPrice = quote ? (existing.side === 'BUY' ? quote.bid : quote.ask) : existing.entryPrice;

    if (heldSec < MIN_TRADE_HOLD_SECONDS) {
      const remainingSeconds = MIN_TRADE_HOLD_SECONDS - heldSec;
      const mins = Math.floor(remainingSeconds / 60);
      const secs = remainingSeconds % 60;
      const waitLabel = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
      const blockedEvent = recordTradeMirrorEvent({
        action: 'BLOCKED_SHORT_HOLD',
        accountId: user.uid,
        loginId: user.isPropAccount ? user.loginId : 'DEMO',
        traderName: user.name,
        symbol: existing.symbol,
        side: existing.side,
        orderType: existing.orderType || 'MARKET',
        lotSize: existing.lotSize,
        entryPrice: existing.entryPrice,
        exitPrice,
        stopLoss: existing.stopLoss,
        takeProfit: existing.takeProfit,
        durationSec: heldSec,
        flaggedShortHold: true,
      });
      try {
        await flushLedgerWrites();
      } catch (err) {
        console.error('Failed to persist blocked short-hold event:', err);
      }
      dispatchTelegramIfMirrored(blockedEvent);
      res.status(400).json({
        error: `Minimum trade duration rule: trades must be held for at least 3 minutes before manual close. Please wait ${waitLabel}.`,
        code: 'MIN_HOLD_NOT_MET',
        remainingSeconds,
        minHoldSeconds: MIN_TRADE_HOLD_SECONDS,
      });
      return;
    }

    const pnlUsd = computeTradePnlUsd(
      existing.symbol,
      existing.side,
      existing.lotSize,
      existing.entryPrice,
      exitPrice,
    );
    const closed = closeDemoTrade(user.uid, tradeId, exitPrice, pnlUsd, 'MANUAL');
    const mirrorEvent = recordTradeMirrorEvent({
      action: 'CLOSE_MANUAL',
      accountId: user.uid,
      loginId: user.isPropAccount ? user.loginId : 'DEMO',
      traderName: user.name,
      symbol: existing.symbol,
      side: existing.side,
      orderType: existing.orderType || 'MARKET',
      lotSize: existing.lotSize,
      entryPrice: existing.entryPrice,
      exitPrice,
      stopLoss: existing.stopLoss,
      takeProfit: existing.takeProfit,
      pnlUsd,
      durationSec: heldSec,
      closeReason: 'MANUAL',
    });
    try {
      await flushLedgerWrites();
      dispatchTelegramIfMirrored(mirrorEvent);
      res.json({ trade: closed });
    } catch (err) {
      console.error('Failed to persist closed trade:', err);
      res.status(503).json({ error: 'Unable to save closed trade to database.' });
    }
  });

  app.post('/api/demo/reset', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.isPropAccount) {
      res.status(403).json({
        error: 'Purchased competition accounts cannot be self-reset. Contact admin for assistance.',
      });
      return;
    }
    const ledger = resetDemoAccount(user.uid);
    try {
      await flushLedgerWrites();
      res.json({
        demoBalanceUsd: ledger.demoBalanceUsd,
        propFirm: getPropFirmStatus(ledger, ledger.demoBalanceUsd),
      });
    } catch (err) {
      console.error('Failed to persist demo reset:', err);
      res.status(503).json({ error: 'Unable to save reset to database.' });
    }
  });

  app.post('/api/challenge/start', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.isPropAccount) {
      res.status(403).json({
        error: 'Purchased competition account size is locked to your paid tier.',
      });
      return;
    }
    const { accountSize } = req.body as { accountSize?: number };
    const ledger = startPropFirmChallenge(user.uid, Number(accountSize));
    try {
      await flushLedgerWrites();
      res.json({
        demoBalanceUsd: ledger.demoBalanceUsd,
        propFirm: getPropFirmStatus(ledger, ledger.demoBalanceUsd),
      });
    } catch (err) {
      console.error('Failed to persist challenge start:', err);
      res.status(503).json({ error: 'Unable to save challenge to database.' });
    }
  });

  // External Registration / Payment App Provisioning Endpoint (Server-to-Server Secret Auth)
  app.post('/api/propfirm/provision', async (req: Request, res: Response) => {
    const configuredMasterSecret = (process.env.PROPFIRM_API_SECRET || '').trim();
    const anyPartnerConfigured = hasAnyActivePartner();
    if (!configuredMasterSecret && !anyPartnerConfigured) {
      res.status(503).json({
        error: 'No provisioning secret or active partner app is configured on this server yet.',
      });
      return;
    }
    const headerSecret = typeof req.headers['x-propfirm-secret'] === 'string'
      ? req.headers['x-propfirm-secret'].trim()
      : '';
    const authHeader = req.headers.authorization || '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const provided = headerSecret || (bearerMatch ? bearerMatch[1].trim() : '');

    if (!provided) {
      res.status(401).json({ error: 'Provisioning secret header (x-propfirm-secret) is required.' });
      return;
    }

    const matchedPartner = authenticatePropFirmPartnerSecret(provided);
    const matchedMaster =
      !matchedPartner &&
      Boolean(configuredMasterSecret) &&
      safeSecretEqual(provided, configuredMasterSecret);

    if (!matchedPartner && !matchedMaster) {
      res.status(401).json({ error: 'Invalid or revoked provisioning secret.' });
      return;
    }

    const resolvedPartnerId = matchedPartner ? matchedPartner.id : DEFAULT_PARTNER_ID;
    const resolvedPartnerName = matchedPartner ? matchedPartner.name : DEFAULT_PARTNER_NAME;
    const resolvedPrefix = matchedPartner ? matchedPartner.loginPrefix : 'UFX';
    const defaultCompName = matchedPartner
      ? matchedPartner.defaultCompetitionName
      : 'Usy FX Competition';

    const body = req.body as {
      accountSize?: number;
      traderName?: string;
      traderEmail?: string;
      competitionName?: string;
      paymentReference?: string;
      externalOrderId?: string;
      customPassword?: string;
      profitTargetPct?: number;
      phase2TargetPct?: number;
      maxDailyLossPct?: number;
      maxDrawdownPct?: number;
      minTradingDays?: number;
    };
    const size = Number(body?.accountSize);
    if (!Number.isFinite(size) || size < 1000 || size > 500000) {
      res.status(400).json({ error: 'accountSize must be between 1000 and 500000 USD.' });
      return;
    }

    try {
      const paymentRef = body.paymentReference || body.externalOrderId || null;
      if (paymentRef) {
        const existingRemote = await findIssuedAccountByPaymentRefFromFirestore(paymentRef);
        if (existingRemote) {
          res.status(200).json({
            ok: true,
            alreadyProvisioned: true,
            loginId: existingRemote.loginId,
            password: null,
            accountSize: existingRemote.accountSize,
            competitionName: existingRemote.competitionName,
            partnerId: existingRemote.partnerId || resolvedPartnerId,
            partnerName: existingRemote.partnerName || resolvedPartnerName,
            phase: 'PHASE_1',
            rules: existingRemote.rules,
          });
          return;
        }
      }

      const result = issuePropFirmAccount({
        accountSize: size,
        traderName: body.traderName,
        traderEmail: body.traderEmail,
        competitionName: body.competitionName || defaultCompName,
        partnerId: resolvedPartnerId,
        partnerName: resolvedPartnerName,
        loginPrefix: resolvedPrefix,
        paymentReference: paymentRef,
        customPassword: body.customPassword,
        rules: {
          profitTargetPct: body.profitTargetPct,
          phase2TargetPct: body.phase2TargetPct,
          maxDailyLossPct: body.maxDailyLossPct,
          maxDrawdownPct: body.maxDrawdownPct,
          minTradingDays: body.minTradingDays,
        },
      });

      await flushLedgerWrites();

      res.status(result.alreadyProvisioned ? 200 : 201).json({
        ok: true,
        alreadyProvisioned: result.alreadyProvisioned,
        loginId: result.loginId,
        password: result.password,
        accountSize: result.account.accountSize,
        competitionName: result.account.competitionName,
        partnerId: result.account.partnerId || resolvedPartnerId,
        partnerName: result.account.partnerName || resolvedPartnerName,
        phase: 'PHASE_1',
        rules: result.account.rules,
      });
    } catch (err) {
      console.error('Provisioning persistence error:', err);
      res.status(503).json({
        error: 'Unable to persist competition account to database right now. Please retry.',
      });
    }
  });

  // MT5-Style Competition Account Login (Login ID + Password)
  app.post('/api/propfirm/login', async (req: Request, res: Response) => {
    const body = req.body as { loginId?: string; password?: string };
    const loginId = typeof body?.loginId === 'string' ? body.loginId.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!loginId || !password) {
      res.status(400).json({ error: 'Login ID and Password are required.' });
      return;
    }

    const ip = req.ip || 'unknown';
    const rateKey = `${ip}:${loginId.toUpperCase()}`;
    if (!checkLoginRateLimit(rateKey)) {
      res.status(429).json({
        error: 'Too many login attempts. Please wait 10 minutes and try again.',
      });
      return;
    }

    try {
      await refreshIssuedAccountFromFirestore(loginId);
    } catch (err) {
      console.error('Firestore refresh on login failed:', err);
    }

    const check = verifyPropFirmCredentials(loginId, password);
    if (!check.ok) {
      res.status(check.statusCode).json({ error: check.error });
      return;
    }

    loginAttempts.delete(rateKey);
    try {
      await flushLedgerWrites();
    } catch (err) {
      console.error('Failed to persist lastLoginAt:', err);
    }
    const token = signPropSessionToken(check.account.accountId, check.account.loginId);
    res.json({
      token,
      account: {
        loginId: check.account.loginId,
        traderName: check.account.traderName,
        accountSize: check.account.accountSize,
        competitionName: check.account.competitionName,
        partnerId: check.account.partnerId || DEFAULT_PARTNER_ID,
        partnerName: check.account.partnerName || DEFAULT_PARTNER_NAME,
        rules: check.account.rules,
      },
    });
  });

  // Admin Console: List / Issue / Manage Competition Login Accounts
  app.get('/api/admin/propfirm/accounts', requireAdmin, async (_req, res) => {
    try {
      const quotes = await getLiveMarketQuotes();
      const qMap = Object.fromEntries(
        quotes.map((q) => [q.symbol, { bid: q.bid, ask: q.ask, price: q.price }]),
      );
      res.json({ accounts: listIssuedPropFirmAccounts(qMap) });
    } catch (err) {
      console.error('Admin accounts list error:', err);
      res.status(500).json({ error: 'Unable to load issued accounts.' });
    }
  });

  app.post('/api/admin/propfirm/issue', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body as {
      accountSize?: number;
      traderName?: string;
      traderEmail?: string;
      competitionName?: string;
      partnerId?: string;
      customPassword?: string;
      profitTargetPct?: number;
      phase2TargetPct?: number;
      maxDailyLossPct?: number;
      maxDrawdownPct?: number;
      minTradingDays?: number;
    };
    const size = Number(body?.accountSize);
    if (!Number.isFinite(size) || size < 1000 || size > 500000) {
      res.status(400).json({ error: 'Account size must be between $1,000 and $500,000.' });
      return;
    }
    const partnerList = listPropFirmPartners();
    const selectedPartner =
      typeof body.partnerId === 'string' && body.partnerId !== DEFAULT_PARTNER_ID
        ? partnerList.find((p) => p.id === body.partnerId)
        : undefined;
    try {
      const result = issuePropFirmAccount({
        accountSize: size,
        traderName: body.traderName,
        traderEmail: body.traderEmail,
        competitionName:
          body.competitionName || selectedPartner?.defaultCompetitionName || undefined,
        partnerId: selectedPartner?.id || DEFAULT_PARTNER_ID,
        partnerName: selectedPartner?.name || DEFAULT_PARTNER_NAME,
        loginPrefix: selectedPartner?.loginPrefix || 'UFX',
        customPassword: body.customPassword,
        rules: {
          profitTargetPct: body.profitTargetPct,
          phase2TargetPct: body.phase2TargetPct,
          maxDailyLossPct: body.maxDailyLossPct,
          maxDrawdownPct: body.maxDrawdownPct,
          minTradingDays: body.minTradingDays,
        },
      });
      await flushLedgerWrites();
      res.status(201).json({
        loginId: result.loginId,
        password: result.password,
        accountSize: result.account.accountSize,
        competitionName: result.account.competitionName,
        partnerId: result.account.partnerId || DEFAULT_PARTNER_ID,
        partnerName: result.account.partnerName || DEFAULT_PARTNER_NAME,
        rules: result.account.rules,
      });
    } catch (err) {
      console.error('Admin issue persistence error:', err);
      res.status(503).json({ error: 'Unable to save new competition account to database.' });
    }
  });

  app.post('/api/admin/propfirm/status', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body as { loginId?: string; action?: 'suspend' | 'activate' | 'reset' };
    if (
      typeof body?.loginId !== 'string' ||
      (body.action !== 'suspend' && body.action !== 'activate' && body.action !== 'reset')
    ) {
      res.status(400).json({ error: 'Valid loginId and action are required.' });
      return;
    }
    const updated = updateIssuedPropFirmAccountStatus(body.loginId, body.action);
    if (!updated.ok) {
      res.status(404).json({ error: updated.error });
      return;
    }
    try {
      await flushLedgerWrites();
      res.json({ ok: true });
    } catch (err) {
      console.error('Admin status persistence error:', err);
      res.status(503).json({ error: 'Unable to save status change to database.' });
    }
  });

  app.post('/api/admin/propfirm/mirror', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body as { loginId?: string; isMirrored?: boolean };
    if (typeof body?.loginId !== 'string' || typeof body?.isMirrored !== 'boolean') {
      res.status(400).json({ error: 'Valid loginId and boolean isMirrored are required.' });
      return;
    }
    const updated = setIssuedPropFirmAccountMirrored(body.loginId, body.isMirrored);
    if (!updated.ok) {
      res.status(404).json({ error: updated.error });
      return;
    }
    try {
      await flushLedgerWrites();
      res.json({ ok: true, loginId: updated.account.loginId, isMirrored: Boolean(updated.account.isMirrored) });
    } catch (err) {
      console.error('Admin mirror toggle persistence error:', err);
      res.status(503).json({ error: 'Unable to save mirror preference to database.' });
    }
  });

  // Admin Console: Multi-Partner Prop Firm Apps (per-app API keys & login prefixes)
  app.get('/api/admin/partners', requireAdmin, (_req: AuthedRequest, res) => {
    res.json({
      partners: listPropFirmPartners(),
      masterSecretConfigured: Boolean((process.env.PROPFIRM_API_SECRET || '').trim()),
    });
  });

  app.post('/api/admin/partners', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body as {
      name?: string;
      loginPrefix?: string;
      defaultCompetitionName?: string;
    };
    const created = createPropFirmPartner({
      name: typeof body?.name === 'string' ? body.name : '',
      loginPrefix: typeof body?.loginPrefix === 'string' ? body.loginPrefix : undefined,
      defaultCompetitionName:
        typeof body?.defaultCompetitionName === 'string'
          ? body.defaultCompetitionName
          : undefined,
    });
    if (!created.ok) {
      res.status(400).json({ error: created.error });
      return;
    }
    try {
      await flushLedgerWrites();
      res.status(201).json({
        ok: true,
        apiSecret: created.apiSecret,
        partner: {
          id: created.partner.id,
          name: created.partner.name,
          slug: created.partner.slug,
          loginPrefix: created.partner.loginPrefix,
          secretPreview: created.partner.secretPreview,
          status: created.partner.status,
          defaultCompetitionName: created.partner.defaultCompetitionName,
          accountsCount: 0,
          createdAt: created.partner.createdAt,
          lastUsedAt: created.partner.lastUsedAt,
        },
      });
    } catch (err) {
      console.error('Admin partner creation persistence error:', err);
      res.status(503).json({ error: 'Unable to save new partner app to database.' });
    }
  });

  app.post('/api/admin/partners/status', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body as { partnerId?: string; status?: 'active' | 'revoked' };
    if (
      typeof body?.partnerId !== 'string' ||
      (body.status !== 'active' && body.status !== 'revoked')
    ) {
      res.status(400).json({ error: 'Valid partnerId and status (active | revoked) are required.' });
      return;
    }
    const updated = setPropFirmPartnerStatus(body.partnerId, body.status);
    if (!updated.ok) {
      res.status(404).json({ error: updated.error });
      return;
    }
    try {
      await flushLedgerWrites();
      res.json({ ok: true, status: updated.partner.status });
    } catch (err) {
      console.error('Admin partner status persistence error:', err);
      res.status(503).json({ error: 'Unable to update partner status in database.' });
    }
  });

  app.post('/api/admin/partners/rotate', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body as { partnerId?: string };
    if (typeof body?.partnerId !== 'string' || !body.partnerId.trim()) {
      res.status(400).json({ error: 'partnerId is required.' });
      return;
    }
    const rotated = rotatePropFirmPartnerSecret(body.partnerId);
    if (!rotated.ok) {
      res.status(404).json({ error: rotated.error });
      return;
    }
    try {
      await flushLedgerWrites();
      res.json({
        ok: true,
        apiSecret: rotated.apiSecret,
        secretPreview: rotated.partner.secretPreview,
        status: rotated.partner.status,
      });
    } catch (err) {
      console.error('Admin partner key rotation persistence error:', err);
      res.status(503).json({ error: 'Unable to save rotated partner key to database.' });
    }
  });

  app.get('/api/admin/mirror/events', requireAdmin, (req: AuthedRequest, res) => {
    const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 100;
    const onlyMirrored = req.query.onlyMirrored === 'true' || req.query.onlyMirrored === '1';
    const partnerId = typeof req.query.partnerId === 'string' ? req.query.partnerId : null;
    const events = listTradeMirrorEvents(limitRaw, onlyMirrored, partnerId);
    res.json({
      events,
      partners: listPartnerFilterOptions(),
      telegramConfigured: isTelegramConfigured(),
      minHoldSeconds: MIN_TRADE_HOLD_SECONDS,
    });
  });

  app.post('/api/admin/mirror/test-telegram', requireAdmin, async (_req: AuthedRequest, res) => {
    if (!isTelegramConfigured()) {
      res.status(503).json({
        error: 'Telegram Bot is not configured. Set TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID on the server.',
      });
      return;
    }
    const result = await sendTelegramRawMessage(
      `Usy FX Academy — Admin Trade Mirror test alert.\nTelegram notifications are active.\nTime: ${new Date().toISOString()}`,
    );
    if (!result.sent) {
      res.status(502).json({ error: result.error || 'Telegram API rejected the test message.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/competition/leaderboard', requireAuth, async (req, res) => {
    try {
      const partnerId = typeof req.query.partnerId === 'string' ? req.query.partnerId : null;
      const quotes = await getLiveMarketQuotes();
      const qMap = Object.fromEntries(
        quotes.map((q) => [q.symbol, { bid: q.bid, ask: q.ask, price: q.price }]),
      );
      evaluateMarketTriggers(qMap);
      flushAutoMirrorEvents();
      const standings = getServerCompetitionStandings(qMap, partnerId);
      res.json({
        standings,
        partners: listPartnerFilterOptions(),
      });
    } catch (err) {
      console.error('Leaderboard error:', err);
      res.status(500).json({ error: 'Unable to load leaderboard right now.' });
    }
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    // AI Studio disables HMR WebSockets across the proxy. Vite's stock /@vite/client still attempts
    // to connect over wss:// even when hmr: false, leaving ws undefined and throwing
    // "TypeError: Cannot read properties of undefined (reading 'send')". Serve a zero-WebSocket shim
    // exposing the exact ESM API expected by Vite CSS & React Fast Refresh transforms.
    const zeroWsViteClient = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
let lastInsertedStyle;

function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    if (style.parentNode) style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}

const hotDataMap = new Map();
function createHotContext(ownerPath) {
  const noop = () => {};
  return {
    get data() {
      if (!hotDataMap.has(ownerPath)) hotDataMap.set(ownerPath, {});
      return hotDataMap.get(ownerPath);
    },
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}

function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}

class ErrorOverlay extends HTMLElement {
  constructor(err) {
    super();
    this.err = err;
  }
}

export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`.trim();

    app.get('/@vite/client', (_req, res) => {
      res.status(200).type('application/javascript; charset=utf-8').send(zeroWsViteClient);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use by another running server instance.`);
      process.exit(1);
    }
    console.error('HTTP server error:', err);
    process.exit(1);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Usy FX Academy trading server listening on http://0.0.0.0:${PORT}`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Server] Received ${signal}, flushing ledger and closing HTTP server...`);
    void flushLedgerWrites()
      .catch((err) => console.error('Shutdown flush error:', err))
      .finally(() => {
        httpServer.close(() => {
          process.exit(0);
        });
        setTimeout(() => process.exit(0), 2000).unref();
      });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
