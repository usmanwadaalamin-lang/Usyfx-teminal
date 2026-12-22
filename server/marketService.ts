import {
  getInstrument,
  type InstrumentCategory,
  type InstrumentDef,
  INSTRUMENTS,
  type InstrumentSubGroup,
} from '../shared/instruments.ts';

export interface MarketQuote {
  symbol: string;
  name: string;
  nameHa: string;
  category: InstrumentCategory;
  subGroup: InstrumentSubGroup;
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

interface QuoteCache {
  quotes: MarketQuote[];
  fetchedAt: number;
}

let quoteCache: QuoteCache | null = null;
let tvBlockedUntil = 0;

const TF_SEC_MAP: Record<string, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

const MAX_CANDLES = 1000;

interface CandleCacheEntry {
  candles: CandlePoint[];
  fetchedAt: number;
}

const CANDLE_CACHE_TTL_MS: Record<string, number> = {
  '1m': 20_000,
  '5m': 45_000,
  '15m': 60_000,
  '1H': 120_000,
  '4H': 300_000,
  '1D': 600_000,
};

// In-memory live OHLC accumulator + historical candle cache (stale-while-error keeps history intact)
const liveCandleBuckets = new Map<string, Map<number, CandlePoint>>();
const historicalCandleCache = new Map<string, CandleCacheEntry>();

function recordLiveTickIntoCandles(quotes: MarketQuote[]): void {
  const nowSec = Math.floor(Date.now() / 1000);
  for (const q of quotes) {
    if (!Number.isFinite(q.price) || q.price <= 0) continue;
    for (const [tf, step] of Object.entries(TF_SEC_MAP)) {
      const bucketTime = nowSec - (nowSec % step);
      const key = `${q.symbol}:${tf}`;
      let buckets = liveCandleBuckets.get(key);
      if (!buckets) {
        buckets = new Map<number, CandlePoint>();
        liveCandleBuckets.set(key, buckets);
      }
      const existing = buckets.get(bucketTime);
      if (!existing) {
        let prevClose = q.price;
        let maxPrevT = -1;
        for (const [t, c] of buckets.entries()) {
          if (t < bucketTime && t > maxPrevT) {
            maxPrevT = t;
            prevClose = c.close;
          }
        }
        buckets.set(bucketTime, {
          time: bucketTime,
          open: prevClose,
          high: Number(Math.max(prevClose, q.price).toFixed(q.decimals)),
          low: Number(Math.min(prevClose, q.price).toFixed(q.decimals)),
          close: q.price,
        });
        if (buckets.size > 60) {
          const oldest = Math.min(...buckets.keys());
          buckets.delete(oldest);
        }
      } else {
        existing.high = Number(Math.max(existing.high, q.price).toFixed(q.decimals));
        existing.low = Number(Math.min(existing.low, q.price).toFixed(q.decimals));
        existing.close = q.price;
      }
    }
  }
}

function mergeWithLiveTickCandles(
  symbol: string,
  timeframe: string,
  basePts: CandlePoint[],
  decimals: number,
  livePrice: number,
): CandlePoint[] {
  const byTime = new Map<number, CandlePoint>();
  for (const p of basePts) {
    byTime.set(p.time, { ...p });
  }
  const liveMap = liveCandleBuckets.get(`${symbol}:${timeframe}`);
  if (liveMap && liveMap.size > 0) {
    const lastHistTime = basePts.length > 0 ? basePts[basePts.length - 1].time : 0;
    for (const [t, lc] of liveMap.entries()) {
      if (t >= lastHistTime) {
        const hist = byTime.get(t);
        if (hist) {
          byTime.set(t, {
            time: t,
            open: hist.open,
            high: Number(Math.max(hist.high, lc.high).toFixed(decimals)),
            low: Number(Math.min(hist.low, lc.low).toFixed(decimals)),
            close: lc.close,
          });
        } else {
          byTime.set(t, { ...lc });
        }
      }
    }
  }

  let pts = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  if (pts.length > MAX_CANDLES) pts = pts.slice(-MAX_CANDLES);

  const def = getInstrument(symbol);
  if (def?.category !== 'crypto') {
    for (let i = 1; i < pts.length; i++) {
      const openPx = pts[i - 1].close;
      pts[i].open = openPx;
      pts[i].high = Number(Math.max(pts[i].high, openPx, pts[i].close).toFixed(decimals));
      pts[i].low = Number(Math.min(pts[i].low, openPx, pts[i].close).toFixed(decimals));
    }
  }

  const step = TF_SEC_MAP[timeframe] || 300;
  const nowSec = Math.floor(Date.now() / 1000);
  const currentBucket = nowSec - (nowSec % step);
  if (pts.length > 0) {
    const last = pts[pts.length - 1];
    if (currentBucket > last.time && timeframe !== '1D') {
      pts.push({
        time: currentBucket,
        open: last.close,
        high: Number(Math.max(last.close, livePrice).toFixed(decimals)),
        low: Number(Math.min(last.close, livePrice).toFixed(decimals)),
        close: livePrice,
      });
      if (pts.length > MAX_CANDLES) pts = pts.slice(-MAX_CANDLES);
    } else {
      last.close = livePrice;
      last.high = Number(Math.max(last.high, last.open, livePrice).toFixed(decimals));
      last.low = Number(Math.min(last.low, last.open, livePrice).toFixed(decimals));
    }
  }
  return pts;
}

function alignSeriesToSpot(
  pts: CandlePoint[],
  livePrice: number,
  decimals: number,
  maxRelOffset = 0.04,
): CandlePoint[] {
  if (pts.length === 0 || !Number.isFinite(livePrice) || livePrice <= 0) return pts;
  const lastClose = pts[pts.length - 1].close;
  if (!Number.isFinite(lastClose) || lastClose <= 0) return pts;
  const delta = livePrice - lastClose;
  if (Math.abs(delta) / livePrice > maxRelOffset) return pts;
  return pts.map((p) => ({
    time: p.time,
    open: Number((p.open + delta).toFixed(decimals)),
    high: Number((p.high + delta).toFixed(decimals)),
    low: Number((p.low + delta).toFixed(decimals)),
    close: Number((p.close + delta).toFixed(decimals)),
  }));
}

interface TvScanQuote {
  close: number;
  bid: number | null;
  ask: number | null;
  changePct: number | null;
  changeAbs: number | null;
}

async function fetchTradingViewQuotes(
  market: 'forex' | 'cfd',
  tickers: string[],
): Promise<Record<string, TvScanQuote>> {
  if (tickers.length === 0 || Date.now() < tvBlockedUntil) return {};
  try {
    const res = await fetch(`https://scanner.tradingview.com/${market}/scan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
      body: JSON.stringify({
        symbols: { tickers },
        columns: ['close', 'bid', 'ask', 'change', 'change_abs'],
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (res.status === 403 || res.status === 429) {
      tvBlockedUntil = Date.now() + 30000;
      return {};
    }
    if (!res.ok) return {};
    const json = (await res.json()) as {
      data?: Array<{ s: string; d: Array<number | null> }>;
    };
    const out: Record<string, TvScanQuote> = {};
    for (const row of json.data || []) {
      const [close, bid, ask, changePct, changeAbs] = row.d || [];
      if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) continue;
      out[row.s] = {
        close,
        bid: typeof bid === 'number' && Number.isFinite(bid) && bid > 0 ? bid : null,
        ask: typeof ask === 'number' && Number.isFinite(ask) && ask > 0 ? ask : null,
        changePct: typeof changePct === 'number' && Number.isFinite(changePct) ? changePct : null,
        changeAbs: typeof changeAbs === 'number' && Number.isFinite(changeAbs) ? changeAbs : null,
      };
    }
    return out;
  } catch {
    return {};
  }
}

interface YahooSparkMeta {
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
}

async function fetchYahooSparkBatch(symbols: string[]): Promise<Record<string, YahooSparkMeta>> {
  if (symbols.length === 0) return {};
  const chunks: string[][] = [];
  for (let i = 0; i < symbols.length; i += 20) {
    chunks.push(symbols.slice(i, i + 20));
  }
  const out: Record<string, YahooSparkMeta> = {};
  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const url = `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${encodeURIComponent(
          chunk.join(','),
        )}&range=1d&interval=5m`;
        const res = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          spark?: {
            result?: Array<{
              symbol: string;
              response?: Array<{ meta?: YahooSparkMeta }>;
            }>;
          };
        };
        for (const item of json.spark?.result || []) {
          const meta = item.response?.[0]?.meta;
          if (meta && typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0) {
            out[item.symbol] = meta;
          }
        }
      } catch {
        // ignore chunk error
      }
    }),
  );
  return out;
}

interface Binance24h {
  symbol: string;
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
  bidPrice: string;
  askPrice: string;
}

interface BinanceBook {
  symbol: string;
  bidPrice: string;
  askPrice: string;
}

async function fetchBinanceBatch(symbols: string[]): Promise<{
  tickers: Record<string, Binance24h>;
  books: Record<string, BinanceBook>;
}> {
  if (symbols.length === 0) return { tickers: {}, books: {} };
  const enc = encodeURIComponent(JSON.stringify(symbols));
  const tickers: Record<string, Binance24h> = {};
  const books: Record<string, BinanceBook> = {};
  await Promise.all([
    fetch(`https://api.binance.com/api/v3/ticker/24hr?symbols=${enc}`, {
      signal: AbortSignal.timeout(3500),
    })
      .then(async (res) => {
        if (!res.ok) return;
        const rows = (await res.json()) as Binance24h[];
        if (Array.isArray(rows)) {
          for (const r of rows) tickers[r.symbol] = r;
        }
      })
      .catch(() => undefined),
    fetch(`https://api.binance.com/api/v3/ticker/bookTicker?symbols=${enc}`, {
      signal: AbortSignal.timeout(3500),
    })
      .then(async (res) => {
        if (!res.ok) return;
        const rows = (await res.json()) as BinanceBook[];
        if (Array.isArray(rows)) {
          for (const r of rows) books[r.symbol] = r;
        }
      })
      .catch(() => undefined),
  ]);
  return { tickers, books };
}

