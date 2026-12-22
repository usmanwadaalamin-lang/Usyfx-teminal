import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  LineSeries,
  LineStyle,
  type Logical,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  type ChartDrawing,
  createDrawingId,
  type DrawingPoint,
  type DrawingToolType,
  FIB_LEVELS,
} from '../lib/drawings';
import { INSTRUMENTS } from '../../shared/instruments.ts';
import {
  DEFAULT_INDICATORS,
  type IndicatorConfig,
} from '../lib/indicatorCatalog';
import {
  computeADX,
  computeAlligator,
  computeAroon,
  computeATRSeries,
  computeAwesomeOscillator,
  computeBollingerBands,
  computeCCI,
  computeDonchianChannels,
  computeEMA,
  computeEnvelopes,
  computeHMA,
  computeIchimoku,
  computeKeltnerChannels,
  computeMACDSeries,
  computeMFI,
  computeMomentum,
  computeOBV,
  computeParabolicSAR,
  computePivotPoints,
  computeROC,
  computeRSISeries,
  computeSMA,
  computeStochastic,
  computeSupertrend,
  computeTickVolume,
  computeTRIX,
  computeVWAP,
  computeWilliamsR,
  computeWMA,
  getPipUnit,
} from '../lib/technicals';
import type { CandlePoint, DemoTradeItem } from '../types';

export { DEFAULT_INDICATORS, type IndicatorConfig };

export type ChartTypeMode = 'candles' | 'hollow' | 'bars' | 'line' | 'area';

export interface PriceAlertItem {
  id: string;
  symbol: string;
  condition: 'above' | 'below';
  price: number;
  triggered?: boolean;
}

export interface HoverOhlcInfo {
  open: number;
  high: number;
  low: number;
  close: number;
  changePct: number;
}

interface Props {
  candles: CandlePoint[];
  livePrice?: number;
  bid?: number;
  ask?: number;
  decimals: number;
  mode: 'native' | 'tradingview';
  chartType?: ChartTypeMode;
  indicators?: IndicatorConfig;
  symbol: string;
  timeframe: string;
  priceBasis?: 'bid' | 'ask';
  openTrades?: DemoTradeItem[];
  pendingOrders?: DemoTradeItem[];
  drawnLevels?: number[];
  drawings?: ChartDrawing[];
  activeTool?: DrawingToolType;
  drawingColor?: string;
  selectedDrawingId?: string | null;
  onSelectDrawing?: (id: string | null) => void;
  onAddDrawing?: (drawing: ChartDrawing) => void;
  onUpdateDrawing?: (drawing: ChartDrawing, commit?: boolean) => void;
  onRequestTextNote?: (point: DrawingPoint) => void;
  onHoverOhlc?: (info: HoverOhlcInfo | null) => void;
  alerts?: PriceAlertItem[];
  showTvTools?: boolean;
  showEma?: boolean;
  onChartClickPrice?: (price: number) => void;
  heightClass?: string;
}

const TV_SYMBOL_MAP: Record<string, string> = Object.fromEntries(
  INSTRUMENTS.map((item) => [item.symbol, item.tvTicker]),
);

const TV_INTERVAL_MAP: Record<string, string> = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '1H': '60',
  '4H': '240',
  '1D': 'D',
};

const TF_STEP_MAP: Record<string, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

function computeEstPnlUsd(
  symbol: string,
  side: 'BUY' | 'SELL',
  lotSize: number,
  entryPrice: number,
  targetPrice: number,
): number {
  const diff = side === 'BUY' ? targetPrice - entryPrice : entryPrice - targetPrice;
  if (symbol === 'BTC/USD') return Number((diff * lotSize).toFixed(2));
  if (symbol === 'XAU/USD') return Number((diff * lotSize * 100).toFixed(2));
  if (symbol === 'USD/JPY') return Number(((diff / targetPrice) * lotSize * 100000).toFixed(2));
  if (symbol === 'USD/NGN') return Number(((diff / targetPrice) * lotSize * 10000).toFixed(2));
  return Number((diff * lotSize * 100000).toFixed(2));
}

interface ScreenPt {
  x: number;
  y: number;
}

