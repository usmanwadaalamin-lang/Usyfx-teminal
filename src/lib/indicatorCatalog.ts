export interface IndicatorConfig {
  // Moving Averages & Trend Overlays
  ema9: boolean;
  ema20: boolean;
  ema50: boolean;
  ema100: boolean;
  ema200: boolean;
  sma20: boolean;
  sma50: boolean;
  sma200: boolean;
  wma20: boolean;
  hma20: boolean;
  vwap: boolean;
  supertrend: boolean;
  psar: boolean;
  ichimoku: boolean;
  pivots: boolean;
  alligator: boolean;
  // Volatility & Channels
  bb: boolean;
  keltner: boolean;
  donchian: boolean;
  envelopes: boolean;
  // Volume, Grid & Sessions
  volume: boolean;
  showGrid: boolean;
  killzones: boolean;
  dayBreaks: boolean;
  // Oscillators (Sub-Panes below chart)
  rsi: boolean;
  macd: boolean;
  stoch: boolean;
  cci: boolean;
  adx: boolean;
  atr: boolean;
  williamsR: boolean;
  mfi: boolean;
  roc: boolean;
  ao: boolean;
  obv: boolean;
  momentum: boolean;
  trix: boolean;
  aroon: boolean;
}

export const DEFAULT_INDICATORS: IndicatorConfig = {
  ema9: false,
  ema20: false,
  ema50: false,
  ema100: false,
  ema200: false,
  sma20: false,
  sma50: false,
  sma200: false,
  wma20: false,
  hma20: false,
  vwap: false,
  supertrend: false,
  psar: false,
  ichimoku: false,
  pivots: false,
  alligator: false,
  bb: false,
  keltner: false,
  donchian: false,
  envelopes: false,
  volume: false,
  showGrid: true,
  killzones: false,
  dayBreaks: false,
  rsi: false,
  macd: false,
  stoch: false,
  cci: false,
  adx: false,
  atr: false,
  williamsR: false,
  mfi: false,
  roc: false,
  ao: false,
  obv: false,
  momentum: false,
  trix: false,
  aroon: false,
};

export type IndicatorCategory = 'trend' | 'volatility' | 'oscillator' | 'session';

export interface IndicatorMeta {
  key: keyof IndicatorConfig;
  label: string;
  shortLabel: string;
  description: string;
  category: IndicatorCategory;
  color: string;
  hex: string;
  isPane?: boolean;
}

