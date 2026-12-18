import React, { useEffect, useRef } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineSeries,
  LineStyle,
  Time,
  UTCTimestamp,
} from 'lightweight-charts';
import { computeBollingerBands, computeEMA, computeSMA } from '../lib/technicals';
import { CandlePoint, DemoTradeItem } from '../types';

export type ChartTypeMode = 'candles' | 'hollow' | 'line' | 'area';

export interface IndicatorConfig {
  ema20: boolean;
  ema50: boolean;
  sma20: boolean;
  bb: boolean;
  showGrid: boolean;
}

export interface PriceAlertItem {
  id: string;
  symbol: string;
  condition: 'above' | 'below';
  price: number;
  triggered?: boolean;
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
  openTrades?: DemoTradeItem[];
  pendingOrders?: DemoTradeItem[];
  drawnLevels?: number[];
  alerts?: PriceAlertItem[];
  showTvTools?: boolean;
  showEma?: boolean;
  onChartClickPrice?: (price: number) => void;
  heightClass?: string;
}

const TV_SYMBOL_MAP: Record<string, string> = {
  'EUR/USD': 'FX:EURUSD',
  'GBP/USD': 'FX:GBPUSD',
  'USD/JPY': 'FX:USDJPY',
  'XAU/USD': 'OANDA:XAUUSD',
  'BTC/USD': 'BINANCE:BTCUSDT',
  'USD/NGN': 'FX_IDC:USDNGN',
};

const TV_INTERVAL_MAP: Record<string, string> = {
  '5m': '5',
  '15m': '15',
  '1H': '60',
  '4H': '240',
  '1D': 'D',
};

