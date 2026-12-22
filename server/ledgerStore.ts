import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  computeInstrumentMarginUsd,
  computeInstrumentPnlUsd,
} from '../shared/instruments.ts';
import type { WriteBatch } from 'firebase-admin/firestore';
import {
  clearFailedFirestoreCache,
  getAdminDb,
  getFirebaseAdminInfo,
  hasExplicitServiceAccount,
  verifyAdminCredential,
} from './firebaseAdmin.ts';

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

export type TradeMirrorEventAction =
  | 'OPEN_MARKET'
  | 'PENDING_PLACED'
  | 'PENDING_TRIGGERED'
  | 'MODIFY_SLTP'
  | 'CLOSE_MANUAL'
  | 'CLOSE_AUTO'
  | 'CANCEL_PENDING'
  | 'BLOCKED_SHORT_HOLD';

export interface TradeMirrorEvent {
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

export const MIN_TRADE_HOLD_SECONDS = 180;

export interface PropFirmPartner {
  id: string;
  name: string;
  slug: string;
  loginPrefix: string;
  secretHash: string;
  secretPreview: string;
  status: 'active' | 'revoked';
  defaultCompetitionName: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface IssuedPropAccount {
  accountId: string;
  loginId: string;
  passwordHash: string;
  passwordSalt: string;
  traderName: string;
  traderEmail: string;
  competitionName: string;
  partnerId?: string;
  partnerName?: string;
  accountSize: number;
  paymentReference: string | null;
  status: 'active' | 'suspended';
  isMirrored?: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  updatedAt?: string;
  currentBalance?: number;
  dailyStartBalance?: number;
  openPositions?: ServerDemoTrade[];
  pendingOrders?: ServerDemoTrade[];
  tradeHistory?: ServerDemoTrade[];
  phase?: ServerChallengePhase;
  challengeStatus?: 'ACTIVE' | 'PASSED' | 'FAILED';
  breachReason?: 'MAX_DAILY_LOSS' | 'MAX_DRAWDOWN' | null;
  tradingDays?: string[];
  fundedAt?: string | null;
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
  partnerId?: string | null;
  partnerName?: string | null;
  isPropAccount?: boolean;
  propRules?: PropAccountRules;
  challengeAccountSize?: number;
  challengePhase?: ServerChallengePhase;
  challengeStartedAt?: string | null;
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
  partners: Record<string, PropFirmPartner>;
  processedReferences: Record<string, boolean>;
  pendingIntents: Record<string, PendingPaystackIntent>;
  tradeEvents: TradeMirrorEvent[];
}

export type StorageMode = 'firestore' | 'local_fallback';

const COL_LEDGERS = 'server_ledgers';
const COL_PROPFIRM_ACCOUNTS = 'propfirm_accounts';
const COL_PARTNERS = 'propfirm_partners';
const COL_PROCESSED_REFS = 'server_processed_refs';
const COL_PENDING_INTENTS = 'server_pending_intents';
const COL_TRADE_EVENTS = 'admin_trade_events';
const MAX_BATCH_OPS = 400;
const MAX_CLOSED_TRADES_KEPT = 120;
const MAX_TRADE_EVENTS_KEPT = 200;
export const DEFAULT_PARTNER_ID = 'default';
export const DEFAULT_PARTNER_NAME = 'Usy FX Academy';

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
  partners: {},
  processedReferences: {},
  pendingIntents: {},
  tradeEvents: [],
};

let storeCache: StoreShape | null = null;
let storageMode: StorageMode = 'local_fallback';
let storageError: string | null = null;
let initialized = false;
let flushPromise: Promise<void> = Promise.resolve();
let backgroundFlushTimer: ReturnType<typeof setTimeout> | null = null;
let pendingAutoMirrorEvents: TradeMirrorEvent[] = [];

const dirtyUsers = new Set<string>();
const dirtyAccounts = new Set<string>();
const dirtyPartners = new Set<string>();
const dirtyProcessedRefs = new Set<string>();
const dirtyPendingIntents = new Set<string>();
const deletedPendingIntents = new Set<string>();
const dirtyEvents = new Set<string>();

function safeRefDocId(reference: string): string {
  return crypto.createHash('sha256').update(reference).digest('hex');
}

function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function loadLocalFallbackStore(): StoreShape {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as StoreShape;
      return {
        users: parsed.users || {},
        issuedAccounts: parsed.issuedAccounts || {},
        partners: parsed.partners || {},
        processedReferences: parsed.processedReferences || {},
        pendingIntents: parsed.pendingIntents || {},
        tradeEvents: Array.isArray(parsed.tradeEvents)
          ? parsed.tradeEvents.slice(0, MAX_TRADE_EVENTS_KEPT)
          : [],
      };
    }
  } catch (err) {
    console.error('Failed to read local fallback ledger store:', err);
  }
  return structuredClone(DEFAULT_STORE);
}

function persistLocalFallbackStore() {
  if (!storeCache) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(storeCache, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error('Failed to persist local fallback ledger store:', err);
  }
}

function ensureStore(): StoreShape {
  if (storeCache) return storeCache;
  storeCache = loadLocalFallbackStore();
  if (storageMode === 'local_fallback') {
    persistLocalFallbackStore();
  }
  return storeCache;
}

function sanitizeUserLedgerForWrite(user: UserLedger): UserLedger {
  const activeTrades = user.demoTrades.filter(
    (t) => t.status === 'open' || t.status === 'pending',
  );
  const archivedTrades = user.demoTrades
    .filter((t) => t.status === 'closed' || t.status === 'cancelled')
    .slice(0, MAX_CLOSED_TRADES_KEPT);
  const boundedUser: UserLedger = {
    ...user,
    demoTrades: [...activeTrades, ...archivedTrades],
    equityCurve: (user.equityCurve || []).slice(-40),
    transactions: (user.transactions || []).slice(0, 80),
    vtuOrders: (user.vtuOrders || []).slice(0, 50),
  };
  return stripUndefined(boundedUser);
}

function hasDirtyWrites(): boolean {
  return (
    dirtyUsers.size > 0 ||
    dirtyAccounts.size > 0 ||
    dirtyPartners.size > 0 ||
    dirtyProcessedRefs.size > 0 ||
    dirtyPendingIntents.size > 0 ||
    deletedPendingIntents.size > 0 ||
    dirtyEvents.size > 0
  );
}

function clearDirtySets(): void {
  dirtyUsers.clear();
  dirtyAccounts.clear();
  dirtyPartners.clear();
  dirtyProcessedRefs.clear();
  dirtyPendingIntents.clear();
  deletedPendingIntents.clear();
  dirtyEvents.clear();
}

