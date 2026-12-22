import {
  getInstrumentPipUnit,
  getInstrumentPipValuePerLot,
} from '../../shared/instruments.ts';
import type { CandlePoint } from '../types';

export interface IndicatorPoint {
  time: number;
  value: number;
}

export interface ColorIndicatorPoint {
  time: number;
  value: number;
  color: string;
}

export interface MACDPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

export interface StochPoint {
  time: number;
  k: number;
  d: number;
}

export interface ADXPoint {
  time: number;
  adx: number;
  plusDI: number;
  minusDI: number;
}

export interface AroonPoint {
  time: number;
  up: number;
  down: number;
}

export interface VolumePoint {
  time: number;
  value: number;
  color: string;
}

export interface BollingerBandPoint {
  time: number;
  upper: number;
  middle: number;
  lower: number;
}

export interface IchimokuResult {
  tenkan: IndicatorPoint[];
  kijun: IndicatorPoint[];
  senkouA: IndicatorPoint[];
  senkouB: IndicatorPoint[];
}

export interface PivotLevels {
  p: number;
  r1: number;
  r2: number;
  s1: number;
  s2: number;
}

export interface AlligatorResult {
  jaw: IndicatorPoint[];
  teeth: IndicatorPoint[];
  lips: IndicatorPoint[];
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
  stochK: number | null;
  cci: number | null;
  adx: number | null;
  williamsR: number | null;
  mfi: number | null;
  supertrend: number | null;
  supertrendDir: 'UP' | 'DOWN' | null;
  gaugeScore: number; // -2 (Strong Sell) to +2 (Strong Buy)
  gaugeLabel: 'STRONG SELL' | 'SELL' | 'NEUTRAL' | 'BUY' | 'STRONG BUY';
}

export function getPipUnit(symbol: string): number {
  return getInstrumentPipUnit(symbol);
}

export function getPipValuePerLot(symbol: string, price: number): number {
  return getInstrumentPipValuePerLot(symbol, price);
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

function emaValues(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function wmaValues(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < values.length; i++) {
    let sum = 0;
    for (let j = 0; j < period; j++) {
      sum += values[i - period + 1 + j] * (j + 1);
    }
    out[i] = sum / denom;
  }
  return out;
}

export function computeEMA(candles: CandlePoint[], period: number): IndicatorPoint[] {
  if (candles.length < period) return [];
  const k = 2 / (period + 1);
  const result: IndicatorPoint[] = [];
  let sum = 0;
  for (let i = 0; i < period; i++) sum += candles[i].close;
  let ema = sum / period;
  result.push({ time: candles[period - 1].time, value: ema });
  for (let i = period; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    result.push({ time: candles[i].time, value: ema });
  }
  return result;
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

export function computeWMA(candles: CandlePoint[], period = 20): IndicatorPoint[] {
  const closes = candles.map((c) => c.close);
  const arr = wmaValues(closes, period);
  const out: IndicatorPoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (arr[i] !== null) out.push({ time: candles[i].time, value: arr[i] as number });
  }
  return out;
}

export function computeHMA(candles: CandlePoint[], period = 20): IndicatorPoint[] {
  const half = Math.max(2, Math.floor(period / 2));
  const sqrtP = Math.max(2, Math.floor(Math.sqrt(period)));
  if (candles.length < period + sqrtP) return [];
  const closes = candles.map((c) => c.close);
  const wmaHalf = wmaValues(closes, half);
  const wmaFull = wmaValues(closes, period);
  const diff: number[] = [];
  const diffIdx: number[] = [];
  for (let i = 0; i < closes.length; i++) {
    if (wmaHalf[i] !== null && wmaFull[i] !== null) {
      diff.push(2 * (wmaHalf[i] as number) - (wmaFull[i] as number));
      diffIdx.push(i);
    }
  }
  const hmaRaw = wmaValues(diff, sqrtP);
  const out: IndicatorPoint[] = [];
  for (let i = 0; i < hmaRaw.length; i++) {
    if (hmaRaw[i] !== null) {
      out.push({ time: candles[diffIdx[i]].time, value: hmaRaw[i] as number });
    }
  }
  return out;
}

export function computeSMMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let smma = sum / period;
  out[period - 1] = smma;
  for (let i = period; i < values.length; i++) {
    smma = (smma * (period - 1) + values[i]) / period;
    out[i] = smma;
  }
  return out;
}

