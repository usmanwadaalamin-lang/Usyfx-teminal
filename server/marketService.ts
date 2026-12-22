export interface MarketQuote {
  symbol: string;
  name: string;
  nameHa: string;
  category: 'forex' | 'metals' | 'crypto';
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

const TF_SEC_MAP: Record<string, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

// In-memory live OHLC accumulator fed by every live quote tick (TradingView/Binance)
const liveCandleBuckets = new Map<string, Map<number, CandlePoint>>();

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
        if (buckets.size > 160) {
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
          // Preserve real high/low range while applying live TradingView tick precision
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
  if (pts.length > 120) pts = pts.slice(-120);

  // Ensure smooth open-to-previous-close continuity on non-crypto feeds
  if (symbol !== 'BTC/USD') {
    for (let i = 1; i < pts.length; i++) {
      const openPx = pts[i - 1].close;
      pts[i].open = openPx;
      pts[i].high = Number(Math.max(pts[i].high, openPx, pts[i].close).toFixed(decimals));
      pts[i].low = Number(Math.min(pts[i].low, openPx, pts[i].close).toFixed(decimals));
    }
  }

  // Ensure the active live bucket exists so the live candle opens on time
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
      if (pts.length > 120) pts = pts.slice(-120);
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
  maxRelOffset = 0.03,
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

interface YahooQuoteMeta {
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
}

async function fetchYahooLiveMeta(yahooSym: string): Promise<YahooQuoteMeta | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      yahooSym,
    )}?interval=1m&range=1d`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      chart?: { result?: Array<{ meta?: YahooQuoteMeta }> };
    };
    return json.chart?.result?.[0]?.meta || null;
  } catch {
    return null;
  }
}

interface BinanceTicker {
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
  bidPrice: string;
  askPrice: string;
}

async function fetchBinanceBtcLive(): Promise<BinanceTicker | null> {
  try {
    const res = await fetch('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT', {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    return (await res.json()) as BinanceTicker;
  } catch {
    return null;
  }
}

function buildYahooQuote(
  symbol: string,
  name: string,
  nameHa: string,
  category: 'forex' | 'metals' | 'crypto',
  decimals: number,
  pipUnit: number,
  defaultSpreadPips: number,
  meta: YahooQuoteMeta | null,
  fallback: MarketQuote,
): MarketQuote {
  const px = meta?.regularMarketPrice;
  if (typeof px !== 'number' || !Number.isFinite(px) || px <= 0) {
    return fallback;
  }
  const price = Number(px.toFixed(decimals));
  const prev =
    typeof meta?.chartPreviousClose === 'number' && meta.chartPreviousClose > 0
      ? meta.chartPreviousClose
      : typeof meta?.previousClose === 'number' && meta.previousClose > 0
        ? meta.previousClose
        : price;
  const changeAbs = Number((price - prev).toFixed(decimals));
  const changePct = prev > 0 ? Number((((price - prev) / prev) * 100).toFixed(2)) : 0;
  const halfSpread = (defaultSpreadPips * pipUnit) / 2;
  const bid = Number((price - halfSpread).toFixed(decimals));
  const ask = Number((price + halfSpread).toFixed(decimals));

  return {
    symbol,
    name,
    nameHa,
    category,
    price,
    changeAbs,
    changePct,
    bid,
    ask,
    spreadPips: defaultSpreadPips,
    decimals,
    source: 'yahoo-live',
  };
}

interface TvScanResponse {
  data?: Array<{
    s: string;
    d: Array<number | null>;
  }>;
}

interface TvScanQuote {
  close: number;
  bid: number | null;
  ask: number | null;
  changePct: number | null;
  changeAbs: number | null;
  updateTime: number | null;
}

async function fetchTradingViewQuotes(
  market: 'forex' | 'cfd',
  tickers: string[],
): Promise<Record<string, TvScanQuote>> {
  try {
    const res = await fetch(`https://scanner.tradingview.com/${market}/scan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
      body: JSON.stringify({
        symbols: { tickers },
        columns: ['close', 'bid', 'ask', 'change', 'change_abs', 'update_time'],
      }),
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return {};
    const json = (await res.json()) as TvScanResponse;
    const out: Record<string, TvScanQuote> = {};
    for (const row of json.data || []) {
      const [close, bid, ask, changePct, changeAbs, updateTime] = row.d || [];
      if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) continue;
      out[row.s] = {
        close,
        bid: typeof bid === 'number' && Number.isFinite(bid) && bid > 0 ? bid : null,
        ask: typeof ask === 'number' && Number.isFinite(ask) && ask > 0 ? ask : null,
        changePct: typeof changePct === 'number' && Number.isFinite(changePct) ? changePct : null,
        changeAbs: typeof changeAbs === 'number' && Number.isFinite(changeAbs) ? changeAbs : null,
        updateTime: typeof updateTime === 'number' && Number.isFinite(updateTime) ? updateTime : null,
      };
    }
    return out;
  } catch {
    return {};
  }
}