export const INDICATOR_CATALOG: IndicatorMeta[] = [
  // Trend Overlays
  { key: 'ema9', label: 'EMA 9 (Scalp)', shortLabel: 'EMA9', description: 'Fast exponential moving average', category: 'trend', color: 'text-yellow-300', hex: '#FDE047' },
  { key: 'ema20', label: 'EMA 20 (Fast Trend)', shortLabel: 'EMA20', description: 'Short-term dynamic trend line', category: 'trend', color: 'text-amber-400', hex: '#F59E0B' },
  { key: 'ema50', label: 'EMA 50 (Swing Trend)', shortLabel: 'EMA50', description: 'Medium-term swing baseline', category: 'trend', color: 'text-sky-400', hex: '#38BDF8' },
  { key: 'ema100', label: 'EMA 100 (Medium Trend)', shortLabel: 'EMA100', description: 'Institutional mid-range EMA', category: 'trend', color: 'text-indigo-400', hex: '#818CF8' },
  { key: 'ema200', label: 'EMA 200 (Major Trend)', shortLabel: 'EMA200', description: 'Long-term bull/bear divider', category: 'trend', color: 'text-pink-400', hex: '#EC4899' },
  { key: 'sma20', label: 'SMA 20 (Simple MA)', shortLabel: 'SMA20', description: '20-bar simple moving average', category: 'trend', color: 'text-purple-400', hex: '#A855F7' },
  { key: 'sma50', label: 'SMA 50 (Simple MA)', shortLabel: 'SMA50', description: '50-bar simple moving average', category: 'trend', color: 'text-teal-400', hex: '#14B8A6' },
  { key: 'sma200', label: 'SMA 200 (Simple MA)', shortLabel: 'SMA200', description: 'Classic 200 simple average', category: 'trend', color: 'text-rose-400', hex: '#FB7185' },
  { key: 'wma20', label: 'WMA 20 (Weighted MA)', shortLabel: 'WMA20', description: 'Linearly weighted recent prices', category: 'trend', color: 'text-lime-400', hex: '#A3E635' },
  { key: 'hma20', label: 'HMA 20 (Hull MA)', shortLabel: 'HMA20', description: 'Ultra-low lag smooth trend', category: 'trend', color: 'text-cyan-300', hex: '#67E8F9' },
  { key: 'vwap', label: 'VWAP (Intraday)', shortLabel: 'VWAP', description: 'Volume weighted average price', category: 'trend', color: 'text-orange-400', hex: '#FB923C' },
  { key: 'supertrend', label: 'Supertrend (10, 3)', shortLabel: 'SuperTrend', description: 'ATR dynamic buy/sell trend line', category: 'trend', color: 'text-emerald-400', hex: '#00B578' },
  { key: 'psar', label: 'Parabolic SAR (0.02, 0.2)', shortLabel: 'SAR', description: 'MT5 classic stop & reverse markers', category: 'trend', color: 'text-amber-300', hex: '#FCD34D' },
  { key: 'ichimoku', label: 'Ichimoku Cloud (9, 26, 52)', shortLabel: 'Ichimoku', description: 'Tenkan, Kijun, Senkou A & B', category: 'trend', color: 'text-violet-400', hex: '#A78BFA' },
  { key: 'pivots', label: 'Pivot Points (P, R1/R2, S1/S2)', shortLabel: 'Pivots', description: 'Classic floor support & resistance', category: 'trend', color: 'text-sky-300', hex: '#7DD3FC' },
  { key: 'alligator', label: 'Bill Williams Alligator', shortLabel: 'Alligator', description: 'Jaw (13), Teeth (8), Lips (5)', category: 'trend', color: 'text-emerald-300', hex: '#6EE7B7' },

  // Volatility & Channels
  { key: 'bb', label: 'Bollinger Bands (20, 2)', shortLabel: 'BB', description: 'Volatility std-dev envelope', category: 'volatility', color: 'text-blue-400', hex: '#2962FF' },
  { key: 'keltner', label: 'Keltner Channels (20, 1.5)', shortLabel: 'KC', description: 'EMA + ATR breakout channel', category: 'volatility', color: 'text-cyan-400', hex: '#06B6D4' },
  { key: 'donchian', label: 'Donchian Channels (20)', shortLabel: 'DC', description: 'Turtle trading high/low channel', category: 'volatility', color: 'text-indigo-300', hex: '#A5B4FC' },
  { key: 'envelopes', label: 'MA Envelopes (20, 0.3%)', shortLabel: 'Env', description: 'Fixed percentage bands around SMA', category: 'volatility', color: 'text-fuchsia-400', hex: '#E879F9' },

  // Volume & Sessions
  { key: 'volume', label: 'Tick Volume Histogram', shortLabel: 'Vol', description: 'Relative candle activity bars', category: 'session', color: 'text-emerald-400', hex: '#10B981' },
  { key: 'killzones', label: 'Session Killzones (ASIA / LON / NY)', shortLabel: 'KZ', description: '00–05 / 07–10 / 12–15 UTC boxes', category: 'session', color: 'text-cyan-300', hex: '#22D3EE' },
  { key: 'dayBreaks', label: 'Day Separators (UTC Dashed)', shortLabel: 'Days', description: 'Vertical daily session divider lines', category: 'session', color: 'text-blue-400', hex: '#60A5FA' },

  // Oscillators (Sub-Panes)
  { key: 'rsi', label: 'RSI (14)', shortLabel: 'RSI', description: 'Overbought 70 / Oversold 30', category: 'oscillator', color: 'text-purple-400', hex: '#A855F7', isPane: true },
  { key: 'macd', label: 'MACD (12, 26, 9)', shortLabel: 'MACD', description: 'Momentum line, signal & histogram', category: 'oscillator', color: 'text-blue-400', hex: '#2962FF', isPane: true },
  { key: 'stoch', label: 'Stochastic (14, 3)', shortLabel: 'Stoch', description: '%K & %D oscillator (80 / 20)', category: 'oscillator', color: 'text-sky-400', hex: '#38BDF8', isPane: true },
  { key: 'cci', label: 'CCI (20)', shortLabel: 'CCI', description: 'Commodity Channel Index (+100 / -100)', category: 'oscillator', color: 'text-amber-400', hex: '#F59E0B', isPane: true },
  { key: 'adx', label: 'ADX / DMI (14)', shortLabel: 'ADX', description: 'Trend strength with +DI & -DI', category: 'oscillator', color: 'text-emerald-400', hex: '#10B981', isPane: true },
  { key: 'atr', label: 'ATR (14)', shortLabel: 'ATR', description: 'Average True Range volatility', category: 'oscillator', color: 'text-orange-400', hex: '#FB923C', isPane: true },
  { key: 'williamsR', label: 'Williams %R (14)', shortLabel: 'W%R', description: 'Momentum range (-20 / -80)', category: 'oscillator', color: 'text-pink-400', hex: '#F472B6', isPane: true },
  { key: 'mfi', label: 'Money Flow Index (14)', shortLabel: 'MFI', description: 'Volume-weighted RSI (80 / 20)', category: 'oscillator', color: 'text-teal-400', hex: '#2DD4BF', isPane: true },
  { key: 'roc', label: 'Rate of Change (12)', shortLabel: 'ROC', description: 'Percentage price velocity', category: 'oscillator', color: 'text-lime-400', hex: '#84CC16', isPane: true },
  { key: 'ao', label: 'Awesome Oscillator (5, 34)', shortLabel: 'AO', description: 'Bill Williams momentum histogram', category: 'oscillator', color: 'text-emerald-300', hex: '#34D399', isPane: true },
  { key: 'obv', label: 'On-Balance Volume (OBV)', shortLabel: 'OBV', description: 'Cumulative tick flow pressure', category: 'oscillator', color: 'text-cyan-400', hex: '#22D3EE', isPane: true },
  { key: 'momentum', label: 'Momentum (10)', shortLabel: 'MOM', description: 'MT5 classic momentum around 100', category: 'oscillator', color: 'text-yellow-400', hex: '#FACC15', isPane: true },
  { key: 'trix', label: 'TRIX (15)', shortLabel: 'TRIX', description: 'Triple-smoothed EMA rate of change', category: 'oscillator', color: 'text-rose-400', hex: '#FB7185', isPane: true },
  { key: 'aroon', label: 'Aroon (14)', shortLabel: 'Aroon', description: 'Aroon Up & Down trend cycle', category: 'oscillator', color: 'text-indigo-400', hex: '#818CF8', isPane: true },
];
