import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CandlestickChart,
  ChevronDown,
  Eraser,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { DISCLAIMER_TEXT, Lang, UI_COPY } from '../lib/i18n';
import {
  type ChartDrawing,
  createDrawingId,
  DRAWING_COLORS,
  type DrawingPoint,
  type DrawingToolType,
  loadDrawings,
  saveDrawings,
  TOOL_META,
} from '../lib/drawings';
import { analyzeMarketStructure } from '../lib/technicals';
import { type AccountSummary, type CandlePoint, type DemoTradeItem, type MarketQuote } from '../types';
import { AnalysisHubSheet, type HubPanel } from './AnalysisHubSheet';
import {
  CandleChart,
  type ChartTypeMode,
  DEFAULT_INDICATORS,
  type HoverOhlcInfo,
  type IndicatorConfig,
  type PriceAlertItem,
} from './CandleChart';
import { TradingLeftToolbar } from './TradingLeftToolbar';

interface Props {
  lang: Lang;
  quotes: MarketQuote[];
  selectedSymbol: string;
  onSelectSymbol: (sym: string) => void;
  timeframe: string;
  onSelectTimeframe: (tf: string) => void;
  candles: CandlePoint[];
  account: AccountSummary | null;
  isSignedIn: boolean;
  onSignIn: () => void;
  onPlaceTrade: (payload: {
    symbol: string;
    side: 'BUY' | 'SELL';
    lotSize: number;
    stopLoss: number | null;
    takeProfit: number | null;
    orderType?: 'MARKET' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';
    targetPrice?: number | null;
  }) => Promise<void>;
  onModifyTrade: (tradeId: string, stopLoss: number | null, takeProfit: number | null) => Promise<void>;
  onCancelPending: (tradeId: string) => Promise<void>;
  onChangeLeverage: (leverage: number) => Promise<void>;
  onCloseTrade: (tradeId: string) => Promise<void>;
  onOpenCompete: () => void;
}

const TIMEFRAMES = ['5m', '15m', '1H', '4H', '1D'];