async function fetchGoldApiPrices(codes: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  await Promise.all(
    codes.map(async (code) => {
      try {
        const res = await fetch(`https://api.gold-api.com/price/${code}`, {
          signal: AbortSignal.timeout(3500),
        });
        if (!res.ok) return;
        const json = (await res.json()) as { price?: number };
        if (typeof json.price === 'number' && Number.isFinite(json.price) && json.price > 0) {
          out[code] = json.price;
        }
      } catch {
        // ignore error
      }
    }),
  );
  return out;
}

function buildFallbackQuote(def: InstrumentDef): MarketQuote {
  const price = def.fallbackPrice;
  const half = (def.defaultSpreadPips * def.pipUnit) / 2;
  return {
    symbol: def.symbol,
    name: def.name,
    nameHa: def.nameHa,
    category: def.category,
    subGroup: def.subGroup,
    price,
    changeAbs: 0,
    changePct: 0,
    bid: Number((price - half).toFixed(def.decimals)),
    ask: Number((price + half).toFixed(def.decimals)),
    spreadPips: def.defaultSpreadPips,
    decimals: def.decimals,
    source: 'cached-feed',
  };
}

export async function getLiveMarketQuotes(): Promise<MarketQuote[]> {
  const now = Date.now();
  if (quoteCache && now - quoteCache.fetchedAt < 900) {
    return quoteCache.quotes;
  }

  const prevBySymbol: Record<string, MarketQuote> = Object.fromEntries(
    (quoteCache?.quotes || []).map((q) => [q.symbol, q]),
  );

  const forexTvTickers = INSTRUMENTS.filter((i) => i.tvMarket === 'forex').map((i) => i.tvTicker);
  const cfdTvTickers = INSTRUMENTS.filter((i) => i.tvMarket === 'cfd').map((i) => i.tvTicker);
  const yahooSymbols = INSTRUMENTS.filter((i) => i.category !== 'crypto' && i.yahooSym).map(
    (i) => i.yahooSym as string,
  );
  const binanceSymbols = INSTRUMENTS.filter((i) => i.category === 'crypto' && i.binanceSym).map(
    (i) => i.binanceSym as string,
  );
  const goldApiCodes = INSTRUMENTS.filter((i) => i.goldApiCode).map((i) => i.goldApiCode as string);

  const [tvForex, tvCfd, yahooMetaMap, binance, spotMetals] = await Promise.all([
    fetchTradingViewQuotes('forex', forexTvTickers),
    fetchTradingViewQuotes('cfd', cfdTvTickers),
    fetchYahooSparkBatch(yahooSymbols),
    fetchBinanceBatch(binanceSymbols),
    fetchGoldApiPrices(goldApiCodes),
  ]);

  const quotes: MarketQuote[] = INSTRUMENTS.map((def) => {
    const fallback = prevBySymbol[def.symbol] || buildFallbackQuote(def);
    const halfSpread = (def.defaultSpreadPips * def.pipUnit) / 2;

    // Crypto via Binance live ticker + orderbook bid/ask
    if (def.category === 'crypto' && def.binanceSym) {
      const book = binance.books[def.binanceSym];
      const tk = binance.tickers[def.binanceSym];
      const bidRaw = book ? parseFloat(book.bidPrice) : tk ? parseFloat(tk.bidPrice) : NaN;
      const askRaw = book ? parseFloat(book.askPrice) : tk ? parseFloat(tk.askPrice) : NaN;
      const lastRaw = tk ? parseFloat(tk.lastPrice) : NaN;
      const price =
        Number.isFinite(bidRaw) && bidRaw > 0 && Number.isFinite(askRaw) && askRaw > 0
          ? Number(((bidRaw + askRaw) / 2).toFixed(def.decimals))
          : Number.isFinite(lastRaw) && lastRaw > 0
            ? Number(lastRaw.toFixed(def.decimals))
            : NaN;
      if (Number.isFinite(price) && price > 0) {
        const bid = Number.isFinite(bidRaw) && bidRaw > 0 ? Number(bidRaw.toFixed(def.decimals)) : Number((price - halfSpread).toFixed(def.decimals));
        const ask = Number.isFinite(askRaw) && askRaw > 0 ? Number(askRaw.toFixed(def.decimals)) : Number((price + halfSpread).toFixed(def.decimals));
        const changeAbs = tk ? Number(parseFloat(tk.priceChange).toFixed(def.decimals)) : fallback.changeAbs;
        const changePct = tk ? Number(parseFloat(tk.priceChangePercent).toFixed(2)) : fallback.changePct;
        return {
          symbol: def.symbol,
          name: def.name,
          nameHa: def.nameHa,
          category: def.category,
          subGroup: def.subGroup,
          price,
          changeAbs,
          changePct,
          bid,
          ask,
          spreadPips: Number(Math.max(0.1, (ask - bid) / def.pipUnit).toFixed(1)),
          decimals: def.decimals,
          source: 'binance-live',
        };
      }
      return fallback;
    }

    // Priority 1: Live TradingView Scanner
    const tv = def.tvMarket === 'forex' ? tvForex[def.tvTicker] : tvCfd[def.tvTicker];
    if (tv && Number.isFinite(tv.close) && tv.close > 0) {
      const price = Number(tv.close.toFixed(def.decimals));
      let bid = tv.bid !== null ? Number(tv.bid.toFixed(def.decimals)) : Number((price - halfSpread).toFixed(def.decimals));
      let ask = tv.ask !== null ? Number(tv.ask.toFixed(def.decimals)) : Number((price + halfSpread).toFixed(def.decimals));
      const maxDrift = price * 0.015;
      if (ask < bid || Math.abs(bid - price) > maxDrift || Math.abs(ask - price) > maxDrift) {
        bid = Number((price - halfSpread).toFixed(def.decimals));
        ask = Number((price + halfSpread).toFixed(def.decimals));
      }
      const mid = Number(((bid + ask) / 2).toFixed(def.decimals));
      return {
        symbol: def.symbol,
        name: def.name,
        nameHa: def.nameHa,
        category: def.category,
        subGroup: def.subGroup,
        price: mid,
        changeAbs: tv.changeAbs !== null ? Number(tv.changeAbs.toFixed(def.decimals)) : fallback.changeAbs,
        changePct: tv.changePct !== null ? Number(tv.changePct.toFixed(2)) : fallback.changePct,
        bid,
        ask,
        spreadPips: Number(Math.max(0.1, (ask - bid) / def.pipUnit).toFixed(1)),
        decimals: def.decimals,
        source: 'tradingview-live',
      };
    }

    // Priority 2: Spot Metals live API (XAU, XAG, XPT, XPD)
    const yahooMeta = def.yahooSym ? yahooMetaMap[def.yahooSym] : undefined;
    if (def.goldApiCode && spotMetals[def.goldApiCode]) {
      const price = Number(spotMetals[def.goldApiCode].toFixed(def.decimals));
      const prev =
        typeof yahooMeta?.chartPreviousClose === 'number' && yahooMeta.chartPreviousClose > 0
          ? yahooMeta.chartPreviousClose
          : typeof yahooMeta?.previousClose === 'number' && yahooMeta.previousClose > 0
            ? yahooMeta.previousClose
            : price;
      // Avoid bogus changePct when futures prev close differs from spot by >5%
      const changeOk = Math.abs(price - prev) / price < 0.05;
      return {
        symbol: def.symbol,
        name: def.name,
        nameHa: def.nameHa,
        category: def.category,
        subGroup: def.subGroup,
        price,
        changeAbs: changeOk ? Number((price - prev).toFixed(def.decimals)) : fallback.changeAbs,
        changePct: changeOk && prev > 0 ? Number((((price - prev) / prev) * 100).toFixed(2)) : fallback.changePct,
        bid: Number((price - halfSpread).toFixed(def.decimals)),
        ask: Number((price + halfSpread).toFixed(def.decimals)),
        spreadPips: def.defaultSpreadPips,
        decimals: def.decimals,
        source: 'gold-api-live',
      };
    }

    // Priority 3: Yahoo Spark live batch feed (FX, Oil, Indices)
    if (yahooMeta && typeof yahooMeta.regularMarketPrice === 'number' && yahooMeta.regularMarketPrice > 0) {
      const price = Number(yahooMeta.regularMarketPrice.toFixed(def.decimals));
      const prev =
        typeof yahooMeta.chartPreviousClose === 'number' && yahooMeta.chartPreviousClose > 0
          ? yahooMeta.chartPreviousClose
          : typeof yahooMeta.previousClose === 'number' && yahooMeta.previousClose > 0
            ? yahooMeta.previousClose
            : price;
      return {
        symbol: def.symbol,
        name: def.name,
        nameHa: def.nameHa,
        category: def.category,
        subGroup: def.subGroup,
        price,
        changeAbs: Number((price - prev).toFixed(def.decimals)),
        changePct: prev > 0 ? Number((((price - prev) / prev) * 100).toFixed(2)) : 0,
        bid: Number((price - halfSpread).toFixed(def.decimals)),
        ask: Number((price + halfSpread).toFixed(def.decimals)),
        spreadPips: def.defaultSpreadPips,
        decimals: def.decimals,
        source: 'yahoo-live',
      };
    }

    return fallback;
  });

  quoteCache = { quotes, fetchedAt: now };
  recordLiveTickIntoCandles(quotes);
  return quotes;
}

