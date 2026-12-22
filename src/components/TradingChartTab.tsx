import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CandlestickChart,
  ChevronDown,
  ChevronUp,
  Eraser,
  Eye,
  EyeOff,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Undo2,
  X,
  Zap,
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
  computeInstrumentMarginUsd,
  CURRENCY_BADGE_MAP,
  getInstrumentPipUnit,
} from '../../shared/instruments.ts';
import { INDICATOR_CATALOG } from '../lib/indicatorCatalog';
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

const TIMEFRAMES = ['1m', '5m', '15m', '1H', '4H', '1D'];

const TF_SECONDS: Record<string, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

const CHART_TYPE_CYCLE: ChartTypeMode[] = ['candles', 'hollow', 'bars', 'line', 'area'];

function splitPipPrice(price: number | undefined, decimals: number): { head: string; big: string; pip: string } {
  if (typeof price !== 'number' || !Number.isFinite(price)) {
    return { head: '--', big: '', pip: '' };
  }
  const s = price.toFixed(decimals);
  if (decimals >= 3) {
    const pip = s.slice(-1);
    const big = s.slice(-3, -1);
    const head = s.slice(0, -3);
    return { head, big, pip };
  }
  return { head: s, big: '', pip: '' };
}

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
  const unit = getInstrumentPipUnit(symbol);
  return Number((diff / unit).toFixed(1));
}