export function computeAlligator(candles: CandlePoint[]): AlligatorResult {
  const medians = candles.map((c) => (c.high + c.low) / 2);
  const jawRaw = computeSMMA(medians, 13);
  const teethRaw = computeSMMA(medians, 8);
  const lipsRaw = computeSMMA(medians, 5);
  const jaw: IndicatorPoint[] = [];
  const teeth: IndicatorPoint[] = [];
  const lips: IndicatorPoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (i >= 8 && jawRaw[i - 8] !== null) jaw.push({ time: candles[i].time, value: jawRaw[i - 8] as number });
    if (i >= 5 && teethRaw[i - 5] !== null) teeth.push({ time: candles[i].time, value: teethRaw[i - 5] as number });
    if (i >= 3 && lipsRaw[i - 3] !== null) lips.push({ time: candles[i].time, value: lipsRaw[i - 3] as number });
  }
  return { jaw, teeth, lips };
}

export function computeATRSeries(candles: CandlePoint[], period = 14): IndicatorPoint[] {
  if (candles.length <= period) return [];
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prev = candles[i - 1];
    trs.push(
      Math.max(
        cur.high - cur.low,
        Math.abs(cur.high - prev.close),
        Math.abs(cur.low - prev.close),
      ),
    );
  }
  let atr = trs.slice(0, period).reduce((s, v) => s + v, 0) / period;
  const out: IndicatorPoint[] = [{ time: candles[period].time, value: atr }];
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    out.push({ time: candles[i + 1].time, value: atr });
  }
  return out;
}

export function computeATR(candles: CandlePoint[], period = 14): number | null {
  const s = computeATRSeries(candles, period);
  return s.length > 0 ? s[s.length - 1].value : null;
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

export function computeKeltnerChannels(
  candles: CandlePoint[],
  period = 20,
  mult = 1.5,
): BollingerBandPoint[] {
  const ema = computeEMA(candles, period);
  const atr = computeATRSeries(candles, 10);
  const atrMap = new Map(atr.map((p) => [p.time, p.value]));
  const out: BollingerBandPoint[] = [];
  for (const e of ema) {
    const a = atrMap.get(e.time);
    if (a === undefined) continue;
    out.push({
      time: e.time,
      upper: e.value + mult * a,
      middle: e.value,
      lower: e.value - mult * a,
    });
  }
  return out;
}

export function computeDonchianChannels(
  candles: CandlePoint[],
  period = 20,
): BollingerBandPoint[] {
  if (candles.length < period) return [];
  const out: BollingerBandPoint[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    out.push({
      time: candles[i].time,
      upper: hi,
      middle: (hi + lo) / 2,
      lower: lo,
    });
  }
  return out;
}

export function computeEnvelopes(
  candles: CandlePoint[],
  period = 20,
  pct = 0.003,
): BollingerBandPoint[] {
  return computeSMA(candles, period).map((p) => ({
    time: p.time,
    upper: p.value * (1 + pct),
    middle: p.value,
    lower: p.value * (1 - pct),
  }));
}

export function computeSupertrend(
  candles: CandlePoint[],
  period = 10,
  multiplier = 3,
): Array<ColorIndicatorPoint & { dir: 1 | -1 }> {
  const atrArr = computeATRSeries(candles, period);
  if (atrArr.length === 0) return [];
  const atrMap = new Map(atrArr.map((p) => [p.time, p.value]));
  const out: Array<ColorIndicatorPoint & { dir: 1 | -1 }> = [];
  let prevFinalUpper = 0;
  let prevFinalLower = 0;
  let prevDir: 1 | -1 = 1;
  let started = false;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const atr = atrMap.get(c.time);
    if (atr === undefined) continue;
    const hl2 = (c.high + c.low) / 2;
    const basicUpper = hl2 + multiplier * atr;
    const basicLower = hl2 - multiplier * atr;
    if (!started) {
      prevFinalUpper = basicUpper;
      prevFinalLower = basicLower;
      prevDir = c.close >= hl2 ? 1 : -1;
      started = true;
    } else {
      const prevClose = candles[i - 1].close;
      const finalUpper = basicUpper < prevFinalUpper || prevClose > prevFinalUpper ? basicUpper : prevFinalUpper;
      const finalLower = basicLower > prevFinalLower || prevClose < prevFinalLower ? basicLower : prevFinalLower;
      let dir: 1 | -1 = prevDir;
      if (prevDir === -1 && c.close > prevFinalUpper) dir = 1;
      else if (prevDir === 1 && c.close < prevFinalLower) dir = -1;
      prevFinalUpper = finalUpper;
      prevFinalLower = finalLower;
      prevDir = dir;
    }
    const val = prevDir === 1 ? prevFinalLower : prevFinalUpper;
    out.push({
      time: c.time,
      value: val,
      dir: prevDir,
      color: prevDir === 1 ? '#00B578' : '#E8532A',
    });
  }
  return out;
}

