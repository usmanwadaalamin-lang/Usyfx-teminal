import React from 'react';
import { ArrowDownRight, ArrowUpRight, CandlestickChart } from 'lucide-react';
import { DISCLAIMER_TEXT, Lang, UI_COPY } from '../lib/i18n';
import { MarketQuote } from '../types';

interface Props {
  lang: Lang;
  quotes: MarketQuote[];
  selectedSymbol: string;
  onSelectPairAndOpenChart: (symbol: string) => void;
}

export const WatchlistTab: React.FC<Props> = ({
  lang,
  quotes,
  selectedSymbol,
  onSelectPairAndOpenChart,
}) => {
  const t = UI_COPY[lang].trade;

  return (
    <div className="max-w-4xl mx-auto px-3.5 sm:px-6 py-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-white">{t.marketsTitle}</h2>
          <p className="text-xs text-zinc-400">
            {lang === 'ha'
              ? 'Danna kowace kasuwa don bude jadawalin TradingView'
              : 'Tap any instrument to open its live TradingView chart'}
          </p>
        </div>
        <span className="text-xs font-mono text-zinc-400">FX · XAU · BTC</span>
      </div>

      <div className="divide-y divide-zinc-900 rounded-2xl border border-zinc-800/80 bg-[#0A0D12] overflow-hidden">
        {quotes.map((q) => {
          const isPos = q.changePct >= 0;
          const active = q.symbol === selectedSymbol;
          return (
            <button
              key={q.symbol}
              type="button"
              onClick={() => onSelectPairAndOpenChart(q.symbol)}
              className={`w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-3 text-left transition ${
                active ? 'bg-zinc-900/90' : 'hover:bg-zinc-900/50'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-emerald-400 shrink-0">
                  <CandlestickChart className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">{q.symbol}</p>
                  <p className="text-xs text-zinc-400 truncate">
                    {lang === 'ha' ? q.nameHa : q.name} · {t.spread} {q.spreadPips}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <p className="text-sm font-mono font-bold tabular-nums text-white">
                  {q.price.toFixed(q.decimals)}
                </p>
                <p
                  className={`text-xs font-mono tabular-nums inline-flex items-center gap-0.5 ${
                    isPos ? 'text-[#089981]' : 'text-[#F23645]'
                  }`}
                >
                  {isPos ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                  {isPos ? '+' : ''}
                  {q.changePct.toFixed(2)}%
                </p>
              </div>
            </button>
          );
        })}
      </div>

      <p className="text-xs text-zinc-500 text-center px-2">{DISCLAIMER_TEXT[lang]}</p>
    </div>
  );
};