function scheduleBackgroundFlush(): void {
  if (storageMode !== 'firestore') return;
  if (backgroundFlushTimer) return;
  backgroundFlushTimer = setTimeout(() => {
    backgroundFlushTimer = null;
    void flushLedgerWrites().catch((err) => {
      console.error('Background Firestore ledger flush failed:', err);
    });
  }, 150);
}

function syncIssuedAccountSnapshot(user: UserLedger): string | null {
  if (!storeCache) return null;
  const loginKey = (user.loginId || '').trim().toUpperCase();
  if (!loginKey) return null;
  const acct = storeCache.issuedAccounts[loginKey];
  if (!acct) return null;

  ensurePropFirmDefaults(user);
  const phase = user.challengePhase || 'PHASE_1';
  const challengeStatus: 'ACTIVE' | 'PASSED' | 'FAILED' =
    acct.status === 'suspended' || phase === 'BREACHED'
      ? 'FAILED'
      : phase === 'FUNDED'
        ? 'PASSED'
        : 'ACTIVE';

  acct.currentBalance = Number(user.demoBalanceUsd.toFixed(2));
  acct.dailyStartBalance = Number(
    (user.dailyStartEquityUsd ?? user.challengeAccountSize ?? acct.accountSize).toFixed(2),
  );
  acct.openPositions = user.demoTrades.filter((t) => t.status === 'open');
  acct.pendingOrders = user.demoTrades.filter((t) => t.status === 'pending');
  acct.tradeHistory = user.demoTrades
    .filter((t) => t.status === 'closed' || t.status === 'cancelled')
    .slice(0, MAX_CLOSED_TRADES_KEPT);
  acct.phase = phase;
  acct.challengeStatus = challengeStatus;
  acct.breachReason = user.breachReason || null;
  acct.tradingDays = Array.isArray(user.tradingDays) ? [...user.tradingDays] : [];
  acct.fundedAt = user.fundedAt || null;
  acct.updatedAt = new Date().toISOString();
  return loginKey;
}

function hydrateLedgerFromIssuedAccount(acct: IssuedPropAccount): UserLedger {
  const initialSize = acct.accountSize || 10000;
  const savedBalance =
    typeof acct.currentBalance === 'number' && Number.isFinite(acct.currentBalance)
      ? acct.currentBalance
      : initialSize;
  const savedDailyStart =
    typeof acct.dailyStartBalance === 'number' && Number.isFinite(acct.dailyStartBalance)
      ? acct.dailyStartBalance
      : savedBalance;
  const openPos = Array.isArray(acct.openPositions) ? acct.openPositions : [];
  const pending = Array.isArray(acct.pendingOrders) ? acct.pendingOrders : [];
  const history = Array.isArray(acct.tradeHistory) ? acct.tradeHistory : [];
  const phase: ServerChallengePhase = acct.phase || 'PHASE_1';
  return {
    uid: acct.accountId,
    displayName: `${acct.traderName} (${acct.loginId})`,
    email: acct.traderEmail || '',
    walletBalanceNgn: 0,
    isVIP: true,
    vipActivatedAt: acct.createdAt,
    leverage: 100,
    loginId: acct.loginId,
    competitionName: acct.competitionName,
    partnerId: acct.partnerId || DEFAULT_PARTNER_ID,
    partnerName: acct.partnerName || DEFAULT_PARTNER_NAME,
    isPropAccount: true,
    propRules: acct.rules || DEFAULT_RULES,
    challengeAccountSize: initialSize,
    challengePhase: phase,
    challengeStartedAt: acct.createdAt,
    breachReason: acct.breachReason || null,
    dailyStartDate: todayUtcKey(),
    dailyStartEquityUsd: savedDailyStart,
    tradingDays: Array.isArray(acct.tradingDays) ? [...acct.tradingDays] : [],
    fundedAt: acct.fundedAt || null,
    equityCurve: [{ time: acct.updatedAt || acct.createdAt, equity: savedBalance }],
    demoBalanceUsd: savedBalance,
    demoTrades: [...openPos, ...pending, ...history],
    transactions: [],
    vtuOrders: [],
  };
}

function markDirty(opts: {
  userUid?: string;
  accountLoginId?: string;
  partnerId?: string;
  processedRef?: string;
  pendingIntentRef?: string;
  deletePendingIntentRef?: string;
  eventId?: string;
}): void {
  if (opts.userUid) {
    dirtyUsers.add(opts.userUid);
    const user = storeCache?.users[opts.userUid];
    if (user && (user.isPropAccount || user.loginId)) {
      const syncedLoginId = syncIssuedAccountSnapshot(user);
      if (syncedLoginId) dirtyAccounts.add(syncedLoginId);
    }
  }
  if (opts.accountLoginId) dirtyAccounts.add(opts.accountLoginId);
  if (opts.partnerId) dirtyPartners.add(opts.partnerId);
  if (opts.processedRef) dirtyProcessedRefs.add(opts.processedRef);
  if (opts.eventId) dirtyEvents.add(opts.eventId);
  if (opts.pendingIntentRef) {
    deletedPendingIntents.delete(opts.pendingIntentRef);
    dirtyPendingIntents.add(opts.pendingIntentRef);
  }
  if (opts.deletePendingIntentRef) {
    dirtyPendingIntents.delete(opts.deletePendingIntentRef);
    deletedPendingIntents.add(opts.deletePendingIntentRef);
  }

  if (storageMode === 'local_fallback') {
    persistLocalFallbackStore();
    clearDirtySets();
  } else {
    scheduleBackgroundFlush();
  }
}