function renderPairBadge(symbol: string) {
  const parts = symbol.includes('/') ? symbol.split('/') : [symbol, ''];
  const [b1, b2] = parts;
  const [c1, l1] = CURRENCY_BADGE_MAP[b1] || ['#089981', b1.slice(0, 2)];
  const [c2, l2] = b2 ? (CURRENCY_BADGE_MAP[b2] || ['#2962FF', b2.slice(0, 2)]) : ['', ''];
  return (
    <span className="relative inline-flex items-center w-6 h-4 shrink-0" aria-hidden="true">
      <span
        className="w-3.5 h-3.5 rounded-full text-[6.5px] font-extrabold flex items-center justify-center border border-black"
        style={{ backgroundColor: c1, color: c1 === '#E2E8F0' ? '#0F172A' : '#FFFFFF' }}
      >
        {l1}
      </span>
      {b2 && (
        <span
          className="-ml-1.5 mt-1 w-3.5 h-3.5 rounded-full text-[6.5px] font-extrabold flex items-center justify-center border border-black"
          style={{ backgroundColor: c2, color: c2 === '#E2E8F0' ? '#0F172A' : '#FFFFFF' }}
        >
          {l2}
        </span>
      )}
    </span>
  );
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
  const [pairSearch, setPairSearch] = useState('');
  const [pairCat, setPairCat] = useState<'all' | 'majors' | 'crosses' | 'exotics' | 'metals' | 'indices' | 'crypto'>('all');
  const [showOrderSheet, setShowOrderSheet] = useState(false);
  const [showAnalysisSheet, setShowAnalysisSheet] = useState(false);
  const [analysisInitialPanel, setAnalysisInitialPanel] = useState<HubPanel>('home');
  const [showBottomBar, setShowBottomBar] = useState(false);
  const [showOrderDock, setShowOrderDock] = useState(false);
  const [legendCollapsed, setLegendCollapsed] = useState(false);
  const [showTimeframeMenu, setShowTimeframeMenu] = useState(false);
  const [priceBasis, setPriceBasis] = useState<'ask' | 'bid'>('ask');
  const [showDrawingRail, setShowDrawingRail] = useState(true);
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
      const migrated = localStorage.getItem('usyfx_kz_default_off_v1');
      if (raw) {
        const parsed = { ...DEFAULT_INDICATORS, ...JSON.parse(raw) };
        if (!migrated) {
          parsed.killzones = false;
          parsed.dayBreaks = false;
          localStorage.setItem('usyfx_kz_default_off_v1', '1');
        }
        return parsed;
      }
      if (!migrated) {
        localStorage.setItem('usyfx_kz_default_off_v1', '1');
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
  const [executingSide, setExecutingSide] = useState<'BUY' | 'SELL' | null>(null);
  const [bidFlash, setBidFlash] = useState<'up' | 'down' | null>(null);
  const [askFlash, setAskFlash] = useState<'up' | 'down' | null>(null);
  const prevBidRef = useRef<number | null>(null);
  const prevAskRef = useRef<number | null>(null);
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

  // Flash Sell/Buy quote buttons on real-time market ticks like MT5 / RF-Trader
  useEffect(() => {
    if (!activeQuote) return;
    let t1: number | undefined;
    let t2: number | undefined;
    if (prevBidRef.current !== null && activeQuote.bid !== prevBidRef.current) {
      setBidFlash(activeQuote.bid > prevBidRef.current ? 'up' : 'down');
      t1 = window.setTimeout(() => setBidFlash(null), 350);
    }
    if (prevAskRef.current !== null && activeQuote.ask !== prevAskRef.current) {
      setAskFlash(activeQuote.ask > prevAskRef.current ? 'up' : 'down');
      t2 = window.setTimeout(() => setAskFlash(null), 350);
    }
    prevBidRef.current = activeQuote.bid;
    prevAskRef.current = activeQuote.ask;
    return () => {
      if (t1) window.clearTimeout(t1);
      if (t2) window.clearTimeout(t2);
    };
  }, [activeQuote?.bid, activeQuote?.ask, selectedSymbol]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    prevBidRef.current = null;
    prevAskRef.current = null;
    setBidFlash(null);
    setAskFlash(null);
  }, [selectedSymbol]);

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
  const isBreached = propFirm?.phase === 'BREACHED';
  const isFunded = propFirm?.phase === 'FUNDED';
  const isPhase2 = propFirm?.phase === 'PHASE_2';
  const breachLimitPct =
    propFirm?.breachReason === 'MAX_DAILY_LOSS'
      ? (propFirm?.maxDailyLossPct ?? 5)
      : (propFirm?.maxDrawdownPct ?? 10);
  const phaseLabel = isFunded
    ? 'FUNDED'
    : isPhase2
      ? 'P2'
      : isBreached
        ? 'CLOSED'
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
    return computeInstrumentMarginUsd(selectedSymbol, lot, px, leverage);
  })();

  const handleOrder = async (
    side: 'BUY' | 'SELL',
    modeOverride?: 'MARKET' | 'LIMIT' | 'STOP',
  ) => {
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

    const fillPreview =
      activeQuote
        ? (side === 'BUY' ? activeQuote.ask : activeQuote.bid).toFixed(activeQuote.decimals)
        : '--';
    setBusy(true);
    setExecutingSide(side);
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
            ? `FILLED ${side} ${lot.toFixed(2)} ${selectedSymbol} @ ${fillPreview} (Live)`
            : `PENDING ${orderType.replace('_', ' ')} ${lot.toFixed(2)} @ ${parsedTarget}`,
      });
      setShowOrderSheet(false);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Order failed',
      });
    } finally {
      setBusy(false);
      setExecutingSide(null);
    }
  };

  const isPositive = (activeQuote?.changePct ?? 0) >= 0;
  const sellParts = splitPipPrice(activeQuote?.bid, activeQuote?.decimals ?? 5);
  const buyParts = splitPipPrice(activeQuote?.ask, activeQuote?.decimals ?? 5);
  const balanceUsd = account?.demoBalanceUsd ?? 0;
  const equityUsd = account?.demoEquityUsd ?? 0;
  const marginLvl = account?.marginLevelPct;

  const stepLot = (delta: number) => {
    const cur = Number(lotSize) || 0.1;
    const next = Math.min(5, Math.max(0.01, Number((cur + delta).toFixed(2))));
    setLotSize(next.toFixed(2));
  };

  return (
    <div
      className={
        isExpanded
          ? 'fixed inset-0 z-50 h-[100dvh] w-full max-w-full min-w-0 flex flex-col bg-[#0A0D12] overflow-hidden'
          : 'flex-1 min-h-0 w-full max-w-full min-w-0 flex flex-col bg-[#0A0D12] overflow-hidden'
      }
    >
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
          priceBasis={priceBasis}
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

        {/* TradingView-Style Top-Left Live Legend (Pair Badge + Price + Killzones Eye Toggle + Collapse) */}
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

          const activeIndChips = INDICATOR_CATALOG.filter(
            (i) => i.key !== 'killzones' && i.key !== 'dayBreaks' && Boolean(indicators[i.key]),
          ).map((i) => ({
            key: i.key,
            label: i.shortLabel,
            color: i.hex,
            val:
              i.key === 'ema20'
                ? analysis.ema20
                : i.key === 'ema50'
                  ? analysis.ema50
                  : i.key === 'rsi'
                    ? analysis.rsi
                    : i.key === 'adx'
                      ? analysis.adx
                      : i.key === 'stoch'
                        ? analysis.stochK
                        : undefined,
          }));

          const kzVisible = Boolean(indicators.killzones || indicators.dayBreaks);
          return (
            <div className="pointer-events-none absolute top-2 left-2 z-20 flex flex-col gap-0.5 max-w-[calc(100%-70px)]">
              {/* Row 1: Pair Badge + Name + Quick Toggle Cluster */}
              <div className="pointer-events-auto flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowSymbolPicker(true)}
                  className="flex items-center gap-1.5 min-w-0 text-left hover:opacity-90 transition"
                >
                  {renderPairBadge(selectedSymbol)}
                  <span className="text-[14px] font-semibold tracking-tight text-white truncate max-w-[170px] sm:max-w-none">
                    {activeQuote?.name || selectedSymbol}
                  </span>
                </button>
                <div className="inline-flex items-center rounded-full overflow-hidden border border-white/10 bg-[#131722]/90 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const idx = CHART_TYPE_CYCLE.indexOf(chartType);
                      setChartType(CHART_TYPE_CYCLE[(idx + 1) % CHART_TYPE_CYCLE.length]);
                      setChartMode('native');
                    }}
                    title={`Chart Type: ${chartType}`}
                    className="h-5 px-1.5 flex items-center justify-center hover:bg-white/10 transition"
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        activeQuote?.source?.includes('live') ? 'bg-[#00B578]' : 'bg-amber-400'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriceBasis((b) => (b === 'ask' ? 'bid' : 'ask'))}
                    title={`Switch Ask/Bid (current: ${priceBasis.toUpperCase()})`}
                    className={`h-5 px-1.5 flex items-center justify-center text-[10px] font-bold hover:bg-white/10 transition ${
                      priceBasis === 'ask' ? 'text-[#38BDF8] bg-[#38BDF8]/10' : 'text-[#F23645] bg-[#F23645]/10'
                    }`}
                  >
                    {priceBasis === 'ask' ? 'A' : 'B'}
                  </button>
                </div>
              </div>

              {/* Row 2: Live Price & Change */}
              {ohlc && (
                <div className="flex items-center gap-1.5 text-[12px] font-mono tabular-nums leading-tight px-0.5">
                  <span className={isPositive ? 'text-[#00B578] font-medium' : 'text-[#F23645] font-medium'}>
                    {(activeQuote?.price ?? ohlc.close).toFixed(dec)}
                  </span>
                  <span className={isPositive ? 'text-[#00B578]/90 text-[11px]' : 'text-[#F23645]/90 text-[11px]'}>
                    {isPositive ? '+' : ''}
                    {(activeQuote?.changeAbs ?? 0).toFixed(dec)} ({isPositive ? '+' : ''}
                    {(activeQuote?.changePct ?? 0).toFixed(2)}%)
                  </span>
                </div>
              )}

              {/* Row 3: Killzone Legend + Eye Toggle + Active Indicators */}
              {!legendCollapsed && (
                <div className="pointer-events-auto flex flex-col gap-0.5 pt-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono">
                    <span className={`truncate max-w-[165px] transition ${kzVisible ? 'text-cyan-300/90' : 'text-zinc-500/80'}`}>
                      {kzVisible ? 'KZ 3 ASIA 00-05 · LON · NY' : 'Sessions (OFF)'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setIndicators((prev) => ({
                          ...prev,
                          killzones: !kzVisible,
                          dayBreaks: !kzVisible,
                        }))
                      }
                      title={kzVisible ? 'Hide Killzones & Day Separators' : 'Show Killzones & Day Separators'}
                      aria-label={kzVisible ? 'Hide Killzones' : 'Show Killzones'}
                      className={`w-6 h-5 rounded border flex items-center justify-center transition shrink-0 ${
                        kzVisible
                          ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30'
                          : 'bg-black/50 border-white/10 text-zinc-500 hover:text-white hover:border-white/25'
                      }`}
                    >
                      {kzVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                  </div>

                  {activeIndChips.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap">
                      {activeIndChips.slice(0, 4).map((chip) => (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={() => setIndicators((prev) => ({ ...prev, [chip.key]: false }))}
                          className="inline-flex items-center gap-1 rounded bg-[#131722]/80 border border-zinc-800 px-1.5 py-0.5 text-[9.5px] font-mono text-zinc-200 hover:border-[#F23645]/60 transition"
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
                      {activeIndChips.length > 4 && (
                        <button
                          type="button"
                          onClick={() => {
                            setAnalysisInitialPanel('indicators');
                            setShowAnalysisSheet(true);
                          }}
                          className="inline-flex items-center rounded bg-[#2962FF]/20 border border-[#2962FF]/40 px-1.5 py-0.5 text-[9.5px] font-mono text-sky-300"
                        >
                          +{activeIndChips.length - 4}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Compact Legend Collapse Chevron */}
              <div className="pointer-events-auto flex items-center gap-1.5 mt-0.5">
                <button
                  type="button"
                  onClick={() => setLegendCollapsed((v) => !v)}
                  title={legendCollapsed ? 'Expand legend' : 'Collapse legend'}
                  aria-label={legendCollapsed ? 'Expand legend' : 'Collapse legend'}
                  className="w-7 h-5 rounded border border-zinc-700/80 bg-[#131722]/85 flex items-center justify-center text-zinc-300 hover:text-white transition"
                >
                  {legendCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                </button>
                <span className="text-[10px] font-mono tabular-nums text-zinc-500">
                  {countdown}
                </span>
              </div>
            </div>
          );
        })()}

        {/* TradingView-style Purple Lightning Quick Structure / Analysis Button */}
        {chartMode === 'native' && (
          <button
            type="button"
            onClick={() => {
              setAnalysisInitialPanel('technicals');
              setShowAnalysisSheet(true);
            }}
            title="Market Structure & Quick Technicals"
            aria-label="Market Structure & Quick Technicals"
            className="absolute bottom-8 right-[64px] z-20 w-7 h-7 rounded-full bg-[#161922]/90 border border-purple-400/70 text-purple-300 hover:bg-purple-500/20 flex items-center justify-center shadow-lg transition active:scale-95"
          >
            <Zap className="w-3.5 h-3.5" />
          </button>
        )}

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

      {/* Collapsible Execution Dock & Status Banners (zero height when analyzing full-screen) */}
      {(showOrderDock || feedback || isBreached || isFunded || isPhase2) && (
      <div className="shrink-0 w-full max-w-full min-w-0 px-2 pt-1.5 pb-1 border-t border-zinc-800/90 bg-[#0D1116]">
        {feedback && (
          <p
            onClick={() => setFeedback(null)}
            className={`mb-1 text-[11px] text-center leading-snug cursor-pointer ${
              feedback.type === 'ok' ? 'text-[#00B578]' : 'text-amber-300'
            }`}
          >
            {feedback.text}
          </p>
        )}

        {isBreached && (
          <button
            type="button"
            onClick={onOpenCompete}
            className="mb-1.5 w-full max-w-xl mx-auto rounded-md border border-[#F23645]/50 bg-[#F23645]/15 px-2.5 py-1.5 text-[11px] font-semibold text-red-100 flex items-center justify-between gap-2 text-left"
          >
            <span className="truncate">
              {lang === 'ha'
                ? `Asusun Ya Rufe (${breachLimitPct}% ${propFirm?.breachReason === 'MAX_DAILY_LOSS' ? 'Daily Loss' : 'Drawdown'}) — An Kulle Ciniki`
                : `Account Closed (${breachLimitPct}% ${propFirm?.breachReason === 'MAX_DAILY_LOSS' ? 'Daily Loss' : 'Drawdown'}) — Locked`}
            </span>
            <span className="shrink-0 text-[10px] underline text-red-200">
              {lang === 'ha' ? 'Duba' : 'Details'}
            </span>
          </button>
        )}

        {isFunded && (
          <button
            type="button"
            onClick={onOpenCompete}
            className="mb-1.5 w-full max-w-xl mx-auto rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 flex items-center justify-between gap-2 text-left"
          >
            <span className="truncate">
              {lang === 'ha'
                ? 'Taya Murna! Ka Ci Jarabawar — Funded Trader'
                : 'Challenge Passed — Funded Trader Active'}
            </span>
            <span className="shrink-0 text-[10px] underline text-emerald-200">
              {lang === 'ha' ? 'Duba' : 'View'}
            </span>
          </button>
        )}

        {isPhase2 && (
          <button
            type="button"
            onClick={onOpenCompete}
            className="mb-1.5 w-full max-w-xl mx-auto rounded-md border border-sky-400/40 bg-sky-500/12 px-2.5 py-1 text-[11px] font-semibold text-sky-100 flex items-center justify-between gap-2 text-left"
          >
            <span className="truncate">
              {lang === 'ha'
                ? `Ka Ci Phase 1 · Phase 2 Target +${propFirm?.phase2TargetPct ?? 5}%`
                : `Phase 1 Passed · Phase 2 Target +${propFirm?.phase2TargetPct ?? 5}%`}
            </span>
            <span className="shrink-0 text-[10px] underline text-sky-200">
              {lang === 'ha' ? 'Duba' : 'View'}
            </span>
          </button>
        )}

        {showOrderDock && (
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 mb-1.5 max-w-xl mx-auto">
            {/* SELL Live Bid Button */}
            <button
              type="button"
              disabled={busy || isBreached}
              onClick={() => void handleOrder('SELL', 'MARKET')}
              className={`h-11 rounded-md text-white flex flex-col items-center justify-center leading-none transition duration-150 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm px-2 ring-1 ${
                bidFlash === 'up'
                  ? 'bg-[#00a86b] ring-emerald-300/70'
                  : bidFlash === 'down'
                    ? 'bg-[#c93b18] ring-orange-200/80'
                    : 'bg-[#E8532A] hover:bg-[#f06038] ring-transparent'
              } active:scale-[0.98]`}
            >
              <span className="text-[11px] font-bold tracking-wide mb-0.5">
                {executingSide === 'SELL' ? 'Filling…' : t.sell}
              </span>
              <span className="font-mono tabular-nums text-[12px] font-semibold">
                {sellParts.head}
                <strong className="text-[15px] font-extrabold">{sellParts.big}</strong>
                {sellParts.pip && <sup className="text-[10px] font-bold ml-px">{sellParts.pip}</sup>}
              </span>
            </button>

            {/* Lot Size Stepper + Live Spread */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => stepLot(-0.01)}
                aria-label="Decrease lot size"
                className="w-8 h-9 rounded-md bg-[#1C2128] border border-zinc-700/80 text-zinc-200 hover:bg-zinc-700 flex items-center justify-center active:scale-95 transition"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!targetPrice && activeQuote) {
                    setTargetPrice(activeQuote.price.toFixed(activeQuote.decimals));
                  }
                  setShowOrderSheet(true);
                }}
                className="min-w-[58px] h-9 px-1 flex flex-col items-center justify-center leading-tight rounded hover:bg-zinc-800/70 transition"
                title="Edit Lot / SL / TP"
              >
                <span className="text-[11px] font-mono font-bold text-white">{lotSize} lot</span>
                <span className="text-[10px] font-mono px-1.5 rounded bg-zinc-800 text-zinc-300 mt-0.5">
                  {activeQuote ? activeQuote.spreadPips.toFixed(1) : '--'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => stepLot(0.01)}
                aria-label="Increase lot size"
                className="w-8 h-9 rounded-md bg-[#1C2128] border border-zinc-700/80 text-zinc-200 hover:bg-zinc-700 flex items-center justify-center active:scale-95 transition"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {/* BUY Live Ask Button */}
            <button
              type="button"
              disabled={busy || isBreached}
              onClick={() => void handleOrder('BUY', 'MARKET')}
              className={`h-11 rounded-md text-white flex flex-col items-center justify-center leading-none transition duration-150 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm px-2 ring-1 ${
                askFlash === 'up'
                  ? 'bg-[#05d18c] ring-emerald-200/80'
                  : askFlash === 'down'
                    ? 'bg-[#c93b18] ring-orange-200/70'
                    : 'bg-[#00B578] hover:bg-[#05c484] ring-transparent'
              } active:scale-[0.98]`}
            >
              <span className="text-[11px] font-bold tracking-wide mb-0.5">
                {executingSide === 'BUY' ? 'Filling…' : t.buy}
              </span>
              <span className="font-mono tabular-nums text-[12px] font-semibold">
                {buyParts.head}
                <strong className="text-[15px] font-extrabold">{buyParts.big}</strong>
                {buyParts.pip && <sup className="text-[10px] font-bold ml-px">{buyParts.pip}</sup>}
              </span>
            </button>
          </div>
        )}

        {/* Collapsible Buy / Sell Order Dock (only shown when user taps Trade) */}
        {showOrderDock && (
          <div className="grid grid-cols-2 gap-1.5 max-w-sm mx-auto">
            <button
              type="button"
              onClick={() => {
                if (!targetPrice && activeQuote) {
                  setTargetPrice(activeQuote.price.toFixed(activeQuote.decimals));
                }
                setShowOrderSheet(true);
              }}
              className="h-7 rounded border border-zinc-600/80 bg-[#171B21] text-[11px] font-semibold text-zinc-100 hover:bg-zinc-800 flex items-center justify-center gap-1 transition"
            >
              <span>Prepare</span>
              <ChevronDown className="w-3 h-3 text-zinc-400" />
            </button>
            <button
              type="button"
              onClick={() => setShowOrderDock(false)}
              className="h-7 rounded border border-zinc-600 bg-[#252B33] text-[11px] font-semibold text-white hover:bg-zinc-700 flex items-center justify-center gap-1 transition"
            >
              <span>Hide Trade</span>
              <ChevronDown className="w-3 h-3 text-zinc-300" />
            </button>
          </div>
        )}
      </div>
      )}

      {/* Live Account Stats Footer — visible when Trade dock is expanded or trades are active */}
      {(showOrderDock || openForPair.length > 0) && (
        <button
          type="button"
          onClick={onOpenCompete}
          className="shrink-0 w-full px-2 py-1 bg-[#080B0E] border-t border-zinc-800/90 grid grid-cols-4 gap-1 text-center hover:bg-zinc-900/60 transition"
          title="Open Account & Positions"
        >
          <div className="flex flex-col leading-tight">
            <span className="text-[9px] text-zinc-400">Balance</span>
            <span className="text-[11px] font-mono font-bold tabular-nums text-white truncate">
              ${balanceUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-[9px] text-zinc-400">Equity</span>
            <span className="text-[11px] font-mono font-bold tabular-nums text-white truncate">
              ${equityUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-[9px] text-zinc-400">UPL</span>
            <span
              className={`text-[11px] font-mono font-bold tabular-nums truncate ${
                totalFloating > 0 ? 'text-[#00B578]' : totalFloating < 0 ? 'text-[#E8532A]' : 'text-zinc-200'
              }`}
            >
              {totalFloating >= 0 ? '$' : '-$'}{Math.abs(totalFloating).toFixed(2)}
            </span>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-[9px] text-zinc-400">Margin Level</span>
            <span className="text-[11px] font-mono font-bold tabular-nums text-zinc-100 truncate">
              {typeof marginLvl === 'number' && Number.isFinite(marginLvl) ? `${marginLvl.toFixed(1)}%` : '—'}
            </span>
          </div>
        </button>
      )}

      {/* TradingView-Style Single-Row Bottom Action Bar (Symbol | TF | Trade | Pencil | Indicators | More | Undo) */}
      <div className="relative shrink-0 h-10 px-2.5 bg-[#0A0D12] border-t border-zinc-800/80 flex items-center justify-between gap-2">
        {/* Upward Timeframe Popover */}
        {showTimeframeMenu && (
          <div className="absolute bottom-10 left-0 right-0 z-40 px-2.5 py-2 bg-[#131722] border-t border-b border-zinc-700 flex items-center justify-between gap-1.5 shadow-2xl">
            <div className="flex items-center gap-1 flex-wrap">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => {
                    onSelectTimeframe(tf);
                    setShowTimeframeMenu(false);
                  }}
                  className={`h-7 px-2.5 rounded-md text-xs font-mono font-semibold transition ${
                    timeframe === tf
                      ? 'bg-[#2962FF] text-white'
                      : 'bg-zinc-900 text-zinc-300 hover:text-white'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setChartMode((m) => (m === 'tradingview' ? 'native' : 'tradingview'));
                  setShowTimeframeMenu(false);
                }}
                className="h-7 px-2 rounded-md bg-zinc-900 border border-zinc-700 text-[10px] font-bold text-zinc-200"
              >
                {chartMode === 'tradingview' ? 'MT5' : 'TV'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsExpanded((v) => !v);
                  setShowTimeframeMenu(false);
                }}
                aria-label="Fullscreen chart"
                className="h-7 w-7 rounded-md bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-300"
              >
                {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setShowSymbolPicker(true)}
            className="h-8 text-[14px] font-bold tracking-tight text-white hover:text-[#38BDF8] transition whitespace-nowrap"
          >
            {selectedSymbol.replace('/', '')}
          </button>
          <button
            type="button"
            onClick={() => setShowTimeframeMenu((v) => !v)}
            className={`h-8 px-1.5 rounded text-[13px] font-mono font-semibold transition whitespace-nowrap ${
              showTimeframeMenu ? 'bg-zinc-800 text-white' : 'text-zinc-200 hover:text-white'
            }`}
          >
            {timeframe}
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowOrderDock((v) => !v)}
            className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition whitespace-nowrap ${
              showOrderDock
                ? 'bg-[#089981] text-white'
                : 'bg-zinc-800/90 text-zinc-100 hover:bg-zinc-700'
            }`}
          >
            {lang === 'ha' ? 'Trade' : 'Trade'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowDrawingRail((v) => {
                if (v) setActiveTool('cursor');
                return !v;
              });
            }}
            title="Drawing tools"
            aria-label="Toggle drawing tools"
            className={`w-8 h-8 rounded-md flex items-center justify-center transition ${
              showDrawingRail ? 'text-[#38BDF8] bg-white/5' : 'text-zinc-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setAnalysisInitialPanel('indicators');
              setShowAnalysisSheet(true);
            }}
            title="Indicators & Killzones"
            aria-label="Open indicators"
            className="w-8 h-8 rounded-md flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/5 transition"
          >
            <Activity className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setAnalysisInitialPanel('home');
              setShowAnalysisSheet(true);
            }}
            title="More tools & settings"
            aria-label="More chart tools"
            className="w-8 h-8 rounded-md flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/5 transition"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={drawings.length === 0}
            onClick={handleUndoDrawing}
            title="Undo last drawing"
            aria-label="Undo last drawing"
            className="w-8 h-8 rounded-md flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/5 disabled:opacity-30 transition"
          >
            <Undo2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Slim Legal Disclaimer Line */}
      <div className="shrink-0 w-full max-w-full min-w-0 overflow-hidden px-2.5 py-0.5 bg-black border-t border-zinc-900/80 flex items-center justify-between gap-2 text-[9px] text-zinc-500">
        <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
          {phaseLabel} · {activeQuote?.source === 'tradingview-live' ? 'TV Live' : activeQuote?.source === 'binance-live' ? 'Binance Live' : 'Feed'}
        </span>
        <span className="truncate text-right min-w-0">{DISCLAIMER_TEXT[lang]}</span>
      </div>

      {/* Symbol Picker Bottom Sheet (All 68 Global Pairs) */}
      {showSymbolPicker && (() => {
        const pq = pairSearch.trim().toLowerCase();
        const filteredQuotes = quotes.filter((q) => {
          if (pairCat !== 'all') {
            if (pairCat === 'metals') {
              if (q.category !== 'metals') return false;
            } else if (pairCat === 'indices') {
              if (q.category !== 'indices') return false;
            } else if (pairCat === 'crypto') {
              if (q.category !== 'crypto') return false;
            } else if (q.subGroup !== pairCat) {
              return false;
            }
          }
          if (!pq) return true;
          return (
            q.symbol.toLowerCase().includes(pq) ||
            q.name.toLowerCase().includes(pq) ||
            q.nameHa.toLowerCase().includes(pq)
          );
        });
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-[#0D1117] p-4 space-y-3 max-h-[84dvh] flex flex-col">
              <div className="flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-sm font-bold text-white">{t.marketsTitle}</h3>
                  <p className="text-[11px] text-zinc-500">{quotes.length} live pairs</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSymbolPicker(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <input
                type="text"
                value={pairSearch}
                onChange={(e) => setPairSearch(e.target.value)}
                placeholder={lang === 'ha' ? 'Bincika pair (EUR, XAU, GBPJPY, NGN, BTC...)' : 'Search pairs (EUR, XAU, GBPJPY, NGN, BTC...)'}
                className="w-full min-h-[38px] rounded-xl bg-zinc-950 border border-zinc-800 px-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#089981] shrink-0"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0">
                {(
                  [
                    ['all', 'All'],
                    ['majors', 'Majors'],
                    ['crosses', 'Crosses'],
                    ['exotics', 'Exotics'],
                    ['metals', 'Metals/Oil'],
                    ['indices', 'Indices'],
                    ['crypto', 'Crypto'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPairCat(id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition ${
                      pairCat === id
                        ? 'bg-[#089981] text-white'
                        : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="space-y-1.5 overflow-y-auto flex-1 pr-0.5">
                {filteredQuotes.map((q) => (
                  <button
                    key={q.symbol}
                    type="button"
                    onClick={() => {
                      onSelectSymbol(q.symbol);
                      setShowSymbolPicker(false);
                    }}
                    className={`w-full min-h-[54px] rounded-xl border p-2.5 flex items-center justify-between text-left transition ${
                      q.symbol === selectedSymbol
                        ? 'border-[#089981] bg-zinc-900'
                        : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      {renderPairBadge(q.symbol)}
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white leading-tight">{q.symbol}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{lang === 'ha' ? q.nameHa : q.name}</p>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <p className="text-sm font-semibold text-white">{q.price.toFixed(q.decimals)}</p>
                      <p className={`text-[11px] ${q.changePct >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}`}>
                        {q.changePct >= 0 ? '+' : ''}
                        {q.changePct.toFixed(2)}%
                      </p>
                    </div>
                  </button>
                ))}
                {filteredQuotes.length === 0 && (
                  <p className="text-center text-xs text-zinc-500 py-8">
                    {lang === 'ha' ? 'Ba a sami pair mai wannan suna ba.' : 'No pairs match your search.'}
                  </p>
                )}
              </div>
            </div>
          </div>
        );
      })()}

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
                  ${(account?.freeMarginUsd ?? account?.demoEquityUsd ?? 0).toFixed(2)}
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
                  disabled={busy || isBreached}
                  onClick={() => void handleOrder('SELL')}
                  className="min-h-[42px] rounded-xl bg-[#F23645] text-xs font-bold text-white hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  SELL {execMode}
                </button>
                <button
                  type="button"
                  disabled={busy || isBreached}
                  onClick={() => void handleOrder('BUY')}
                  className="min-h-[42px] rounded-xl bg-[#089981] text-xs font-bold text-white hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed"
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