export function computeParabolicSAR(
  candles: CandlePoint[],
  step = 0.02,
  maxStep = 0.2,
): IndicatorPoint[] {
  if (candles.length < 3) return [];
  const out: IndicatorPoint[] = [];
  let isUp = candles[1].close >= candles[0].close;
  let af = step;
  let ep = isUp ? Math.max(candles[0].high, candles[1].high) : Math.min(candles[0].low, candles[1].low);
  let sar = isUp ? Math.min(candles[0].low, candles[1].low) : Math.max(candles[0].high, candles[1].high);

  for (let i = 2; i < candles.length; i++) {
    const c = candles[i];
    const prev1 = candles[i - 1];
    const prev2 = candles[i - 2];
    sar = sar + af * (ep - sar);
    if (isUp) {
      sar = Math.min(sar, prev1.low, prev2.low);
      if (c.low < sar) {
        isUp = false;
        sar = ep;
        ep = c.low;
        af = step;
      } else if (c.high > ep) {
        ep = c.high;
        af = Math.min(maxStep, af + step);
      }
    } else {
      sar = Math.max(sar, prev1.high, prev2.high);
      if (c.high > sar) {
        isUp = true;
        sar = ep;
        ep = c.high;
        af = step;
      } else if (c.low < ep) {
        ep = c.low;
        af = Math.min(maxStep, af + step);
      }
    }
    out.push({ time: c.time, value: sar });
  }
  return out;
}

export function computeIchimoku(candles: CandlePoint[]): IchimokuResult {
  const donchianMid = (endIdx: number, len: number): number | null => {
    if (endIdx < len - 1) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = endIdx - len + 1; j <= endIdx; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    return (hi + lo) / 2;
  };
  const tenkan: IndicatorPoint[] = [];
  const kijun: IndicatorPoint[] = [];
  const senkouA: IndicatorPoint[] = [];
  const senkouB: IndicatorPoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    const t = donchianMid(i, 9);
    const k = donchianMid(i, 26);
    const b = donchianMid(i, 52);
    if (t !== null) tenkan.push({ time: candles[i].time, value: t });
    if (k !== null) kijun.push({ time: candles[i].time, value: k });
    // Align current cloud spans cleanly without forward timestamp projection bugs
    if (i >= 26) {
      const pt = donchianMid(i - 26, 9);
      const pk = donchianMid(i - 26, 26);
      if (pt !== null && pk !== null) senkouA.push({ time: candles[i].time, value: (pt + pk) / 2 });
    }
    if (b !== null) senkouB.push({ time: candles[i].time, value: b });
  }
  return { tenkan, kijun, senkouA, senkouB };
}