export async function flushLedgerWrites(): Promise<void> {
  if (backgroundFlushTimer) {
    clearTimeout(backgroundFlushTimer);
    backgroundFlushTimer = null;
  }

  if (storageMode !== 'firestore') {
    if (hasDirtyWrites()) {
      persistLocalFallbackStore();
      clearDirtySets();
    }
    return;
  }

  const runFlush = async (): Promise<void> => {
    if (!hasDirtyWrites()) return;
    const db = getAdminDb();
    if (!db) {
      throw new Error('Firebase Firestore Admin DB is not initialized.');
    }
    const store = ensureStore();

    const usersToWrite = Array.from(dirtyUsers);
    const accountsToWrite = Array.from(dirtyAccounts);
    const partnersToWrite = Array.from(dirtyPartners);
    const refsToWrite = Array.from(dirtyProcessedRefs);
    const intentsToWrite = Array.from(dirtyPendingIntents);
    const intentsToDelete = Array.from(deletedPendingIntents);
    const eventsToWrite = Array.from(dirtyEvents);

    clearDirtySets();

    const ops: Array<(batch: WriteBatch) => void> = [];

    for (const loginId of accountsToWrite) {
      const acct = store.issuedAccounts[loginId];
      if (!acct) continue;
      const ref = db.collection(COL_PROPFIRM_ACCOUNTS).doc(loginId);
      const data = stripUndefined(acct);
      ops.push((batch) => batch.set(ref, data));
    }

    for (const partnerId of partnersToWrite) {
      const partner = store.partners[partnerId];
      if (!partner) continue;
      const ref = db.collection(COL_PARTNERS).doc(partnerId);
      ops.push((batch) => batch.set(ref, stripUndefined(partner)));
    }

    for (const uid of usersToWrite) {
      const user = store.users[uid];
      if (!user) continue;
      const ref = db.collection(COL_LEDGERS).doc(uid);
      const data = sanitizeUserLedgerForWrite(user);
      ops.push((batch) => batch.set(ref, data));
    }

    for (const rawRef of refsToWrite) {
      if (!store.processedReferences[rawRef]) continue;
      const ref = db.collection(COL_PROCESSED_REFS).doc(safeRefDocId(rawRef));
      ops.push((batch) =>
        batch.set(ref, {
          reference: rawRef,
          processedAt: new Date().toISOString(),
        }),
      );
    }

    for (const rawRef of intentsToWrite) {
      const intent = store.pendingIntents[rawRef];
      if (!intent) continue;
      const ref = db.collection(COL_PENDING_INTENTS).doc(safeRefDocId(rawRef));
      ops.push((batch) => batch.set(ref, stripUndefined(intent)));
    }

    for (const rawRef of intentsToDelete) {
      const ref = db.collection(COL_PENDING_INTENTS).doc(safeRefDocId(rawRef));
      ops.push((batch) => batch.delete(ref));
    }

    for (const evId of eventsToWrite) {
      const ev = store.tradeEvents.find((e) => e.id === evId);
      if (!ev) continue;
      const ref = db.collection(COL_TRADE_EVENTS).doc(evId);
      ops.push((batch) => batch.set(ref, stripUndefined(ev)));
    }

    try {
      for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
        const chunk = ops.slice(i, i + MAX_BATCH_OPS);
        const batch = db.batch();
        for (const apply of chunk) apply(batch);
        await batch.commit();
      }
    } catch (err) {
      // Re-queue failed IDs so the next flush retries safely
      for (const uid of usersToWrite) dirtyUsers.add(uid);
      for (const loginId of accountsToWrite) dirtyAccounts.add(loginId);
      for (const partnerId of partnersToWrite) dirtyPartners.add(partnerId);
      for (const rawRef of refsToWrite) dirtyProcessedRefs.add(rawRef);
      for (const rawRef of intentsToWrite) dirtyPendingIntents.add(rawRef);
      for (const rawRef of intentsToDelete) deletedPendingIntents.add(rawRef);
      for (const evId of eventsToWrite) dirtyEvents.add(evId);
      throw err;
    }
  };

  const next = flushPromise.then(runFlush, runFlush);
  flushPromise = next.catch(() => {
    // Keep flushChain healthy for subsequent callers
  });
  return next;
}

export async function initLedgerStore(): Promise<StorageMode> {
  if (initialized) return storageMode;

  const useFirestore =
    hasExplicitServiceAccount() || process.env.USE_ADC_FIRESTORE === 'true';

  if (!useFirestore) {
    const info = getFirebaseAdminInfo();
    storageMode = 'local_fallback';
    storageError = info.initError || null;
    storeCache = loadLocalFallbackStore();
    initialized = true;
    console.warn(
      `[LedgerStore] Using local JSON fallback (.usy_data/ledger.json) because no valid Firebase service account env vars are set (mode=${info.mode}).${info.initError ? ` Reason: ${info.initError}` : ''} Set FIREBASE_SERVICE_ACCOUNT or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY to persist in Firestore (${info.databaseId}).`,
    );
    return storageMode;
  }

  try {
    const credCheck = await verifyAdminCredential();
    if (!credCheck.ok) {
      const reason = credCheck.reason || 'Invalid or expired Firebase Admin credentials.';
      clearFailedFirestoreCache(reason);
      storageError = reason;
      storageMode = 'local_fallback';
      storeCache = loadLocalFallbackStore();
      initialized = true;
      console.warn(
        `[LedgerStore] Firebase Admin OAuth verification failed (${reason}). Using local JSON fallback (.usy_data/ledger.json) until valid credentials are configured.`,
      );
      return storageMode;
    }

    const db = getAdminDb();
    if (!db) {
      throw new Error(
        'Firebase Admin Firestore could not be initialized from the provided environment variables.',
      );
    }

    const [accountsSnap, partnersSnap, ledgersSnap, refsSnap, intentsSnap, eventsSnap] = await Promise.all([
      db.collection(COL_PROPFIRM_ACCOUNTS).get(),
      db.collection(COL_PARTNERS).get(),
      db.collection(COL_LEDGERS).get(),
      db.collection(COL_PROCESSED_REFS).get(),
      db.collection(COL_PENDING_INTENTS).get(),
      db.collection(COL_TRADE_EVENTS).orderBy('createdAt', 'desc').limit(MAX_TRADE_EVENTS_KEPT).get(),
    ]);

    const hydrated: StoreShape = structuredClone(DEFAULT_STORE);

    for (const doc of accountsSnap.docs) {
      const data = doc.data() as IssuedPropAccount;
      if (data && typeof data.loginId === 'string') {
        hydrated.issuedAccounts[data.loginId.toUpperCase()] = data;
      }
    }

    for (const doc of partnersSnap.docs) {
      const data = doc.data() as PropFirmPartner;
      if (data && typeof data.id === 'string') {
        hydrated.partners[data.id] = data;
      }
    }

    for (const doc of ledgersSnap.docs) {
      const data = doc.data() as UserLedger;
      if (data && typeof data.uid === 'string') {
        if (!Array.isArray(data.demoTrades)) data.demoTrades = [];
        if (!Array.isArray(data.transactions)) data.transactions = [];
        if (!Array.isArray(data.vtuOrders)) data.vtuOrders = [];
        ensurePropFirmDefaults(data);
        hydrated.users[data.uid] = data;
      }
    }

    for (const doc of refsSnap.docs) {
      const data = doc.data() as { reference?: string };
      if (typeof data?.reference === 'string' && data.reference) {
        hydrated.processedReferences[data.reference] = true;
      }
    }

    for (const doc of intentsSnap.docs) {
      const data = doc.data() as PendingPaystackIntent;
      if (typeof data?.reference === 'string' && data.reference) {
        hydrated.pendingIntents[data.reference] = data;
      }
    }

    for (const doc of eventsSnap.docs) {
      const data = doc.data() as TradeMirrorEvent;
      if (data && typeof data.id === 'string') {
        hydrated.tradeEvents.push(data);
      }
    }

    storeCache = hydrated;
    storageMode = 'firestore';
    storageError = null;
    initialized = true;

    const info = getFirebaseAdminInfo();
    console.log(
      `[LedgerStore] Connected to Firebase Firestore (project=${info.projectId}, db=${info.databaseId}, mode=${info.mode}): loaded ${accountsSnap.size} UFX accounts and ${ledgersSnap.size} ledgers.`,
    );
    return storageMode;
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : 'Unable to connect to Firebase Firestore.';
    const isUnauth = rawMsg.includes('UNAUTHENTICATED') || rawMsg.includes('invalid_grant');
    const isDenied = rawMsg.includes('PERMISSION_DENIED');
    const hint = isUnauth
      ? 'Check that the Firebase service account credentials are valid and not revoked (or disable USE_ADC_FIRESTORE when running without Google ADC).'
      : isDenied
        ? 'The service account authenticated, but lacks roles/datastore.user IAM permission on this database (or the project is Starter Tier without IAM).'
        : '';
    const safeMsg = hint ? `${rawMsg} — ${hint}` : rawMsg;
    clearFailedFirestoreCache(safeMsg);
    storageError = safeMsg;
    storageMode = 'local_fallback';
    storeCache = loadLocalFallbackStore();
    initialized = true;
    console.warn(
      `[LedgerStore] Firestore connection failed (${safeMsg}). Using local JSON fallback (.usy_data/ledger.json) so the server stays online.`,
    );
    return storageMode;
  }
}