const TF_SECONDS: Record<string, number> = {
  '5m': 300,
  '15m': 900,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

function formatCountdown(tf: string): string {
  const sec = TF_SECONDS[tf] || 300;
  const nowSec = Math.floor(Date.now() / 1000);
  const rem = sec - (nowSec % sec);
  const h = Math.floor(rem / 3600);
  const m = Math.floor((rem % 3600) / 60);
  const s = rem % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function computePips(
  symbol: string,
  side: 'BUY' | 'SELL',
  entry: number,
  current: number,
): number {
  const diff = side === 'BUY' ? current - entry : entry - current;
  let unit = 0.0001;
  if (symbol === 'USD/JPY') unit = 0.01;
  else if (symbol === 'XAU/USD' || symbol === 'USD/NGN') unit = 0.1;
  else if (symbol === 'BTC/USD') unit = 1;
  return Number((diff / unit).toFixed(1));
}

export const TradingChartTab: React.FC<Props> = ({
  lang,
  quotes,
  selectedSymbol,
  onSelectSymbol,
  timeframe,
  onSelectTimeframe,
  candles,
  account,
  isSignedIn,
  onSignIn,
  onPlaceTrade,
  onModifyTrade,
  onCancelPending,
  onChangeLeverage,
  onCloseTrade,
  onOpenCompete,
}) => {
  const t = UI_COPY[lang].trade;
  const [chartMode, setChartMode] = useState<'native' | 'tradingview'>('native');
  const [showTvTools, setShowTvTools] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [drawMode, setDrawMode] = useState(false);
  const [drawnLevels, setDrawnLevels] = useState<number[]>([]);
  const [countdown, setCountdown] = useState(() => formatCountdown(timeframe));

  // Sheets & Controls
  const [showSymbolPicker, setShowSymbolPicker] = useState(false);
  const [showOrderSheet, setShowOrderSheet] = useState(false);
  const [showAnalysisSheet, setShowAnalysisSheet] = useState(false);
  const [analysisInitialPanel, setAnalysisInitialPanel] = useState<HubPanel>('home');
  const [showBottomBar, setShowBottomBar] = useState(false);
  const [showDrawingRail, setShowDrawingRail] = useState(false);
  const [activeTool, setActiveTool] = useState<DrawingToolType>('cursor');
  const [drawingColor, setDrawingColor] = useState<string>(DRAWING_COLORS[0]);
  const [drawings, setDrawings] = useState<ChartDrawing[]>(() => loadDrawings(selectedSymbol));
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [pendingTextPoint, setPendingTextPoint] = useState<DrawingPoint | null>(null);
  const [textNoteInput, setTextNoteInput] = useState('');
  const [hoverOhlc, setHoverOhlc] = useState<HoverOhlcInfo | null>(null);
  const [chartType, setChartType] = useState<ChartTypeMode>('candles');
  const [indicators, setIndicators] = useState<IndicatorConfig>(() => {
    try {
      const raw = localStorage.getItem('usyfx_indicators');
      if (raw) {
        return { ...DEFAULT_INDICATORS, ...JSON.parse(raw) };
      }
    } catch {
      // ignore storage errors
    }
    return { ...DEFAULT_INDICATORS };
  });
  const [alerts, setAlerts] = useState<PriceAlertItem[]>(() => {
    try {
      const raw = localStorage.getItem('usyfx_price_alerts');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [compareSymbol, setCompareSymbol] = useState<string | null>(null);
  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [editingTrade, setEditingTrade] = useState<DemoTradeItem | null>(null);
  const [editSL, setEditSL] = useState('');
  const [editTP, setEditTP] = useState('');

  // Order Ticket Inputs
  const [execMode, setExecMode] = useState<'MARKET' | 'LIMIT' | 'STOP'>('MARKET');
  const [targetPrice, setTargetPrice] = useState('');
  const [lotSize, setLotSize] = useState('0.10');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!account?.openTrades?.length) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [account?.openTrades?.length]);

  useEffect(() => {
    setCountdown(formatCountdown(timeframe));
    const timer = window.setInterval(() => setCountdown(formatCountdown(timeframe)), 1000);
    return () => window.clearInterval(timer);
  }, [timeframe]);

  // Clear legacy drawn lines, load per-symbol TradingView drawings, and reset replay
  useEffect(() => {
    setDrawnLevels([]);
    setDrawings(loadDrawings(selectedSymbol));
    setActiveTool('cursor');
    setSelectedDrawingId(null);
    setReplayIndex(null);
    setReplayPlaying(false);
    setHoverOhlc(null);
    setShowBottomBar(false);
    setIsExpanded(false);
  }, [selectedSymbol]);

  useEffect(() => {
    try {
      localStorage.setItem('usyfx_indicators', JSON.stringify(indicators));
    } catch {
      // ignore storage errors
    }
  }, [indicators]);

  const handleAddDrawing = (drw: ChartDrawing) => {
    setDrawings((prev) => {
      const next = [...prev, drw];
      saveDrawings(selectedSymbol, next);
      return next;
    });
    if (drw.tool !== 'hline' && drw.tool !== 'hray' && drw.tool !== 'vline') {
      setActiveTool('cursor');
      setSelectedDrawingId(drw.id);
    }
  };

  const handleUpdateDrawing = (updated: ChartDrawing, commit = true) => {
    setDrawings((prev) => {
      const next = prev.map((d) => (d.id === updated.id ? updated : d));
      if (commit) saveDrawings(selectedSymbol, next);
      return next;
    });
  };

  const handleScaleSelectedDrawing = (factor: number) => {
    if (!selectedDrawingId) return;
    const dec = activeQuote?.decimals ?? 5;
    const step = TF_SECONDS[timeframe] || 300;
    const roundPx = (v: number) => Number(v.toFixed(dec));
    const minPriceStep = Math.pow(10, -dec) * 3;

    setDrawings((prev) => {
      const next = prev.map((d) => {
        if (d.id !== selectedDrawingId || d.points.length < 2) return d;
        const [p0, p1] = d.points;

        // Long / Short: scale TP & SL distance from entry price and box width around entry time
        if (d.tool === 'long' || d.tool === 'short') {
          const isLong = d.tool === 'long';
          const entry = p0.price;
          const tpDiff = (p1.price - entry) * factor;
          const rawTp = entry + (Math.abs(tpDiff) < minPriceStep ? (isLong ? minPriceStep : -minPriceStep) : tpDiff);
          const origSlDist =
            typeof d.slPrice === 'number' && Number.isFinite(d.slPrice)
              ? Math.abs(entry - d.slPrice)
              : Math.max(minPriceStep, Math.abs(p1.price - entry) * 0.5);
          const nextSlDist = Math.max(minPriceStep, origSlDist * factor);
          const nextSl = isLong ? entry - nextSlDist : entry + nextSlDist;
          const rawTimeSpan = Math.max(step * 2, Math.abs(p1.time - p0.time) * factor);
          const nextTime = p1.time >= p0.time ? p0.time + rawTimeSpan : p0.time - rawTimeSpan;
          return {
            ...d,
            points: [p0, { time: Math.round(nextTime), price: roundPx(rawTp) }],
            slPrice: roundPx(nextSl),
          };
        }

        // Other 2-point drawings (rect, trendline, ray, fib, measure): scale around center
        const midTime = (p0.time + p1.time) / 2;
        const midPrice = (p0.price + p1.price) / 2;
        const halfTime = Math.max(step, (Math.abs(p1.time - p0.time) / 2) * factor);
        const halfPrice = Math.max(minPriceStep, (Math.abs(p1.price - p0.price) / 2) * factor);
        const tSign = p1.time >= p0.time ? 1 : -1;
        const pSign = p1.price >= p0.price ? 1 : -1;

        return {
          ...d,
          points: [
            { time: Math.round(midTime - tSign * halfTime), price: roundPx(midPrice - pSign * halfPrice) },
            { time: Math.round(midTime + tSign * halfTime), price: roundPx(midPrice + pSign * halfPrice) },
          ],
        };
      });
      saveDrawings(selectedSymbol, next);
      return next;
    });
  };

  const handleCycleSelectedDrawingColor = () => {
    if (!selectedDrawingId) return;
    setDrawings((prev) => {
      const next = prev.map((d) => {
        if (d.id !== selectedDrawingId) return d;
        const idx = DRAWING_COLORS.indexOf(d.color);
        return { ...d, color: DRAWING_COLORS[(idx + 1) % DRAWING_COLORS.length] };
      });
      saveDrawings(selectedSymbol, next);
      return next;
    });
  };

  const handleDeleteDrawing = (id: string) => {
    setDrawings((prev) => {
      const next = prev.filter((d) => d.id !== id);
      saveDrawings(selectedSymbol, next);
      return next;
    });
    if (selectedDrawingId === id) setSelectedDrawingId(null);
  };

  const handleUndoDrawing = () => {
    setDrawings((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.slice(0, -1);
      saveDrawings(selectedSymbol, next);
      return next;
    });
  };

  const handleClearDrawings = () => {
    setDrawings([]);
    setDrawnLevels([]);
    setSelectedDrawingId(null);
    saveDrawings(selectedSymbol, []);
  };

  useEffect(() => {
    setReplayIndex(null);
    setReplayPlaying(false);
  }, [timeframe]);

  // Persist price alerts
  useEffect(() => {
    try {
      localStorage.setItem('usyfx_price_alerts', JSON.stringify(alerts));
    } catch {
      // ignore storage errors
    }
  }, [alerts]);

  // Monitor live quotes against active price alerts
  useEffect(() => {
    if (alerts.length === 0 || quotes.length === 0) return;
    let hitMessage: string | null = null;
    let changed = false;
    const next = alerts.map((a) => {
      if (a.triggered) return a;
      const q = quotes.find((item) => item.symbol === a.symbol);
      if (!q) return a;
      const isHit =
        (a.condition === 'above' && q.price >= a.price) ||
        (a.condition === 'below' && q.price <= a.price);
      if (isHit) {
        changed = true;
        hitMessage =
          lang === 'ha'
            ? `Alert ya buga! ${a.symbol} ya kai ${q.price.toFixed(q.decimals)} (${a.condition} ${a.price})`
            : `Price Alert Hit! ${a.symbol} reached ${q.price.toFixed(q.decimals)} (${a.condition} ${a.price})`;
        return { ...a, triggered: true };
      }
      return a;
    });
    if (changed) {
      setAlerts(next);
      if (hitMessage) {
        setFeedback({ type: 'ok', text: hitMessage });
      }
    }
  }, [quotes, alerts, lang]);

  // Bar Replay playback timer
  useEffect(() => {
    if (replayIndex === null || !replayPlaying) return;
    const id = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev === null) return null;
        if (prev >= candles.length) {
          setReplayPlaying(false);
          setFeedback({
            type: 'ok',
            text: lang === 'ha' ? 'Bar Replay ya gama.' : 'Bar Replay reached live bar.',
          });
          return prev;
        }
        return prev + 1;
      });
    }, 900);
    return () => window.clearInterval(id);
  }, [replayIndex, replayPlaying, candles.length, lang]);

  const activeQuote = quotes.find((q) => q.symbol === selectedSymbol) || quotes[0];
  const openForPair = (account?.openTrades || []).filter((tr) => tr.symbol === selectedSymbol);
  const pendingForPair = (account?.pendingOrders || []).filter((tr) => tr.symbol === selectedSymbol);
  const pairPositionsCount = openForPair.length + pendingForPair.length;
  const prevPositionsCountRef = useRef(pairPositionsCount);

  useEffect(() => {
    if (prevPositionsCountRef.current > 0 && pairPositionsCount === 0) {
      setShowBottomBar(false);
      setIsExpanded(false);
    }
    prevPositionsCountRef.current = pairPositionsCount;
  }, [pairPositionsCount]);

  const totalFloating = (account?.openTrades || []).reduce(
    (sum, tr) => sum + (tr.floatingPnlUsd ?? 0),
    0,
  );
  const leverage = account?.leverage || 100;
  const propFirm = account?.propFirm;
  const phaseLabel =
    propFirm?.phase === 'FUNDED'
      ? 'FUNDED'
      : propFirm?.phase === 'PHASE_2'
        ? 'P2'
        : propFirm?.phase === 'BREACHED'
          ? 'BREACHED'
          : 'P1';

  const compareQuote = compareSymbol ? quotes.find((q) => q.symbol === compareSymbol) || null : null;
  const displayedCandles = useMemo(
    () => (replayIndex !== null ? candles.slice(0, Math.max(1, replayIndex)) : candles),
    [candles, replayIndex],
  );
  const displayedPrice =
    replayIndex !== null
      ? displayedCandles[displayedCandles.length - 1]?.close
      : activeQuote?.price;

  const analysis = useMemo(
    () => analyzeMarketStructure(displayedCandles, selectedSymbol, activeQuote?.decimals ?? 5),
    [displayedCandles, selectedSymbol, activeQuote?.decimals],
  );

  const handleSaveLayout = () => {
    try {
      localStorage.setItem(
        `usyfx_layout_${selectedSymbol}`,
        JSON.stringify({ chartType, indicators, drawnLevels, drawings, timeframe }),
      );
    } catch {
      // ignore storage errors
    }
  };

  const handleLoadLayout = () => {
    try {
      const raw = localStorage.getItem(`usyfx_layout_${selectedSymbol}`);
      if (!raw) {
        setFeedback({
          type: 'err',
          text: `No saved layout found for ${selectedSymbol}.`,
        });
        return;
      }
      const saved = JSON.parse(raw) as {
        chartType?: ChartTypeMode;
        indicators?: Partial<IndicatorConfig>;
        drawnLevels?: number[];
        drawings?: ChartDrawing[];
        timeframe?: string;
      };
      if (saved.chartType) setChartType(saved.chartType);
      if (saved.indicators) setIndicators({ ...DEFAULT_INDICATORS, ...saved.indicators });
      if (Array.isArray(saved.drawnLevels)) setDrawnLevels(saved.drawnLevels);
      if (Array.isArray(saved.drawings)) {
        setDrawings(saved.drawings);
        saveDrawings(selectedSymbol, saved.drawings);
      }
      if (saved.timeframe && TIMEFRAMES.includes(saved.timeframe)) {
        onSelectTimeframe(saved.timeframe);
      }
      setChartMode('native');
    } catch {
      setFeedback({ type: 'err', text: 'Could not load saved layout.' });
    }
  };

  const handleNewLayout = () => {
    setDrawnLevels([]);
    setDrawings([]);
    saveDrawings(selectedSymbol, []);
    setActiveTool('cursor');
    setCompareSymbol(null);
    setChartType('candles');
    setIndicators({ ...DEFAULT_INDICATORS });
    setReplayIndex(null);
    setReplayPlaying(false);
  };

  const handleStartReplay = () => {
    if (candles.length < 10) {
      setFeedback({
        type: 'err',
        text: lang === 'ha' ? 'Babu isassun candles don Replay.' : 'Not enough candles for replay yet.',
      });
      return;
    }
    setChartMode('native');
    setReplayPlaying(false);
    setReplayIndex(Math.max(15, candles.length - 30));
  };

  const estRequiredMargin = (() => {
    const lot = Number(lotSize) || 0.1;
    const px = activeQuote?.price || 1;
    let notional = lot * 100000 * px;
    if (selectedSymbol === 'BTC/USD') notional = lot * px;
    else if (selectedSymbol === 'XAU/USD') notional = lot * 100 * px;
    else if (selectedSymbol === 'USD/JPY') notional = lot * 100000;
    else if (selectedSymbol === 'USD/NGN') notional = lot * 10000;
    return notional / leverage;
  })();

  const handleOrder = async (
    side: 'BUY' | 'SELL',
    modeOverride?: 'MARKET' | 'LIMIT' | 'STOP',
  ) => {
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    setShowBottomBar(true);
    const lot = Number(lotSize);
    if (!Number.isFinite(lot) || lot < 0.01 || lot > 5) {
      setFeedback({
        type: 'err',
        text: lang === 'ha' ? 'Lot size ya kasance tsakanin 0.01 da 5.00.' : 'Lot size must be 0.01 – 5.00.',
      });
      return;
    }
    const mode = modeOverride || execMode;
    let orderType: 'MARKET' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP' = 'MARKET';
    let parsedTarget: number | null = null;
    if (mode !== 'MARKET') {
      parsedTarget = Number(targetPrice);
      if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
        setFeedback({
          type: 'err',
          text: lang === 'ha' ? 'Shigar da farashin shiga (Entry Price).' : 'Enter a valid target entry price.',
        });
        return;
      }
      orderType = mode === 'LIMIT' ? (side === 'BUY' ? 'BUY_LIMIT' : 'SELL_LIMIT') : side === 'BUY' ? 'BUY_STOP' : 'SELL_STOP';
    }

    setBusy(true);
    setFeedback(null);
    try {
      await onPlaceTrade({
        symbol: selectedSymbol,
        side,
        lotSize: lot,
        stopLoss: stopLoss ? Number(stopLoss) : null,
        takeProfit: takeProfit ? Number(takeProfit) : null,
        orderType,
        targetPrice: parsedTarget,
      });
      setChartMode('native');
      setFeedback({
        type: 'ok',
        text:
          orderType === 'MARKET'
            ? lang === 'ha'
              ? `An bude ${side} ${lot} lot (${selectedSymbol}) — duba layin shiga a jadawalin MT5.`
              : `Executed ${side} ${lot} lot (${selectedSymbol}) — Entry line drawn on chart.`
            : lang === 'ha'
              ? `An ajiye odar ${orderType.replace('_', ' ')} @ ${parsedTarget} a jadawalin MT5.`
              : `Placed ${orderType.replace('_', ' ')} @ ${parsedTarget}.`,
      });
      setShowOrderSheet(false);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Order failed',
      });
    } finally {
      setBusy(false);
    }
  };

  const isPositive = (activeQuote?.changePct ?? 0) >= 0;

  return (
    <div
      className={
        isExpanded
          ? 'fixed inset-0 z-50 h-[100dvh] w-full max-w-full min-w-0 flex flex-col bg-black overflow-hidden'
          : 'flex-1 min-h-0 w-full max-w-full min-w-0 flex flex-col bg-black overflow-hidden'
      }
    >
      {/* Compact Top Instrument + Demo Equity + Expand Bar */}
      <div className="shrink-0 px-2.5 py-1 border-b border-zinc-900 bg-black flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setShowSymbolPicker(true)}
            className="min-h-[32px] flex items-center gap-1 text-xs sm:text-sm font-bold text-white hover:text-[#089981] transition whitespace-nowrap shrink-0"
          >
            <span>{selectedSymbol}</span>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          </button>

          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums truncate">
            <span className={isPositive ? 'text-[#089981] font-semibold' : 'text-[#F23645] font-semibold'}>
              {activeQuote ? activeQuote.price.toFixed(activeQuote.decimals) : '--'}
            </span>
            <span className={isPositive ? 'text-[#089981]' : 'text-[#F23645]'}>
              {isPositive ? '+' : ''}
              {activeQuote ? activeQuote.changePct.toFixed(2) : '0.00'}%
            </span>
            <span className="text-zinc-500 hidden sm:inline">· {countdown}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCompete}
            className="min-h-[32px] px-2 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center gap-1.5 text-[11px] font-mono font-bold tabular-nums text-white hover:border-[#089981]/60 transition whitespace-nowrap"
          >
            <Trophy className="w-3 h-3 text-amber-400 shrink-0" />
            <span
              className={`px-1 py-0.5 rounded text-[9px] font-extrabold ${
                propFirm?.phase === 'FUNDED'
                  ? 'bg-amber-400/20 text-amber-300'
                  : propFirm?.phase === 'BREACHED'
                    ? 'bg-[#F23645]/20 text-[#F23645]'
                    : 'bg-[#089981]/20 text-[#089981]'
              }`}
            >
              {phaseLabel}
            </span>
            <span>
              ${(account?.demoEquityUsd ?? 10000).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </span>
            {totalFloating !== 0 && (
              <span className={totalFloating >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}>
                {totalFloating >= 0 ? '+' : '-'}${Math.abs(totalFloating).toFixed(0)}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Live Profit/Loss & Pending Orders Strip whenever user has positions */}
      {(openForPair.length > 0 || pendingForPair.length > 0) && (
        <div className="shrink-0 max-h-20 overflow-y-auto px-2.5 py-1 bg-[#070B10] border-b border-zinc-900 space-y-1">
          {openForPair.map((tr) => {
            const pnl = tr.floatingPnlUsd ?? 0;
            const isWin = pnl >= 0;
            const curPx = tr.currentPrice ?? activeQuote?.price ?? tr.entryPrice;
            const pips = computePips(tr.symbol, tr.side, tr.entryPrice, curPx);
            const dec = activeQuote?.decimals ?? 5;

            return (
              <div
                key={tr.id}
                className={`rounded-lg border px-2 py-1 flex items-center justify-between gap-2 ${
                  isWin
                    ? 'border-[#089981]/40 bg-[#089981]/10'
                    : 'border-[#F23645]/40 bg-[#F23645]/10'
                }`}
              >
                <div className="flex flex-col min-w-0 text-[11px] font-mono tabular-nums">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`font-bold whitespace-nowrap ${tr.side === 'BUY' ? 'text-[#089981]' : 'text-[#F23645]'}`}>
                      {tr.side} {tr.lotSize}
                    </span>
                    <span className="text-zinc-400 truncate hidden sm:inline">
                      @{tr.entryPrice.toFixed(dec)} → {curPx.toFixed(dec)}
                    </span>
                    <span className={`font-extrabold whitespace-nowrap ${isWin ? 'text-[#089981]' : 'text-[#F23645]'}`}>
                      {isWin ? '+' : '-'}${Math.abs(pnl).toFixed(2)} ({pips >= 0 ? '+' : ''}
                      {pips.toFixed(1)}p)
                    </span>
                  </div>
                  {(tr.stopLoss || tr.takeProfit) && (
                    <div className="flex items-center gap-2 text-[9px] leading-tight text-zinc-400 truncate">
                      <span>E:{tr.entryPrice.toFixed(dec)}</span>
                      {tr.stopLoss && <span className="text-amber-300">SL:{tr.stopLoss.toFixed(dec)}</span>}
                      {tr.takeProfit && <span className="text-sky-300">TP:{tr.takeProfit.toFixed(dec)}</span>}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTrade(tr);
                      setEditSL(tr.stopLoss ? String(tr.stopLoss) : '');
                      setEditTP(tr.takeProfit ? String(tr.takeProfit) : '');
                    }}
                    className="min-h-[26px] px-2 rounded-md bg-zinc-900 border border-zinc-700 text-[10px] font-semibold text-amber-300 hover:bg-zinc-800 whitespace-nowrap"
                  >
                    SL/TP
                  </button>
                  {chartMode === 'tradingview' && (
                    <button
                      type="button"
                      onClick={() => setChartMode('native')}
                      className="min-h-[26px] px-2 rounded-md bg-zinc-900 border border-zinc-700 text-[10px] font-semibold text-white hover:bg-zinc-800 whitespace-nowrap"
                    >
                      {lang === 'ha' ? 'Layin MT5' : 'Lines'}
                    </button>
                  )}
                  {(() => {
                    const openedMs = Date.parse(tr.createdAt);
                    const heldSec = Number.isFinite(openedMs) ? Math.max(0, Math.floor((nowMs - openedMs) / 1000)) : 180;
                    const rem = Math.max(0, 180 - heldSec);
                    const remLabel = rem >= 60 ? `${Math.floor(rem / 60)}m ${rem % 60}s` : `${rem}s`;
                    return (
                      <button
                        type="button"
                        onClick={async () => {
                          setFeedback(null);
                          try {
                            await onCloseTrade(tr.id);
                          } catch (err) {
                            setFeedback({
                              type: 'err',
                              text:
                                err instanceof Error
                                  ? err.message
                                  : lang === 'ha'
                                    ? 'Ba za a iya rufe ciniki yanzu ba.'
                                    : 'Unable to close trade right now.',
                            });
                          }
                        }}
                        className={`min-h-[26px] px-2 rounded-md border text-[10px] font-bold whitespace-nowrap ${
                          rem > 0
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                            : 'bg-zinc-900 border-zinc-700 text-white hover:bg-zinc-800'
                        }`}
                        title={
                          rem > 0
                            ? `3-minute minimum trade hold rule (${remLabel} remaining)`
                            : t.closeTrade
                        }
                      >
                        {rem > 0 ? `${t.closeTrade} · ${remLabel}` : t.closeTrade}
                      </button>
                    );
                  })()}
                </div>
              </div>
            );
          })}

          {pendingForPair.map((po) => (
            <div
              key={po.id}
              className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-2 py-1 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums"
            >
              <span className="text-zinc-200 truncate">
                {(po.orderType || po.side).replace('_', ' ')} {po.lotSize} @ {po.entryPrice}
              </span>
              <button
                type="button"
                onClick={() => void onCancelPending(po.id)}
                className="min-h-[24px] px-2 rounded-md bg-zinc-800 text-[10px] font-semibold text-zinc-200 hover:text-white whitespace-nowrap"
              >
                {lang === 'ha' ? 'Soke' : 'Cancel'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Full-Bleed TradingView-Style Chart Viewport */}
      <div className="relative flex-1 min-h-[220px] w-full max-w-full bg-[#0A0D12] overflow-hidden">
        <CandleChart
          candles={displayedCandles}
          livePrice={displayedPrice}
          bid={replayIndex === null ? activeQuote?.bid : undefined}
          ask={replayIndex === null ? activeQuote?.ask : undefined}
          decimals={activeQuote?.decimals ?? 5}
          mode={chartMode}
          chartType={chartType}
          indicators={indicators}
          symbol={selectedSymbol}
          timeframe={timeframe}
          openTrades={account?.openTrades || []}
          pendingOrders={account?.pendingOrders || []}
          drawnLevels={drawnLevels}
          drawings={drawings}
          activeTool={activeTool}
          drawingColor={drawingColor}
          selectedDrawingId={selectedDrawingId}
          onSelectDrawing={setSelectedDrawingId}
          onAddDrawing={handleAddDrawing}
          onUpdateDrawing={handleUpdateDrawing}
          onRequestTextNote={(pt) => {
            setPendingTextPoint(pt);
            setTextNoteInput('');
          }}
          onHoverOhlc={setHoverOhlc}
          alerts={alerts}
          showTvTools={showTvTools}
          showEma={indicators.ema20 || indicators.ema50}
          heightClass="w-full h-full"
          onChartClickPrice={
            drawMode
              ? (px) => {
                  setDrawnLevels((prev) => [...prev.slice(-5), px]);
                  setDrawMode(false);
                }
              : undefined
          }
        />

        {/* TradingView-Style Left Vertical Drawing Toolbar */}
        {chartMode === 'native' && showDrawingRail && (
          <TradingLeftToolbar
            activeTool={activeTool}
            onSelectTool={(tool) => {
              setActiveTool(tool);
              setDrawMode(false);
            }}
            color={drawingColor}
            onCycleColor={() => {
              const idx = DRAWING_COLORS.indexOf(drawingColor);
              setDrawingColor(DRAWING_COLORS[(idx + 1) % DRAWING_COLORS.length]);
            }}
            drawingCount={drawings.length}
            onUndo={handleUndoDrawing}
            onClearAll={handleClearDrawings}
            onClose={() => {
              setShowDrawingRail(false);
              setActiveTool('cursor');
            }}
          />
        )}

        {/* TradingView-Style Top-Left Live OHLC Legend + Quick Draw / fx Indicators Chips */}
        {chartMode === 'native' && (() => {
          const dec = activeQuote?.decimals ?? 5;
          const lastBar = displayedCandles[displayedCandles.length - 1];
          const ohlc =
            hoverOhlc ||
            (lastBar
              ? {
                  open: lastBar.open,
                  high: lastBar.high,
                  low: lastBar.low,
                  close: displayedPrice ?? lastBar.close,
                  changePct: lastBar.open > 0 ? (((displayedPrice ?? lastBar.close) - lastBar.open) / lastBar.open) * 100 : 0,
                }
              : null);
          const upBar = ohlc ? ohlc.close >= ohlc.open : true;

          const activeIndChips: Array<{ key: keyof IndicatorConfig; label: string; color: string; val?: string | number | null }> = [];
          if (indicators.ema20) activeIndChips.push({ key: 'ema20', label: 'EMA 20', color: '#F59E0B', val: analysis.ema20 });
          if (indicators.ema50) activeIndChips.push({ key: 'ema50', label: 'EMA 50', color: '#38BDF8', val: analysis.ema50 });
          if (indicators.ema200) activeIndChips.push({ key: 'ema200', label: 'EMA 200', color: '#EC4899', val: analysis.ema200 });
          if (indicators.sma20) activeIndChips.push({ key: 'sma20', label: 'SMA 20', color: '#A855F7', val: analysis.sma20 });
          if (indicators.sma50) activeIndChips.push({ key: 'sma50', label: 'SMA 50', color: '#14B8A6', val: analysis.sma50 });
          if (indicators.bb) activeIndChips.push({ key: 'bb', label: 'BB(20,2)', color: '#2962FF', val: analysis.bbUpper });
          if (indicators.vwap) activeIndChips.push({ key: 'vwap', label: 'VWAP', color: '#FB923C', val: analysis.vwap });
          if (indicators.volume) activeIndChips.push({ key: 'volume', label: 'Vol', color: '#10B981' });
          if (indicators.rsi) activeIndChips.push({ key: 'rsi', label: 'RSI(14)', color: '#A855F7', val: analysis.rsi });
          if (indicators.macd) activeIndChips.push({ key: 'macd', label: 'MACD', color: '#2962FF', val: analysis.macd });

          return (
            <div
              className={`pointer-events-none absolute top-1.5 z-20 flex flex-col gap-1 max-w-[calc(100%-70px)] ${
                showDrawingRail ? 'left-[42px]' : 'left-1.5'
              }`}
            >
              {/* Quick Control Row: Draw Tools Toggle + fx Indicators */}
              <div className="pointer-events-auto flex items-center gap-1 flex-wrap">
                {!showDrawingRail && (
                  <button
                    type="button"
                    onClick={() => setShowDrawingRail(true)}
                    title="Open Drawing Tools"
                    className={`h-6 px-2 rounded-md border backdrop-blur-sm flex items-center gap-1 text-[10px] font-bold transition shadow ${
                      activeTool !== 'cursor' || drawings.length > 0
                        ? 'bg-[#2962FF]/25 border-[#2962FF]/70 text-blue-200'
                        : 'bg-[#131722]/85 border-zinc-700/80 text-zinc-200 hover:border-zinc-500'
                    }`}
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Draw{drawings.length > 0 ? ` (${drawings.length})` : ''}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setAnalysisInitialPanel('indicators');
                    setShowAnalysisSheet(true);
                  }}
                  title="Indicators (EMA, SMA, BB, VWAP, RSI, MACD, Volume)"
                  className={`h-6 px-2 rounded-md border backdrop-blur-sm flex items-center gap-1 text-[10px] font-bold transition shadow ${
                    activeIndChips.length > 0
                      ? 'bg-[#2962FF]/25 border-[#2962FF]/70 text-blue-200'
                      : 'bg-[#131722]/85 border-zinc-700/80 text-zinc-200 hover:border-zinc-500'
                  }`}
                >
                  <span className="italic font-serif text-[11px] leading-none">fx</span>
                  <span>Indicators{activeIndChips.length > 0 ? ` (${activeIndChips.length})` : ''}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAnalysisInitialPanel('home');
                    setShowAnalysisSheet(true);
                  }}
                  title="Chart Hub & Object Tree"
                  className="h-6 px-1.5 rounded-md border border-zinc-700/80 bg-[#131722]/85 backdrop-blur-sm flex items-center text-[10px] font-bold text-amber-300 hover:border-zinc-500 transition shadow"
                >
                  <Activity className="w-3 h-3" />
                </button>
              </div>

              {/* Compact TradingView OHLC Bar */}
              {ohlc && (
                <div className="flex items-center gap-1.5 flex-wrap text-[9.5px] font-mono tabular-nums text-zinc-400 bg-[#0A0D12]/65 px-1.5 py-0.5 rounded w-fit">
                  <span className="text-zinc-200 font-bold">
                    {selectedSymbol} · {timeframe}
                  </span>
                  <span>
                    O<span className={upBar ? 'text-[#089981] ml-0.5' : 'text-[#F23645] ml-0.5'}>{ohlc.open.toFixed(dec)}</span>
                  </span>
                  <span>
                    H<span className={upBar ? 'text-[#089981] ml-0.5' : 'text-[#F23645] ml-0.5'}>{ohlc.high.toFixed(dec)}</span>
                  </span>
                  <span>
                    L<span className={upBar ? 'text-[#089981] ml-0.5' : 'text-[#F23645] ml-0.5'}>{ohlc.low.toFixed(dec)}</span>
                  </span>
                  <span>
                    C<span className={upBar ? 'text-[#089981] ml-0.5' : 'text-[#F23645] ml-0.5'}>{ohlc.close.toFixed(dec)}</span>
                  </span>
                </div>
              )}

              {/* Active Indicator Legend Chips (tap × to remove) */}
              {activeIndChips.length > 0 && (
                <div className="pointer-events-auto flex items-center gap-1 flex-wrap">
                  {activeIndChips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setIndicators((prev) => ({ ...prev, [chip.key]: false }))}
                      className="inline-flex items-center gap-1 rounded bg-[#131722]/85 border border-zinc-800 px-1.5 py-0.5 text-[9.5px] font-mono text-zinc-200 hover:border-[#F23645]/60 transition"
                      title={`Remove ${chip.label}`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: chip.color }} />
                      <span>{chip.label}</span>
                      {chip.val !== undefined && chip.val !== null && (
                        <span style={{ color: chip.color }}>{chip.val}</span>
                      )}
                      <X className="w-2.5 h-2.5 text-zinc-500" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {chartMode === 'tradingview' && (openForPair.length > 0 || pendingForPair.length > 0) && (
          <button
            type="button"
            onClick={() => setChartMode('native')}
            className="absolute top-2 left-2 z-20 rounded-lg bg-[#141518]/90 border border-[#089981]/50 backdrop-blur px-2.5 py-1 flex items-center gap-1.5 text-[10px] font-semibold text-white hover:border-[#089981] shadow"
          >
            <CandlestickChart className="w-3.5 h-3.5 text-[#089981]" />
            <span>Show Entry / SL / TP Lines (MT5)</span>
          </button>
        )}

        {compareQuote && (
          <div className="absolute top-2 right-14 z-20 rounded-lg bg-[#141518]/90 border border-zinc-700/80 backdrop-blur px-2 py-1 flex items-center gap-1.5 text-[10px] font-mono tabular-nums shadow">
            <span className="text-zinc-300 font-bold">vs {compareQuote.symbol}</span>
            <span className="text-white">{compareQuote.price.toFixed(compareQuote.decimals)}</span>
            <span className={compareQuote.changePct >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}>
              {compareQuote.changePct >= 0 ? '+' : ''}
              {compareQuote.changePct.toFixed(2)}%
            </span>
            <button
              type="button"
              onClick={() => setCompareSymbol(null)}
              className="text-zinc-400 hover:text-white ml-0.5"
              aria-label="Remove compare"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {activeTool !== 'cursor' && chartMode === 'native' && (
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 rounded-full bg-[#2962FF] text-white px-3 py-1 flex items-center gap-2 text-[11px] font-semibold shadow-lg whitespace-nowrap">
            <span>
              {TOOL_META[activeTool].label}: {TOOL_META[activeTool].hint}
            </span>
            <button
              type="button"
              onClick={() => setActiveTool('cursor')}
              className="rounded-full bg-white/20 p-0.5 hover:bg-white/30"
              aria-label="Cancel drawing tool"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {drawMode && (
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 rounded-full bg-purple-600/95 text-white px-3 py-1 text-[11px] font-semibold shadow-lg whitespace-nowrap">
            Tap chart to place S/R line
          </div>
        )}

        {/* Selected Drawing Floating Action Bar: Shrink / Enlarge / Color / Delete / Done */}
        {(() => {
          const selDrawing =
            chartMode === 'native' && activeTool === 'cursor' && selectedDrawingId
              ? drawings.find((d) => d.id === selectedDrawingId) || null
              : null;
          if (!selDrawing || replayIndex !== null) return null;
          const canScale = selDrawing.points.length >= 2;
          return (
            <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-30 rounded-xl bg-[#131722]/95 border border-zinc-700/90 backdrop-blur-md px-2 py-1 flex items-center gap-1 shadow-2xl max-w-[calc(100%-24px)]">
              <span className="text-[10px] font-bold text-zinc-200 px-1 truncate max-w-[78px]">
                {TOOL_META[selDrawing.tool].label}
              </span>

              {canScale && (
                <>
                  <div className="h-4 w-px bg-zinc-700 mx-0.5 shrink-0" />
                  <button
                    type="button"
                    onClick={() => handleScaleSelectedDrawing(0.8)}
                    title="Shrink drawing (-20%)"
                    aria-label="Shrink drawing"
                    className="h-7 w-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 active:scale-95 text-white flex items-center justify-center transition shrink-0"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleScaleSelectedDrawing(1.25)}
                    title="Enlarge drawing (+25%)"
                    aria-label="Enlarge drawing"
                    className="h-7 w-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 active:scale-95 text-white flex items-center justify-center transition shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              <div className="h-4 w-px bg-zinc-700 mx-0.5 shrink-0" />
              <button
                type="button"
                onClick={handleCycleSelectedDrawingColor}
                title="Change color"
                aria-label="Change drawing color"
                className="h-7 w-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 active:scale-95 flex items-center justify-center transition shrink-0"
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-white/70"
                  style={{ backgroundColor: selDrawing.color }}
                />
              </button>

              <button
                type="button"
                onClick={() => handleDeleteDrawing(selDrawing.id)}
                title="Delete drawing"
                aria-label="Delete drawing"
                className="h-7 w-7 rounded-lg bg-[#F23645]/15 hover:bg-[#F23645]/30 active:scale-95 text-[#F23645] flex items-center justify-center transition shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setSelectedDrawingId(null)}
                title="Done editing"
                aria-label="Done editing"
                className="h-7 w-7 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center transition shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })()}

        {replayIndex !== null && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 rounded-xl bg-[#141518]/95 border border-zinc-700 backdrop-blur px-2.5 py-1.5 flex items-center gap-1.5 shadow-xl">
            <span className="text-[10px] font-bold text-amber-300 uppercase tracking-wide pr-1 border-r border-zinc-700">
              Replay
            </span>
            <button
              type="button"
              onClick={() => setReplayIndex((prev) => Math.max(10, (prev ?? candles.length) - 10))}
              className="w-7 h-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-white"
              title="Rewind 10 bars"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setReplayPlaying((p) => !p)}
              className="w-7 h-7 rounded-lg bg-[#089981] hover:opacity-90 flex items-center justify-center text-white"
              title={replayPlaying ? 'Pause' : 'Play'}
            >
              {replayPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() =>
                setReplayIndex((prev) => {
                  const next = Math.min(candles.length, (prev ?? candles.length) + 1);
                  if (next >= candles.length) setReplayPlaying(false);
                  return next;
                })
              }
              className="w-7 h-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center text-white"
              title="Step forward 1 bar"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] font-mono tabular-nums text-zinc-300 px-1">
              {replayIndex}/{candles.length}
            </span>
            <button
              type="button"
              onClick={() => {
                setReplayPlaying(false);
                setReplayIndex(null);
              }}
              className="w-7 h-7 rounded-lg bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white"
              title="Exit Replay"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Analysis Toolbar: Revealed only after tapping BUY or SELL */}
      {showBottomBar && (
        <div className="shrink-0 w-full max-w-full min-w-0 px-1.5 py-1 border-t border-zinc-900 bg-[#07090D] flex items-center justify-between gap-1 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-0 shrink-0">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onSelectTimeframe(tf)}
                className={`min-h-[30px] px-1.5 rounded-md text-[11px] font-mono transition ${
                  timeframe === tf
                    ? 'bg-zinc-800 text-white font-bold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setChartMode((m) => (m === 'tradingview' ? 'native' : 'tradingview'))}
              title={chartMode === 'tradingview' ? t.chartModeNative : t.chartModeTV}
              className={`min-h-[30px] px-1.5 rounded-md text-[11px] font-semibold flex items-center gap-1 border transition whitespace-nowrap ${
                chartMode === 'tradingview'
                  ? 'bg-[#089981]/15 border-[#089981]/50 text-[#089981]'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-200'
              }`}
            >
              {chartMode === 'tradingview' ? (
                <>
                  <Layers className="w-3.5 h-3.5" />
                  <span>TV</span>
                </>
              ) : (
                <>
                  <CandlestickChart className="w-3.5 h-3.5" />
                  <span>MT5</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setAnalysisInitialPanel('home');
                setShowAnalysisSheet(true);
              }}
              title="Analysis Hub"
              className="min-h-[30px] px-1.5 rounded-md text-[11px] font-semibold flex items-center gap-1 border border-zinc-800 bg-zinc-900 text-amber-300 hover:text-white transition whitespace-nowrap"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Analysis</span>
            </button>

            {chartMode === 'tradingview' ? (
              <button
                type="button"
                onClick={() => setShowTvTools((v) => !v)}
                title="Drawing Tools"
                className={`min-h-[30px] px-1.5 rounded-md text-[11px] font-semibold flex items-center gap-1 border transition whitespace-nowrap ${
                  showTvTools
                    ? 'bg-purple-500/20 border-purple-500/50 text-purple-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Tools</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setDrawMode((d) => !d)}
                  title={t.addLevel}
                  className={`min-h-[30px] px-1.5 rounded-md text-[11px] font-semibold flex items-center gap-1 border transition whitespace-nowrap ${
                    drawMode
                      ? 'bg-purple-500 border-purple-400 text-white'
                      : 'bg-zinc-900 border-zinc-800 text-teal-400'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>S/R</span>
                </button>
                {drawnLevels.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDrawnLevels([])}
                    title={t.clearLevels}
                    className="min-h-[30px] px-2 rounded-md text-xs text-purple-300 bg-purple-500/15 flex items-center gap-1"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              title={isExpanded ? 'Exit Full View' : 'Expand Chart'}
              aria-label={isExpanded ? 'Exit Full View' : 'Expand Chart'}
              className="min-h-[30px] min-w-[30px] px-1.5 rounded-md bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-200 hover:text-white hover:border-zinc-700 transition shrink-0"
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowBottomBar(false);
                setIsExpanded(false);
              }}
              title="Close Toolbar"
              aria-label="Close Toolbar"
              className="min-h-[30px] px-2 rounded-md bg-[#F23645]/15 border border-[#F23645]/40 flex items-center justify-center gap-1 text-[11px] font-semibold text-[#FDA4AF] hover:bg-[#F23645]/25 hover:text-white transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Always-Visible Bottom Thumb-Zone SELL / Lot / BUY Execution Bar */}
      <div className="shrink-0 w-full max-w-full min-w-0 px-2 py-1.5 border-t border-zinc-900 bg-[#07090D]">
        {feedback && (
          <p
            onClick={() => setFeedback(null)}
            className={`mb-1 text-[11px] text-center leading-snug cursor-pointer ${
              feedback.type === 'ok' ? 'text-[#089981]' : 'text-amber-300'
            }`}
          >
            {feedback.text}
          </p>
        )}

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 max-w-xl mx-auto">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleOrder('SELL', 'MARKET')}
            className="h-10 rounded-lg bg-[#F23645] text-white font-bold text-xs flex items-center justify-between px-2.5 hover:opacity-95 active:scale-[0.98] transition disabled:opacity-50 whitespace-nowrap shadow-sm"
          >
            <span>{t.sell}</span>
            <span className="font-mono tabular-nums">
              {activeQuote ? activeQuote.bid.toFixed(activeQuote.decimals) : '--'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!targetPrice && activeQuote) {
                setTargetPrice(activeQuote.price.toFixed(activeQuote.decimals));
              }
              setShowOrderSheet((v) => !v);
            }}
            title={`${t.lotSize} / SL / TP / Limit`}
            className="h-10 px-2.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] font-mono font-semibold text-white flex items-center gap-1 hover:border-zinc-500 transition whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
            <span>{lotSize}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleOrder('BUY', 'MARKET')}
            className="h-10 rounded-lg bg-[#089981] text-white font-bold text-xs flex items-center justify-between px-2.5 hover:opacity-95 active:scale-[0.98] transition disabled:opacity-50 whitespace-nowrap shadow-sm"
          >
            <span>{t.buy}</span>
            <span className="font-mono tabular-nums">
              {activeQuote ? activeQuote.ask.toFixed(activeQuote.decimals) : '--'}
            </span>
          </button>
        </div>
      </div>

      {/* Slim Legal Disclaimer Line */}
      <div className="shrink-0 w-full max-w-full min-w-0 overflow-hidden px-2.5 py-0.5 bg-black border-t border-zinc-900/80 flex items-center justify-between gap-2 text-[10px] text-zinc-500">
        <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
          {t.spread}: {activeQuote?.spreadPips ?? 0.2} · {countdown}
        </span>
        <span className="truncate text-right min-w-0">{DISCLAIMER_TEXT[lang]}</span>
      </div>

      {/* Symbol Picker Bottom Sheet */}
      {showSymbolPicker && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-[#0D1117] p-4 space-y-3 max-h-[80dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">{t.marketsTitle}</h3>
              <button
                type="button"
                onClick={() => setShowSymbolPicker(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-1.5">
              {quotes.map((q) => (
                <button
                  key={q.symbol}
                  type="button"
                  onClick={() => {
                    onSelectSymbol(q.symbol);
                    setShowSymbolPicker(false);
                  }}
                  className={`w-full min-h-[54px] rounded-xl border p-3 flex items-center justify-between text-left transition ${
                    q.symbol === selectedSymbol
                      ? 'border-[#089981] bg-zinc-900'
                      : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold text-white">{q.symbol}</p>
                    <p className="text-[11px] text-zinc-400">{lang === 'ha' ? q.nameHa : q.name}</p>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p className="text-sm font-semibold text-white">{q.price.toFixed(q.decimals)}</p>
                    <p className={`text-[11px] ${q.changePct >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}`}>
                      {q.changePct >= 0 ? '+' : ''}
                      {q.changePct.toFixed(2)}%
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Live Order Ticket Bottom Sheet (Market / Limit / Stop + Leverage + Margin) */}
      {showOrderSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-[#0D1117] p-4 space-y-3.5 max-h-[85dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {selectedSymbol} · {lang === 'ha' ? 'Saitin Oda & Margin' : 'Order Ticket & Margin'}
              </h3>
              <button
                type="button"
                onClick={() => setShowOrderSheet(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Execution Mode: Market vs Limit vs Stop */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black border border-zinc-800">
              {(['MARKET', 'LIMIT', 'STOP'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setExecMode(m)}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold transition ${
                    execMode === m ? 'bg-[#089981] text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {m === 'MARKET'
                    ? lang === 'ha'
                      ? 'Nan Take'
                      : 'Market'
                    : m === 'LIMIT'
                      ? 'Limit'
                      : 'Stop'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-4 gap-2">
              {['0.01', '0.10', '0.50', '1.00'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setLotSize(preset)}
                  className={`min-h-[38px] rounded-lg border text-xs font-mono font-semibold ${
                    lotSize === preset
                      ? 'border-[#089981] bg-[#089981]/20 text-white'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            {execMode !== 'MARKET' && (
              <label className="block space-y-1">
                <span className="block text-[11px] text-zinc-400">
                  {lang === 'ha' ? 'Farashin Shiga (Entry Price)' : 'Pending Trigger Price'}
                </span>
                <input
                  type="number"
                  step="any"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-zinc-700 bg-black px-3 text-sm font-mono text-white"
                />
              </label>
            )}

            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="block text-[11px] text-zinc-400">{t.lotSize}</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="5"
                  value={lotSize}
                  onChange={(e) => setLotSize(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-zinc-700 bg-black px-2.5 text-sm font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-zinc-400">{t.stopLoss}</span>
                <input
                  type="number"
                  step="any"
                  placeholder="--"
                  value={stopLoss}
                  onChange={(e) => setStopLoss(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-zinc-700 bg-black px-2.5 text-sm font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-zinc-400">{t.takeProfit}</span>
                <input
                  type="number"
                  step="any"
                  placeholder="--"
                  value={takeProfit}
                  onChange={(e) => setTakeProfit(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-zinc-700 bg-black px-2.5 text-sm font-mono text-white"
                />
              </label>
            </div>

            {/* Leverage & Required Margin Telemetry */}
            <div className="rounded-xl border border-zinc-800 bg-black p-2.5 space-y-2 text-[11px] font-mono tabular-nums">
              <div className="flex items-center justify-between text-zinc-400">
                <span>{lang === 'ha' ? 'Margin da ake bukata' : 'Est. Margin'}:</span>
                <span className="text-white font-semibold">${estRequiredMargin.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between text-zinc-400">
                <span>{lang === 'ha' ? 'Ragowar Margin (Free)' : 'Free Margin'}:</span>
                <span className="text-[#089981] font-semibold">
                  ${(account?.freeMarginUsd ?? account?.demoEquityUsd ?? 10000).toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-900">
                <span className="text-zinc-400">Leverage:</span>
                <div className="flex items-center gap-1">
                  {[50, 100, 200, 500].map((lev) => (
                    <button
                      key={lev}
                      type="button"
                      onClick={() => void onChangeLeverage(lev)}
                      className={`px-2 py-1 rounded text-[10px] font-bold ${
                        leverage === lev
                          ? 'bg-[#089981] text-white'
                          : 'bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      1:{lev}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleOrder('SELL')}
                  className="min-h-[42px] rounded-xl bg-[#F23645] text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
                >
                  SELL {execMode}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleOrder('BUY')}
                  className="min-h-[42px] rounded-xl bg-[#089981] text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
                >
                  BUY {execMode}
                </button>
              </div>
              {execMode === 'MARKET' && (
                <button
                  type="button"
                  onClick={() => setShowOrderSheet(false)}
                  className="w-full min-h-[38px] rounded-xl bg-zinc-800 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
                >
                  Save Lot & SL/TP Only
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit SL / TP Sheet for Active Trade */}
      {editingTrade && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-[#0D1117] p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {editingTrade.symbol} · {editingTrade.side} {editingTrade.lotSize} (SL / TP)
                </h3>
                <p className="text-[11px] font-mono text-zinc-400">
                  Entry: {editingTrade.entryPrice.toFixed(activeQuote?.decimals ?? 5)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTrade(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="block text-[11px] text-amber-400">{t.stopLoss}</span>
                <input
                  type="number"
                  step="any"
                  placeholder="--"
                  value={editSL}
                  onChange={(e) => setEditSL(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-zinc-700 bg-black px-3 text-sm font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-sky-400">{t.takeProfit}</span>
                <input
                  type="number"
                  step="any"
                  placeholder="--"
                  value={editTP}
                  onChange={(e) => setEditTP(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-zinc-700 bg-black px-3 text-sm font-mono text-white"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setFeedback(null);
                try {
                  await onModifyTrade(
                    editingTrade.id,
                    editSL ? Number(editSL) : null,
                    editTP ? Number(editTP) : null,
                  );
                  setChartMode('native');
                  setFeedback({
                    type: 'ok',
                    text:
                      lang === 'ha'
                        ? 'An sabunta SL / TP kuma an zana layi a jadawalin MT5.'
                        : 'SL / TP updated and drawn on MT5 chart.',
                  });
                  setEditingTrade(null);
                } catch (err) {
                  setFeedback({
                    type: 'err',
                    text: err instanceof Error ? err.message : 'Failed to update SL / TP.',
                  });
                  setEditingTrade(null);
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#089981] text-sm font-bold text-white disabled:opacity-50"
            >
              {lang === 'ha' ? 'Sabunta SL / TP' : 'Update SL / TP'}
            </button>
          </div>
        </div>
      )}

      {/* TradingView-Style Text Note Annotation Modal */}
      {pendingTextPoint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-xs rounded-2xl border border-zinc-800 bg-[#131722] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Add Chart Note</h3>
              <button
                type="button"
                onClick={() => setPendingTextPoint(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] font-mono text-zinc-400">
              @ {pendingTextPoint.price.toFixed(activeQuote?.decimals ?? 5)}
            </p>
            <input
              type="text"
              autoFocus
              maxLength={40}
              placeholder="e.g. Order Block, BOS, Demand..."
              value={textNoteInput}
              onChange={(e) => setTextNoteInput(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-zinc-700 bg-black px-3 text-xs text-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingTextPoint(null)}
                className="flex-1 min-h-[38px] rounded-xl bg-zinc-800 text-xs font-semibold text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const text = textNoteInput.trim() || 'Note';
                  handleAddDrawing({
                    id: createDrawingId(),
                    tool: 'text',
                    points: [pendingTextPoint],
                    color: drawingColor,
                    text,
                  });
                  setPendingTextPoint(null);
                  setTextNoteInput('');
                }}
                className="flex-1 min-h-[38px] rounded-xl bg-[#2962FF] text-xs font-bold text-white"
              >
                Pin Note
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TradingView-Style Analysis Hub Bottom Sheet */}
      {showAnalysisSheet && (
        <AnalysisHubSheet
          key={analysisInitialPanel}
          lang={lang}
          initialPanel={analysisInitialPanel}
          symbol={selectedSymbol}
          timeframe={timeframe}
          quotes={quotes}
          candles={displayedCandles}
          account={account}
          chartMode={chartMode}
          onSetChartMode={setChartMode}
          chartType={chartType}
          onSetChartType={setChartType}
          indicators={indicators}
          onSetIndicators={setIndicators}
          drawnLevels={drawnLevels}
          onSetDrawnLevels={setDrawnLevels}
          drawings={drawings}
          onDeleteDrawing={handleDeleteDrawing}
          onClearDrawings={handleClearDrawings}
          alerts={alerts}
          onAddAlert={(item) =>
            setAlerts((prev) => [
              { ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
              ...prev,
            ])
          }
          onDeleteAlert={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
          compareSymbol={compareSymbol}
          onSetCompareSymbol={setCompareSymbol}
          onStartReplay={handleStartReplay}
          onSaveLayout={handleSaveLayout}
          onLoadLayout={handleLoadLayout}
          onNewLayout={handleNewLayout}
          onApplyLot={(lot) => {
            setLotSize(lot);
            setFeedback({
              type: 'ok',
              text: `Applied lot size: ${lot}`,
            });
          }}
          onOpenCompete={onOpenCompete}
          onClose={() => setShowAnalysisSheet(false)}
          onNotify={(msg) => setFeedback({ type: 'ok', text: msg })}
        />
      )}
    </div>
  );
};