async function fetchSpotGoldApi(): Promise<number | null> {
  try {
    const res = await fetch('https://api.gold-api.com/price/XAU', {
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { price?: number };
    return typeof json.price === 'number' && Number.isFinite(json.price) && json.price > 0
      ? json.price
      : null;
  } catch {
    return null;
  }
}

async function fetchBinanceBookTicker(symbol: string): Promise<{ bid: number; ask: number } | null> {
  try {
    const res = await fetch(`https://api.binance.com/api/v3/ticker/bookTicker?symbol=${symbol}`, {
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { bidPrice?: string; askPrice?: string };
    const bid = parseFloat(json.bidPrice || '');
    const ask = parseFloat(json.askPrice || '');
    if (Number.isFinite(bid) && bid > 0 && Number.isFinite(ask) && ask > 0) {
      return { bid, ask };
    }
    return null;
  } catch {
    return null;
  }
}

function buildTvQuote(
  symbol: string,
  name: string,
  nameHa: string,
  category: 'forex' | 'metals' | 'crypto',
  decimals: number,
  pipUnit: number,
  defaultSpreadPips: number,
  tv: TvScanQuote | undefined,
  spotOverride: number | null,
  yahooMeta: YahooQuoteMeta | null,
  fallback: MarketQuote,
): MarketQuote {
  // Priority 1: Live TradingView Scanner bid/ask (real-time FXCM/FOREXCOM/FX_IDC ticks)
  if (tv && Number.isFinite(tv.close) && tv.close > 0) {
    const price = Number(tv.close.toFixed(decimals));
    const halfSpread = (defaultSpreadPips * pipUnit) / 2;
    let bid = tv.bid !== null ? Number(tv.bid.toFixed(decimals)) : Number((price - halfSpread).toFixed(decimals));
    let ask = tv.ask !== null ? Number(tv.ask.toFixed(decimals)) : Number((price + halfSpread).toFixed(decimals));

    // Guard against inverted or stale delayed bid/ask (e.g. >1% away from close)
    const maxDrift = price * 0.01;
    if (
      ask < bid ||
      Math.abs(bid - price) > maxDrift ||
      Math.abs(ask - price) > maxDrift
    ) {
      bid = Number((price - halfSpread).toFixed(decimals));
      ask = Number((price + halfSpread).toFixed(decimals));
    }

    const mid = Number(((bid + ask) / 2).toFixed(decimals));
    const spreadPips = Number(Math.max(0.1, (ask - bid) / pipUnit).toFixed(1));
    const changeAbs =
      tv.changeAbs !== null ? Number(tv.changeAbs.toFixed(decimals)) : fallback.changeAbs;
    const changePct =
      tv.changePct !== null ? Number(tv.changePct.toFixed(2)) : fallback.changePct;

    return {
      symbol,
      name,
      nameHa,
      category,
      price: mid,
      changeAbs,
      changePct,
      bid,
      ask,
      spreadPips,
      decimals,
      source: 'tradingview-live',
    };
  }

  // Priority 2: Spot Gold API override (for XAU/USD instead of futures GC=F)
  if (spotOverride !== null && spotOverride > 0) {
    const price = Number(spotOverride.toFixed(decimals));
    const halfSpread = (defaultSpreadPips * pipUnit) / 2;
    return {
      symbol,
      name,
      nameHa,
      category,
      price,
      changeAbs: fallback.changeAbs,
      changePct: fallback.changePct,
      bid: Number((price - halfSpread).toFixed(decimals)),
      ask: Number((price + halfSpread).toFixed(decimals)),
      spreadPips: defaultSpreadPips,
      decimals,
      source: 'gold-api-live',
    };
  }

  // Priority 3: Yahoo Finance live fallback
  return buildYahooQuote(
    symbol,
    name,
    nameHa,
    category,
    decimals,
    pipUnit,
    defaultSpreadPips,
    yahooMeta,
    fallback,
  );
}

export async function getLiveMarketQuotes(): Promise<MarketQuote[]> {
  const now = Date.now();
  if (quoteCache && now - quoteCache.fetchedAt < 500) {
    return quoteCache.quotes;
  }

  const prevBySymbol = Object.fromEntries((quoteCache?.quotes || []).map((q) => [q.symbol, q]));

  const [tvForex, tvCfd, btcTicker, btcBook] = await Promise.all([
    fetchTradingViewQuotes('forex', ['FX:EURUSD', 'FX:GBPUSD', 'FX:USDJPY', 'FX_IDC:USDNGN']),
    fetchTradingViewQuotes('cfd', ['FOREXCOM:XAUUSD', 'TVC:GOLD']),
    fetchBinanceBtcLive(),
    fetchBinanceBookTicker('BTCUSDT'),
  ]);

  // Only hit slower Yahoo/gold-api fallbacks if TradingView missed a symbol
  const missingEur = !tvForex['FX:EURUSD'];
  const missingGbp = !tvForex['FX:GBPUSD'];
  const missingJpy = !tvForex['FX:USDJPY'];
  const missingNgn = !tvForex['FX_IDC:USDNGN'];
  const tvGold = tvCfd['FOREXCOM:XAUUSD'] || tvCfd['TVC:GOLD'];
  const missingGold = !tvGold;

  const [eurMeta, gbpMeta, jpyMeta, ngnMeta, spotGoldPx] = await Promise.all([
    missingEur ? fetchYahooLiveMeta('EURUSD=X') : Promise.resolve(null),
    missingGbp ? fetchYahooLiveMeta('GBPUSD=X') : Promise.resolve(null),
    missingJpy ? fetchYahooLiveMeta('USDJPY=X') : Promise.resolve(null),
    missingNgn ? fetchYahooLiveMeta('NGN=X') : Promise.resolve(null),
    missingGold ? fetchSpotGoldApi() : Promise.resolve(null),
  ]);

  const btcPrice = btcBook
    ? Number((((btcBook.bid + btcBook.ask) / 2)).toFixed(2))
    : btcTicker
      ? Number(parseFloat(btcTicker.lastPrice).toFixed(2))
      : null;
  const btcBid = btcBook
    ? Number(btcBook.bid.toFixed(2))
    : btcTicker
      ? Number(parseFloat(btcTicker.bidPrice).toFixed(2))
      : null;
  const btcAsk = btcBook
    ? Number(btcBook.ask.toFixed(2))
    : btcTicker
      ? Number(parseFloat(btcTicker.askPrice).toFixed(2))
      : null;
  const btcChgAbs = btcTicker ? Number(parseFloat(btcTicker.priceChange).toFixed(2)) : null;
  const btcChgPct = btcTicker ? Number(parseFloat(btcTicker.priceChangePercent).toFixed(2)) : null;

  const btcFallback: MarketQuote = prevBySymbol['BTC/USD'] || {
    symbol: 'BTC/USD',
    name: 'Bitcoin / U.S. Dollar',
    nameHa: 'Bitcoin / Dalar Amurka',
    category: 'crypto',
    price: 45400.0,
    changeAbs: 0,
    changePct: 0,
    bid: 45399.5,
    ask: 45400.5,
    spreadPips: 1.0,
    decimals: 2,
    source: 'cached-feed',
  };

  const btcQuote: MarketQuote =
    btcPrice && Number.isFinite(btcPrice)
      ? {
          symbol: 'BTC/USD',
          name: 'Bitcoin / U.S. Dollar',
          nameHa: 'Bitcoin / Dalar Amurka',
          category: 'crypto',
          price: btcPrice,
          changeAbs: btcChgAbs ?? btcFallback.changeAbs,
          changePct: btcChgPct ?? btcFallback.changePct,
          bid: btcBid && btcBid > 0 ? btcBid : btcPrice,
          ask: btcAsk && btcAsk > 0 ? btcAsk : btcPrice,
          spreadPips: Number(
            Math.max(0.1, ((btcAsk || btcPrice) - (btcBid || btcPrice))).toFixed(2),
          ),
          decimals: 2,
          source: 'binance-live',
        }
      : btcFallback;

  const quotes: MarketQuote[] = [
    buildTvQuote(
      'EUR/USD',
      'Euro / U.S. Dollar',
      'Yuro / Dalar Amurka',
      'forex',
      5,
      0.0001,
      0.3,
      tvForex['FX:EURUSD'],
      null,
      eurMeta,
      prevBySymbol['EUR/USD'] || {
        symbol: 'EUR/USD',
        name: 'Euro / U.S. Dollar',
        nameHa: 'Yuro / Dalar Amurka',
        category: 'forex',
        price: 1.06895,
        changeAbs: 0,
        changePct: 0,
        bid: 1.06893,
        ask: 1.06896,
        spreadPips: 0.3,
        decimals: 5,
        source: 'cached-feed',
      },
    ),
    buildTvQuote(
      'GBP/USD',
      'British Pound / U.S. Dollar',
      'Fam / Dalar Amurka',
      'forex',
      5,
      0.0001,
      0.3,
      tvForex['FX:GBPUSD'],
      null,
      gbpMeta,
      prevBySymbol['GBP/USD'] || {
        symbol: 'GBP/USD',
        name: 'British Pound / U.S. Dollar',
        nameHa: 'Fam / Dalar Amurka',
        category: 'forex',
        price: 1.27717,
        changeAbs: 0,
        changePct: 0,
        bid: 1.27715,
        ask: 1.27718,
        spreadPips: 0.3,
        decimals: 5,
        source: 'cached-feed',
      },
    ),
    buildTvQuote(
      'USD/JPY',
      'U.S. Dollar / Japanese Yen',
      'Dala / Yen na Japan',
      'forex',
      3,
      0.01,
      0.2,
      tvForex['FX:USDJPY'],
      null,
      jpyMeta,
      prevBySymbol['USD/JPY'] || {
        symbol: 'USD/JPY',
        name: 'U.S. Dollar / Japanese Yen',
        nameHa: 'Dala / Yen na Japan',
        category: 'forex',
        price: 161.617,
        changeAbs: 0,
        changePct: 0,
        bid: 161.616,
        ask: 161.618,
        spreadPips: 0.2,
        decimals: 3,
        source: 'cached-feed',
      },
    ),
    buildTvQuote(
      'XAU/USD',
      'Gold / U.S. Dollar',
      'Zinari (Gold) / Dala',
      'metals',
      2,
      0.1,
      3.5,
      tvGold,
      spotGoldPx,
      null,
      prevBySymbol['XAU/USD'] || {
        symbol: 'XAU/USD',
        name: 'Gold / U.S. Dollar',
        nameHa: 'Zinari (Gold) / Dala',
        category: 'metals',
        price: 3647.5,
        changeAbs: 0,
        changePct: 0,
        bid: 3647.33,
        ask: 3647.73,
        spreadPips: 4.0,
        decimals: 2,
        source: 'cached-feed',
      },
    ),
    btcQuote,
    buildTvQuote(
      'USD/NGN',
      'U.S. Dollar / Nigerian Naira',
      'Dala / Nairar Najeriya',
      'forex',
      2,
      0.1,
      20.0,
      tvForex['FX_IDC:USDNGN'],
      null,
      ngnMeta,
      prevBySymbol['USD/NGN'] || {
        symbol: 'USD/NGN',
        name: 'U.S. Dollar / Nigerian Naira',
        nameHa: 'Dala / Nairar Najeriya',
        category: 'forex',
        price: 1378.13,
        changeAbs: 0,
        changePct: 0,
        bid: 1377.13,
        ask: 1379.13,
        spreadPips: 20.0,
        decimals: 2,
        source: 'cached-feed',
      },
    ),
  ];

  quoteCache = { quotes, fetchedAt: now };
  recordLiveTickIntoCandles(quotes);
  return quotes;
}

const YAHOO_SYMBOL_MAP: Record<string, string> = {
  'EUR/USD': 'EURUSD=X',
  'GBP/USD': 'GBPUSD=X',
  'USD/JPY': 'USDJPY=X',
  'XAU/USD': 'GC=F',
  'BTC/USD': 'BTC-USD',
  'USD/NGN': 'NGN=X',
};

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
  const quote = quotes.find((q) => q.symbol === symbol) || quotes[0];
  const decimals = quote.decimals;
  const livePrice = quote.price;

  // Live Binance klines for BTC/USD (BTCUSDT) and XAU/USD (PAXGUSDT spot-gold proxy, basis-aligned to TradingView spot!)
  if (symbol === 'BTC/USD' || symbol === 'XAU/USD') {
    const binanceMap: Record<string, string> = {
      '1m': '1m',
      '5m': '5m',
      '15m': '15m',
      '1H': '1h',
      '4H': '4h',
      '1D': '1d',
    };
    const interval = binanceMap[timeframe] || '5m';
    const bSym = symbol === 'BTC/USD' ? 'BTCUSDT' : 'PAXGUSDT';
    try {
      const res = await fetch(
        `https://api.binance.com/api/v3/klines?symbol=${bSym}&interval=${interval}&limit=120`,
        { signal: AbortSignal.timeout(4000) },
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
          if (pts.length > 0) {
            if (symbol === 'XAU/USD') {
              pts = alignSeriesToSpot(pts, livePrice, decimals, 0.04);
            }
            return mergeWithLiveTickCandles(symbol, timeframe, pts, decimals, livePrice);
          }
        }
      }
    } catch {
      // Fall through to Yahoo Finance
    }
  }

  const yahooSym = YAHOO_SYMBOL_MAP[symbol] || 'EURUSD=X';
  const yahooCfg: Record<string, { interval: string; range: string }> = {
    '1m': { interval: '1m', range: '1d' },
    '5m': { interval: '1m', range: '2d' },
    '15m': { interval: '1m', range: '2d' },
    '1H': { interval: '1h', range: '1mo' },
    '4H': { interval: '1h', range: '3mo' },
    '1D': { interval: '1d', range: '1y' },
  };
  const cfg = yahooCfg[timeframe] || yahooCfg['5m'];

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      yahooSym,
    )}?interval=${cfg.interval}&range=${cfg.range}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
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
      const ts = result?.timestamp || [];
      const q = result?.indicators?.quote?.[0];
      if (ts.length > 0 && q) {
        const tfBucketSec: Record<string, number> = {
          '1m': 60,
          '5m': 300,
          '15m': 900,
          '1H': 3600,
          '4H': 14400,
          '1D': 86400,
        };
        const bucketStep = tfBucketSec[timeframe] || 300;
        const dedup = new Map<number, CandlePoint>();
        for (let i = 0; i < ts.length; i++) {
          const rawT = ts[i];
          const o = q.open?.[i];
          const h = q.high?.[i];
          const l = q.low?.[i];
          const c = q.close?.[i];
          if (
            typeof rawT === 'number' &&
            Number.isFinite(rawT) &&
            typeof o === 'number' &&
            typeof h === 'number' &&
            typeof l === 'number' &&
            typeof c === 'number'
          ) {
            const t = timeframe === '1D' ? rawT : rawT - (rawT % bucketStep);
            const prev = dedup.get(t);
            if (!prev) {
              dedup.set(t, {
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
        let pts = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
        if (timeframe === '4H') {
          pts = aggregateToFourHour(pts, decimals);
        }
        if (pts.length > 120) {
          pts = pts.slice(-120);
        }
        // Align Yahoo historical FX/Metal candles cleanly onto live TradingView spot basis
        // so there is never an artificial jump/cliff on the active forming candle.
        if (pts.length > 0) {
          pts = alignSeriesToSpot(pts, livePrice, decimals, symbol === 'XAU/USD' ? 0.04 : 0.02);
          return mergeWithLiveTickCandles(symbol, timeframe, pts, decimals, livePrice);
        }
      }
    }
  } catch {
    // Fallback below if Yahoo Finance unreachable
  }

  const tfSecMap: Record<string, number> = {
    '1m': 60,
    '5m': 300,
    '15m': 900,
    '1H': 3600,
    '4H': 14400,
    '1D': 86400,
  };
  const stepSec = tfSecMap[timeframe] || 300;
  const nowSec = Math.floor(Date.now() / 1000);
  const alignedEnd = nowSec - (nowSec % stepSec);
  const pts: CandlePoint[] = [];
  for (let i = 60; i >= 0; i--) {
    pts.push({
      time: alignedEnd - i * stepSec,
      open: livePrice,
      high: livePrice,
      low: livePrice,
      close: livePrice,
    });
  }
  return pts;
}