export function getStorageStatus() {
  const info = getFirebaseAdminInfo();
  const store = storeCache;
  return {
    mode: storageMode,
    adminInitMode: info.mode,
    projectId: info.projectId,
    databaseId: info.databaseId,
    error: storageError || info.initError || null,
    issuedAccountsCount: store ? Object.keys(store.issuedAccounts).length : 0,
    ledgersCount: store ? Object.keys(store.users).length : 0,
  };
}

export async function refreshIssuedAccountFromFirestore(
  loginIdRaw: string,
): Promise<IssuedPropAccount | null> {
  const key = loginIdRaw.trim().toUpperCase();
  const store = ensureStore();
  if (storageMode !== 'firestore') {
    return store.issuedAccounts[key] || null;
  }
  const db = getAdminDb();
  if (!db) return store.issuedAccounts[key] || null;
  const snap = await db.collection(COL_PROPFIRM_ACCOUNTS).doc(key).get();
  if (!snap.exists) return store.issuedAccounts[key] || null;
  const data = snap.data() as IssuedPropAccount;
  store.issuedAccounts[key] = data;

  const ledgerSnap = await db.collection(COL_LEDGERS).doc(data.accountId).get();
  if (ledgerSnap.exists) {
    const lData = ledgerSnap.data() as UserLedger;
    if (!Array.isArray(lData.demoTrades)) lData.demoTrades = [];
    if (!Array.isArray(lData.transactions)) lData.transactions = [];
    if (!Array.isArray(lData.vtuOrders)) lData.vtuOrders = [];
    ensurePropFirmDefaults(lData);
    store.users[data.accountId] = lData;
  } else {
    store.users[data.accountId] = hydrateLedgerFromIssuedAccount(data);
  }
  return data;
}

export async function findIssuedAccountByPaymentRefFromFirestore(
  paymentRef: string,
): Promise<IssuedPropAccount | null> {
  const cleanRef = paymentRef.trim().slice(0, 100);
  if (!cleanRef) return null;
  const store = ensureStore();
  const localMatch = Object.values(store.issuedAccounts).find(
    (a) => a.paymentReference === cleanRef,
  );
  if (localMatch) return localMatch;
  if (storageMode !== 'firestore') return null;

  const db = getAdminDb();
  if (!db) return null;
  const snap = await db
    .collection(COL_PROPFIRM_ACCOUNTS)
    .where('paymentReference', '==', cleanRef)
    .limit(1)
    .get();
  if (snap.empty) return null;
  const data = snap.docs[0].data() as IssuedPropAccount;
  store.issuedAccounts[data.loginId.toUpperCase()] = data;
  return data;
}

function todayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function ensurePropFirmDefaults(user: UserLedger): void {
  const size =
    user.challengeAccountSize && user.challengeAccountSize >= 1000
      ? user.challengeAccountSize
      : user.isPropAccount
        ? 10000
        : 0;
  if (user.challengeAccountSize === undefined || user.challengeAccountSize === null) {
    user.challengeAccountSize = size;
  }
  if (!user.challengePhase) user.challengePhase = 'PHASE_1';
  if (user.breachReason === undefined) user.breachReason = null;
  if (!user.dailyStartDate) user.dailyStartDate = todayUtcKey();
  if (
    typeof user.dailyStartEquityUsd !== 'number' ||
    !Number.isFinite(user.dailyStartEquityUsd)
  ) {
    user.dailyStartEquityUsd = user.demoBalanceUsd;
  }
  if (!Array.isArray(user.tradingDays)) user.tradingDays = [];
  if (user.fundedAt === undefined) user.fundedAt = null;
  if (!Array.isArray(user.equityCurve)) {
    user.equityCurve = [{ time: new Date().toISOString(), equity: user.demoBalanceUsd }];
  }
}

export function getOrCreateUserLedger(
  uid: string,
  displayName?: string,
  email?: string,
): UserLedger {
  const store = ensureStore();
  if (!store.users[uid]) {
    if (uid.startsWith('prop_')) {
      const issued = Object.values(store.issuedAccounts).find((a) => a.accountId === uid);
      if (issued) {
        store.users[uid] = hydrateLedgerFromIssuedAccount(issued);
        return store.users[uid];
      }
    }
    const today = todayUtcKey();
    store.users[uid] = {
      uid,
      displayName: displayName || 'Trader',
      email: email || '',
      walletBalanceNgn: 0,
      isVIP: email === 'usmanwadaalamin@gmail.com',
      vipActivatedAt:
        email === 'usmanwadaalamin@gmail.com' ? new Date().toISOString() : null,
      leverage: 100,
      challengeAccountSize: 0,
      challengePhase: 'PHASE_1',
      breachReason: null,
      dailyStartDate: today,
      dailyStartEquityUsd: 0,
      tradingDays: [],
      fundedAt: null,
      equityCurve: [{ time: new Date().toISOString(), equity: 0 }],
      demoBalanceUsd: 0,
      demoTrades: [],
      transactions: [],
      vtuOrders: [],
    };
    markDirty({ userUid: uid });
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
    if (changed) markDirty({ userUid: uid });
  }
  return store.users[uid];
}