export const CandleChart: React.FC<Props> = ({
  candles,
  livePrice,
  bid,
  ask,
  decimals,
  mode,
  chartType = 'candles',
  indicators = DEFAULT_INDICATORS,
  symbol,
  timeframe,
  priceBasis = 'ask',
  openTrades = [],
  pendingOrders = [],
  drawnLevels = [],
  drawings = [],
  activeTool = 'cursor',
  drawingColor = '#2962FF',
  selectedDrawingId = null,
  onSelectDrawing,
  onAddDrawing,
  onUpdateDrawing,
  onRequestTextNote,
  onHoverOhlc,
  alerts = [],
  showTvTools = false,
  showEma = true,
  onChartClickPrice,
  heightClass = 'w-full h-full',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick' | 'Bar' | 'Line' | 'Area'> | null>(null);
  const extraOverlaySeriesRef = useRef<Array<ISeriesApi<'Line' | 'Histogram'>>>([]);
  const pivotLinesRef = useRef<IPriceLine[]>([]);
  const oscSeriesMapRef = useRef<Record<string, Array<ISeriesApi<'Line' | 'Histogram'>>>>({});
  const volumeRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  const priceLinesRef = useRef<IPriceLine[]>([]);
  const bidLineRef = useRef<IPriceLine | null>(null);
  const askLineRef = useRef<IPriceLine | null>(null);
  const sortedCandlesRef = useRef<CandlePoint[]>([]);
  const lastCandleRef = useRef<CandlePoint | null>(null);
  const livePriceRef = useRef<number | undefined>(livePrice);
  const fittedViewKeyRef = useRef<string>('');
  const orderPriceBoundsRef = useRef<number[]>([]);
  const lastOrderBoundsKeyRef = useRef<string>('');
  const clickCallbackRef = useRef(onChartClickPrice);
  const hoverCallbackRef = useRef(onHoverOhlc);
  const onUpdateDrawingRef = useRef(onUpdateDrawing);
  const onSelectDrawingRef = useRef(onSelectDrawing);
  const activeToolRef = useRef(activeTool);
  const justInteractedDrawingRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Interactive drawing draft state
  const [draftPoints, setDraftPoints] = useState<DrawingPoint[]>([]);
  const [draftCursor, setDraftCursor] = useState<DrawingPoint | null>(null);
  const [overlaySize, setOverlaySize] = useState<{ w: number; h: number; paneH: number }>({
    w: 0,
    h: 0,
    paneH: 0,
  });
  const [renderTick, setRenderTick] = useState(0);
  const [showJumpLive, setShowJumpLive] = useState(false);

  useEffect(() => {
    livePriceRef.current = livePrice;
  }, [livePrice]);

  useEffect(() => {
    clickCallbackRef.current = onChartClickPrice;
  }, [onChartClickPrice]);

  useEffect(() => {
    hoverCallbackRef.current = onHoverOhlc;
  }, [onHoverOhlc]);

  useEffect(() => {
    onUpdateDrawingRef.current = onUpdateDrawing;
  }, [onUpdateDrawing]);

  useEffect(() => {
    onSelectDrawingRef.current = onSelectDrawing;
  }, [onSelectDrawing]);

  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  // Reset pending multi-point draft when switching tool or symbol
  useEffect(() => {
    setDraftPoints([]);
    setDraftCursor(null);
  }, [activeTool, symbol, timeframe]);

  const bumpOverlay = useCallback(() => {
    setRenderTick((t) => (t + 1) % 1000000);
  }, []);

  const stepSec = TF_STEP_MAP[timeframe] || 300;

  // Convert DrawingPoint (time, price) <-> SVG pixel (x, y) with extrapolation past last candle
  const pointToScreen = useCallback(
    (pt: DrawingPoint): ScreenPt | null => {
      const chart = chartRef.current;
      const series = seriesRef.current;
      const sorted = sortedCandlesRef.current;
      if (!chart || !series || sorted.length === 0) return null;

      const y = series.priceToCoordinate(pt.price);
      if (y === null || !Number.isFinite(y)) return null;

      const ts = chart.timeScale();
      let x = ts.timeToCoordinate(pt.time as Time);
      if (x === null) {
        const last = sorted[sorted.length - 1];
        const first = sorted[0];
        if (pt.time > last.time) {
          const offsetBars = (pt.time - last.time) / stepSec;
          x = ts.logicalToCoordinate((sorted.length - 1 + offsetBars) as unknown as Logical);
        } else if (pt.time < first.time) {
          const offsetBars = (pt.time - first.time) / stepSec;
          x = ts.logicalToCoordinate(offsetBars as unknown as Logical);
        } else {
          // Binary search nearest candle
          let lo = 0;
          let hi = sorted.length - 1;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (sorted[mid].time < pt.time) lo = mid + 1;
            else hi = mid;
          }
          x = ts.logicalToCoordinate(lo as unknown as Logical);
        }
      }
      if (x === null || !Number.isFinite(x)) return null;
      return { x, y };
    },
    [stepSec],
  );

  const screenToPoint = useCallback(
    (x: number, y: number): DrawingPoint | null => {
      const chart = chartRef.current;
      const series = seriesRef.current;
      const sorted = sortedCandlesRef.current;
      if (!chart || !series || sorted.length === 0) return null;

      const price = series.coordinateToPrice(y);
      if (price === null || !Number.isFinite(price)) return null;

      const logical = chart.timeScale().coordinateToLogical(x);
      let time: number;
      if (logical !== null && Number.isFinite(logical)) {
        const idx = Math.round(logical);
        if (idx >= 0 && idx < sorted.length) {
          time = sorted[idx].time;
        } else if (idx >= sorted.length) {
          time = sorted[sorted.length - 1].time + (idx - (sorted.length - 1)) * stepSec;
        } else {
          time = sorted[0].time + idx * stepSec;
        }
      } else {
        time = sorted[sorted.length - 1].time;
      }

      return {
        time,
        price: Number(price.toFixed(decimals)),
      };
    },
    [decimals, stepSec],
  );

  // Measure pane 0 height for clipping SVG drawings strictly above RSI/MACD panes
  const updatePaneDimensions = useCallback(() => {
    const el = containerRef.current;
    const chart = chartRef.current;
    if (!el || !chart) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    let paneH = h - 26;
    try {
      const panes = chart.panes();
      if (panes.length > 0) {
        const measured = panes[0].getHeight();
        if (typeof measured === 'number' && measured > 40) {
          paneH = measured;
        }
      }
    } catch {
      // fallback estimate
      const extraPanes = (indicators.rsi ? 1 : 0) + (indicators.macd ? 1 : 0);
      if (extraPanes === 1) paneH = h * 0.72;
      else if (extraPanes === 2) paneH = h * 0.56;
    }
    setOverlaySize({ w, h, paneH: Math.max(80, Math.min(h, paneH)) });
  }, [indicators.rsi, indicators.macd]);

  // Create chart & multi-pane series
  useEffect(() => {
    if (mode !== 'native' || !containerRef.current) return;

    const el = containerRef.current;
    const formatWatTime = (ts: Time) => {
      if (typeof ts !== 'number') return '';
      const d = new Date(ts * 1000);
      return d.toLocaleString('en-GB', {
        timeZone: 'Africa/Lagos',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    };
    const formatAxisTick = (ts: Time) => {
      if (typeof ts !== 'number') return '';
      const d = new Date(ts * 1000);
      if (timeframe === '1D') {
        return d.toLocaleDateString('en-GB', {
          timeZone: 'Africa/Lagos',
          day: '2-digit',
          month: 'short',
        });
      }
      const nowDay = new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos' });
      const barDay = d.toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos' });
      const timeStr = d.toLocaleTimeString('en-GB', {
        timeZone: 'Africa/Lagos',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      if (barDay !== nowDay && (timeStr === '00:00' || timeframe === '4H' || timeframe === '1H')) {
        return d.toLocaleDateString('en-GB', {
          timeZone: 'Africa/Lagos',
          day: '2-digit',
          month: 'short',
        });
      }
      return timeStr;
    };

    const gridColor = indicators.showGrid ? 'rgba(255, 255, 255, 0.055)' : 'rgba(0, 0, 0, 0)';
    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight || 280,
      layout: {
        background: { type: ColorType.Solid, color: '#0A0D12' },
        textColor: '#9CA3AF',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
        panes: {
          separatorColor: 'rgba(148, 163, 184, 0.22)',
          separatorHoverColor: 'rgba(41, 98, 255, 0.55)',
          enableResize: true,
        },
      },
      localization: {
        timeFormatter: (ts: Time) => formatWatTime(ts),
      },
      grid: {
        vertLines: { color: gridColor, style: LineStyle.Dotted },
        horzLines: { color: gridColor, style: LineStyle.Dotted },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.12)',
        scaleMargins: { top: 0.16, bottom: indicators.volume ? 0.22 : 0.16 },
        minimumWidth: 56,
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.12)',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        barSpacing: 7,
        minBarSpacing: 1,
        fixLeftEdge: true,
        rightBarStaysOnScroll: true,
        shiftVisibleRangeOnNewBar: true,
        tickMarkFormatter: (ts: Time) => formatAxisTick(ts),
      },
      crosshair: {
        vertLine: { color: 'rgba(148, 163, 184, 0.45)', style: LineStyle.Dashed },
        horzLine: { color: 'rgba(148, 163, 184, 0.45)', style: LineStyle.Dashed },
      },
    });

    const priceFormat = {
      type: 'price' as const,
      precision: decimals,
      minMove: Math.pow(10, -decimals),
    };

    const mainPriceLineOpts = {
      priceLineVisible: true,
      priceLineWidth: 1 as const,
      priceLineStyle: LineStyle.Dotted,
      priceLineColor: '#00B578',
      lastValueVisible: true,
      autoscaleInfoProvider: (
        original: () => {
          priceRange: { minValue: number; maxValue: number };
          margins?: { above: number; below: number };
        } | null,
      ) => {
        const res = original();
        if (!res || !res.priceRange) return res;
        const levels = orderPriceBoundsRef.current;
        if (levels.length === 0) return res;
        let minVal = res.priceRange.minValue;
        let maxVal = res.priceRange.maxValue;
        const mid = (minVal + maxVal) / 2;
        const maxSpan = Math.max(mid * 0.08, (maxVal - minVal) * 6);
        for (const px of levels) {
          if (Math.abs(px - mid) <= maxSpan) {
            if (px < minVal) minVal = px;
            if (px > maxVal) maxVal = px;
          }
        }
        const pad = Math.max((maxVal - minVal) * 0.06, Math.pow(10, -decimals) * 2);
        return {
          priceRange: {
            minValue: minVal - pad,
            maxValue: maxVal + pad,
          },
          margins: res.margins,
        };
      },
    };

    let mainSeries: ISeriesApi<'Candlestick' | 'Bar' | 'Line' | 'Area'>;
    if (chartType === 'line') {
      mainSeries = chart.addSeries(LineSeries, {
        color: '#2962FF',
        lineWidth: 2,
        priceFormat,
        ...mainPriceLineOpts,
      });
    } else if (chartType === 'area') {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: '#2962FF',
        topColor: 'rgba(41, 98, 255, 0.28)',
        bottomColor: 'rgba(41, 98, 255, 0.02)',
        lineWidth: 2,
        priceFormat,
        ...mainPriceLineOpts,
      });
    } else if (chartType === 'bars') {
      mainSeries = chart.addSeries(BarSeries, {
        upColor: '#00B578',
        downColor: '#E8532A',
        thinBars: false,
        priceFormat,
        ...mainPriceLineOpts,
      });
    } else if (chartType === 'hollow') {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: 'rgba(0,0,0,0)',
        downColor: '#E8532A',
        borderVisible: true,
        borderUpColor: '#00B578',
        borderDownColor: '#E8532A',
        wickUpColor: '#00B578',
        wickDownColor: '#E8532A',
        priceFormat,
        ...mainPriceLineOpts,
      });
    } else {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: '#00B578',
        downColor: '#E8532A',
        borderVisible: false,
        wickUpColor: '#00B578',
        wickDownColor: '#E8532A',
        priceFormat,
        ...mainPriceLineOpts,
      });
    }

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'vol',
      priceLineVisible: false,
      lastValueVisible: false,
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.78, bottom: 0 },
    });

    // Dynamic Sub-Panes for ALL Oscillators
    let nextPaneIdx = 1;
    const oscMap: Record<string, Array<ISeriesApi<'Line' | 'Histogram'>>> = {};
    const addOscLine = (
      paneIdx: number,
      color: string,
      opts?: { lineWidth?: 1 | 2; lastValue?: boolean; precision?: number; minVal?: number; maxVal?: number; lines?: Array<{ p: number; c: string; t: string; dashed?: boolean }> },
    ) => {
      const prec = opts?.precision ?? 1;
      const s = chart.addSeries(
        LineSeries,
        {
          color,
          lineWidth: opts?.lineWidth ?? 1,
          priceLineVisible: false,
          lastValueVisible: opts?.lastValue ?? true,
          priceFormat: { type: 'price', precision: prec, minMove: Math.pow(10, -prec) },
          ...(opts?.minVal !== undefined && opts?.maxVal !== undefined
            ? { autoscaleInfoProvider: () => ({ priceRange: { minValue: opts.minVal!, maxValue: opts.maxVal! } }) }
            : {}),
        },
        paneIdx,
      );
      for (const ln of opts?.lines || []) {
        s.createPriceLine({
          price: ln.p,
          color: ln.c,
          lineWidth: 1,
          lineStyle: ln.dashed === false ? LineStyle.Dotted : LineStyle.Dashed,
          axisLabelVisible: Boolean(ln.t),
          title: ln.t,
        });
      }
      return s;
    };

    if (indicators.rsi) {
      oscMap.rsi = [
        addOscLine(nextPaneIdx++, '#A855F7', {
          lineWidth: 2,
          minVal: 10,
          maxVal: 90,
          lines: [
            { p: 70, c: 'rgba(242,54,69,0.55)', t: '70' },
            { p: 50, c: 'rgba(148,163,184,0.3)', t: '', dashed: false },
            { p: 30, c: 'rgba(8,153,129,0.55)', t: '30' },
          ],
        }),
      ];
    }
    if (indicators.macd) {
      const idx = nextPaneIdx++;
      const prec = Math.min(6, decimals + 1);
      const hist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'price', precision: prec, minMove: Math.pow(10, -prec) } }, idx);
      const mLine = addOscLine(idx, '#2962FF', { precision: prec, lines: [{ p: 0, c: 'rgba(148,163,184,0.3)', t: '', dashed: false }] });
      const sLine = addOscLine(idx, '#F59E0B', { lastValue: false, precision: prec });
      oscMap.macd = [hist, mLine, sLine];
    }
    if (indicators.stoch) {
      const idx = nextPaneIdx++;
      oscMap.stoch = [
        addOscLine(idx, '#38BDF8', {
          lineWidth: 2,
          minVal: 0,
          maxVal: 100,
          lines: [
            { p: 80, c: 'rgba(242,54,69,0.55)', t: '80' },
            { p: 20, c: 'rgba(8,153,129,0.55)', t: '20' },
          ],
        }),
        addOscLine(idx, '#F59E0B', { lastValue: false }),
      ];
    }
    if (indicators.cci) {
      oscMap.cci = [
        addOscLine(nextPaneIdx++, '#F59E0B', {
          lineWidth: 2,
          lines: [
            { p: 100, c: 'rgba(242,54,69,0.55)', t: '+100' },
            { p: 0, c: 'rgba(148,163,184,0.3)', t: '', dashed: false },
            { p: -100, c: 'rgba(8,153,129,0.55)', t: '-100' },
          ],
        }),
      ];
    }
    if (indicators.adx) {
      const idx = nextPaneIdx++;
      oscMap.adx = [
        addOscLine(idx, '#FFFFFF', { lineWidth: 2, minVal: 0, maxVal: 65, lines: [{ p: 25, c: 'rgba(148,163,184,0.5)', t: '25' }] }),
        addOscLine(idx, '#00B578', { lastValue: false }),
        addOscLine(idx, '#E8532A', { lastValue: false }),
      ];
    }
    if (indicators.atr) {
      oscMap.atr = [addOscLine(nextPaneIdx++, '#FB923C', { lineWidth: 2, precision: Math.min(6, decimals + 1) })];
    }
    if (indicators.williamsR) {
      oscMap.williamsR = [
        addOscLine(nextPaneIdx++, '#F472B6', {
          lineWidth: 2,
          minVal: -100,
          maxVal: 0,
          lines: [
            { p: -20, c: 'rgba(242,54,69,0.55)', t: '-20' },
            { p: -80, c: 'rgba(8,153,129,0.55)', t: '-80' },
          ],
        }),
      ];
    }
    if (indicators.mfi) {
      oscMap.mfi = [
        addOscLine(nextPaneIdx++, '#2DD4BF', {
          lineWidth: 2,
          minVal: 0,
          maxVal: 100,
          lines: [
            { p: 80, c: 'rgba(242,54,69,0.55)', t: '80' },
            { p: 20, c: 'rgba(8,153,129,0.55)', t: '20' },
          ],
        }),
      ];
    }
    if (indicators.roc) {
      oscMap.roc = [addOscLine(nextPaneIdx++, '#84CC16', { lineWidth: 2, precision: 3, lines: [{ p: 0, c: 'rgba(148,163,184,0.35)', t: '0', dashed: false }] })];
    }
    if (indicators.ao) {
      const idx = nextPaneIdx++;
      const prec = Math.min(6, decimals + 1);
      const aoHist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'price', precision: prec, minMove: Math.pow(10, -prec) } }, idx);
      aoHist.createPriceLine({ price: 0, color: 'rgba(148,163,184,0.35)', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
      oscMap.ao = [aoHist];
    }
    if (indicators.obv) {
      oscMap.obv = [addOscLine(nextPaneIdx++, '#22D3EE', { lineWidth: 2, precision: 0 })];
    }
    if (indicators.momentum) {
      oscMap.momentum = [addOscLine(nextPaneIdx++, '#FACC15', { lineWidth: 2, precision: 2, lines: [{ p: 100, c: 'rgba(148,163,184,0.35)', t: '100', dashed: false }] })];
    }
    if (indicators.trix) {
      oscMap.trix = [addOscLine(nextPaneIdx++, '#FB7185', { lineWidth: 2, precision: 4, lines: [{ p: 0, c: 'rgba(148,163,184,0.35)', t: '0', dashed: false }] })];
    }
    if (indicators.aroon) {
      const idx = nextPaneIdx++;
      oscMap.aroon = [
        addOscLine(idx, '#00B578', { lineWidth: 2, minVal: 0, maxVal: 100, lines: [{ p: 70, c: 'rgba(148,163,184,0.3)', t: '70', dashed: false }] }),
        addOscLine(idx, '#E8532A', { lastValue: true }),
      ];
    }

    // Balance pane heights like TradingView
    try {
      const panes = chart.panes();
      const extra = panes.length - 1;
      if (extra === 1) {
        panes[0].setStretchFactor(0.72);
        panes[1].setStretchFactor(0.28);
      } else if (extra === 2) {
        panes[0].setStretchFactor(0.56);
        panes[1].setStretchFactor(0.22);
        panes[2].setStretchFactor(0.22);
      } else if (extra >= 3) {
        panes[0].setStretchFactor(0.45);
        const each = 0.55 / extra;
        for (let i = 1; i < panes.length; i++) panes[i].setStretchFactor(each);
      }
    } catch {
      // safe fallback
    }

    chart.subscribeClick((param) => {
      if (!param.point) return;
      if (clickCallbackRef.current) {
        const clickedPrice = mainSeries.coordinateToPrice(param.point.y);
        if (typeof clickedPrice === 'number' && Number.isFinite(clickedPrice)) {
          clickCallbackRef.current(Number(clickedPrice.toFixed(decimals)));
        }
        return;
      }
      if (activeToolRef.current === 'cursor' && !justInteractedDrawingRef.current) {
        onSelectDrawingRef.current?.(null);
      }
    });

    chart.subscribeCrosshairMove((param) => {
      if (!hoverCallbackRef.current) return;
      const data = param.seriesData.get(mainSeries) as
        | { open?: number; high?: number; low?: number; close?: number; value?: number }
        | undefined;
      if (!data) {
        hoverCallbackRef.current(null);
        return;
      }
      if (typeof data.open === 'number' && typeof data.close === 'number') {
        const pct = data.open > 0 ? ((data.close - data.open) / data.open) * 100 : 0;
        hoverCallbackRef.current({
          open: data.open,
          high: data.high ?? data.close,
          low: data.low ?? data.close,
          close: data.close,
          changePct: pct,
        });
      } else if (typeof data.value === 'number') {
        hoverCallbackRef.current({
          open: data.value,
          high: data.value,
          low: data.value,
          close: data.value,
          changePct: 0,
        });
      }
    });

    let rafId: number | null = null;
    const scheduleOverlaySync = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        try {
          const sp = chart.timeScale().scrollPosition();
          setShowJumpLive(typeof sp === 'number' && sp < -4);
        } catch {
          // ignore if unmounted
        }
        updatePaneDimensions();
        bumpOverlay();
      });
    };

    chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleOverlaySync);
    chart.timeScale().subscribeSizeChange(scheduleOverlaySync);

    chartRef.current = chart;
    seriesRef.current = mainSeries;
    volumeRef.current = volumeSeries;
    oscSeriesMapRef.current = oscMap;
    extraOverlaySeriesRef.current = [];
    pivotLinesRef.current = [];
    fittedViewKeyRef.current = '';

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
          chart.applyOptions({
            width: Math.floor(entry.contentRect.width),
            height: Math.floor(entry.contentRect.height),
          });
          scheduleOverlaySync();
        }
      }
    });
    resizeObserver.observe(el);
    window.setTimeout(scheduleOverlaySync, 60);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      priceLinesRef.current = [];
      pivotLinesRef.current = [];
      extraOverlaySeriesRef.current = [];
      oscSeriesMapRef.current = {};
      bidLineRef.current = null;
      askLineRef.current = null;
      volumeRef.current = null;
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [
    mode,
    timeframe,
    decimals,
    chartType,
    indicators.showGrid,
    indicators.volume,
    indicators.rsi,
    indicators.macd,
    indicators.stoch,
    indicators.cci,
    indicators.adx,
    indicators.atr,
    indicators.williamsR,
    indicators.mfi,
    indicators.roc,
    indicators.ao,
    indicators.obv,
    indicators.momentum,
    indicators.trix,
    indicators.aroon,
    updatePaneDimensions,
    bumpOverlay,
  ]);

  // Populate historical candles & ALL indicator overlays/sub-panes
  useEffect(() => {
    if (mode !== 'native' || !seriesRef.current || candles.length === 0) return;

    const viewKey = `${symbol}:${timeframe}:${mode}:${decimals}:${chartType}`;
    const isSameView = fittedViewKeyRef.current === viewKey;

    const dedup = new Map<number, CandlePoint>();
    for (const c of candles) {
      if (Number.isFinite(c.time)) {
        dedup.set(c.time, c);
      }
    }
    // Preserve existing historical & live candles during periodic background refreshes
    if (isSameView && sortedCandlesRef.current.length > 0) {
      for (const liveC of sortedCandlesRef.current) {
        const existing = dedup.get(liveC.time);
        if (!existing) {
          // Never drop already-loaded historical candles if an upstream refresh returns fewer bars
          dedup.set(liveC.time, liveC);
        } else {
          dedup.set(liveC.time, {
            time: liveC.time,
            open: existing.open,
            high: Math.max(existing.high, liveC.high),
            low: Math.min(existing.low, liveC.low),
            close: liveC.close,
          });
        }
      }
    }

    const sorted = Array.from(dedup.values()).sort((a, b) => a.time - b.time);
    if (sorted.length === 0) return;

    const lp = livePriceRef.current;
    const tail = { ...sorted[sorted.length - 1] };
    if (typeof lp === 'number' && Number.isFinite(lp)) {
      tail.close = lp;
      tail.high = Math.max(tail.high, tail.open, lp);
      tail.low = Math.min(tail.low, tail.open, lp);
      sorted[sorted.length - 1] = tail;
    }

    sortedCandlesRef.current = sorted;
    lastCandleRef.current = sorted[sorted.length - 1];

    if (chartType === 'line' || chartType === 'area') {
      seriesRef.current.setData(
        sorted.map((c) => ({ time: c.time as UTCTimestamp, value: c.close })),
      );
    } else {
      seriesRef.current.setData(
        sorted.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );
    }

    const chart = chartRef.current;
    const mainSeries = seriesRef.current;
    if (chart) {
      for (const s of extraOverlaySeriesRef.current) {
        try { chart.removeSeries(s); } catch { /* ignore */ }
      }
      extraOverlaySeriesRef.current = [];
    }
    if (mainSeries) {
      for (const pl of pivotLinesRef.current) {
        try { mainSeries.removePriceLine(pl); } catch { /* ignore */ }
      }
      pivotLinesRef.current = [];
    }

    const addOverlayLine = (
      data: Array<{ time: number; value: number; color?: string }>,
      color: string,
      opts?: { lineWidth?: 1 | 2; lineStyle?: LineStyle },
    ) => {
      if (!chart || data.length === 0) return;
      const s = chart.addSeries(LineSeries, {
        color,
        lineWidth: opts?.lineWidth ?? 1,
        lineStyle: opts?.lineStyle ?? LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      s.setData(data.map((p) => ({ time: p.time as UTCTimestamp, value: p.value, ...(p.color ? { color: p.color } : {}) })));
      extraOverlaySeriesRef.current.push(s);
    };

    if (indicators.ema9) addOverlayLine(computeEMA(sorted, 9), '#FDE047');
    if (showEma && indicators.ema20) addOverlayLine(computeEMA(sorted, 20), '#F59E0B');
    if (showEma && indicators.ema50) addOverlayLine(computeEMA(sorted, 50), '#38BDF8');
    if (indicators.ema100) addOverlayLine(computeEMA(sorted, 100), '#818CF8');
    if (indicators.ema200) addOverlayLine(computeEMA(sorted, 200), '#EC4899', { lineWidth: 2 });
    if (indicators.sma20) addOverlayLine(computeSMA(sorted, 20), '#A855F7');
    if (indicators.sma50) addOverlayLine(computeSMA(sorted, 50), '#14B8A6');
    if (indicators.sma200) addOverlayLine(computeSMA(sorted, 200), '#FB7185', { lineWidth: 2 });
    if (indicators.wma20) addOverlayLine(computeWMA(sorted, 20), '#A3E635');
    if (indicators.hma20) addOverlayLine(computeHMA(sorted, 20), '#67E8F9', { lineWidth: 2 });
    if (indicators.vwap) addOverlayLine(computeVWAP(sorted), '#FB923C');
    if (indicators.supertrend) {
      addOverlayLine(computeSupertrend(sorted, 10, 3), '#00B578', { lineWidth: 2 });
    }
    if (indicators.psar) {
      addOverlayLine(computeParabolicSAR(sorted), '#FCD34D', { lineStyle: LineStyle.SparseDotted, lineWidth: 2 });
    }
    if (indicators.alligator) {
      const alg = computeAlligator(sorted);
      addOverlayLine(alg.jaw, '#2962FF');
      addOverlayLine(alg.teeth, '#E8532A');
      addOverlayLine(alg.lips, '#00B578');
    }
    if (indicators.ichimoku) {
      const ich = computeIchimoku(sorted);
      addOverlayLine(ich.tenkan, '#38BDF8');
      addOverlayLine(ich.kijun, '#F43F5E');
      addOverlayLine(ich.senkouA, 'rgba(0,181,120,0.65)', { lineStyle: LineStyle.Dashed });
      addOverlayLine(ich.senkouB, 'rgba(232,83,42,0.65)', { lineStyle: LineStyle.Dashed });
    }
    if (indicators.bb) {
      const b = computeBollingerBands(sorted, 20, 2);
      addOverlayLine(b.map((x) => ({ time: x.time, value: x.upper })), 'rgba(41,98,255,0.75)', { lineStyle: LineStyle.Dashed });
      addOverlayLine(b.map((x) => ({ time: x.time, value: x.middle })), 'rgba(148,163,184,0.5)', { lineStyle: LineStyle.Dotted });
      addOverlayLine(b.map((x) => ({ time: x.time, value: x.lower })), 'rgba(41,98,255,0.75)', { lineStyle: LineStyle.Dashed });
    }
    if (indicators.keltner) {
      const k = computeKeltnerChannels(sorted, 20, 1.5);
      addOverlayLine(k.map((x) => ({ time: x.time, value: x.upper })), 'rgba(6,182,212,0.75)', { lineStyle: LineStyle.Dashed });
      addOverlayLine(k.map((x) => ({ time: x.time, value: x.middle })), 'rgba(6,182,212,0.45)', { lineStyle: LineStyle.Dotted });
      addOverlayLine(k.map((x) => ({ time: x.time, value: x.lower })), 'rgba(6,182,212,0.75)', { lineStyle: LineStyle.Dashed });
    }
    if (indicators.donchian) {
      const d = computeDonchianChannels(sorted, 20);
      addOverlayLine(d.map((x) => ({ time: x.time, value: x.upper })), 'rgba(165,180,252,0.75)');
      addOverlayLine(d.map((x) => ({ time: x.time, value: x.lower })), 'rgba(165,180,252,0.75)');
    }
    if (indicators.envelopes) {
      const env = computeEnvelopes(sorted, 20, 0.003);
      addOverlayLine(env.map((x) => ({ time: x.time, value: x.upper })), 'rgba(232,121,249,0.7)', { lineStyle: LineStyle.Dotted });
      addOverlayLine(env.map((x) => ({ time: x.time, value: x.lower })), 'rgba(232,121,249,0.7)', { lineStyle: LineStyle.Dotted });
    }
    if (indicators.pivots && mainSeries) {
      const pv = computePivotPoints(sorted);
      if (pv) {
        const defs: Array<[number, string, string]> = [
          [pv.r2, 'rgba(242,54,69,0.55)', 'R2'],
          [pv.r1, 'rgba(242,54,69,0.75)', 'R1'],
          [pv.p, 'rgba(250,204,21,0.8)', 'P'],
          [pv.s1, 'rgba(0,181,120,0.75)', 'S1'],
          [pv.s2, 'rgba(0,181,120,0.55)', 'S2'],
        ];
        for (const [price, color, title] of defs) {
          pivotLinesRef.current.push(
            mainSeries.createPriceLine({
              price,
              color,
              lineWidth: 1,
              lineStyle: LineStyle.Dotted,
              axisLabelVisible: true,
              title,
            }),
          );
        }
      }
    }

    volumeRef.current?.setData(
      indicators.volume
        ? computeTickVolume(sorted).map((v) => ({
            time: v.time as UTCTimestamp,
            value: v.value,
            color: v.color,
          }))
        : [],
    );

    const oscMap = oscSeriesMapRef.current;
    if (oscMap.rsi?.[0]) {
      oscMap.rsi[0].setData(computeRSISeries(sorted, 14).map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }
    if (oscMap.macd?.length === 3) {
      const m = computeMACDSeries(sorted, 12, 26, 9);
      oscMap.macd[0].setData(m.map((x) => ({ time: x.time as UTCTimestamp, value: x.histogram, color: x.histogram >= 0 ? 'rgba(8,153,129,0.65)' : 'rgba(242,54,69,0.65)' })));
      oscMap.macd[1].setData(m.map((x) => ({ time: x.time as UTCTimestamp, value: x.macd })));
      oscMap.macd[2].setData(m.map((x) => ({ time: x.time as UTCTimestamp, value: x.signal })));
    }
    if (oscMap.stoch?.length === 2) {
      const st = computeStochastic(sorted, 14, 3);
      oscMap.stoch[0].setData(st.map((x) => ({ time: x.time as UTCTimestamp, value: x.k })));
      oscMap.stoch[1].setData(st.map((x) => ({ time: x.time as UTCTimestamp, value: x.d })));
    }
    if (oscMap.cci?.[0]) {
      oscMap.cci[0].setData(computeCCI(sorted, 20).map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }
    if (oscMap.adx?.length === 3) {
      const ax = computeADX(sorted, 14);
      oscMap.adx[0].setData(ax.map((x) => ({ time: x.time as UTCTimestamp, value: x.adx })));
      oscMap.adx[1].setData(ax.map((x) => ({ time: x.time as UTCTimestamp, value: x.plusDI })));
      oscMap.adx[2].setData(ax.map((x) => ({ time: x.time as UTCTimestamp, value: x.minusDI })));
    }
    if (oscMap.atr?.[0]) {
      oscMap.atr[0].setData(computeATRSeries(sorted, 14).map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }
    if (oscMap.williamsR?.[0]) {
      oscMap.williamsR[0].setData(computeWilliamsR(sorted, 14).map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }
    if (oscMap.mfi?.[0]) {
      oscMap.mfi[0].setData(computeMFI(sorted, 14).map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }
    if (oscMap.roc?.[0]) {
      oscMap.roc[0].setData(computeROC(sorted, 12).map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }
    if (oscMap.ao?.[0]) {
      oscMap.ao[0].setData(computeAwesomeOscillator(sorted).map((p) => ({ time: p.time as UTCTimestamp, value: p.value, color: p.color })));
    }
    if (oscMap.obv?.[0]) {
      oscMap.obv[0].setData(computeOBV(sorted).map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }
    if (oscMap.momentum?.[0]) {
      oscMap.momentum[0].setData(computeMomentum(sorted, 10).map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }
    if (oscMap.trix?.[0]) {
      oscMap.trix[0].setData(computeTRIX(sorted, 15).map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }
    if (oscMap.aroon?.length === 2) {
      const ar = computeAroon(sorted, 14);
      oscMap.aroon[0].setData(ar.map((x) => ({ time: x.time as UTCTimestamp, value: x.up })));
      oscMap.aroon[1].setData(ar.map((x) => ({ time: x.time as UTCTimestamp, value: x.down })));
    }

    if (!isSameView) {
      fittedViewKeyRef.current = viewKey;
      const from = Math.max(0, sorted.length - 68);
      const to = sorted.length + 6;
      chartRef.current?.timeScale().setVisibleLogicalRange({ from, to });
      setShowJumpLive(false);
    }
    updatePaneDimensions();
    bumpOverlay();
  }, [candles, mode, symbol, timeframe, decimals, chartType, showEma, indicators, updatePaneDimensions, bumpOverlay]);

  // Live tick update
  useEffect(() => {
    if (
      mode !== 'native' ||
      !seriesRef.current ||
      !lastCandleRef.current ||
      typeof livePrice !== 'number' ||
      !Number.isFinite(livePrice)
    ) {
      return;
    }
    const step = TF_STEP_MAP[timeframe] || 300;
    const nowSec = Math.floor(Date.now() / 1000);
    const currentBucket = nowSec - (nowSec % step);
    const last = lastCandleRef.current;

    const canRoll = currentBucket > last.time && timeframe !== '1D';
    const updated: CandlePoint = canRoll
      ? {
          time: currentBucket,
          open: last.close,
          high: Math.max(last.close, livePrice),
          low: Math.min(last.close, livePrice),
          close: livePrice,
        }
      : {
          time: last.time,
          open: last.open,
          high: Math.max(last.high, livePrice),
          low: Math.min(last.low, livePrice),
          close: livePrice,
        };

    lastCandleRef.current = updated;
    if (sortedCandlesRef.current.length > 0) {
      const idx = sortedCandlesRef.current.findIndex((c) => c.time === updated.time);
      if (idx >= 0) sortedCandlesRef.current[idx] = updated;
      else sortedCandlesRef.current.push(updated);
    }

    const bullColor = updated.close >= updated.open ? '#00B578' : '#E8532A';
    seriesRef.current.applyOptions({ priceLineColor: bullColor });

    if (chartType === 'line' || chartType === 'area') {
      seriesRef.current.update({
        time: updated.time as UTCTimestamp,
        value: updated.close,
      });
    } else {
      seriesRef.current.update({
        time: updated.time as UTCTimestamp,
        open: updated.open,
        high: updated.high,
        low: updated.low,
        close: updated.close,
      });
    }
    bumpOverlay();
  }, [livePrice, mode, timeframe, chartType, bumpOverlay]);

  // MT5 horizontal order lines, alerts, and legacy auto S/R levels
  useEffect(() => {
    const series = seriesRef.current;
    if (mode !== 'native' || !series) return;

    for (const pl of priceLinesRef.current) {
      series.removePriceLine(pl);
    }
    priceLinesRef.current = [];
    const bounds: number[] = [];

    for (const tr of openTrades) {
      if (tr.symbol !== symbol) continue;
      if (Number.isFinite(tr.entryPrice) && tr.entryPrice > 0) bounds.push(tr.entryPrice);
      if (tr.stopLoss && Number.isFinite(tr.stopLoss) && tr.stopLoss > 0) bounds.push(tr.stopLoss);
      if (tr.takeProfit && Number.isFinite(tr.takeProfit) && tr.takeProfit > 0) bounds.push(tr.takeProfit);
      const lineColor = tr.side === 'BUY' ? '#06B6D4' : '#E8532A';
      const pnl = tr.floatingPnlUsd;
      const pnlTag =
        typeof pnl === 'number'
          ? ` ${pnl >= 0 ? '+' : '-'}$${Math.abs(pnl).toFixed(2)} USD`
          : '';
      const sideLabel = tr.side === 'BUY' ? 'Buy' : 'Sell';

      priceLinesRef.current.push(
        series.createPriceLine({
          price: tr.entryPrice,
          color: lineColor,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${sideLabel} @ ${tr.lotSize.toFixed(2)} lot${pnlTag}`,
        }),
      );

      if (tr.stopLoss) {
        priceLinesRef.current.push(
          series.createPriceLine({
            price: tr.stopLoss,
            color: '#F59E0B',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `SL @ ${tr.lotSize.toFixed(2)} lot`,
          }),
        );
      }
      if (tr.takeProfit) {
        priceLinesRef.current.push(
          series.createPriceLine({
            price: tr.takeProfit,
            color: '#2962FF',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `TP @ ${tr.lotSize.toFixed(2)} lot`,
          }),
        );
      }
    }

    for (const po of pendingOrders) {
      if (po.symbol !== symbol) continue;
      if (Number.isFinite(po.entryPrice) && po.entryPrice > 0) bounds.push(po.entryPrice);
      if (po.stopLoss && Number.isFinite(po.stopLoss) && po.stopLoss > 0) bounds.push(po.stopLoss);
      if (po.takeProfit && Number.isFinite(po.takeProfit) && po.takeProfit > 0) bounds.push(po.takeProfit);
      priceLinesRef.current.push(
        series.createPriceLine({
          price: po.entryPrice,
          color: po.side === 'BUY' ? '#10B981' : '#FB7185',
          lineWidth: 1,
          lineStyle: LineStyle.LargeDashed,
          axisLabelVisible: true,
          title: `${(po.orderType || po.side).toLowerCase().replace('_', ' ')} ${po.lotSize.toFixed(2)}`,
        }),
      );
      if (po.stopLoss) {
        const slUsd = computeEstPnlUsd(po.symbol, po.side, po.lotSize, po.entryPrice, po.stopLoss);
        priceLinesRef.current.push(
          series.createPriceLine({
            price: po.stopLoss,
            color: '#F59E0B',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: `sl ${slUsd >= 0 ? '+' : '-'}$${Math.abs(slUsd).toFixed(2)}`,
          }),
        );
      }
      if (po.takeProfit) {
        const tpUsd = computeEstPnlUsd(po.symbol, po.side, po.lotSize, po.entryPrice, po.takeProfit);
        priceLinesRef.current.push(
          series.createPriceLine({
            price: po.takeProfit,
            color: '#38BDF8',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: `tp ${tpUsd >= 0 ? '+' : '-'}$${Math.abs(tpUsd).toFixed(2)}`,
          }),
        );
      }
    }

    for (const al of alerts) {
      if (al.symbol !== symbol || al.triggered) continue;
      priceLinesRef.current.push(
        series.createPriceLine({
          price: al.price,
          color: '#EAB308',
          lineWidth: 1,
          lineStyle: LineStyle.SparseDotted,
          axisLabelVisible: true,
          title: `alert ${al.condition}`,
        }),
      );
    }

    for (const lvl of drawnLevels) {
      priceLinesRef.current.push(
        series.createPriceLine({
          price: lvl,
          color: '#A855F7',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'S/R',
        }),
      );
    }
    orderPriceBoundsRef.current = bounds;
    const boundsKey = `${symbol}:${bounds.slice().sort((a, b) => a - b).join(',')}`;
    if (lastOrderBoundsKeyRef.current !== boundsKey) {
      lastOrderBoundsKeyRef.current = boundsKey;
      if (bounds.length > 0) {
        chartRef.current?.priceScale('right').applyOptions({ autoScale: true });
      }
    }
  }, [
    mode,
    decimals,
    openTrades,
    pendingOrders,
    drawnLevels,
    alerts,
    symbol,
    chartType,
    indicators.showGrid,
    indicators.rsi,
    indicators.macd,
    indicators.volume,
  ]);

  // Real-time MT5 Bid & Ask horizontal spread lines
  useEffect(() => {
    const series = seriesRef.current;
    if (mode !== 'native' || !series) return;

    const validBid = typeof bid === 'number' && Number.isFinite(bid) ? bid : livePrice;
    const isAskPrimary = priceBasis === 'ask';
    if (typeof validBid === 'number' && Number.isFinite(validBid)) {
      const bidColor = isAskPrimary ? 'rgba(148, 163, 184, 0.45)' : '#E8532A';
      if (!bidLineRef.current) {
        bidLineRef.current = series.createPriceLine({
          price: validBid,
          color: bidColor,
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: !isAskPrimary,
          title: '',
        });
      } else {
        bidLineRef.current.applyOptions({
          price: validBid,
          color: bidColor,
          axisLabelVisible: !isAskPrimary,
        });
      }
    } else if (bidLineRef.current) {
      series.removePriceLine(bidLineRef.current);
      bidLineRef.current = null;
    }

    if (typeof ask === 'number' && Number.isFinite(ask)) {
      const askColor = isAskPrimary ? '#E8532A' : 'rgba(148, 163, 184, 0.45)';
      if (!askLineRef.current) {
        askLineRef.current = series.createPriceLine({
          price: ask,
          color: askColor,
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: isAskPrimary,
          title: '',
        });
      } else {
        askLineRef.current.applyOptions({
          price: ask,
          color: askColor,
          axisLabelVisible: isAskPrimary,
        });
      }
    } else if (askLineRef.current) {
      series.removePriceLine(askLineRef.current);
      askLineRef.current = null;
    }
  }, [
    mode,
    decimals,
    bid,
    ask,
    livePrice,
    priceBasis,
    chartType,
    indicators.showGrid,
    indicators.rsi,
    indicators.macd,
    indicators.volume,
  ]);

  // Pointer handlers for interactive drawing overlay
  const handleOverlayPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'cursor' || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (y > overlaySize.paneH) return; // ignore clicks on RSI/MACD sub-panes

    const pt = screenToPoint(x, y);
    if (!pt) return;

    if (activeTool === 'text') {
      if (onRequestTextNote) {
        onRequestTextNote(pt);
      } else {
        onAddDrawing?.({
          id: createDrawingId(),
          tool: 'text',
          points: [pt],
          color: drawingColor,
          text: 'Note',
        });
      }
      return;
    }

    if (activeTool === 'hline' || activeTool === 'hray' || activeTool === 'vline') {
      onAddDrawing?.({
        id: createDrawingId(),
        tool: activeTool,
        points: [pt],
        color: drawingColor,
      });
      return;
    }

    // 3-point tool: ABC Wave
    if (activeTool === 'abc') {
      const next = [...draftPoints, pt];
      if (next.length < 3) {
        setDraftPoints(next);
        setDraftCursor(pt);
        return;
      }
      onAddDrawing?.({
        id: createDrawingId(),
        tool: 'abc',
        points: next,
        color: drawingColor,
      });
      setDraftPoints([]);
      setDraftCursor(null);
      return;
    }

    // Two-point tools: infoline, trendline, ray, fib, rect, long, short, measure
    if (draftPoints.length === 0) {
      setDraftPoints([pt]);
      setDraftCursor(pt);
      return;
    }

    onAddDrawing?.({
      id: createDrawingId(),
      tool: activeTool,
      points: [draftPoints[0], pt],
      color: drawingColor,
    });
    setDraftPoints([]);
    setDraftCursor(null);
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draftPoints.length === 0 || activeTool === 'cursor' || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const pt = screenToPoint(e.clientX - rect.left, e.clientY - rect.top);
    if (pt) setDraftCursor(pt);
  };

  // Start dragging a drawing body or resizing one of its anchor/corner handles
  const beginDrawingDrag = (
    e: React.PointerEvent<SVGElement>,
    drawing: ChartDrawing,
    mode: 'move' | 'p0' | 'p1' | 'p2' | 'p0x_p1y' | 'p1x_p0y' | 'sl',
  ) => {
    if (activeTool !== 'cursor' || !containerRef.current) return;
    e.stopPropagation();
    e.preventDefault();

    const rect = containerRef.current.getBoundingClientRect();
    const startPt = screenToPoint(e.clientX - rect.left, e.clientY - rect.top);
    if (!startPt) return;

    dragCleanupRef.current?.();
    onSelectDrawingRef.current?.(drawing.id);
    setDraggingId(drawing.id);
    justInteractedDrawingRef.current = true;

    const chart = chartRef.current;
    try {
      chart?.applyOptions({ handleScroll: false, handleScale: false });
    } catch {
      // ignore if chart unmounted
    }

    const orig: ChartDrawing = {
      ...drawing,
      points: drawing.points.map((p) => ({ ...p })),
    };
    let latest: ChartDrawing = orig;
    let moved = false;
    const pipUnit = getPipUnit(symbol);
    const roundPrice = (v: number) => Number(v.toFixed(decimals));

    const handleMove = (ev: PointerEvent) => {
      if (!containerRef.current) return;
      const r = containerRef.current.getBoundingClientRect();
      const clampedY = Math.max(4, Math.min(overlaySize.paneH - 4, ev.clientY - r.top));
      const curPt = screenToPoint(ev.clientX - r.left, clampedY);
      if (!curPt) return;

      moved = true;
      let next: ChartDrawing = orig;

      if (mode === 'move') {
        const dt = curPt.time - startPt.time;
        const dp = curPt.price - startPt.price;
        next = {
          ...orig,
          points: orig.points.map((pt) => ({
            time: pt.time + dt,
            price: roundPrice(pt.price + dp),
          })),
          slPrice: typeof orig.slPrice === 'number' ? roundPrice(orig.slPrice + dp) : undefined,
        };
      } else if (orig.points.length === 1) {
        next = { ...orig, points: [curPt] };
      } else if (orig.points.length >= 2) {
        const [p0, p1] = orig.points;
        if (mode === 'p0') {
          let nextSl = orig.slPrice;
          if ((orig.tool === 'long' || orig.tool === 'short') && typeof orig.slPrice === 'number') {
            const isLong = orig.tool === 'long';
            nextSl = isLong
              ? Math.min(orig.slPrice, roundPrice(curPt.price - pipUnit))
              : Math.max(orig.slPrice, roundPrice(curPt.price + pipUnit));
          }
          next = { ...orig, points: [curPt, p1], slPrice: nextSl };
        } else if (mode === 'p1') {
          if (orig.points.length >= 3) {
            next = { ...orig, points: [p0, curPt, orig.points[2]] };
          } else {
            next = { ...orig, points: [p0, curPt] };
          }
        } else if (mode === 'p2' && orig.points.length >= 3) {
          next = { ...orig, points: [p0, p1, curPt] };
        } else if (mode === 'p0x_p1y') {
          next = {
            ...orig,
            points: [
              { time: curPt.time, price: p0.price },
              { time: p1.time, price: curPt.price },
            ],
          };
        } else if (mode === 'p1x_p0y') {
          next = {
            ...orig,
            points: [
              { time: p0.time, price: curPt.price },
              { time: curPt.time, price: p1.price },
            ],
          };
        } else if (mode === 'sl' && (orig.tool === 'long' || orig.tool === 'short')) {
          const isLong = orig.tool === 'long';
          const clampedSl = isLong
            ? Math.min(curPt.price, roundPrice(p0.price - pipUnit))
            : Math.max(curPt.price, roundPrice(p0.price + pipUnit));
          next = {
            ...orig,
            points: [p0, { time: curPt.time, price: p1.price }],
            slPrice: roundPrice(clampedSl),
          };
        }
      }

      latest = next;
      onUpdateDrawingRef.current?.(next, false);
    };

    const finish = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      dragCleanupRef.current = null;
      setDraggingId(null);
      try {
        chartRef.current?.applyOptions({ handleScroll: true, handleScale: true });
      } catch {
        // ignore if chart unmounted
      }
      if (moved) {
        onUpdateDrawingRef.current?.(latest, true);
      }
      window.setTimeout(() => {
        justInteractedDrawingRef.current = false;
      }, 150);
    };

    dragCleanupRef.current = finish;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const renderResizeHandle = (
    key: string,
    cx: number,
    cy: number,
    strokeColor: string,
    cursorCls: string,
    onDown: (e: React.PointerEvent<SVGCircleElement>) => void,
  ) => (
    <g key={key}>
      <circle
        cx={cx}
        cy={cy}
        r={18}
        fill="transparent"
        className={`pointer-events-auto touch-none ${cursorCls}`}
        onPointerDown={onDown}
      />
      <circle
        cx={cx}
        cy={cy}
        r={5.5}
        fill="#FFFFFF"
        stroke={strokeColor}
        strokeWidth={2.2}
        className="pointer-events-none"
      />
    </g>
  );

  // Render a single ChartDrawing in SVG coordinates
  const renderDrawingSvg = (d: ChartDrawing, isPreview = false) => {
    const plotW = Math.max(0, overlaySize.w - 58);
    const paneH = overlaySize.paneH;
    if (plotW <= 10 || paneH <= 20) return null;
    const pipUnit = getPipUnit(symbol);
    const isSel = selectedDrawingId === d.id && !isPreview;
    const strokeW = isSel ? 2.4 : 1.7;
    const dash = isPreview ? '5 4' : undefined;
    const interactive = !isPreview && activeTool === 'cursor';
    const hitCls = interactive ? 'pointer-events-auto touch-none cursor-grab active:cursor-grabbing' : 'pointer-events-none';
    const isBeingDragged = draggingId === d.id;

    if (d.tool === 'hline' && d.points[0]) {
      const s1 = pointToScreen(d.points[0]);
      if (!s1 || s1.y < -4 || s1.y > paneH + 4) return null;
      return (
        <g key={d.id} opacity={isPreview ? 0.8 : 1}>
          <line
            x1={0}
            y1={s1.y}
            x2={plotW}
            y2={s1.y}
            stroke="transparent"
            strokeWidth={20}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <line x1={0} y1={s1.y} x2={plotW} y2={s1.y} stroke={d.color} strokeWidth={strokeW} strokeDasharray={dash} className="pointer-events-none" />
          <rect x={plotW - 58} y={s1.y - 9} width={56} height={17} rx={3} fill={d.color} className="pointer-events-none" />
          <text x={plotW - 30} y={s1.y + 3.5} textAnchor="middle" fill="#fff" fontSize={9.5} fontFamily="JetBrains Mono, monospace" fontWeight={700} className="pointer-events-none">
            {d.points[0].price.toFixed(decimals)}
          </text>
          {isSel && renderResizeHandle('h0', plotW * 0.5, s1.y, d.color, 'cursor-ns-resize', (e) => beginDrawingDrag(e, d, 'p0'))}
        </g>
      );
    }

    if (d.tool === 'hray' && d.points[0]) {
      const s1 = pointToScreen(d.points[0]);
      if (!s1 || s1.y < -4 || s1.y > paneH + 4) return null;
      return (
        <g key={d.id} opacity={isPreview ? 0.8 : 1}>
          <line
            x1={Math.max(0, s1.x)}
            y1={s1.y}
            x2={plotW}
            y2={s1.y}
            stroke="transparent"
            strokeWidth={20}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <line x1={Math.max(0, s1.x)} y1={s1.y} x2={plotW} y2={s1.y} stroke={d.color} strokeWidth={strokeW} strokeDasharray={dash} className="pointer-events-none" />
          <circle cx={s1.x} cy={s1.y} r={3.5} fill={d.color} stroke="#fff" strokeWidth={1} className="pointer-events-none" />
          <rect x={plotW - 58} y={s1.y - 9} width={56} height={17} rx={3} fill={d.color} className="pointer-events-none" />
          <text x={plotW - 30} y={s1.y + 3.5} textAnchor="middle" fill="#fff" fontSize={9.5} fontFamily="JetBrains Mono, monospace" fontWeight={700} className="pointer-events-none">
            {d.points[0].price.toFixed(decimals)}
          </text>
          {isSel && renderResizeHandle('h0', s1.x, s1.y, d.color, 'cursor-move', (e) => beginDrawingDrag(e, d, 'p0'))}
        </g>
      );
    }

    if (d.tool === 'vline' && d.points[0]) {
      const s1 = pointToScreen(d.points[0]);
      if (!s1 || s1.x < -4 || s1.x > plotW + 4) return null;
      return (
        <g key={d.id} opacity={isPreview ? 0.8 : 1}>
          <line
            x1={s1.x}
            y1={0}
            x2={s1.x}
            y2={paneH}
            stroke="transparent"
            strokeWidth={20}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <line x1={s1.x} y1={0} x2={s1.x} y2={paneH} stroke={d.color} strokeWidth={strokeW} strokeDasharray="4 3" className="pointer-events-none" />
          {isSel && renderResizeHandle('h0', s1.x, paneH * 0.5, d.color, 'cursor-ew-resize', (e) => beginDrawingDrag(e, d, 'p0'))}
        </g>
      );
    }

    if (d.tool === 'text' && d.points[0]) {
      const s1 = pointToScreen(d.points[0]);
      if (!s1) return null;
      const label = d.text || 'Note';
      const boxW = Math.max(46, label.length * 6.8 + 14);
      return (
        <g key={d.id}>
          <rect
            x={s1.x - 4}
            y={s1.y - 18}
            width={boxW}
            height={20}
            rx={5}
            fill="rgba(19,23,34,0.92)"
            stroke={isSel ? '#FFFFFF' : d.color}
            strokeWidth={isSel ? 1.8 : 1.2}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <text x={s1.x + 3} y={s1.y - 4.5} fill="#F8FAFC" fontSize={10.5} fontWeight={600} fontFamily="Plus Jakarta Sans, sans-serif" className="pointer-events-none">
            {label}
          </text>
        </g>
      );
    }

    // 3-point ABC / Elliott Wave path
    if (d.tool === 'abc' && d.points.length >= 2) {
      const pts = d.points.slice(0, 3);
      const scrPts = pts.map((p) => pointToScreen(p));
      if (scrPts.some((s) => !s)) return null;
      const valid = scrPts as ScreenPt[];
      const polyPoints = valid.map((p) => `${p.x},${p.y}`).join(' ');
      const labels = ['A', 'B', 'C'];
      return (
        <g key={d.id} opacity={isPreview ? 0.85 : 1}>
          <polyline
            points={polyPoints}
            fill="none"
            stroke="transparent"
            strokeWidth={22}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <polyline
            points={polyPoints}
            fill="none"
            stroke={d.color}
            strokeWidth={strokeW}
            strokeDasharray={dash}
            strokeLinejoin="round"
            className="pointer-events-none"
          />
          {valid.map((sp, i) => {
            const labelOffsetY = i === 1 ? -11 : 15;
            return (
              <g key={`${d.id}-pt-${i}`}>
                {!isSel && (
                  <circle cx={sp.x} cy={sp.y} r={3.5} fill="#0A0D12" stroke={d.color} strokeWidth={1.7} className="pointer-events-none" />
                )}
                <text
                  x={sp.x}
                  y={sp.y + labelOffsetY}
                  textAnchor="middle"
                  fill="#F8FAFC"
                  fontSize={10.5}
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                  className="pointer-events-none"
                >
                  {labels[i]}
                </text>
              </g>
            );
          })}
          {isSel && (
            <>
              {renderResizeHandle('h0', valid[0].x, valid[0].y, d.color, 'cursor-move', (e) => beginDrawingDrag(e, d, 'p0'))}
              {valid[1] && renderResizeHandle('h1', valid[1].x, valid[1].y, d.color, 'cursor-move', (e) => beginDrawingDrag(e, d, 'p1'))}
              {valid[2] && renderResizeHandle('h2', valid[2].x, valid[2].y, d.color, 'cursor-move', (e) => beginDrawingDrag(e, d, 'p2'))}
            </>
          )}
        </g>
      );
    }

    // Two-point drawings
    if (d.points.length < 2) return null;
    const p1 = d.points[0];
    const p2 = d.points[1];
    const s1 = pointToScreen(p1);
    const s2 = pointToScreen(p2);
    if (!s1 || !s2) return null;

    if (d.tool === 'infoline') {
      const pips = (p2.price - p1.price) / pipUnit;
      const pct = p1.price > 0 ? ((p2.price - p1.price) / p1.price) * 100 : 0;
      const bars = Math.max(0, Math.round(Math.abs(p2.time - p1.time) / stepSec));
      const mx = (s1.x + s2.x) / 2;
      const my = (s1.y + s2.y) / 2;
      return (
        <g key={d.id} opacity={isPreview ? 0.85 : 1}>
          <line
            x1={s1.x}
            y1={s1.y}
            x2={s2.x}
            y2={s2.y}
            stroke="transparent"
            strokeWidth={22}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <line x1={s1.x} y1={s1.y} x2={s2.x} y2={s2.y} stroke={d.color} strokeWidth={strokeW} strokeDasharray={dash} className="pointer-events-none" />
          <rect
            x={mx - 60}
            y={my - 28}
            width={120}
            height={22}
            rx={5}
            fill="rgba(19, 23, 34, 0.94)"
            stroke={d.color}
            strokeWidth={1.1}
            className="pointer-events-none"
          />
          <text
            x={mx}
            y={my - 14}
            textAnchor="middle"
            fill="#F8FAFC"
            fontSize={9.2}
            fontWeight={700}
            fontFamily="JetBrains Mono, monospace"
            className="pointer-events-none"
          >
            {pips >= 0 ? '+' : ''}
            {pips.toFixed(1)}p · {pct >= 0 ? '+' : ''}
            {pct.toFixed(2)}% · {bars}b
          </text>
          {!isSel && (
            <>
              <circle cx={s1.x} cy={s1.y} r={3.5} fill="#0A0D12" stroke={d.color} strokeWidth={1.8} className="pointer-events-none" />
              <circle cx={s2.x} cy={s2.y} r={3.5} fill="#0A0D12" stroke={d.color} strokeWidth={1.8} className="pointer-events-none" />
            </>
          )}
          {isSel && (
            <>
              {renderResizeHandle('h0', s1.x, s1.y, d.color, 'cursor-move', (e) => beginDrawingDrag(e, d, 'p0'))}
              {renderResizeHandle('h1', s2.x, s2.y, d.color, 'cursor-move', (e) => beginDrawingDrag(e, d, 'p1'))}
            </>
          )}
        </g>
      );
    }

    if (d.tool === 'trendline') {
      return (
        <g key={d.id} opacity={isPreview ? 0.82 : 1}>
          <line
            x1={s1.x}
            y1={s1.y}
            x2={s2.x}
            y2={s2.y}
            stroke="transparent"
            strokeWidth={22}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <line x1={s1.x} y1={s1.y} x2={s2.x} y2={s2.y} stroke={d.color} strokeWidth={strokeW} strokeDasharray={dash} className="pointer-events-none" />
          {!isSel && (
            <>
              <circle cx={s1.x} cy={s1.y} r={3.5} fill="#0A0D12" stroke={d.color} strokeWidth={1.8} className="pointer-events-none" />
              <circle cx={s2.x} cy={s2.y} r={3.5} fill="#0A0D12" stroke={d.color} strokeWidth={1.8} className="pointer-events-none" />
            </>
          )}
          {isSel && (
            <>
              {renderResizeHandle('h0', s1.x, s1.y, d.color, 'cursor-move', (e) => beginDrawingDrag(e, d, 'p0'))}
              {renderResizeHandle('h1', s2.x, s2.y, d.color, 'cursor-move', (e) => beginDrawingDrag(e, d, 'p1'))}
            </>
          )}
        </g>
      );
    }

    if (d.tool === 'ray') {
      const dx = s2.x - s1.x;
      const dy = s2.y - s1.y;
      const scale = Math.abs(dx) > 0.5 ? (plotW - s1.x) / dx : 0;
      const endX = scale > 0 ? plotW : s2.x;
      const endY = scale > 0 ? s1.y + dy * scale : s2.y;
      return (
        <g key={d.id} opacity={isPreview ? 0.82 : 1}>
          <line
            x1={s1.x}
            y1={s1.y}
            x2={endX}
            y2={endY}
            stroke="transparent"
            strokeWidth={22}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <line x1={s1.x} y1={s1.y} x2={endX} y2={endY} stroke={d.color} strokeWidth={strokeW} strokeDasharray={dash} className="pointer-events-none" />
          {!isSel && (
            <>
              <circle cx={s1.x} cy={s1.y} r={3.5} fill="#0A0D12" stroke={d.color} strokeWidth={1.8} className="pointer-events-none" />
              <circle cx={s2.x} cy={s2.y} r={3.5} fill="#0A0D12" stroke={d.color} strokeWidth={1.8} className="pointer-events-none" />
            </>
          )}
          {isSel && (
            <>
              {renderResizeHandle('h0', s1.x, s1.y, d.color, 'cursor-move', (e) => beginDrawingDrag(e, d, 'p0'))}
              {renderResizeHandle('h1', s2.x, s2.y, d.color, 'cursor-move', (e) => beginDrawingDrag(e, d, 'p1'))}
            </>
          )}
        </g>
      );
    }

    if (d.tool === 'rect') {
      const x = Math.min(s1.x, s2.x);
      const y = Math.min(s1.y, s2.y);
      const w = Math.max(8, Math.abs(s2.x - s1.x));
      const h = Math.max(8, Math.abs(s2.y - s1.y));
      return (
        <g key={d.id} opacity={isPreview ? 0.78 : isBeingDragged ? 0.92 : 1}>
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            fill={`${d.color}${isSel ? '34' : '28'}`}
            stroke={d.color}
            strokeWidth={isSel ? 2.1 : 1.4}
            strokeDasharray={dash}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          {!isSel && (
            <>
              <circle cx={s1.x} cy={s1.y} r={3} fill={d.color} className="pointer-events-none" />
              <circle cx={s2.x} cy={s2.y} r={3} fill={d.color} className="pointer-events-none" />
            </>
          )}
          {isSel && (
            <>
              {renderResizeHandle('h0', s1.x, s1.y, d.color, 'cursor-nwse-resize', (e) => beginDrawingDrag(e, d, 'p0'))}
              {renderResizeHandle('h1', s2.x, s2.y, d.color, 'cursor-nwse-resize', (e) => beginDrawingDrag(e, d, 'p1'))}
              {renderResizeHandle('h2', s1.x, s2.y, d.color, 'cursor-nesw-resize', (e) => beginDrawingDrag(e, d, 'p0x_p1y'))}
              {renderResizeHandle('h3', s2.x, s1.y, d.color, 'cursor-nesw-resize', (e) => beginDrawingDrag(e, d, 'p1x_p0y'))}
            </>
          )}
        </g>
      );
    }

    if (d.tool === 'fib') {
      const leftX = Math.max(0, Math.min(s1.x, s2.x));
      const rightX = Math.min(plotW, Math.max(s1.x, s2.x, leftX + 70));
      const topY = Math.min(s1.y, s2.y);
      const boxH = Math.max(18, Math.abs(s2.y - s1.y));
      const diff = p2.price - p1.price;
      return (
        <g key={d.id} opacity={isPreview ? 0.8 : 1}>
          <rect
            x={leftX}
            y={topY}
            width={Math.max(20, rightX - leftX)}
            height={boxH}
            fill="transparent"
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <line x1={s1.x} y1={s1.y} x2={s2.x} y2={s2.y} stroke="#94A3B8" strokeWidth={1} strokeDasharray="3 3" className="pointer-events-none" />
          {FIB_LEVELS.map((lv, idx) => {
            const lvlPrice = p2.price - diff * lv.ratio;
            const lpt = pointToScreen({ time: p1.time, price: lvlPrice });
            if (!lpt) return null;
            const nextLv = FIB_LEVELS[idx + 1];
            let bandEl: React.ReactNode = null;
            if (nextLv) {
              const nextPrice = p2.price - diff * nextLv.ratio;
              const npt = pointToScreen({ time: p1.time, price: nextPrice });
              if (npt) {
                bandEl = (
                  <rect
                    x={leftX}
                    y={Math.min(lpt.y, npt.y)}
                    width={rightX - leftX}
                    height={Math.abs(npt.y - lpt.y)}
                    fill={`${lv.color}12`}
                    className="pointer-events-none"
                  />
                );
              }
            }
            return (
              <g key={lv.ratio} className="pointer-events-none">
                {bandEl}
                <line x1={leftX} y1={lpt.y} x2={rightX} y2={lpt.y} stroke={lv.color} strokeWidth={1.1} />
                <text
                  x={leftX + 3}
                  y={lpt.y - 3}
                  fill={lv.color}
                  fontSize={9}
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {lv.ratio.toFixed(3)} ({lvlPrice.toFixed(decimals)})
                </text>
              </g>
            );
          })}
          {isSel && (
            <>
              {renderResizeHandle('h0', s1.x, s1.y, '#2962FF', 'cursor-move', (e) => beginDrawingDrag(e, d, 'p0'))}
              {renderResizeHandle('h1', s2.x, s2.y, '#2962FF', 'cursor-move', (e) => beginDrawingDrag(e, d, 'p1'))}
            </>
          )}
        </g>
      );
    }

    if (d.tool === 'long' || d.tool === 'short') {
      const isLong = d.tool === 'long';
      const entry = p1.price;
      const tp = p2.price;
      const tpDist = Math.abs(tp - entry);
      const defaultSlDist = Math.max(pipUnit * 2, tpDist * 0.5);
      const sl = typeof d.slPrice === 'number' && Number.isFinite(d.slPrice)
        ? d.slPrice
        : isLong
          ? entry - defaultSlDist
          : entry + defaultSlDist;
      const slDist = Math.max(pipUnit * 0.1, Math.abs(entry - sl));
      const slPt = pointToScreen({ time: p2.time, price: sl });
      if (!slPt) return null;
      const x = Math.min(s1.x, s2.x);
      const w = Math.max(54, Math.abs(s2.x - s1.x));
      const rr = slDist > 0 ? tpDist / slDist : 2;
      const tpPips = tpDist / pipUnit;
      const slPips = slDist / pipUnit;
      return (
        <g key={d.id} opacity={isPreview ? 0.8 : 1}>
          {/* Target Profit Zone */}
          <rect
            x={x}
            y={Math.min(s1.y, s2.y)}
            width={w}
            height={Math.max(4, Math.abs(s2.y - s1.y))}
            fill="rgba(8, 153, 129, 0.24)"
            stroke="#089981"
            strokeWidth={isSel ? 1.8 : 1.2}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          {/* Stop Loss Zone */}
          <rect
            x={x}
            y={Math.min(s1.y, slPt.y)}
            width={w}
            height={Math.max(4, Math.abs(slPt.y - s1.y))}
            fill="rgba(242, 54, 69, 0.24)"
            stroke="#F23645"
            strokeWidth={isSel ? 1.8 : 1.2}
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <line x1={x} y1={s1.y} x2={x + w} y2={s1.y} stroke="#E2E8F0" strokeWidth={1.2} className="pointer-events-none" />
          <text x={x + 4} y={s2.y + (isLong ? 12 : -4)} fill="#34D399" fontSize={9.5} fontWeight={700} fontFamily="JetBrains Mono, monospace" className="pointer-events-none">
            TP +{tpPips.toFixed(1)}p
          </text>
          <text x={x + 4} y={slPt.y + (isLong ? -4 : 12)} fill="#FDA4AF" fontSize={9.5} fontWeight={700} fontFamily="JetBrains Mono, monospace" className="pointer-events-none">
            SL -{slPips.toFixed(1)}p
          </text>
          <rect x={x + w / 2 - 26} y={s1.y - 9} width={52} height={17} rx={4} fill="#131722" stroke="#94A3B8" strokeWidth={0.9} className="pointer-events-none" />
          <text x={x + w / 2} y={s1.y + 3} textAnchor="middle" fill="#FFFFFF" fontSize={9.5} fontWeight={700} fontFamily="JetBrains Mono, monospace" className="pointer-events-none">
            1:{rr.toFixed(1)}
          </text>
          {isSel && (
            <>
              {renderResizeHandle('h0', s1.x, s1.y, '#94A3B8', 'cursor-move', (e) => beginDrawingDrag(e, d, 'p0'))}
              {renderResizeHandle('h1', s2.x, s2.y, '#089981', 'cursor-ns-resize', (e) => beginDrawingDrag(e, d, 'p1'))}
              {renderResizeHandle('hsl', s2.x, slPt.y, '#F23645', 'cursor-ns-resize', (e) => beginDrawingDrag(e, d, 'sl'))}
            </>
          )}
        </g>
      );
    }

    if (d.tool === 'measure') {
      const x = Math.min(s1.x, s2.x);
      const y = Math.min(s1.y, s2.y);
      const w = Math.max(4, Math.abs(s2.x - s1.x));
      const h = Math.max(4, Math.abs(s2.y - s1.y));
      const up = p2.price >= p1.price;
      const pips = (p2.price - p1.price) / pipUnit;
      const pct = p1.price > 0 ? ((p2.price - p1.price) / p1.price) * 100 : 0;
      const bars = Math.max(0, Math.round(Math.abs(p2.time - p1.time) / stepSec));
      const fill = up ? 'rgba(8, 153, 129, 0.2)' : 'rgba(242, 54, 69, 0.2)';
      const stroke = up ? '#089981' : '#F23645';
      return (
        <g key={d.id}>
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            fill={fill}
            stroke={stroke}
            strokeWidth={isSel ? 2 : 1.2}
            strokeDasharray="3 2"
            className={hitCls}
            onPointerDown={(e) => beginDrawingDrag(e, d, 'move')}
          />
          <rect x={x + w / 2 - 58} y={y + (up ? -26 : h + 6)} width={116} height={22} rx={5} fill={stroke} className="pointer-events-none" />
          <text
            x={x + w / 2}
            y={y + (up ? -12 : h + 20)}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize={9.5}
            fontWeight={700}
            fontFamily="JetBrains Mono, monospace"
            className="pointer-events-none"
          >
            {pips >= 0 ? '+' : ''}
            {pips.toFixed(1)}p ({pct >= 0 ? '+' : ''}
            {pct.toFixed(2)}%) · {bars}b
          </text>
          {isSel && (
            <>
              {renderResizeHandle('h0', s1.x, s1.y, stroke, 'cursor-nwse-resize', (e) => beginDrawingDrag(e, d, 'p0'))}
              {renderResizeHandle('h1', s2.x, s2.y, stroke, 'cursor-nwse-resize', (e) => beginDrawingDrag(e, d, 'p1'))}
              {renderResizeHandle('h2', s1.x, s2.y, stroke, 'cursor-nesw-resize', (e) => beginDrawingDrag(e, d, 'p0x_p1y'))}
              {renderResizeHandle('h3', s2.x, s1.y, stroke, 'cursor-nesw-resize', (e) => beginDrawingDrag(e, d, 'p1x_p0y'))}
            </>
          )}
        </g>
      );
    }

    return null;
  };

  if (mode === 'tradingview') {
    const tvSym = TV_SYMBOL_MAP[symbol] || 'FX:EURUSD';
    const tvInt = TV_INTERVAL_MAP[timeframe] || '5';
    const hideSide = showTvTools ? '0' : '1';
    const iframeSrc = `https://s.tradingview.com/widgetembed/?frameElementId=tv_usyfx&symbol=${encodeURIComponent(
      tvSym,
    )}&interval=${encodeURIComponent(
      tvInt,
    )}&hidesidetoolbar=${hideSide}&hidetoptoolbar=0&symboledit=1&saveimage=0&toolbarbg=0A0D12&theme=dark&style=1&timezone=Africa%2FLagos&withdateranges=0&locale=en`;

    return (
      <div className={`w-full ${heightClass} overflow-hidden bg-[#0A0D12]`}>
        <iframe
          key={`${tvSym}-${tvInt}-${hideSide}`}
          title={`TradingView ${symbol}`}
          src={iframeSrc}
          className="w-full h-full border-0"
          allow="fullscreen"
        />
      </div>
    );
  }

  // Compute blue dashed UTC day separators & ASIA/LONDON/NY killzone session bands
  const renderSessionOverlays = () => {
    const plotW = Math.max(0, overlaySize.w - 58);
    const paneH = overlaySize.paneH;
    const sorted = sortedCandlesRef.current;
    if (mode !== 'native' || plotW <= 10 || paneH <= 20 || sorted.length < 3) return null;
    if (!indicators.dayBreaks && !indicators.killzones) return null;
    if (timeframe === '1D') return null;

    const elements: React.ReactNode[] = [];
    const seenDays = new Set<string>();
    const activeBoxes: Array<{
      key: string;
      label: string;
      color: string;
      x1: number;
      x2: number;
      yHigh: number;
      yLow: number;
    }> = [];
    let currentBox: {
      dayKey: string;
      name: 'ASIA' | 'LON' | 'NY';
      color: string;
      startTime: number;
      endTime: number;
      high: number;
      low: number;
    } | null = null;

    const flushBox = () => {
      if (!currentBox) return;
      const sx1 = pointToScreen({ time: currentBox.startTime, price: currentBox.high });
      const sx2 = pointToScreen({ time: currentBox.endTime, price: currentBox.low });
      if (sx1 && sx2 && sx2.x >= -10 && sx1.x <= plotW + 10) {
        activeBoxes.push({
          key: `${currentBox.dayKey}_${currentBox.name}`,
          label: currentBox.name,
          color: currentBox.color,
          x1: Math.max(0, sx1.x),
          x2: Math.min(plotW, Math.max(sx1.x + 3, sx2.x)),
          yHigh: Math.min(sx1.y, sx2.y),
          yLow: Math.max(sx1.y, sx2.y),
        });
      }
      currentBox = null;
    };

    for (let i = 0; i < sorted.length; i++) {
      const c = sorted[i];
      const d = new Date(c.time * 1000);
      const dayKey = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
      const utcH = d.getUTCHours();

      if (indicators.dayBreaks && !seenDays.has(dayKey)) {
        seenDays.add(dayKey);
        if (i > 0) {
          const pt = pointToScreen({ time: c.time, price: c.close });
          if (pt && pt.x >= 0 && pt.x <= plotW) {
            elements.push(
              <line
                key={`day_${dayKey}`}
                x1={pt.x}
                y1={0}
                x2={pt.x}
                y2={paneH}
                stroke="rgba(59, 130, 246, 0.55)"
                strokeWidth={1}
                strokeDasharray="4 4"
                className="pointer-events-none"
              />,
            );
          }
        }
      }

      if (indicators.killzones && (timeframe === '1m' || timeframe === '5m' || timeframe === '15m' || timeframe === '1H')) {
        let sess: 'ASIA' | 'LON' | 'NY' | null = null;
        let color = 'rgba(148, 163, 184, 0.14)';
        if (utcH >= 0 && utcH < 5) {
          sess = 'ASIA';
          color = 'rgba(56, 189, 248, 0.08)';
        } else if (utcH >= 7 && utcH < 10) {
          sess = 'LON';
          color = 'rgba(16, 185, 129, 0.08)';
        } else if (utcH >= 12 && utcH < 15) {
          sess = 'NY';
          color = 'rgba(245, 158, 11, 0.08)';
        }

        if (sess) {
          if (currentBox && currentBox.dayKey === dayKey && currentBox.name === sess) {
            currentBox.endTime = c.time;
            currentBox.high = Math.max(currentBox.high, c.high);
            currentBox.low = Math.min(currentBox.low, c.low);
          } else {
            flushBox();
            currentBox = {
              dayKey,
              name: sess,
              color,
              startTime: c.time,
              endTime: c.time,
              high: c.high,
              low: c.low,
            };
          }
        } else {
          flushBox();
        }
      }
    }
    flushBox();

    for (const bx of activeBoxes) {
      const boxH = Math.max(6, bx.yLow - bx.yHigh);
      const stroke =
        bx.label === 'ASIA'
          ? 'rgba(56, 189, 248, 0.35)'
          : bx.label === 'LON'
            ? 'rgba(16, 185, 129, 0.35)'
            : 'rgba(245, 158, 11, 0.35)';
      elements.push(
        <g key={bx.key} className="pointer-events-none">
          <rect x={bx.x1} y={bx.yHigh} width={Math.max(4, bx.x2 - bx.x1)} height={boxH} fill={bx.color} stroke={stroke} strokeWidth={0.75} />
          {bx.x2 - bx.x1 > 20 && (
            <text x={bx.x1 + 3} y={Math.max(10, bx.yHigh - 3)} fill={stroke} fontSize={8.5} fontWeight={700} fontFamily="JetBrains Mono, monospace">
              {bx.label}
            </text>
          )}
        </g>,
      );
    }

    return elements;
  };

  const isDrawingActive = activeTool !== 'cursor';
  const previewDrawing: ChartDrawing | null =
    draftPoints.length > 0 &&
    draftCursor &&
    isDrawingActive &&
    activeTool !== 'hline' &&
    activeTool !== 'hray' &&
    activeTool !== 'vline' &&
    activeTool !== 'text'
      ? {
          id: '__preview__',
          tool: activeTool,
          points: [...draftPoints, draftCursor],
          color: drawingColor,
        }
      : null;

  return (
    <div className={`relative w-full ${heightClass} overflow-hidden bg-[#0A0D12]`} data-tick={renderTick}>
      <div ref={containerRef} className="w-full h-full" />

      {/* Synchronized Interactive SVG Drawing + Killzone Overlay clipped to Main Price Pane */}
      {overlaySize.w > 0 && overlaySize.paneH > 0 && (
        <svg
          width={overlaySize.w}
          height={overlaySize.paneH}
          viewBox={`0 0 ${overlaySize.w} ${overlaySize.paneH}`}
          onPointerDown={handleOverlayPointerDown}
          onPointerMove={handleOverlayPointerMove}
          className={`absolute top-0 left-0 z-10 select-none ${
            isDrawingActive ? 'pointer-events-auto cursor-crosshair touch-none' : 'pointer-events-none'
          }`}
          onClick={() => {
            if (isDrawingActive && onSelectDrawing) onSelectDrawing(null);
          }}
        >
          <defs>
            <clipPath id="usyfx-main-pane-clip">
              <rect x={0} y={0} width={Math.max(0, overlaySize.w - 4)} height={overlaySize.paneH} />
            </clipPath>
          </defs>
          <g clipPath="url(#usyfx-main-pane-clip)">
            {renderSessionOverlays()}
            {drawings.map((d) => renderDrawingSvg(d, false))}
            {previewDrawing && renderDrawingSvg(previewDrawing, true)}
          </g>
        </svg>
      )}

      {/* Jump to live candle button when scrolled back in history */}
      {showJumpLive && (
        <button
          type="button"
          onClick={() => {
            chartRef.current?.timeScale().scrollToRealTime();
            setShowJumpLive(false);
          }}
          title="Jump to live candle"
          aria-label="Jump to live candle"
          className="absolute bottom-[68px] right-[64px] z-20 w-7 h-7 rounded-full bg-[#161922]/90 border border-white/20 text-zinc-200 hover:text-white hover:border-[#2962FF] flex items-center justify-center shadow-lg transition active:scale-95 text-xs font-bold"
        >
          »
        </button>
      )}
    </div>
  );
};