export function computePivotPoints(candles: CandlePoint[]): PivotLevels | null {
  if (candles.length < 5) return null;
  const slice = candles.slice(-48);
  const hi = Math.max(...slice.map((c) => c.high));
  const lo = Math.min(...slice.map((c) => c.low));
  const cl = slice[slice.length - 1].close;
  const p = (hi + lo + cl) / 3;
  return {
    p,
    r1: 2 * p - lo,
    r2: p + (hi - lo),
    s1: 2 * p - hi,
    s2: p - (hi - lo),
  };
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

export function computeStochastic(
  candles: CandlePoint[],
  kPeriod = 14,
  dPeriod = 3,
): StochPoint[] {
  if (candles.length < kPeriod + dPeriod) return [];
  const rawK: Array<{ time: number; val: number }> = [];
  for (let i = kPeriod - 1; i < candles.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    const val = hi === lo ? 50 : ((candles[i].close - lo) / (hi - lo)) * 100;
    rawK.push({ time: candles[i].time, val });
  }
  const out: StochPoint[] = [];
  for (let i = dPeriod - 1; i < rawK.length; i++) {
    let dSum = 0;
    for (let j = i - dPeriod + 1; j <= i; j++) dSum += rawK[j].val;
    out.push({
      time: rawK[i].time,
      k: Number(rawK[i].val.toFixed(2)),
      d: Number((dSum / dPeriod).toFixed(2)),
    });
  }
  return out;
}

export function computeCCI(candles: CandlePoint[], period = 20): IndicatorPoint[] {
  if (candles.length < period) return [];
  const out: IndicatorPoint[] = [];
  const typ = candles.map((c) => (c.high + c.low + c.close) / 3);
  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += typ[j];
    const sma = sum / period;
    let md = 0;
    for (let j = i - period + 1; j <= i; j++) md += Math.abs(typ[j] - sma);
    md /= period;
    const cci = md === 0 ? 0 : (typ[i] - sma) / (0.015 * md);
    out.push({ time: candles[i].time, value: Number(cci.toFixed(2)) });
  }
  return out;
}

export function computeADX(candles: CandlePoint[], period = 14): ADXPoint[] {
  if (candles.length < period * 2 + 1) return [];
  const tr: number[] = [];
  const plusDm: number[] = [];
  const minusDm: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const up = candles[i].high - candles[i - 1].high;
    const down = candles[i - 1].low - candles[i].low;
    plusDm.push(up > down && up > 0 ? up : 0);
    minusDm.push(down > up && down > 0 ? down : 0);
    tr.push(
      Math.max(
        candles[i].high - candles[i].low,
        Math.abs(candles[i].high - candles[i - 1].close),
        Math.abs(candles[i].low - candles[i - 1].close),
      ),
    );
  }
  let sTr = tr.slice(0, period).reduce((a, b) => a + b, 0);
  let sPdm = plusDm.slice(0, period).reduce((a, b) => a + b, 0);
  let sMdm = minusDm.slice(0, period).reduce((a, b) => a + b, 0);
  const dxList: Array<{ time: number; dx: number; pdi: number; mdi: number }> = [];
  for (let i = period; i < tr.length; i++) {
    sTr = sTr - sTr / period + tr[i];
    sPdm = sPdm - sPdm / period + plusDm[i];
    sMdm = sMdm - sMdm / period + minusDm[i];
    const pdi = sTr === 0 ? 0 : (sPdm / sTr) * 100;
    const mdi = sTr === 0 ? 0 : (sMdm / sTr) * 100;
    const sumDi = pdi + mdi;
    const dx = sumDi === 0 ? 0 : (Math.abs(pdi - mdi) / sumDi) * 100;
    dxList.push({ time: candles[i + 1].time, dx, pdi, mdi });
  }
  if (dxList.length < period) return [];
  let adx = dxList.slice(0, period).reduce((a, b) => a + b.dx, 0) / period;
  const out: ADXPoint[] = [
    {
      time: dxList[period - 1].time,
      adx: Number(adx.toFixed(2)),
      plusDI: Number(dxList[period - 1].pdi.toFixed(2)),
      minusDI: Number(dxList[period - 1].mdi.toFixed(2)),
    },
  ];
  for (let i = period; i < dxList.length; i++) {
    adx = (adx * (period - 1) + dxList[i].dx) / period;
    out.push({
      time: dxList[i].time,
      adx: Number(adx.toFixed(2)),
      plusDI: Number(dxList[i].pdi.toFixed(2)),
      minusDI: Number(dxList[i].mdi.toFixed(2)),
    });
  }
  return out;
}