const DEFAULT_INDICATORS: IndicatorConfig = {
  ema20: false,
  ema50: false,
  sma20: false,
  bb: false,
  showGrid: true,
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
  openTrades = [],
  pendingOrders = [],
  drawnLevels = [],
  alerts = [],
  showTvTools = false,
  showEma = true,
  onChartClickPrice,
  heightClass = 'w-full h-full',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick' | 'Line' | 'Area'> | null>(null);
  const ema20Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const ema50Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const sma20Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const bbUpperRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbLowerRef = useRef<ISeriesApi<'Line'> | null>(null);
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

  useEffect(() => {
    livePriceRef.current = livePrice;
  }, [livePrice]);

  useEffect(() => {
    clickCallbackRef.current = onChartClickPrice;
  }, [onChartClickPrice]);

  useEffect(() => {
    if (mode !== 'native' || !containerRef.current) return;

    const el = containerRef.current;
    const formatWatTime = (ts: Time) => {
      if (typeof ts !== 'number') return '';
      const d = new Date(ts * 1000);
      return d.toLocaleTimeString('en-GB', {
        timeZone: 'Africa/Lagos',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    };

    const gridColor = indicators.showGrid ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0)';
    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight || 280,
      layout: {
        background: { type: ColorType.Solid, color: '#000000' },
        textColor: '#9CA3AF',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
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
        scaleMargins: { top: 0.18, bottom: 0.18 },
        minimumWidth: 54,
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.12)',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        barSpacing: 4.5,
        minBarSpacing: 1.5,
        tickMarkFormatter: (ts: Time) => formatWatTime(ts),
      },
      crosshair: {
        vertLine: { color: 'rgba(255, 255, 255, 0.35)', style: LineStyle.Dashed },
        horzLine: { color: 'rgba(255, 255, 255, 0.35)', style: LineStyle.Dashed },
      },
    });

    const priceFormat = {
      type: 'price' as const,
      precision: decimals,
      minMove: Math.pow(10, -decimals),
    };

    const mainPriceLineOpts = {
      priceLineVisible: false,
      lastValueVisible: false,
      autoscaleInfoProvider: (original: () => { priceRange: { minValue: number; maxValue: number }; margins?: { above: number; below: number } } | null) => {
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

    let mainSeries: ISeriesApi<'Candlestick' | 'Line' | 'Area'>;
    if (chartType === 'line') {
      mainSeries = chart.addSeries(LineSeries, {
        color: '#089981',
        lineWidth: 2,
        priceFormat,
        ...mainPriceLineOpts,
      });
    } else if (chartType === 'area') {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: '#089981',
        topColor: 'rgba(8, 153, 129, 0.28)',
        bottomColor: 'rgba(8, 153, 129, 0.02)',
        lineWidth: 2,
        priceFormat,
        ...mainPriceLineOpts,
      });
    } else if (chartType === 'hollow') {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: 'rgba(0,0,0,0)',
        downColor: '#F23645',
        borderVisible: true,
        borderUpColor: '#089981',
        borderDownColor: '#F23645',
        wickUpColor: '#089981',
        wickDownColor: '#F23645',
        priceFormat,
        ...mainPriceLineOpts,
      });
    } else {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: '#089981',
        downColor: '#F23645',
        borderVisible: false,
        wickUpColor: '#089981',
        wickDownColor: '#F23645',
        priceFormat,
        ...mainPriceLineOpts,
      });
    }

    const overlayOpts = {
      lineWidth: 1 as const,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    };

    const ema20Series = chart.addSeries(LineSeries, {
      color: 'rgba(245, 158, 11, 0.85)',
      ...overlayOpts,
    });
    const ema50Series = chart.addSeries(LineSeries, {
      color: 'rgba(56, 189, 248, 0.85)',
      ...overlayOpts,
    });
    const sma20Series = chart.addSeries(LineSeries, {
      color: 'rgba(168, 85, 247, 0.85)',
      ...overlayOpts,
    });
    const bbUpperSeries = chart.addSeries(LineSeries, {
      color: 'rgba(148, 163, 184, 0.55)',
      lineStyle: LineStyle.Dashed,
      ...overlayOpts,
    });
    const bbLowerSeries = chart.addSeries(LineSeries, {
      color: 'rgba(148, 163, 184, 0.55)',
      lineStyle: LineStyle.Dashed,
      ...overlayOpts,
    });

    chart.subscribeClick((param) => {
      if (!param.point || !clickCallbackRef.current) return;
      const clickedPrice = mainSeries.coordinateToPrice(param.point.y);
      if (typeof clickedPrice === 'number' && Number.isFinite(clickedPrice)) {
        clickCallbackRef.current(Number(clickedPrice.toFixed(decimals)));
      }
    });

    chartRef.current = chart;
    seriesRef.current = mainSeries;
    ema20Ref.current = ema20Series;
    ema50Ref.current = ema50Series;
    sma20Ref.current = sma20Series;
    bbUpperRef.current = bbUpperSeries;
    bbLowerRef.current = bbLowerSeries;
    fittedViewKeyRef.current = '';

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
          chart.applyOptions({
            width: Math.floor(entry.contentRect.width),
            height: Math.floor(entry.contentRect.height),
          });
        }
      }
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      priceLinesRef.current = [];
      bidLineRef.current = null;
      askLineRef.current = null;
      ema20Ref.current = null;
      ema50Ref.current = null;
      sma20Ref.current = null;
      bbUpperRef.current = null;
      bbLowerRef.current = null;
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [mode, decimals, chartType, indicators.showGrid]);

  // Populate historical candles & indicator overlays
  useEffect(() => {
    if (mode !== 'native' || !seriesRef.current || candles.length === 0) return;

    const dedup = new Map<number, CandlePoint>();
    for (const c of candles) {
      if (Number.isFinite(c.time)) {
        dedup.set(c.time, c);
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

    const useEma20 = showEma && indicators.ema20;
    const useEma50 = showEma && indicators.ema50;
    ema20Ref.current?.setData(
      useEma20
        ? computeEMA(sorted, 20).map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        : [],
    );
    ema50Ref.current?.setData(
      useEma50
        ? computeEMA(sorted, 50).map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        : [],
    );
    sma20Ref.current?.setData(
      indicators.sma20
        ? computeSMA(sorted, 20).map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
        : [],
    );
    if (indicators.bb) {
      const bands = computeBollingerBands(sorted, 20, 2);
      bbUpperRef.current?.setData(
        bands.map((b) => ({ time: b.time as UTCTimestamp, value: b.upper })),
      );
      bbLowerRef.current?.setData(
        bands.map((b) => ({ time: b.time as UTCTimestamp, value: b.lower })),
      );
    } else {
      bbUpperRef.current?.setData([]);
      bbLowerRef.current?.setData([]);
    }

    const viewKey = `${symbol}:${timeframe}:${mode}:${decimals}:${chartType}`;
    if (fittedViewKeyRef.current !== viewKey) {
      fittedViewKeyRef.current = viewKey;
      const from = Math.max(0, sorted.length - 105);
      const to = sorted.length + 8;
      chartRef.current?.timeScale().setVisibleLogicalRange({ from, to });
    }
  }, [candles, mode, symbol, timeframe, decimals, chartType, showEma, indicators]);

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
    const tfStepMap: Record<string, number> = {
      '5m': 300,
      '15m': 900,
      '1H': 3600,
      '4H': 14400,
      '1D': 86400,
    };
    const step = tfStepMap[timeframe] || 300;
    const nowSec = Math.floor(Date.now() / 1000);
    const currentBucket = nowSec - (nowSec % step);
    const last = lastCandleRef.current;

    const canRoll = currentBucket > last.time && currentBucket - last.time <= step * 2;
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
      if (idx >= 0) {
        sortedCandlesRef.current[idx] = updated;
      } else {
        sortedCandlesRef.current.push(updated);
      }
    }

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
  }, [livePrice, mode, timeframe, chartType]);

  // Clean MT5-style horizontal order lines, alerts, and S/R levels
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
      const lineColor = tr.side === 'BUY' ? '#089981' : '#F23645';
      const pnl = tr.floatingPnlUsd;
      const pnlTag =
        typeof pnl === 'number'
          ? `  ${pnl >= 0 ? '+' : '-'}$${Math.abs(pnl).toFixed(2)}`
          : '';

      priceLinesRef.current.push(
        series.createPriceLine({
          price: tr.entryPrice,
          color: lineColor,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${tr.side.toLowerCase()} ${tr.lotSize.toFixed(2)}${pnlTag}`,
        }),
      );

      if (tr.stopLoss) {
        const slUsd = computeEstPnlUsd(tr.symbol, tr.side, tr.lotSize, tr.entryPrice, tr.stopLoss);
        priceLinesRef.current.push(
          series.createPriceLine({
            price: tr.stopLoss,
            color: '#F59E0B',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `sl ${slUsd >= 0 ? '+' : '-'}$${Math.abs(slUsd).toFixed(2)}`,
          }),
        );
      }
      if (tr.takeProfit) {
        const tpUsd = computeEstPnlUsd(tr.symbol, tr.side, tr.lotSize, tr.entryPrice, tr.takeProfit);
        priceLinesRef.current.push(
          series.createPriceLine({
            price: tr.takeProfit,
            color: '#38BDF8',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `tp ${tpUsd >= 0 ? '+' : '-'}$${Math.abs(tpUsd).toFixed(2)}`,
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
      // Only re-frame Y-axis when a new Entry/SL/TP is actually added or edited — never on P/L ticks.
      if (bounds.length > 0) {
        chartRef.current?.priceScale('right').applyOptions({ autoScale: true });
      }
    }
  }, [mode, decimals, openTrades, pendingOrders, drawnLevels, alerts, symbol, chartType, indicators.showGrid]);

  // Dedicated real-time MT5 Bid & Ask horizontal spread lines
  useEffect(() => {
    const series = seriesRef.current;
    if (mode !== 'native' || !series) return;

    const validBid = typeof bid === 'number' && Number.isFinite(bid) ? bid : livePrice;
    if (typeof validBid === 'number' && Number.isFinite(validBid)) {
      if (!bidLineRef.current) {
        bidLineRef.current = series.createPriceLine({
          price: validBid,
          color: '#94A3B8',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: '',
        });
      } else {
        bidLineRef.current.applyOptions({ price: validBid });
      }
    } else if (bidLineRef.current) {
      series.removePriceLine(bidLineRef.current);
      bidLineRef.current = null;
    }

    if (typeof ask === 'number' && Number.isFinite(ask)) {
      if (!askLineRef.current) {
        askLineRef.current = series.createPriceLine({
          price: ask,
          color: '#F23645',
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: '',
        });
      } else {
        askLineRef.current.applyOptions({ price: ask });
      }
    } else if (askLineRef.current) {
      series.removePriceLine(askLineRef.current);
      askLineRef.current = null;
    }
  }, [mode, decimals, bid, ask, livePrice, chartType, indicators.showGrid]);

  if (mode === 'tradingview') {
    const tvSym = TV_SYMBOL_MAP[symbol] || 'FX:EURUSD';
    const tvInt = TV_INTERVAL_MAP[timeframe] || '5';
    const hideSide = showTvTools ? '0' : '1';
    const iframeSrc = `https://s.tradingview.com/widgetembed/?frameElementId=tv_usyfx&symbol=${encodeURIComponent(
      tvSym,
    )}&interval=${encodeURIComponent(
      tvInt,
    )}&hidesidetoolbar=${hideSide}&hidetoptoolbar=0&symboledit=1&saveimage=0&toolbarbg=000000&theme=dark&style=1&timezone=Africa%2FLagos&withdateranges=0&locale=en`;

    return (
      <div className={`w-full ${heightClass} overflow-hidden bg-black`}>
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

  return <div ref={containerRef} className={`w-full ${heightClass} overflow-hidden bg-black`} />;
};
