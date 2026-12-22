import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  BarChart2,
  CandlestickChart,
  ChevronLeft,
  Cloud,
  Code2,
  FilePlus2,
  FolderOpen,
  Gauge,
  HelpCircle,
  Info,
  Layers,
  LayoutGrid,
  Lightbulb,
  PlusCircle,
  Rewind,
  Settings,
  Square,
  TrendingUp,
  X,
} from 'lucide-react';
import { DISCLAIMER_TEXT, Lang } from '../lib/i18n';
import { type ChartDrawing, TOOL_META } from '../lib/drawings';
import {
  analyzeMarketStructure,
  calculateRecommendedLotSize,
} from '../lib/technicals';
import { INDICATOR_CATALOG, type IndicatorCategory } from '../lib/indicatorCatalog';
import { type AccountSummary, type CandlePoint, type MarketQuote } from '../types';
import { type ChartTypeMode, DEFAULT_INDICATORS, type IndicatorConfig, type PriceAlertItem } from './CandleChart';

export type HubPanel =
  | 'home'
  | 'indicators'
  | 'compare'
  | 'alerts'
  | 'templates'
  | 'chartType'
  | 'objectTree'
  | 'settings'
  | 'symbolDetails'
  | 'technicals'
  | 'forecast'
  | 'sessions'
  | 'publishIdea'
  | 'scriptNotes';