export function computeWilliamsR(candles: CandlePoint[], period = 14): IndicatorPoint[] {
  if (candles.length < period) return [];
  const out: IndicatorPoint[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    const wr = hi === lo ? -50 : ((hi - candles[i].close) / (hi - lo)) * -100;
    out.push({ time: candles[i].time, value: Number(wr.toFixed(2)) });
  }
  return out;
}

export function computeMFI(candles: CandlePoint[], period = 14): IndicatorPoint[] {
  if (candles.length <= period) return [];
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3);
  const vol = candles.map((c) => Math.max(c.high - c.low, Math.abs(c.close) * 0.00001));
  const out: IndicatorPoint[] = [];
  for (let i = period; i < candles.length; i++) {
    let pos = 0;
    let neg = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const flow = tp[j] * vol[j];
      if (tp[j] >= tp[j - 1]) pos += flow;
      else neg += flow;
    }
    const mfi = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
    out.push({ time: candles[i].time, value: Number(mfi.toFixed(2)) });
  }
  return out;
}

export function computeROC(candles: CandlePoint[], period = 12): IndicatorPoint[] {
  if (candles.length <= period) return [];
  const out: IndicatorPoint[] = [];
  for (let i = period; i < candles.length; i++) {
    const prev = candles[i - period].close;
    const val = prev === 0 ? 0 : ((candles[i].close - prev) / prev) * 100;
    out.push({ time: candles[i].time, value: Number(val.toFixed(3)) });
  }
  return out;
}

export function computeMomentum(candles: CandlePoint[], period = 10): IndicatorPoint[] {
  if (candles.length <= period) return [];
  const out: IndicatorPoint[] = [];
  for (let i = period; i < candles.length; i++) {
    const prev = candles[i - period].close;
    const val = prev === 0 ? 100 : (candles[i].close / prev) * 100;
    out.push({ time: candles[i].time, value: Number(val.toFixed(3)) });
  }
  return out;
}

export function computeAwesomeOscillator(candles: CandlePoint[]): ColorIndicatorPoint[] {
  if (candles.length < 34) return [];
  const hl2 = candles.map((c) => (c.high + c.low) / 2);
  const out: ColorIndicatorPoint[] = [];
  let prevAo = 0;
  for (let i = 33; i < candles.length; i++) {
    let s5 = 0;
    for (let j = i - 4; j <= i; j++) s5 += hl2[j];
    let s34 = 0;
    for (let j = i - 33; j <= i; j++) s34 += hl2[j];
    const ao = s5 / 5 - s34 / 34;
    out.push({
      time: candles[i].time,
      value: ao,
      color: ao >= prevAo ? 'rgba(0, 181, 120, 0.72)' : 'rgba(232, 83, 42, 0.72)',
    });
    prevAo = ao;
  }
  return out;
}

export function computeOBV(candles: CandlePoint[]): IndicatorPoint[] {
  if (candles.length === 0) return [];
  let obv = 0;
  const out: IndicatorPoint[] = [{ time: candles[0].time, value: 0 }];
  for (let i = 1; i < candles.length; i++) {
    const tick = Math.max(1, Math.round(Math.abs(candles[i].high - candles[i].low) * 10000));
    if (candles[i].close > candles[i - 1].close) obv += tick;
    else if (candles[i].close < candles[i - 1].close) obv -= tick;
    out.push({ time: candles[i].time, value: obv });
  }
  return out;
}

export function computeTRIX(candles: CandlePoint[], period = 15): IndicatorPoint[] {
  if (candles.length < period * 3) return [];
  const e1 = emaValues(candles.map((c) => c.close), period);
  const e1Clean = e1.map((v) => v ?? candles[0].close);
  const e2 = emaValues(e1Clean, period);
  const e2Clean = e2.map((v) => v ?? candles[0].close);
  const e3 = emaValues(e2Clean, period);
  const out: IndicatorPoint[] = [];
  for (let i = period * 3; i < candles.length; i++) {
    const cur = e3[i];
    const prev = e3[i - 1];
    if (cur !== null && prev !== null && prev !== 0) {
      out.push({ time: candles[i].time, value: Number((((cur - prev) / prev) * 100).toFixed(4)) });
    }
  }
  return out;
}

