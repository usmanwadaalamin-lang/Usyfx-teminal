import { CandlePoint } from '../types';

export interface IndicatorPoint {
  time: number;
  value: number;
}

export interface MACDPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

export interface VolumePoint {
  time: number;
  value: number;
  color: string;
}

export interface MarketAnalysis {
  trend: 'BULLISH' | 'BEARISH' | 'RANGING';
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  rsi: number | null;
  rsiZone: 'OVERBOUGHT' | 'NEUTRAL' | 'OVERSOLD';
  atr: number | null;
  support: number | null;
  resistance: number | null;
  suggestedSlPips: number;
  suggestedTpPips: number;
  sma20: number | null;
  sma50: number | null;
  bbUpper: number | null;
  bbLower: number | null;
  vwap: number | null;
  macd: number | null;
  macdSignal: number | null;
  gaugeScore: number; // -2 (Strong Sell) to +2 (Strong Buy)
  gaugeLabel: 'STRONG SELL' | 'SELL' | 'NEUTRAL' | 'BUY' | 'STRONG BUY';
}

export function getPipUnit(symbol: string): number {
  if (symbol === 'USD/JPY') return 0.01;
  if (symbol === 'XAU/USD' || symbol === 'USD/NGN') return 0.1;
  if (symbol === 'BTC/USD') return 1;
  return 0.0001;
}

export function getPipValuePerLot(symbol: string, price: number): number {
  const safePx = Math.max(0.0001, price);
  if (symbol === 'BTC/USD') return 1;
  if (symbol === 'XAU/USD') return 10;
  if (symbol === 'USD/JPY') return 1000 / safePx;
  if (symbol === 'USD/NGN') return 1000 / safePx;
  return 10; // Standard EUR/USD, GBP/USD pip value per 1.00 lot ($10/pip)
}

export function calculateRecommendedLotSize(
  equityUsd: number,
  riskPct: number,
  slPips: number,
  symbol: string,
  price: number,
): number {
  const safeEquity = Math.max(100, equityUsd);
  const safeRisk = Math.min(5, Math.max(0.1, riskPct));
  const safeSl = Math.max(1, slPips);
  const riskUsd = (safeEquity * safeRisk) / 100;
  const pipVal = getPipValuePerLot(symbol, price);
  const rawLot = riskUsd / (safeSl * Math.max(0.01, pipVal));
  return Number(Math.min(5, Math.max(0.01, rawLot)).toFixed(2));
}

export function computeEMA(candles: CandlePoint[], period: number): IndicatorPoint[] {
  if (candles.length < period) return [];
  const k = 2 / (period + 1);
  const result: IndicatorPoint[] = [];
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += candles[i].close;
  }
  let ema = sum / period;
  result.push({ time: candles[period - 1].time, value: ema });
  for (let i = period; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    result.push({ time: candles[i].time, value: ema });
  }
  return result;
}

export function computeRSISeries(candles: CandlePoint[], period = 14): IndicatorPoint[] {
  if (candles.length <= period) return [];
  const result: IndicatorPoint[] = [];
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const delta = candles[i].close - candles[i - 1].close;
    if (delta >= 0) gainSum += delta;
    else lossSum += -delta;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  const firstRsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  result.push({ time: candles[period].time, value: Number(firstRsi.toFixed(2)) });
  for (let i = period + 1; i < candles.length; i++) {
    const delta = candles[i].close - candles[i - 1].close;
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    result.push({ time: candles[i].time, value: Number(rsi.toFixed(2)) });
  }
  return result;
}

export function computeRSI(candles: CandlePoint[], period = 14): number | null {
  const series = computeRSISeries(candles, period);
  if (series.length === 0) return null;
  return Number(series[series.length - 1].value.toFixed(1));
}

export function computeMACDSeries(
  candles: CandlePoint[],
  fast = 12,
  slow = 26,
  signalPeriod = 9,
): MACDPoint[] {
  if (candles.length < slow + signalPeriod) return [];
  const fastEma = computeEMA(candles, fast);
  const slowEma = computeEMA(candles, slow);
  const fastMap = new Map<number, number>();
  for (const p of fastEma) fastMap.set(p.time, p.value);

  const macdRaw: IndicatorPoint[] = [];
  for (const sp of slowEma) {
    const fp = fastMap.get(sp.time);
    if (fp === undefined) continue;
    macdRaw.push({ time: sp.time, value: fp - sp.value });
  }
  if (macdRaw.length < signalPeriod) return [];

  const k = 2 / (signalPeriod + 1);
  let sum = 0;
  for (let i = 0; i < signalPeriod; i++) sum += macdRaw[i].value;
  let sig = sum / signalPeriod;
  const out: MACDPoint[] = [
    {
      time: macdRaw[signalPeriod - 1].time,
      macd: macdRaw[signalPeriod - 1].value,
      signal: sig,
      histogram: macdRaw[signalPeriod - 1].value - sig,
    },
  ];
  for (let i = signalPeriod; i < macdRaw.length; i++) {
    const m = macdRaw[i].value;
    sig = m * k + sig * (1 - k);
    out.push({
      time: macdRaw[i].time,
      macd: m,
      signal: sig,
      histogram: m - sig,
    });
  }
  return out;
}