function aggregateToFourHour(points: CandlePoint[], decimals: number): CandlePoint[] {
  const buckets = new Map<number, CandlePoint>();
  for (const p of points) {
    const bucketTime = p.time - (p.time % 14400);
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, { ...p, time: bucketTime });
    } else {
      existing.high = Number(Math.max(existing.high, p.high).toFixed(decimals));
      existing.low = Number(Math.min(existing.low, p.low).toFixed(decimals));
      existing.close = p.close;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

export async function getSymbolCandles(
  symbol: string,
  timeframe: string,
): Promise<CandlePoint[]> {
  const quotes = await getLiveMarketQuotes();
  const def = getInstrument(symbol);
  const quote = quotes.find((q) => q.symbol === symbol) || quotes[0];
  const decimals = quote.decimals;
  const livePrice = quote.price;
  const step = TF_SEC_MAP[timeframe] || 300;
  const cacheKey = `${symbol}:${timeframe}`;
  const cached = historicalCandleCache.get(cacheKey);
  const ttl = CANDLE_CACHE_TTL_MS[timeframe] || 45_000;

  // Serve fresh cached historical candles merged with live ticks to prevent upstream rate-limits
  if (cached && cached.candles.length >= 20 && Date.now() - cached.fetchedAt < ttl) {
    const aligned =
      def?.category === 'crypto'
        ? cached.candles
        : alignSeriesToSpot(cached.candles, livePrice, decimals, def?.category === 'metals' ? 0.08 : 0.03);
    return mergeWithLiveTickCandles(symbol, timeframe, aligned, decimals, livePrice);
  }

  // Live Binance klines (up to 1,000 bars) for all Crypto + XAU/USD (PAXGUSDT spot-aligned proxy)
  if (def?.binanceSym) {
    const binanceMap: Record<string, string> = {
      '1m': '1m',
      '5m': '5m',
      '15m': '15m',
      '1H': '1h',
      '4H': '4h',
      '1D': '1d',
    };
    const interval = binanceMap[timeframe] || '5m';
    try {
      const res = await fetch(
        `https://api.binance.com/api/v3/klines?symbol=${def.binanceSym}&interval=${interval}&limit=${MAX_CANDLES}`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (res.ok) {
        const raw = (await res.json()) as Array<[number, string, string, string, string]>;
        if (Array.isArray(raw) && raw.length > 0) {
          const map = new Map<number, CandlePoint>();
          for (const c of raw) {
            const t = Math.floor(c[0] / 1000);
            map.set(t, {
              time: t,
              open: Number(parseFloat(c[1]).toFixed(decimals)),
              high: Number(parseFloat(c[2]).toFixed(decimals)),
              low: Number(parseFloat(c[3]).toFixed(decimals)),
              close: Number(parseFloat(c[4]).toFixed(decimals)),
            });
          }
          let pts = Array.from(map.values()).sort((a, b) => a.time - b.time);
          if (pts.length > MAX_CANDLES) pts = pts.slice(-MAX_CANDLES);
          if (pts.length > 0) {
            if (symbol === 'XAU/USD') {
              pts = alignSeriesToSpot(pts, livePrice, decimals, 0.05);
            }
            if (pts.length >= 20) {
              historicalCandleCache.set(cacheKey, { candles: pts, fetchedAt: Date.now() });
            }
            return mergeWithLiveTickCandles(symbol, timeframe, pts, decimals, livePrice);
          }
        }
      }
    } catch {
      // Fall through to Yahoo Finance
    }
  }

  // Deep Yahoo Finance OHLCV chart API with query1 -> query2 failover for all FX, Metals, Energies, Indices
  const yahooSym = def?.yahooSym || 'EURUSD=X';
  const yConfig: Record<string, { interval: string; range: string; agg4h?: boolean }> = {
    '1m': { interval: '1m', range: '5d' },
    '5m': { interval: '5m', range: '1mo' },
    '15m': { interval: '15m', range: '1mo' },
    '1H': { interval: '60m', range: '3mo' },
    '4H': { interval: '60m', range: '1y', agg4h: true },
    '1D': { interval: '1d', range: '2y' },
  };
  const cfg = yConfig[timeframe] || yConfig['5m'];
  const yahooHosts = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];

  for (const host of yahooHosts) {
    try {
      const url = `${host}/v8/finance/chart/${encodeURIComponent(
        yahooSym,
      )}?interval=${cfg.interval}&range=${cfg.range}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        chart?: {
          result?: Array<{
            timestamp?: number[];
            indicators?: {
              quote?: Array<{
                open?: Array<number | null>;
                high?: Array<number | null>;
                low?: Array<number | null>;
                close?: Array<number | null>;
              }>;
            };
          }>;
        };
      };
      const result = json.chart?.result?.[0];
      const timestamps = result?.timestamp || [];
      const ohlc = result?.indicators?.quote?.[0];
      if (timestamps.length > 0 && ohlc) {
        const map = new Map<number, CandlePoint>();
        for (let i = 0; i < timestamps.length; i += 1) {
          const rawT = timestamps[i];
          const o = ohlc.open?.[i];
          const h = ohlc.high?.[i];
          const l = ohlc.low?.[i];
          const c = ohlc.close?.[i];
          if (
            typeof rawT === 'number' &&
            typeof o === 'number' &&
            typeof h === 'number' &&
            typeof l === 'number' &&
            typeof c === 'number' &&
            Number.isFinite(o) &&
            Number.isFinite(c) &&
            o > 0 &&
            c > 0
          ) {
            // Bucket-align intraday timestamps so live ticks merge into the active candle smoothly
            const t = timeframe !== '1D' && !cfg.agg4h ? rawT - (rawT % step) : rawT;
            const prev = map.get(t);
            if (!prev) {
              map.set(t, {
                time: t,
                open: Number(o.toFixed(decimals)),
                high: Number(h.toFixed(decimals)),
                low: Number(l.toFixed(decimals)),
                close: Number(c.toFixed(decimals)),
              });
            } else {
              prev.high = Number(Math.max(prev.high, h).toFixed(decimals));
              prev.low = Number(Math.min(prev.low, l).toFixed(decimals));
              prev.close = Number(c.toFixed(decimals));
            }
          }
        }
        let pts = Array.from(map.values()).sort((a, b) => a.time - b.time);
        if (cfg.agg4h) pts = aggregateToFourHour(pts, decimals);
        if (pts.length > MAX_CANDLES) pts = pts.slice(-MAX_CANDLES);
        if (pts.length > 0) {
          if (pts.length >= 20) {
            historicalCandleCache.set(cacheKey, { candles: pts, fetchedAt: Date.now() });
          }
          pts = alignSeriesToSpot(pts, livePrice, decimals, def?.category === 'metals' ? 0.08 : 0.03);
          return mergeWithLiveTickCandles(symbol, timeframe, pts, decimals, livePrice);
        }
      }
    } catch {
      // Try next Yahoo host or Kraken failover
    }
  }

  // Secondary FX failover: Kraken public OHLC (720+ bars, no key, resilient on cloud hosting)
  const krakenPairMap: Record<string, string> = {
    'EUR/USD': 'EURUSD',
    'GBP/USD': 'GBPUSD',
    'USD/JPY': 'USDJPY',
    'AUD/USD': 'AUDUSD',
    'USD/CAD': 'USDCAD',
    'USD/CHF': 'USDCHF',
    'EUR/GBP': 'EURGBP',
    'EUR/JPY': 'EURJPY',
    'EUR/CAD': 'EURCAD',
    'EUR/CHF': 'EURCHF',
  };
  const krakenPair = krakenPairMap[symbol];
  if (krakenPair) {
    const krakenIntervalMap: Record<string, number> = {
      '1m': 1,
      '5m': 5,
      '15m': 15,
      '1H': 60,
      '4H': 240,
      '1D': 1440,
    };
    const kInt = krakenIntervalMap[timeframe] || 5;
    try {
      const res = await fetch(
        `https://api.kraken.com/0/public/OHLC?pair=${krakenPair}&interval=${kInt}`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          error?: string[];
          result?: Record<string, Array<[number, string, string, string, string, ...unknown[]]>>;
        };
        const dataKey = Object.keys(json.result || {}).find((k) => k !== 'last');
        const rows = dataKey ? json.result?.[dataKey] : undefined;
        if ((!json.error || json.error.length === 0) && Array.isArray(rows) && rows.length > 0) {
          const map = new Map<number, CandlePoint>();
          for (const r of rows) {
            const rawT = Number(r[0]);
            const o = parseFloat(r[1]);
            const h = parseFloat(r[2]);
            const l = parseFloat(r[3]);
            const c = parseFloat(r[4]);
            if (Number.isFinite(rawT) && Number.isFinite(o) && Number.isFinite(c) && o > 0 && c > 0) {
              const t = timeframe !== '1D' ? rawT - (rawT % step) : rawT;
              map.set(t, {
                time: t,
                open: Number(o.toFixed(decimals)),
                high: Number(h.toFixed(decimals)),
                low: Number(l.toFixed(decimals)),
                close: Number(c.toFixed(decimals)),
              });
            }
          }
          let pts = Array.from(map.values()).sort((a, b) => a.time - b.time);
          if (pts.length > MAX_CANDLES) pts = pts.slice(-MAX_CANDLES);
          if (pts.length > 0) {
            if (pts.length >= 20) {
              historicalCandleCache.set(cacheKey, { candles: pts, fetchedAt: Date.now() });
            }
            pts = alignSeriesToSpot(pts, livePrice, decimals, 0.03);
            return mergeWithLiveTickCandles(symbol, timeframe, pts, decimals, livePrice);
          }
        }
      }
    } catch {
      // Fall through to stale cache
    }
  }

  // Fallback to stale cached history if upstream is temporarily unavailable (never wipe to 1 candle)
  if (cached && cached.candles.length > 1) {
    const aligned =
      def?.category === 'crypto'
        ? cached.candles
        : alignSeriesToSpot(cached.candles, livePrice, decimals, def?.category === 'metals' ? 0.08 : 0.03);
    return mergeWithLiveTickCandles(symbol, timeframe, aligned, decimals, livePrice);
  }

  // Emergency minimal live candle only on a cold start with zero prior history
  const nowSec = Math.floor(Date.now() / 1000);
  const bucket = nowSec - (nowSec % step);
  return mergeWithLiveTickCandles(
    symbol,
    timeframe,
    [{ time: bucket, open: livePrice, high: livePrice, low: livePrice, close: livePrice }],
    decimals,
    livePrice,
  );
}