export function savePendingPaystackIntent(intent: PendingPaystackIntent) {
  const store = ensureStore();
  store.pendingIntents[intent.reference] = intent;
  markDirty({ pendingIntentRef: intent.reference });
}

export function getPendingPaystackIntent(
  reference: string,
): PendingPaystackIntent | undefined {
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
  markDirty({
    userUid: uid,
    processedRef: reference,
    deletePendingIntentRef: reference,
  });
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
  markDirty({
    userUid: uid,
    processedRef: reference,
    deletePendingIntentRef: reference,
  });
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
  markDirty({ userUid: uid });
  return { ok: true, balance: user.walletBalanceNgn };
}

export function recordVtuResultAndRefundIfFailed(uid: string, order: VtuOrder) {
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
  markDirty({ userUid: uid });
  return user;
}

export function computeRequiredMarginUsd(
  symbol: string,
  lotSize: number,
  price: number,
  leverage = 100,
): number {
  return computeInstrumentMarginUsd(symbol, lotSize, price, leverage);
}

export function setAccountLeverage(uid: string, leverage: number): UserLedger {
  const user = getOrCreateUserLedger(uid);
  user.leverage = [50, 100, 200, 500].includes(leverage) ? leverage : 100;
  markDirty({ userUid: uid });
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
  markDirty({ userUid: uid });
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
  markDirty({ userUid: uid });
  return trade;
}

export function cancelPendingTrade(uid: string, tradeId: string): boolean {
  const user = getOrCreateUserLedger(uid);
  const trade = user.demoTrades.find((t) => t.id === tradeId && t.status === 'pending');
  if (!trade) return false;
  trade.status = 'cancelled';
  trade.closedAt = new Date().toISOString();
  markDirty({ userUid: uid });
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
  markDirty({ userUid: uid });
  return trade;
}

export const ALLOWED_CHALLENGE_SIZES = [1000, 5000, 10000, 25000, 50000, 100000] as const;

export function getPropFirmStatus(user: UserLedger, currentEquityUsd: number) {
  ensurePropFirmDefaults(user);
  const rules = user.propRules || DEFAULT_RULES;
  const accountSize = user.challengeAccountSize || 10000;
  const phase = user.challengePhase || 'PHASE_1';
  const profitTargetPct =
    phase === 'PHASE_1'
      ? rules.profitTargetPct
      : phase === 'PHASE_2'
        ? rules.phase2TargetPct
        : 0;
  const profitTargetUsd = Number(((accountSize * profitTargetPct) / 100).toFixed(2));
  const dailyStartEquityUsd = user.dailyStartEquityUsd ?? accountSize;
  const dailyLossLimitUsd = Number(((accountSize * rules.maxDailyLossPct) / 100).toFixed(2));
  const dailyLossUsedUsd = Number(
    Math.max(0, dailyStartEquityUsd - currentEquityUsd).toFixed(2),
  );
  const maxDrawdownLimitUsd = Number(
    ((accountSize * rules.maxDrawdownPct) / 100).toFixed(2),
  );
  const overallDrawdownUsedUsd = Number(
    Math.max(0, accountSize - currentEquityUsd).toFixed(2),
  );
  const tradingDaysCount = Array.isArray(user.tradingDays) ? user.tradingDays.length : 0;
  const minTradingDays = rules.minTradingDays;
  return {
    accountSize,
    phase,
    breachReason: user.breachReason || null,
    profitTargetPct,
    profitTargetUsd,
    phase1TargetPct: rules.profitTargetPct,
    phase2TargetPct: rules.phase2TargetPct,
    maxDailyLossPct: rules.maxDailyLossPct,
    maxDrawdownPct: rules.maxDrawdownPct,
    dailyStartEquityUsd: Number(dailyStartEquityUsd.toFixed(2)),
    dailyLossLimitUsd,
    dailyLossUsedUsd,
    maxDrawdownLimitUsd,
    overallDrawdownUsedUsd,
    tradingDaysCount,
    minTradingDays,
    fundedAt: user.fundedAt || null,
    startedAt:
      user.challengeStartedAt ||
      (user.equityCurve && user.equityCurve[0]?.time) ||
      user.dailyStartDate ||
      null,
    equityCurve: (user.equityCurve || []).slice(-30),
    competitionName: user.competitionName || undefined,
    partnerName: user.partnerName || undefined,
  };
}

function queueAutoMirrorEventForTrade(
  user: UserLedger,
  tr: ServerDemoTrade,
  action: TradeMirrorEventAction,
  exitPrice: number | null,
  pnlUsd: number | null,
  closeReason: 'MANUAL' | 'SL' | 'TP' | 'STOP_OUT' | null,
): void {
  const durationSec =
    closeReason && tr.createdAt
      ? Math.max(0, Math.floor((Date.now() - Date.parse(tr.createdAt)) / 1000))
      : null;
  const ev = recordTradeMirrorEvent({
    action,
    accountId: user.uid,
    loginId: user.loginId || 'DEMO',
    traderName: user.displayName || 'Trader',
    symbol: tr.symbol,
    side: tr.side,
    orderType: tr.orderType || 'MARKET',
    lotSize: tr.lotSize,
    entryPrice: tr.entryPrice,
    exitPrice,
    stopLoss: tr.stopLoss,
    takeProfit: tr.takeProfit,
    pnlUsd,
    durationSec,
    closeReason,
    flaggedShortHold: durationSec !== null && durationSec < MIN_TRADE_HOLD_SECONDS,
  });
  pendingAutoMirrorEvents.push(ev);
}

function liquidateAllOpenPositions(
  user: UserLedger,
  quoteMap: Record<string, { bid: number; ask: number; price: number }>,
  reason: 'STOP_OUT' | 'TP',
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
    queueAutoMirrorEventForTrade(user, tr, 'CLOSE_AUTO', exitPx, tr.pnlUsd, reason);
  }
}