export function computeVWAP(candles: CandlePoint[]): IndicatorPoint[] {
  if (candles.length === 0) return [];
  const out: IndicatorPoint[] = [];
  let currentDay = '';
  let cumPV = 0;
  let cumV = 0;
  for (const c of candles) {
    const d = new Date(c.time * 1000).toISOString().slice(0, 10);
    if (d !== currentDay) {
      currentDay = d;
      cumPV = 0;
      cumV = 0;
    }
    const typical = (c.high + c.low + c.close) / 3;
    const range = Math.max(c.high - c.low, Math.abs(c.close) * 0.00001);
    cumPV += typical * range;
    cumV += range;
    out.push({ time: c.time, value: cumV > 0 ? cumPV / cumV : typical });
  }
  return out;
}

export function computeTickVolume(candles: CandlePoint[]): VolumePoint[] {
  if (candles.length === 0) return [];
  const ranges = candles.map((c) => Math.max(c.high - c.low, Math.abs(c.close - c.open) * 1.1));
  const avg = ranges.reduce((s, r) => s + r, 0) / ranges.length || 1;
  return candles.map((c, idx) => {
    const up = c.close >= c.open;
    const norm = Math.max(8, Math.round((ranges[idx] / avg) * 100));
    return {
      time: c.time,
      value: norm,
      color: up ? 'rgba(8, 153, 129, 0.38)' : 'rgba(242, 54, 69, 0.38)',
    };
  });
}

export function computeATR(candles: CandlePoint[], period = 14): number | null {
  if (candles.length <= period) return null;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close),
    );
    trs.push(tr);
  }
  let atr = trs.slice(0, period).reduce((s, v) => s + v, 0) / period;
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
  }
  return atr;
}

export function computeSMA(candles: CandlePoint[], period: number): IndicatorPoint[] {
  if (candles.length < period) return [];
  const result: IndicatorPoint[] = [];
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) sum -= candles[i - period].close;
    if (i >= period - 1) {
      result.push({ time: candles[i].time, value: sum / period });
    }
  }
  return result;
}

export interface BollingerBandPoint {
  time: number;
  upper: number;
  middle: number;
  lower: number;
}

export function computeBollingerBands(
  candles: CandlePoint[],
  period = 20,
  mult = 2,
): BollingerBandPoint[] {
  if (candles.length < period) return [];
  const result: BollingerBandPoint[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += candles[j].close;
    const mean = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = candles[j].close - mean;
      sq += d * d;
    }
    const std = Math.sqrt(sq / period);
    result.push({
      time: candles[i].time,
      upper: mean + mult * std,
      middle: mean,
      lower: mean - mult * std,
    });
  }
  return result;
}