export function computeAroon(candles: CandlePoint[], period = 14): AroonPoint[] {
  if (candles.length <= period) return [];
  const out: AroonPoint[] = [];
  for (let i = period; i < candles.length; i++) {
    let hiIdx = i - period;
    let loIdx = i - period;
    for (let j = i - period + 1; j <= i; j++) {
      if (candles[j].high >= candles[hiIdx].high) hiIdx = j;
      if (candles[j].low <= candles[loIdx].low) loIdx = j;
    }
    const up = ((period - (i - hiIdx)) / period) * 100;
    const down = ((period - (i - loIdx)) / period) * 100;
    out.push({
      time: candles[i].time,
      up: Number(up.toFixed(1)),
      down: Number(down.toFixed(1)),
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
  const stochArr = computeStochastic(sorted);
  const cciArr = computeCCI(sorted);
  const adxArr = computeADX(sorted);
  const wrArr = computeWilliamsR(sorted);
  const mfiArr = computeMFI(sorted);
  const stArr = computeSupertrend(sorted);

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
  const stochK = stochArr.length > 0 ? Number(stochArr[stochArr.length - 1].k.toFixed(1)) : null;
  const cci = cciArr.length > 0 ? Number(cciArr[cciArr.length - 1].value.toFixed(1)) : null;
  const adx = adxArr.length > 0 ? Number(adxArr[adxArr.length - 1].adx.toFixed(1)) : null;
  const williamsR = wrArr.length > 0 ? Number(wrArr[wrArr.length - 1].value.toFixed(1)) : null;
  const mfi = mfiArr.length > 0 ? Number(mfiArr[mfiArr.length - 1].value.toFixed(1)) : null;
  const lastSt = stArr.length > 0 ? stArr[stArr.length - 1] : null;
  const supertrend = lastSt ? Number(lastSt.value.toFixed(decimals)) : null;
  const supertrendDir = lastSt ? (lastSt.dir === 1 ? 'UP' : 'DOWN') : null;

  const rsi = computeRSI(sorted, 14);
  const atrRaw = computeATR(sorted, 14);
  const pipUnit = getPipUnit(symbol);
  const atr = atrRaw !== null ? Number(atrRaw.toFixed(decimals)) : null;

  const recent = sorted.slice(-40);
  const support = recent.length > 0 ? Number(Math.min(...recent.map((c) => c.low)).toFixed(decimals)) : null;
  const resistance = recent.length > 0 ? Number(Math.max(...recent.map((c) => c.high)).toFixed(decimals)) : null;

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
  let count = 0;
  if (lastClose !== null && ema20 !== null) { rawScore += lastClose > ema20 ? 1 : -1; count++; }
  if (lastClose !== null && ema50 !== null) { rawScore += lastClose > ema50 ? 1 : -1; count++; }
  if (lastClose !== null && sma20 !== null) { rawScore += lastClose > sma20 ? 1 : -1; count++; }
  if (ema20 !== null && ema50 !== null) { rawScore += ema20 > ema50 ? 1 : -1; count++; }
  if (lastMacd) { rawScore += lastMacd.histogram >= 0 ? 1 : -1; count++; }
  if (rsi !== null) { rawScore += rsi > 55 ? 1 : rsi < 45 ? -1 : 0; count++; }
  if (supertrendDir) { rawScore += supertrendDir === 'UP' ? 1 : -1; count++; }
  if (stochK !== null) { rawScore += stochK > 55 ? 1 : stochK < 45 ? -1 : 0; count++; }
  const gaugeScore = count > 0 ? Math.max(-2, Math.min(2, Math.round((rawScore / count) * 2))) : 0;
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
    stochK,
    cci,
    adx,
    williamsR,
    mfi,
    supertrend,
    supertrendDir,
    gaugeScore,
    gaugeLabel,
  };
}