interface Props {
  lang: Lang;
  initialPanel?: HubPanel;
  symbol: string;
  timeframe: string;
  quotes: MarketQuote[];
  candles: CandlePoint[];
  account: AccountSummary | null;
  chartMode: 'native' | 'tradingview';
  onSetChartMode: (m: 'native' | 'tradingview') => void;
  chartType: ChartTypeMode;
  onSetChartType: (t: ChartTypeMode) => void;
  indicators: IndicatorConfig;
  onSetIndicators: (cfg: IndicatorConfig) => void;
  drawnLevels: number[];
  onSetDrawnLevels: (levels: number[]) => void;
  drawings?: ChartDrawing[];
  onDeleteDrawing?: (id: string) => void;
  onClearDrawings?: () => void;
  alerts: PriceAlertItem[];
  onAddAlert: (alert: Omit<PriceAlertItem, 'id'>) => void;
  onDeleteAlert: (id: string) => void;
  compareSymbol: string | null;
  onSetCompareSymbol: (sym: string | null) => void;
  onStartReplay: () => void;
  onSaveLayout: () => void;
  onLoadLayout: () => void;
  onNewLayout: () => void;
  onApplyLot: (lot: string) => void;
  onOpenCompete: () => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

function getSessionStatus() {
  const utcHour = new Date().getUTCHours();
  return [
    { name: 'Sydney', open: utcHour >= 22 || utcHour < 7, hours: '23:00–08:00 WAT' },
    { name: 'Tokyo', open: utcHour >= 0 && utcHour < 9, hours: '01:00–10:00 WAT' },
    { name: 'London', open: utcHour >= 7 && utcHour < 16, hours: '08:00–17:00 WAT' },
    { name: 'New York', open: utcHour >= 12 && utcHour < 21, hours: '13:00–22:00 WAT' },
  ];
}

export const AnalysisHubSheet: React.FC<Props> = ({
  lang,
  initialPanel = 'home',
  symbol,
  timeframe,
  quotes,
  candles,
  account,
  chartMode,
  onSetChartMode,
  chartType,
  onSetChartType,
  indicators,
  onSetIndicators,
  drawnLevels,
  onSetDrawnLevels,
  drawings = [],
  onDeleteDrawing,
  onClearDrawings,
  alerts,
  onAddAlert,
  onDeleteAlert,
  compareSymbol,
  onSetCompareSymbol,
  onStartReplay,
  onSaveLayout,
  onLoadLayout,
  onNewLayout,
  onApplyLot,
  onOpenCompete,
  onClose,
  onNotify,
}) => {
  const [panel, setPanel] = useState<HubPanel>(initialPanel);
  const activeQuote = quotes.find((q) => q.symbol === symbol) || quotes[0];
  const decimals = activeQuote?.decimals ?? 5;

  const analysis = useMemo(
    () => analyzeMarketStructure(candles, symbol, decimals),
    [candles, symbol, decimals],
  );

  // Local states for sub-panels
  const [alertPrice, setAlertPrice] = useState(() =>
    activeQuote ? activeQuote.price.toFixed(decimals) : '',
  );
  const [alertCond, setAlertCond] = useState<'above' | 'below'>('above');
  const [riskPct, setRiskPct] = useState('1');
  const [slPips, setSlPips] = useState(() => String(analysis.suggestedSlPips));
  const [indSearch, setIndSearch] = useState('');
  const [indCat, setIndCat] = useState<'all' | IndicatorCategory>('all');
  const [ideaText, setIdeaText] = useState('');
  const [scriptText, setScriptText] = useState(() => {
    try {
      return (
        localStorage.getItem('usyfx_strategy_notes') ||
        '// Savannah Strategy Checklist\n1. Check HTF Trend (EMA 20 vs 50)\n2. Mark Key Support & Resistance\n3. Confirm RSI (avoid >70 buy / <30 sell)\n4. Risk max 1% per trade (Prop Firm safe)'
      );
    } catch {
      return '';
    }
  });

  const recommendedLot = calculateRecommendedLotSize(
    account?.demoEquityUsd ?? 0,
    Number(riskPct) || 1,
    Number(slPips) || analysis.suggestedSlPips,
    symbol,
    activeQuote?.price ?? 1,
  );

  const openOrdersForPair = (account?.openTrades || []).filter((t) => t.symbol === symbol);
  const pairAlerts = alerts.filter((a) => a.symbol === symbol);
  const gaugeAngle = analysis.gaugeScore * 38; // -76deg to +76deg

  const tileCls =
    'rounded-2xl bg-[#1E1F23] hover:bg-[#27282E] active:scale-[0.98] transition p-3 flex flex-col items-center justify-center gap-1.5 text-center border border-white/[0.04]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-[26px] bg-[#141518] border-t border-white/10 max-h-[88dvh] flex flex-col overflow-hidden text-zinc-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle */}
        <div className="shrink-0 pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-zinc-600/80" />
        </div>

        {/* Header */}
        <div className="shrink-0 px-4 py-2 flex items-center justify-between gap-2 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 min-w-0">
            {panel !== 'home' && (
              <button
                type="button"
                onClick={() => setPanel('home')}
                className="w-8 h-8 rounded-full bg-zinc-800/80 flex items-center justify-center text-zinc-200 hover:text-white shrink-0"
                aria-label="Back"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <h3 className="text-lg font-bold tracking-tight text-white truncate">
              {panel === 'home'
                ? lang === 'ha'
                  ? 'Analysis hub'
                  : 'Analysis hub'
                : panel === 'indicators'
                  ? lang === 'ha'
                    ? 'Indicators'
                    : 'Indicators'
                  : panel === 'compare'
                    ? lang === 'ha'
                      ? 'Compare'
                      : 'Compare'
                    : panel === 'alerts'
                      ? lang === 'ha'
                        ? 'Price Alerts'
                        : 'Alerts'
                      : panel === 'templates'
                        ? lang === 'ha'
                          ? 'Templates'
                          : 'Indicator templates'
                        : panel === 'chartType'
                          ? lang === 'ha'
                            ? 'Chart type'
                            : 'Chart type'
                          : panel === 'objectTree'
                            ? 'Object Tree'
                            : panel === 'settings'
                              ? 'Chart settings'
                              : panel === 'symbolDetails'
                                ? 'Symbol details'
                                : panel === 'technicals'
                                  ? 'Technicals'
                                  : panel === 'forecast'
                                    ? 'Forecast & RR'
                                    : panel === 'sessions'
                                      ? 'Market Sessions'
                                      : panel === 'publishIdea'
                                        ? 'Publish idea'
                                        : 'Strategy Notes'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-zinc-800/80 flex items-center justify-center text-zinc-400 hover:text-white shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
          {panel === 'home' && (
            <>
              {/* Row 1: Layout setup / Manage / Chart settings / New / Save / Open */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSetChartMode(chartMode === 'tradingview' ? 'native' : 'tradingview');
                    onNotify(
                      chartMode === 'tradingview'
                        ? 'Switched to MT5 Analysis Chart'
                        : 'Switched to TradingView Chart',
                    );
                    onClose();
                  }}
                  className={`${tileCls} min-h-[72px]`}
                >
                  <Square className="w-5 h-5 text-zinc-200" />
                  <span className="text-[11px] font-medium text-zinc-200 leading-tight">
                    {chartMode === 'tradingview' ? 'MT5 Layout' : 'TV Layout'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSetIndicators({
                      ...DEFAULT_INDICATORS,
                      ema20: true,
                      ema50: true,
                      showGrid: true,
                    });
                    onSetChartType('candles');
                    onNotify('Layout reset to default.');
                  }}
                  className={`${tileCls} min-h-[72px]`}
                >
                  <LayoutGrid className="w-5 h-5 text-zinc-200" />
                  <span className="text-[11px] font-medium text-zinc-200 leading-tight">
                    Manage
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('settings')}
                  className={`${tileCls} min-h-[72px]`}
                >
                  <Settings className="w-5 h-5 text-zinc-200" />
                  <span className="text-[11px] font-medium text-zinc-200 leading-tight">
                    Chart settings
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNewLayout();
                    onNotify(lang === 'ha' ? 'An share layuka an fara sabo.' : 'Started clean layout.');
                    onClose();
                  }}
                  className={`${tileCls} min-h-[72px]`}
                >
                  <FilePlus2 className="w-5 h-5 text-zinc-200" />
                  <span className="text-[11px] font-medium text-zinc-200 leading-tight">New</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSaveLayout();
                    onNotify(lang === 'ha' ? 'An adana layout.' : 'Chart layout saved.');
                  }}
                  className={`${tileCls} min-h-[72px]`}
                >
                  <Cloud className="w-5 h-5 text-zinc-200" />
                  <span className="text-[11px] font-medium text-zinc-200 leading-tight">Save</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLoadLayout();
                    onNotify(lang === 'ha' ? 'An bude layout da aka adana.' : 'Loaded saved layout.');
                    onClose();
                  }}
                  className={`${tileCls} min-h-[72px]`}
                >
                  <FolderOpen className="w-5 h-5 text-zinc-200" />
                  <span className="text-[11px] font-medium text-zinc-200 leading-tight">Open</span>
                </button>
              </div>

              {/* Highlighted Prop Firm / Broker Card (matching screenshot) */}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCompete();
                }}
                className="w-full rounded-2xl border border-pink-500/60 bg-gradient-to-r from-[#1E1F23] via-[#1B1D24] to-[#1E1F23] hover:border-pink-400 transition py-4 px-4 flex flex-col items-center justify-center gap-1.5"
              >
                <TrendingUp className="w-6 h-6 text-white" />
                <span className="text-sm font-semibold text-white">
                  {lang === 'ha'
                    ? 'Asusun Prop Firm & Dillalai'
                    : 'Trade with Prop Firm / Broker'}
                </span>
              </button>

              {/* TOOLS Section */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase px-0.5">
                  Tools
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPanel('indicators')}
                    className={`${tileCls} min-h-[74px]`}
                  >
                    <BarChart2 className="w-5 h-5 text-zinc-100" />
                    <span className="text-xs font-medium text-zinc-100">Indicators</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanel('compare')}
                    className={`${tileCls} min-h-[74px]`}
                  >
                    <PlusCircle className="w-5 h-5 text-zinc-100" />
                    <span className="text-xs font-medium text-zinc-100">Compare</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanel('alerts')}
                    className={`${tileCls} min-h-[74px]`}
                  >
                    <AlarmClock className="w-5 h-5 text-zinc-100" />
                    <span className="text-xs font-medium text-zinc-100">
                      Alerts {pairAlerts.filter((a) => !a.triggered).length > 0 ? `(${pairAlerts.filter((a) => !a.triggered).length})` : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onStartReplay();
                      onClose();
                    }}
                    className={`${tileCls} min-h-[74px]`}
                  >
                    <Rewind className="w-5 h-5 text-zinc-100" />
                    <span className="text-xs font-medium text-zinc-100">Bar Replay</span>
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPanel('templates')}
                    className={`${tileCls} min-h-[72px]`}
                  >
                    <LayoutGrid className="w-5 h-5 text-zinc-100" />
                    <span className="text-[11px] font-medium text-zinc-100 leading-tight">
                      Indicator templates
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanel('chartType')}
                    className={`${tileCls} min-h-[72px]`}
                  >
                    <CandlestickChart className="w-5 h-5 text-zinc-100" />
                    <span className="text-[11px] font-medium text-zinc-100 leading-tight">
                      Chart type
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanel('objectTree')}
                    className={`${tileCls} min-h-[72px]`}
                  >
                    <Layers className="w-5 h-5 text-zinc-100" />
                    <span className="text-[11px] font-medium text-zinc-100 leading-tight">
                      Object Tree
                    </span>
                  </button>
                </div>
              </div>

              {/* INFO Section */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase px-0.5">
                  Info
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPanel('symbolDetails')}
                    className={`${tileCls} min-h-[74px]`}
                  >
                    <Info className="w-5 h-5 text-zinc-100" />
                    <span className="text-xs font-medium text-zinc-100">Symbol details</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanel('sessions')}
                    className={`${tileCls} min-h-[74px]`}
                  >
                    <BarChart2 className="w-5 h-5 text-zinc-100" />
                    <span className="text-xs font-medium text-zinc-100">Market Sessions</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanel('forecast')}
                    className={`${tileCls} min-h-[74px]`}
                  >
                    <TrendingUp className="w-5 h-5 text-zinc-100" />
                    <span className="text-xs font-medium text-zinc-100">Forecast & RR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanel('technicals')}
                    className={`${tileCls} min-h-[74px]`}
                  >
                    <Gauge className="w-5 h-5 text-zinc-100" />
                    <span className="text-xs font-medium text-zinc-100">Technicals</span>
                  </button>
                </div>
              </div>

              {/* MORE Section */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase px-0.5">
                  More
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPanel('publishIdea')}
                    className={`${tileCls} min-h-[72px]`}
                  >
                    <Lightbulb className="w-5 h-5 text-zinc-100" />
                    <span className="text-xs font-medium text-zinc-100">Publish idea</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPanel('scriptNotes')}
                    className={`${tileCls} min-h-[72px]`}
                  >
                    <Code2 className="w-5 h-5 text-zinc-100" />
                    <span className="text-xs font-medium text-zinc-100">Strategy Notes</span>
                  </button>
                </div>
              </div>

              {/* Footer */}
              <div className="pt-2 border-t border-white/[0.06] text-center space-y-1.5 pb-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                  <HelpCircle className="w-4 h-4" />
                  <span>Savannah Help</span>
                </div>
                <p className="text-[10px] text-zinc-500">{DISCLAIMER_TEXT[lang]}</p>
              </div>
            </>
          )}

          {/* INDICATORS SUB-PANEL (All 37 Global Indicators) */}
          {panel === 'indicators' && (() => {
            const q = indSearch.trim().toLowerCase();
            const filtered = INDICATOR_CATALOG.filter((item) => {
              if (indCat !== 'all' && item.category !== indCat) return false;
              if (!q) return true;
              return (
                item.label.toLowerCase().includes(q) ||
                item.shortLabel.toLowerCase().includes(q) ||
                item.description.toLowerCase().includes(q)
              );
            });
            const activeCount = INDICATOR_CATALOG.filter((i) => indicators[i.key]).length;
            const liveValMap: Partial<Record<keyof IndicatorConfig, string>> = {
              ema20: analysis.ema20 !== null ? String(analysis.ema20) : undefined,
              ema50: analysis.ema50 !== null ? String(analysis.ema50) : undefined,
              ema200: analysis.ema200 !== null ? String(analysis.ema200) : undefined,
              sma20: analysis.sma20 !== null ? String(analysis.sma20) : undefined,
              sma50: analysis.sma50 !== null ? String(analysis.sma50) : undefined,
              vwap: analysis.vwap !== null ? String(analysis.vwap) : undefined,
              bb: analysis.bbUpper !== null && analysis.bbLower !== null ? `${analysis.bbLower} – ${analysis.bbUpper}` : undefined,
              supertrend: analysis.supertrend !== null ? `${analysis.supertrend} (${analysis.supertrendDir})` : undefined,
              rsi: analysis.rsi !== null ? `${analysis.rsi} · ${analysis.rsiZone}` : undefined,
              macd: analysis.macd !== null && analysis.macdSignal !== null ? `${analysis.macd} / ${analysis.macdSignal}` : undefined,
              stoch: analysis.stochK !== null ? `%K ${analysis.stochK}` : undefined,
              cci: analysis.cci !== null ? `${analysis.cci}` : undefined,
              adx: analysis.adx !== null ? `ADX ${analysis.adx}` : undefined,
              atr: analysis.atr !== null ? `${analysis.atr}` : undefined,
              williamsR: analysis.williamsR !== null ? `${analysis.williamsR}` : undefined,
              mfi: analysis.mfi !== null ? `${analysis.mfi}` : undefined,
            };
            return (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={indSearch}
                    onChange={(e) => setIndSearch(e.target.value)}
                    placeholder={lang === 'ha' ? 'Bincika indicator (RSI, EMA, Ichimoku...)' : 'Search indicators (RSI, EMA, Ichimoku...)'}
                    className="flex-1 min-h-[38px] rounded-xl bg-[#1E1F23] border border-white/10 px-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#2962FF]"
                  />
                  {activeCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onSetIndicators({ ...DEFAULT_INDICATORS, showGrid: indicators.showGrid })}
                      className="min-h-[38px] px-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-[11px] font-bold text-rose-300 shrink-0 hover:bg-rose-500/25 transition"
                    >
                      Clear ({activeCount})
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  {(
                    [
                      ['all', `All (${INDICATOR_CATALOG.length})`],
                      ['trend', 'Trend'],
                      ['volatility', 'Volatility'],
                      ['oscillator', 'Oscillators'],
                      ['session', 'Sessions'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setIndCat(id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition shrink-0 ${
                        indCat === id
                          ? 'bg-[#2962FF] text-white'
                          : 'bg-[#1E1F23] text-zinc-400 border border-white/[0.06] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5">
                  {filtered.map((item) => {
                    const active = Boolean(indicators[item.key]);
                    const liveTxt = liveValMap[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          onSetIndicators({ ...indicators, [item.key]: !active });
                          onSetChartMode('native');
                        }}
                        className={`w-full rounded-xl border px-3.5 py-2.5 flex items-center justify-between text-left transition ${
                          active
                            ? 'bg-[#2962FF]/10 border-[#2962FF]/40'
                            : 'bg-[#1E1F23] border-white/[0.06] hover:bg-[#26282F]'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <p className={`text-[13px] font-semibold truncate ${item.color}`}>
                            {item.label}
                            {item.isPane && (
                              <span className="ml-1.5 text-[9px] uppercase px-1 py-0.5 rounded bg-white/10 text-zinc-300 font-bold">
                                Pane
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] font-mono text-zinc-400 truncate">
                            {liveTxt ? `${liveTxt} · ${item.description}` : item.description}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold shrink-0 ${
                            active ? 'bg-[#2962FF] text-white' : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {active ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                  {filtered.length === 0 && (
                    <p className="text-center text-xs text-zinc-500 py-6">
                      {lang === 'ha' ? 'Ba a sami indicator mai wannan suna ba.' : 'No indicators match your search.'}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const next: number[] = [];
                    if (analysis.support) next.push(analysis.support);
                    if (analysis.resistance) next.push(analysis.resistance);
                    onSetDrawnLevels(next);
                    onSetChartMode('native');
                    onNotify('Auto S/R lines pinned.');
                    onClose();
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-purple-600/25 border border-purple-500/40 text-xs font-bold text-purple-200 hover:bg-purple-600/35 transition"
                >
                  Pin Auto Support & Resistance
                </button>
              </div>
            );
          })()}

          {/* COMPARE SUB-PANEL */}
          {panel === 'compare' && (
            <div className="space-y-2">
              {quotes
                .filter((q) => q.symbol !== symbol)
                .map((q) => {
                  const curPct = activeQuote?.changePct ?? 0;
                  const diff = q.changePct - curPct;
                  const selected = compareSymbol === q.symbol;
                  return (
                    <button
                      key={q.symbol}
                      type="button"
                      onClick={() => {
                        onSetCompareSymbol(selected ? null : q.symbol);
                        onClose();
                      }}
                      className={`w-full rounded-xl p-3 flex items-center justify-between border transition ${
                        selected
                          ? 'bg-[#089981]/15 border-[#089981]'
                          : 'bg-[#1E1F23] border-white/[0.05]'
                      }`}
                    >
                      <div className="text-left">
                        <p className="text-sm font-bold text-white">{q.symbol}</p>
                        <p className="text-[11px] text-zinc-400">{lang === 'ha' ? q.nameHa : q.name}</p>
                      </div>
                      <div className="text-right font-mono tabular-nums text-xs">
                        <p className={q.changePct >= 0 ? 'text-[#089981] font-bold' : 'text-[#F23645] font-bold'}>
                          {q.changePct >= 0 ? '+' : ''}
                          {q.changePct.toFixed(2)}%
                        </p>
                        <p className="text-[10px] text-zinc-400">
                          vs {symbol}: {diff >= 0 ? '+' : ''}
                          {diff.toFixed(2)}%
                        </p>
                      </div>
                    </button>
                  );
                })}
            </div>
          )}

          {/* ALERTS SUB-PANEL */}
          {panel === 'alerts' && (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#1E1F23] p-3 space-y-2.5">
                <div className="grid grid-cols-2 gap-1.5">
                  {(['above', 'below'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAlertCond(c)}
                      className={`min-h-[36px] rounded-lg text-xs font-bold ${
                        alertCond === c ? 'bg-amber-500 text-black' : 'bg-zinc-900 text-zinc-300'
                      }`}
                    >
                      {c === 'above' ? 'Price Above' : 'Price Below'}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  step="any"
                  value={alertPrice}
                  onChange={(e) => setAlertPrice(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-zinc-700 bg-black px-3 font-mono text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const px = Number(alertPrice);
                    if (!Number.isFinite(px) || px <= 0) return;
                    onAddAlert({ symbol, condition: alertCond, price: px, triggered: false });
                    onNotify(`Alert set: ${symbol} ${alertCond} ${px}`);
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-[#089981] text-xs font-bold text-white"
                >
                  Create Price Alert
                </button>
              </div>
              <div className="space-y-1.5">
                {pairAlerts.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-3">No active alerts for {symbol}.</p>
                ) : (
                  pairAlerts.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl bg-[#1E1F23] px-3 py-2.5 flex items-center justify-between text-xs font-mono"
                    >
                      <span className={a.triggered ? 'text-amber-300' : 'text-zinc-200'}>
                        {a.symbol} {a.condition} {a.price} {a.triggered ? '(HIT)' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteAlert(a.id)}
                        className="text-zinc-400 hover:text-[#F23645]"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* INDICATOR TEMPLATES */}
          {panel === 'templates' && (
            <div className="space-y-2">
              {[
                {
                  name: 'TradingView Smart Money (EMA 20/200 + VWAP + RSI)',
                  cfg: { ...DEFAULT_INDICATORS, ema20: true, ema200: true, vwap: true, rsi: true, showGrid: true },
                },
                {
                  name: 'Momentum Scalper (EMA 20/50 + MACD + Volume)',
                  cfg: { ...DEFAULT_INDICATORS, ema20: true, ema50: true, macd: true, volume: true, showGrid: true },
                },
                {
                  name: 'Volatility Bands (EMA 20 + BB + RSI)',
                  cfg: { ...DEFAULT_INDICATORS, ema20: true, bb: true, rsi: true, showGrid: true },
                },
                {
                  name: 'Full Confluence (EMA 20/50 + BB + RSI + MACD)',
                  cfg: { ...DEFAULT_INDICATORS, ema20: true, ema50: true, bb: true, rsi: true, macd: true, showGrid: true },
                },
                {
                  name: 'Clean Naked Price Action',
                  cfg: { ...DEFAULT_INDICATORS, showGrid: false },
                },
              ].map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  onClick={() => {
                    onSetIndicators(tpl.cfg);
                    onSetChartMode('native');
                    onNotify(`Applied template: ${tpl.name}`);
                    onClose();
                  }}
                  className="w-full min-h-[48px] rounded-xl bg-[#1E1F23] hover:bg-[#27282E] px-4 py-2 text-left text-xs font-semibold text-white border border-white/[0.06]"
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          )}

          {/* CHART TYPE */}
          {panel === 'chartType' && (
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'candles', label: 'Candles' },
                  { id: 'hollow', label: 'Hollow Candles' },
                  { id: 'bars', label: 'Bars (OHLC)' },
                  { id: 'line', label: 'Line Chart' },
                  { id: 'area', label: 'Area Chart' },
                ] as const
              ).map((ct) => (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => {
                    onSetChartType(ct.id);
                    onSetChartMode('native');
                    onClose();
                  }}
                  className={`min-h-[58px] rounded-xl border text-sm font-semibold ${
                    chartType === ct.id
                      ? 'border-[#2962FF] bg-[#2962FF]/20 text-white'
                      : 'border-white/[0.06] bg-[#1E1F23] text-zinc-200'
                  }`}
                >
                  {ct.label}
                </button>
              ))}
            </div>
          )}

          {/* OBJECT TREE */}
          {panel === 'objectTree' && (
            <div className="space-y-2 text-xs">
              <div className="rounded-xl bg-[#1E1F23] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold text-zinc-400 uppercase">
                    Drawings ({drawings.length})
                  </p>
                  {drawings.length > 0 && onClearDrawings && (
                    <button
                      type="button"
                      onClick={onClearDrawings}
                      className="text-[10px] font-semibold text-[#F23645] hover:underline"
                    >
                      Clear All
                    </button>
                  )}
                </div>
                {drawings.length === 0 ? (
                  <p className="text-zinc-500">No custom drawings yet. Tap the pencil tool on the chart.</p>
                ) : (
                  drawings.map((drw) => (
                    <div key={drw.id} className="flex items-center justify-between gap-2 font-mono">
                      <span className="flex items-center gap-1.5 text-zinc-200 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: drw.color }}
                        />
                        <span className="truncate">
                          {TOOL_META[drw.tool]?.label || drw.tool}
                          {drw.text ? ` "${drw.text}"` : drw.points[0] ? ` @ ${drw.points[0].price}` : ''}
                        </span>
                      </span>
                      {onDeleteDrawing && (
                        <button
                          type="button"
                          onClick={() => onDeleteDrawing(drw.id)}
                          className="text-zinc-400 hover:text-[#F23645] shrink-0"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl bg-[#1E1F23] p-3 space-y-2">
                <p className="text-[11px] font-bold text-zinc-400 uppercase">Auto S/R Lines ({drawnLevels.length})</p>
                {drawnLevels.length === 0 ? (
                  <p className="text-zinc-500">None pinned.</p>
                ) : (
                  drawnLevels.map((lvl, idx) => (
                    <div key={`${lvl}-${idx}`} className="flex items-center justify-between font-mono">
                      <span className="text-purple-300">S/R @ {lvl}</span>
                      <button
                        type="button"
                        onClick={() => onSetDrawnLevels(drawnLevels.filter((_, i) => i !== idx))}
                        className="text-zinc-400 hover:text-[#F23645]"
                      >
                        Delete
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl bg-[#1E1F23] p-3 space-y-1.5">
                <p className="text-[11px] font-bold text-zinc-400 uppercase">Open Order Lines ({openOrdersForPair.length})</p>
                {openOrdersForPair.length === 0 ? (
                  <p className="text-zinc-500">No open orders on {symbol}.</p>
                ) : (
                  openOrdersForPair.map((o) => (
                    <div key={o.id} className="font-mono text-zinc-200">
                      {o.side} {o.lotSize} @ {o.entryPrice}
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl bg-[#1E1F23] p-3 space-y-1.5">
                <p className="text-[11px] font-bold text-zinc-400 uppercase">Active Indicators</p>
                <p className="text-zinc-200">
                  {INDICATOR_CATALOG.filter((item) => indicators[item.key])
                    .map((item) => item.shortLabel)
                    .join(', ') || 'None'}
                </p>
              </div>
            </div>
          )}

          {/* CHART SETTINGS */}
          {panel === 'settings' && (
            <div className="space-y-2.5 text-sm">
              <button
                type="button"
                onClick={() => onSetIndicators({ ...indicators, showGrid: !indicators.showGrid })}
                className="w-full rounded-xl bg-[#1E1F23] px-4 py-3 flex items-center justify-between"
              >
                <span>Chart Gridlines</span>
                <span className={indicators.showGrid ? 'text-[#089981] font-bold' : 'text-zinc-500 font-bold'}>
                  {indicators.showGrid ? 'ON' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onSetIndicators({ ...indicators, killzones: !indicators.killzones })}
                className="w-full rounded-xl bg-[#1E1F23] px-4 py-3 flex items-center justify-between"
              >
                <span>Session Killzones (ASIA / LON / NY)</span>
                <span className={indicators.killzones ? 'text-[#089981] font-bold' : 'text-zinc-500 font-bold'}>
                  {indicators.killzones ? 'ON' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onSetIndicators({ ...indicators, dayBreaks: !indicators.dayBreaks })}
                className="w-full rounded-xl bg-[#1E1F23] px-4 py-3 flex items-center justify-between"
              >
                <span>Dashed Day Separators</span>
                <span className={indicators.dayBreaks ? 'text-[#089981] font-bold' : 'text-zinc-500 font-bold'}>
                  {indicators.dayBreaks ? 'ON' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onSetChartMode(chartMode === 'tradingview' ? 'native' : 'tradingview')}
                className="w-full rounded-xl bg-[#1E1F23] px-4 py-3 flex items-center justify-between"
              >
                <span>Chart Engine</span>
                <span className="text-amber-300 font-bold uppercase text-xs">{chartMode}</span>
              </button>
            </div>
          )}

          {/* SYMBOL DETAILS */}
          {panel === 'symbolDetails' && activeQuote && (
            <div className="rounded-xl bg-[#1E1F23] p-3.5 space-y-2 text-xs font-mono tabular-nums">
              {[
                ['Instrument', `${activeQuote.symbol} (${activeQuote.name})`],
                ['Last Price', activeQuote.price.toFixed(activeQuote.decimals)],
                ['Bid / Ask', `${activeQuote.bid.toFixed(activeQuote.decimals)} / ${activeQuote.ask.toFixed(activeQuote.decimals)}`],
                ['Spread', `${activeQuote.spreadPips} pips`],
                ['24h Change', `${activeQuote.changePct >= 0 ? '+' : ''}${activeQuote.changePct.toFixed(2)}%`],
                ['Category', activeQuote.category.toUpperCase()],
                ['Decimals', String(activeQuote.decimals)],
                ['Live Feed', activeQuote.source],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 border-b border-white/[0.04] pb-1.5 last:border-0 last:pb-0">
                  <span className="text-zinc-400">{k}</span>
                  <span className="text-white font-semibold text-right">{v}</span>
                </div>
              ))}
            </div>
          )}

          {/* TECHNICALS GAUGE + PROP FIRM LOT CALCULATOR */}
          {panel === 'technicals' && (
            <div className="space-y-3">
              {/* TradingView-Style Speedometer Gauge */}
              <div className="rounded-2xl bg-[#1E1F23] p-4 flex flex-col items-center gap-2">
                <svg viewBox="0 0 200 110" className="w-48 h-28">
                  <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke="#27272A" strokeWidth="14" strokeLinecap="round" />
                  <path d="M 20 100 A 80 80 0 0 1 65 32" fill="none" stroke="#F23645" strokeWidth="10" strokeLinecap="round" />
                  <path d="M 75 26 A 80 80 0 0 1 125 26" fill="none" stroke="#F59E0B" strokeWidth="10" />
                  <path d="M 135 32 A 80 80 0 0 1 180 100" fill="none" stroke="#089981" strokeWidth="10" strokeLinecap="round" />
                  <g transform={`translate(100, 100) rotate(${gaugeAngle})`}>
                    <line x1="0" y1="0" x2="0" y2="-66" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
                    <circle cx="0" cy="0" r="6" fill="#FFFFFF" />
                  </g>
                </svg>
                <p
                  className={`text-sm font-extrabold tracking-wide ${
                    analysis.gaugeScore > 0
                      ? 'text-[#089981]'
                      : analysis.gaugeScore < 0
                        ? 'text-[#F23645]'
                        : 'text-amber-300'
                  }`}
                >
                  {analysis.gaugeLabel} ({timeframe})
                </p>
                <div className="w-full grid grid-cols-3 gap-2 pt-1 text-center font-mono text-[11px]">
                  <div className="rounded-lg bg-black/50 p-2">
                    <span className="block text-zinc-500">RSI(14)</span>
                    <span className="text-white font-bold">{analysis.rsi ?? '--'}</span>
                  </div>
                  <div className="rounded-lg bg-black/50 p-2">
                    <span className="block text-zinc-500">Trend</span>
                    <span className="text-white font-bold">{analysis.trend}</span>
                  </div>
                  <div className="rounded-lg bg-black/50 p-2">
                    <span className="block text-zinc-500">ATR(14)</span>
                    <span className="text-white font-bold">{analysis.atr ?? '--'}</span>
                  </div>
                </div>
              </div>

              {/* Prop Firm Lot Size Calculator */}
              <div className="rounded-2xl bg-[#1E1F23] p-3.5 space-y-2.5 text-xs">
                <p className="font-bold text-white">Prop Firm Lot Calculator</p>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="block text-[10px] text-zinc-400">Risk %</span>
                    <div className="grid grid-cols-3 gap-1">
                      {['0.5', '1', '2'].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRiskPct(r)}
                          className={`min-h-[34px] rounded-md font-mono font-bold ${
                            riskPct === r ? 'bg-[#089981] text-white' : 'bg-zinc-900 text-zinc-300'
                          }`}
                        >
                          {r}%
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="space-y-1">
                    <span className="block text-[10px] text-zinc-400">SL (pips)</span>
                    <input
                      type="number"
                      value={slPips}
                      onChange={(e) => setSlPips(e.target.value)}
                      className="w-full min-h-[34px] rounded-md bg-black border border-zinc-700 px-2 font-mono text-white"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-zinc-300">
                    Lot: <strong className="text-[#089981] text-sm">{recommendedLot.toFixed(2)}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyLot(recommendedLot.toFixed(2));
                      onClose();
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#089981] font-bold text-white"
                  >
                    Apply Lot
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* FORECAST / RR */}
          {panel === 'forecast' && (
            <div className="rounded-xl bg-[#1E1F23] p-4 space-y-2.5 text-xs font-mono tabular-nums">
              <p className="font-sans text-sm font-bold text-white">ATR Volatility & 1:2 RR Setup</p>
              <div className="flex justify-between">
                <span className="text-zinc-400">Support (40 bars)</span>
                <span className="text-[#089981] font-bold">{analysis.support ?? '--'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Resistance (40 bars)</span>
                <span className="text-[#F23645] font-bold">{analysis.resistance ?? '--'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">ATR (14)</span>
                <span className="text-white">{analysis.atr ?? '--'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Suggested Stop Loss</span>
                <span className="text-amber-300">{analysis.suggestedSlPips} pips</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">Suggested Take Profit (1:2)</span>
                <span className="text-sky-300">{analysis.suggestedTpPips} pips</span>
              </div>
            </div>
          )}

          {/* MARKET SESSIONS */}
          {panel === 'sessions' && (
            <div className="space-y-2">
              {getSessionStatus().map((s) => (
                <div
                  key={s.name}
                  className="rounded-xl bg-[#1E1F23] px-4 py-3 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-bold text-white text-sm">{s.name} Session</p>
                    <p className="font-mono text-zinc-400">{s.hours}</p>
                  </div>
                  <span
                    className={`px-2 py-1 rounded-md font-bold text-[10px] ${
                      s.open ? 'bg-[#089981]/20 text-[#089981]' : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {s.open ? 'OPEN' : 'CLOSED'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* PUBLISH IDEA */}
          {panel === 'publishIdea' && (
            <div className="space-y-3">
              <textarea
                rows={4}
                value={ideaText}
                onChange={(e) => setIdeaText(e.target.value)}
                placeholder={`${symbol} ${timeframe} setup idea (${analysis.trend}, RSI ${analysis.rsi ?? '--'})...`}
                className="w-full rounded-xl bg-black border border-zinc-700 p-3 text-xs text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  const content =
                    ideaText.trim() ||
                    `${symbol} (${timeframe}) | ${analysis.trend} | RSI ${analysis.rsi ?? '--'} | S: ${analysis.support ?? '--'} R: ${analysis.resistance ?? '--'}`;
                  try {
                    await navigator.clipboard.writeText(content);
                    onNotify('Trade idea copied — paste in Community Setups!');
                  } catch {
                    onNotify('Idea ready to share.');
                  }
                  onClose();
                }}
                className="w-full min-h-[42px] rounded-xl bg-[#089981] text-xs font-bold text-white"
              >
                Copy Trade Idea
              </button>
            </div>
          )}

          {/* STRATEGY NOTES (PINE-STYLE CHECKLIST) */}
          {panel === 'scriptNotes' && (
            <div className="space-y-3">
              <textarea
                rows={8}
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                className="w-full rounded-xl bg-black border border-zinc-700 p-3 font-mono text-xs text-emerald-300"
              />
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem('usyfx_strategy_notes', scriptText);
                  onNotify('Strategy notes saved.');
                  onClose();
                }}
                className="w-full min-h-[42px] rounded-xl bg-[#089981] text-xs font-bold text-white"
              >
                Save Strategy Script / Notes
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