export function evaluateMarketTriggers(
  quoteMap: Record<string, { bid: number; ask: number; price: number }>,
): boolean {
  const store = ensureStore();
  let anyMutated = false;
  const today = todayUtcKey();

  for (const user of Object.values(store.users)) {
    let userMutated = false;
    ensurePropFirmDefaults(user);
    const leverage = user.leverage || 100;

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
          .reduce(
            (s, t) => s + computeRequiredMarginUsd(t.symbol, t.lotSize, t.entryPrice, leverage),
            0,
          );
        const reqMargin = computeRequiredMarginUsd(
          tr.symbol,
          tr.lotSize,
          fillPrice,
          leverage,
        );
        if (user.demoBalanceUsd - usedMargin >= reqMargin) {
          tr.status = 'open';
          tr.entryPrice = fillPrice;
          tr.createdAt = new Date().toISOString();
          if (!user.tradingDays!.includes(today)) {
            user.tradingDays!.push(today);
          }
          queueAutoMirrorEventForTrade(user, tr, 'PENDING_TRIGGERED', null, null, null);
          userMutated = true;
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
        const pnl = computeTradePnlUsd(
          tr.symbol,
          tr.side,
          tr.lotSize,
          tr.entryPrice,
          exitPx,
        );
        tr.exitPrice = exitPx;
        tr.pnlUsd = Number(pnl.toFixed(2));
        tr.status = 'closed';
        tr.closeReason = reason;
        tr.closedAt = new Date().toISOString();
        user.demoBalanceUsd = Number(
          Math.max(0, user.demoBalanceUsd + tr.pnlUsd).toFixed(2),
        );
        user.equityCurve!.push({
          time: new Date().toISOString(),
          equity: user.demoBalanceUsd,
        });
        if (user.equityCurve!.length > 40) user.equityCurve = user.equityCurve!.slice(-40);
        queueAutoMirrorEventForTrade(user, tr, 'CLOSE_AUTO', exitPx, tr.pnlUsd, reason);
        userMutated = true;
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
    const accountSize = user.challengeAccountSize || 0;
    if (!user.isPropAccount && accountSize <= 0) {
      continue;
    }

    if (user.dailyStartDate !== today) {
      user.dailyStartDate = today;
      user.dailyStartEquityUsd = equity;
      userMutated = true;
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
      user.equityCurve!.push({
        time: new Date().toISOString(),
        equity: user.demoBalanceUsd,
      });
      userMutated = true;
    } else if (overallDrawdownUsed >= maxDrawdownLimit) {
      liquidateAllOpenPositions(user, quoteMap, 'STOP_OUT');
      user.challengePhase = 'BREACHED';
      user.breachReason = 'MAX_DRAWDOWN';
      user.equityCurve!.push({
        time: new Date().toISOString(),
        equity: user.demoBalanceUsd,
      });
      userMutated = true;
    } else {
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
          liquidateAllOpenPositions(user, quoteMap, 'TP');
          user.challengePhase = 'PHASE_2';
          user.demoBalanceUsd = accountSize;
          user.dailyStartEquityUsd = accountSize;
          user.dailyStartDate = today;
          user.tradingDays = [];
          user.equityCurve = [{ time: new Date().toISOString(), equity: accountSize }];
        }
        userMutated = true;
      } else if (
        user.challengePhase === 'PHASE_2' &&
        profitPct >= rules.phase2TargetPct &&
        daysCount >= rules.minTradingDays
      ) {
        user.challengePhase = 'FUNDED';
        user.fundedAt = new Date().toISOString();
        user.equityCurve!.push({ time: new Date().toISOString(), equity });
        userMutated = true;
      }
    }

    if (userMutated) {
      anyMutated = true;
      markDirty({ userUid: user.uid });
    }
  }

  return anyMutated;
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
  user.challengeStartedAt = nowIso;
  user.breachReason = null;
  user.dailyStartDate = todayUtcKey();
  user.dailyStartEquityUsd = size;
  user.tradingDays = [];
  user.fundedAt = null;
  user.equityCurve = [{ time: nowIso, equity: size }];
  user.demoBalanceUsd = size;
  user.demoTrades = [];
  markDirty({ userUid: uid });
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
  filterPartnerId?: string | null,
) {
  const store = ensureStore();
  const cleanFilter =
    typeof filterPartnerId === 'string' && filterPartnerId.trim() && filterPartnerId !== 'all'
      ? filterPartnerId.trim()
      : null;

  const entries = Object.values(store.users)
    .filter((u) => {
      if (!u.isPropAccount) return false;
      if (!cleanFilter) return true;
      const pid = u.partnerId || DEFAULT_PARTNER_ID;
      return pid === cleanFilter;
    })
    .map((u) => {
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
        tradesCount: u.demoTrades.filter(
          (t) => t.status === 'open' || t.status === 'closed',
        ).length,
        tradingDaysCount: u.tradingDays?.length || 0,
        challengeAccountSize: size,
        challengePhase: phase,
        partnerId: u.partnerId || DEFAULT_PARTNER_ID,
        partnerName: u.partnerName || DEFAULT_PARTNER_NAME,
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
  return computeInstrumentPnlUsd(symbol, side, lotSize, entryPrice, currentPrice);
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function normalizeLoginPrefix(raw?: string): string {
  const cleaned = (raw || 'UFX')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  return cleaned.length >= 2 ? cleaned : 'UFX';
}

export function normalizeCustomLoginId(raw?: string): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,6}-[A-Z0-9]{3,16}$/.test(cleaned)) return null;
  return cleaned;
}

function generateLoginId(
  existing: Record<string, IssuedPropAccount>,
  prefixRaw?: string,
): string {
  const prefix = normalizeLoginPrefix(prefixRaw);
  const useSevenDigits = prefix !== 'UFX';
  const minVal = useSevenDigits ? 1000000 : 100000;
  const maxVal = useSevenDigits ? 9999999 : 999999;
  for (let i = 0; i < 20; i += 1) {
    const digits = crypto.randomInt(minVal, maxVal);
    const id = `${prefix}-${digits}`;
    if (!existing[id]) return id;
  }
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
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
  partnerId?: string;
  partnerName?: string;
  loginPrefix?: string;
  customLoginId?: string;
  paymentReference?: string | null;
  customPassword?: string;
  rules?: Partial<PropAccountRules>;
}