export function analyzeMarketStructure(
  candles: CandlePoint[],
  symbol: string,
  decimals: number,
): MarketAnalysis {
  const dedup = new Map<number, CandlePoint>();
  for (const c of candles) {
    if (Number.isFinite(c.time)) dedup.set(c.time, c);
  }
  const sorted = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
  const ema20Arr = computeEMA(sorted, 20);
  const ema50Arr = computeEMA(sorted, 50);
  const ema200Arr = computeEMA(sorted, 200);
  const sma20Arr = computeSMA(sorted, 20);
  const sma50Arr = computeSMA(sorted, 50);
  const bbArr = computeBollingerBands(sorted, 20, 2);
  const vwapArr = computeVWAP(sorted);
  const macdArr = computeMACDSeries(sorted);

  const ema20 = ema20Arr.length > 0 ? Number(ema20Arr[ema20Arr.length - 1].value.toFixed(decimals)) : null;
  const ema50 = ema50Arr.length > 0 ? Number(ema50Arr[ema50Arr.length - 1].value.toFixed(decimals)) : null;
  const ema200 = ema200Arr.length > 0 ? Number(ema200Arr[ema200Arr.length - 1].value.toFixed(decimals)) : null;
  const sma20 = sma20Arr.length > 0 ? Number(sma20Arr[sma20Arr.length - 1].value.toFixed(decimals)) : null;
  const sma50 = sma50Arr.length > 0 ? Number(sma50Arr[sma50Arr.length - 1].value.toFixed(decimals)) : null;
  const bbUpper = bbArr.length > 0 ? Number(bbArr[bbArr.length - 1].upper.toFixed(decimals)) : null;
  const bbLower = bbArr.length > 0 ? Number(bbArr[bbArr.length - 1].lower.toFixed(decimals)) : null;
  const vwap = vwapArr.length > 0 ? Number(vwapArr[vwapArr.length - 1].value.toFixed(decimals)) : null;
  const lastMacd = macdArr.length > 0 ? macdArr[macdArr.length - 1] : null;
  const macd = lastMacd ? Number(lastMacd.macd.toFixed(decimals + 1)) : null;
  const macdSignal = lastMacd ? Number(lastMacd.signal.toFixed(decimals + 1)) : null;

  const rsi = computeRSI(sorted, 14);
  const atrRaw = computeATR(sorted, 14);
  const pipUnit = getPipUnit(symbol);
  const atr = atrRaw !== null ? Number(atrRaw.toFixed(decimals)) : null;

  const recent = sorted.slice(-40);
  const support =
    recent.length > 0
      ? Number(Math.min(...recent.map((c) => c.low)).toFixed(decimals))
      : null;
  const resistance =
    recent.length > 0
      ? Number(Math.max(...recent.map((c) => c.high)).toFixed(decimals))
      : null;

  const lastClose = sorted.length > 0 ? sorted[sorted.length - 1].close : null;
  let trend: 'BULLISH' | 'BEARISH' | 'RANGING' = 'RANGING';
  if (ema20 !== null && ema50 !== null && lastClose !== null) {
    const spread = Math.abs(ema20 - ema50);
    if (ema20 > ema50 && lastClose >= ema20 && spread > pipUnit * 0.5) {
      trend = 'BULLISH';
    } else if (ema20 < ema50 && lastClose <= ema20 && spread > pipUnit * 0.5) {
      trend = 'BEARISH';
    }
  } else if (ema20 !== null && lastClose !== null) {
    trend = lastClose > ema20 ? 'BULLISH' : lastClose < ema20 ? 'BEARISH' : 'RANGING';
  }

  let rsiZone: 'OVERBOUGHT' | 'NEUTRAL' | 'OVERSOLD' = 'NEUTRAL';
  if (rsi !== null) {
    if (rsi >= 70) rsiZone = 'OVERBOUGHT';
    else if (rsi <= 30) rsiZone = 'OVERSOLD';
  }

  let rawScore = 0;
  if (lastClose !== null && ema20 !== null) rawScore += lastClose > ema20 ? 1 : -1;
  if (lastClose !== null && ema50 !== null) rawScore += lastClose > ema50 ? 1 : -1;
  if (lastClose !== null && sma20 !== null) rawScore += lastClose > sma20 ? 1 : -1;
  if (ema20 !== null && ema50 !== null) rawScore += ema20 > ema50 ? 1 : -1;
  if (lastMacd) rawScore += lastMacd.histogram >= 0 ? 1 : -1;
  if (rsi !== null) {
    if (rsi > 55) rawScore += 1;
    else if (rsi < 45) rawScore -= 1;
  }
  const gaugeScore = Math.max(-2, Math.min(2, Math.round((rawScore / 6) * 2)));
  const gaugeLabel: MarketAnalysis['gaugeLabel'] =
    gaugeScore >= 2
      ? 'STRONG BUY'
      : gaugeScore === 1
        ? 'BUY'
        : gaugeScore === -1
          ? 'SELL'
          : gaugeScore <= -2
            ? 'STRONG SELL'
            : 'NEUTRAL';

  const atrPips = atrRaw !== null ? atrRaw / pipUnit : 15;
  const suggestedSlPips = Math.max(5, Math.min(200, Math.round(atrPips * 1.5)));
  const suggestedTpPips = Math.round(suggestedSlPips * 2);

  return {
    trend,
    ema20,
    ema50,
    ema200,
    rsi,
    rsiZone,
    atr,
    support,
    resistance,
    suggestedSlPips,
    suggestedTpPips,
    sma20,
    sma50,
    bbUpper,
    bbLower,
    vwap,
    macd,
    macdSignal,
    gaugeScore,
    gaugeLabel,
  };
}