export class PropAccountInputError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'PropAccountInputError';
    this.statusCode = statusCode;
  }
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
  const safeSize =
    Number.isFinite(size) && size >= 1000 && size <= 500000 ? size : 10000;
  const rules: PropAccountRules = {
    profitTargetPct: clampNum(
      input.rules?.profitTargetPct,
      1,
      50,
      DEFAULT_RULES.profitTargetPct,
    ),
    phase2TargetPct: clampNum(
      input.rules?.phase2TargetPct,
      0,
      50,
      DEFAULT_RULES.phase2TargetPct,
    ),
    maxDailyLossPct: clampNum(
      input.rules?.maxDailyLossPct,
      1,
      20,
      DEFAULT_RULES.maxDailyLossPct,
    ),
    maxDrawdownPct: clampNum(
      input.rules?.maxDrawdownPct,
      2,
      30,
      DEFAULT_RULES.maxDrawdownPct,
    ),
    minTradingDays: Math.round(
      clampNum(input.rules?.minTradingDays, 0, 30, DEFAULT_RULES.minTradingDays),
    ),
  };

  let loginId: string;
  if (typeof input.customLoginId === 'string' && input.customLoginId.trim()) {
    const normalized = normalizeCustomLoginId(input.customLoginId);
    if (!normalized) {
      throw new PropAccountInputError(
        'customLoginId must match format PREFIX-ID (e.g. SF5-9124178).',
        400,
      );
    }
    const existingById = store.issuedAccounts[normalized];
    if (existingById) {
      if (cleanRef && existingById.paymentReference === cleanRef) {
        return {
          alreadyProvisioned: true,
          loginId: existingById.loginId,
          password: null,
          account: existingById,
        };
      }
      throw new PropAccountInputError(
        `Login ID ${normalized} is already assigned to another account.`,
        409,
      );
    }
    loginId = normalized;
  } else {
    loginId = generateLoginId(store.issuedAccounts, input.loginPrefix);
  }
  const plainPassword =
    typeof input.customPassword === 'string' && input.customPassword.trim().length >= 6
      ? input.customPassword.trim().slice(0, 64)
      : generateStrongPassword();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasswordScrypt(plainPassword, salt);
  const accountId = `prop_${loginId.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const nowIso = new Date().toISOString();
  const traderName =
    (input.traderName || 'Competition Trader').trim().slice(0, 80) ||
    'Competition Trader';
  const traderEmail = (input.traderEmail || '').trim().slice(0, 160);
  const competitionName =
    (input.competitionName || 'Usy FX Competition').trim().slice(0, 80) ||
    'Usy FX Competition';
  const partnerId = (input.partnerId || DEFAULT_PARTNER_ID).trim().slice(0, 64) || DEFAULT_PARTNER_ID;
  const partnerName =
    (input.partnerName || DEFAULT_PARTNER_NAME).trim().slice(0, 64) || DEFAULT_PARTNER_NAME;

  const issued: IssuedPropAccount = {
    accountId,
    loginId,
    passwordHash: hash,
    passwordSalt: salt,
    traderName,
    traderEmail,
    competitionName,
    partnerId,
    partnerName,
    accountSize: safeSize,
    paymentReference: cleanRef,
    status: 'active',
    isMirrored: false,
    createdAt: nowIso,
    lastLoginAt: null,
    updatedAt: nowIso,
    currentBalance: safeSize,
    dailyStartBalance: safeSize,
    openPositions: [],
    pendingOrders: [],
    tradeHistory: [],
    phase: 'PHASE_1',
    challengeStatus: 'ACTIVE',
    breachReason: null,
    tradingDays: [],
    fundedAt: null,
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
    partnerId,
    partnerName,
    isPropAccount: true,
    propRules: rules,
    challengeAccountSize: safeSize,
    challengePhase: 'PHASE_1',
    challengeStartedAt: nowIso,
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

  markDirty({ userUid: accountId, accountLoginId: loginId });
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
):
  | { ok: true; account: IssuedPropAccount }
  | { ok: false; error: string; statusCode: number } {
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
    return {
      ok: false,
      error: 'This competition account is currently suspended.',
      statusCode: 403,
    };
  }
  acct.lastLoginAt = new Date().toISOString();
  markDirty({ accountLoginId: key });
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
      const equityUsd = ledger
        ? Number((ledger.demoBalanceUsd + floating).toFixed(2))
        : a.accountSize;
      const profitPct = Number((((equityUsd - a.accountSize) / a.accountSize) * 100).toFixed(2));
      return {
        accountId: a.accountId,
        loginId: a.loginId,
        traderName: a.traderName,
        traderEmail: a.traderEmail,
        competitionName: a.competitionName,
        partnerId: a.partnerId || DEFAULT_PARTNER_ID,
        partnerName: a.partnerName || DEFAULT_PARTNER_NAME,
        accountSize: a.accountSize,
        phase: ledger?.challengePhase || 'PHASE_1',
        status: a.status,
        equityUsd,
        profitPct,
        paymentReference: a.paymentReference,
        createdAt: a.createdAt,
        lastLoginAt: a.lastLoginAt,
        isMirrored: Boolean(a.isMirrored),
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
      markDirty({ userUid: acct.accountId });
    }
    acct.status = 'active';
  }
  markDirty({ accountLoginId: key });
  return { ok: true };
}

export function setIssuedPropFirmAccountMirrored(
  loginIdRaw: string,
  isMirrored: boolean,
): { ok: true; account: IssuedPropAccount } | { ok: false; error: string } {
  const store = ensureStore();
  const key = loginIdRaw.trim().toUpperCase();
  const acct = store.issuedAccounts[key];
  if (!acct) {
    return { ok: false, error: 'Account not found.' };
  }
  acct.isMirrored = Boolean(isMirrored);
  markDirty({ accountLoginId: key });
  return { ok: true, account: acct };
}

export function recordTradeMirrorEvent(input: {
  action: TradeMirrorEventAction;
  accountId: string;
  loginId?: string;
  traderName?: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';
  lotSize: number;
  entryPrice: number;
  exitPrice?: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  pnlUsd?: number | null;
  durationSec?: number | null;
  closeReason?: 'MANUAL' | 'SL' | 'TP' | 'STOP_OUT' | null;
  flaggedShortHold?: boolean;
}): TradeMirrorEvent {
  const store = ensureStore();
  const propAcct = getIssuedPropFirmAccountById(input.accountId);
  const ev: TradeMirrorEvent = {
    id: crypto.randomUUID(),
    action: input.action,
    accountId: input.accountId,
    loginId: propAcct?.loginId || input.loginId || 'DEMO',
    traderName: propAcct?.traderName || input.traderName || 'Trader',
    partnerId: propAcct?.partnerId || DEFAULT_PARTNER_ID,
    partnerName: propAcct?.partnerName || DEFAULT_PARTNER_NAME,
    symbol: input.symbol,
    side: input.side,
    orderType: input.orderType,
    lotSize: Number(input.lotSize.toFixed(2)),
    entryPrice: input.entryPrice,
    exitPrice: input.exitPrice ?? null,
    stopLoss: input.stopLoss ?? null,
    takeProfit: input.takeProfit ?? null,
    pnlUsd: input.pnlUsd ?? null,
    durationSec: input.durationSec ?? null,
    closeReason: input.closeReason ?? null,
    isMirrored: Boolean(propAcct?.isMirrored),
    flaggedShortHold: Boolean(input.flaggedShortHold),
    telegramSent: false,
    createdAt: new Date().toISOString(),
  };

  store.tradeEvents.unshift(ev);
  if (store.tradeEvents.length > MAX_TRADE_EVENTS_KEPT) {
    store.tradeEvents = store.tradeEvents.slice(0, MAX_TRADE_EVENTS_KEPT);
  }
  markDirty({ eventId: ev.id });
  return ev;
}

export function listTradeMirrorEvents(
  limitCount = 100,
  onlyMirrored = false,
  filterPartnerId?: string | null,
): TradeMirrorEvent[] {
  const store = ensureStore();
  const safeLimit = Math.min(MAX_TRADE_EVENTS_KEPT, Math.max(1, Number(limitCount) || 100));
  const cleanPartner =
    typeof filterPartnerId === 'string' && filterPartnerId.trim() && filterPartnerId !== 'all'
      ? filterPartnerId.trim()
      : null;
  let list = store.tradeEvents;
  if (onlyMirrored) {
    list = list.filter((e) => e.isMirrored);
  }
  if (cleanPartner) {
    list = list.filter((e) => (e.partnerId || DEFAULT_PARTNER_ID) === cleanPartner);
  }
  return list.slice(0, safeLimit);
}

export function markTradeEventTelegramSent(eventId: string): void {
  const store = ensureStore();
  const ev = store.tradeEvents.find((e) => e.id === eventId);
  if (!ev) return;
  ev.telegramSent = true;
  markDirty({ eventId: ev.id });
}

export function drainAutoMirrorEvents(): TradeMirrorEvent[] {
  if (pendingAutoMirrorEvents.length === 0) return [];
  const drained = pendingAutoMirrorEvents;
  pendingAutoMirrorEvents = [];
  return drained;
}

// ---------- Multi-Partner Prop Firm App Management ----------

function hashPartnerSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function generatePartnerSecret(): string {
  return `ufx_live_${crypto.randomBytes(24).toString('hex')}`;
}

function slugifyPartnerName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'partner'
  );
}

export function createPropFirmPartner(input: {
  name: string;
  loginPrefix?: string;
  defaultCompetitionName?: string;
}):
  | { ok: true; partner: PropFirmPartner; apiSecret: string }
  | { ok: false; error: string } {
  const store = ensureStore();
  const cleanName = (input.name || '').trim().slice(0, 60);
  if (cleanName.length < 2) {
    return { ok: false, error: 'Partner brand name must be at least 2 characters.' };
  }
  const slug = slugifyPartnerName(cleanName);
  const loginPrefix = normalizeLoginPrefix(input.loginPrefix || cleanName.slice(0, 3));
  const id = `${slug}_${crypto.randomBytes(3).toString('hex')}`;
  const apiSecret = generatePartnerSecret();
  const secretHash = hashPartnerSecret(apiSecret);
  const secretPreview = apiSecret.slice(-4);
  const defaultCompetitionName =
    (input.defaultCompetitionName || `${cleanName} Challenge`).trim().slice(0, 80) ||
    `${cleanName} Challenge`;

  const partner: PropFirmPartner = {
    id,
    name: cleanName,
    slug,
    loginPrefix,
    secretHash,
    secretPreview,
    status: 'active',
    defaultCompetitionName,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
  };

  store.partners[id] = partner;
  markDirty({ partnerId: id });
  return { ok: true, partner, apiSecret };
}

export function rotatePropFirmPartnerSecret(
  partnerIdRaw: string,
):
  | { ok: true; partner: PropFirmPartner; apiSecret: string }
  | { ok: false; error: string } {
  const store = ensureStore();
  const partner = store.partners[partnerIdRaw.trim()];
  if (!partner) {
    return { ok: false, error: 'Partner app not found.' };
  }
  const apiSecret = generatePartnerSecret();
  partner.secretHash = hashPartnerSecret(apiSecret);
  partner.secretPreview = apiSecret.slice(-4);
  partner.status = 'active';
  markDirty({ partnerId: partner.id });
  return { ok: true, partner, apiSecret };
}

export function setPropFirmPartnerStatus(
  partnerIdRaw: string,
  status: 'active' | 'revoked',
): { ok: true; partner: PropFirmPartner } | { ok: false; error: string } {
  const store = ensureStore();
  const partner = store.partners[partnerIdRaw.trim()];
  if (!partner) {
    return { ok: false, error: 'Partner app not found.' };
  }
  partner.status = status;
  markDirty({ partnerId: partner.id });
  return { ok: true, partner };
}

export function authenticatePropFirmPartnerSecret(
  providedSecret: string,
): PropFirmPartner | null {
  const clean = providedSecret.trim();
  if (!clean) return null;
  const store = ensureStore();
  const candidateBuf = Buffer.from(hashPartnerSecret(clean), 'hex');
  for (const partner of Object.values(store.partners)) {
    if (partner.status !== 'active') continue;
    const storedBuf = Buffer.from(partner.secretHash, 'hex');
    if (
      candidateBuf.length === storedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, storedBuf)
    ) {
      partner.lastUsedAt = new Date().toISOString();
      markDirty({ partnerId: partner.id });
      return partner;
    }
  }
  return null;
}

export function hasAnyActivePartner(): boolean {
  const store = ensureStore();
  return Object.values(store.partners).some((p) => p.status === 'active');
}

export function listPropFirmPartners() {
  const store = ensureStore();
  const counts: Record<string, number> = {};
  for (const acct of Object.values(store.issuedAccounts)) {
    const pid = acct.partnerId || DEFAULT_PARTNER_ID;
    counts[pid] = (counts[pid] || 0) + 1;
  }
  return Object.values(store.partners)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      loginPrefix: p.loginPrefix,
      secretPreview: p.secretPreview,
      status: p.status,
      defaultCompetitionName: p.defaultCompetitionName,
      accountsCount: counts[p.id] || 0,
      createdAt: p.createdAt,
      lastUsedAt: p.lastUsedAt,
    }));
}

export function listPartnerFilterOptions(): Array<{ id: string; name: string }> {
  const store = ensureStore();
  const map = new Map<string, string>();
  map.set(DEFAULT_PARTNER_ID, DEFAULT_PARTNER_NAME);
  for (const p of Object.values(store.partners)) {
    map.set(p.id, p.name);
  }
  for (const acct of Object.values(store.issuedAccounts)) {
    const pid = acct.partnerId || DEFAULT_PARTNER_ID;
    if (!map.has(pid)) {
      map.set(pid, acct.partnerName || pid);
    }
  }
  return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
}

