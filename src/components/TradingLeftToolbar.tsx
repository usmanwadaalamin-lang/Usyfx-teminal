import React from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  GitBranch,
  Minus,
  MousePointer2,
  Ruler,
  Square,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { DRAWING_COLORS, type DrawingToolType, TOOL_META } from '../lib/drawings';

interface Props {
  activeTool: DrawingToolType;
  onSelectTool: (tool: DrawingToolType) => void;
  color: string;
  onCycleColor: () => void;
  drawingCount: number;
  onUndo: () => void;
  onClearAll: () => void;
  onClose: () => void;
}

const TOOL_BUTTONS: Array<{
  id: DrawingToolType;
  icon: React.ReactNode;
}> = [
  { id: 'cursor', icon: <MousePointer2 className="w-4 h-4" /> },
  { id: 'trendline', icon: <TrendingUp className="w-4 h-4" /> },
  { id: 'ray', icon: <ArrowUpRight className="w-4 h-4" /> },
  { id: 'hline', icon: <Minus className="w-4 h-4" /> },
  { id: 'hray', icon: <ArrowRight className="w-4 h-4" /> },
  {
    id: 'vline',
    icon: (
      <svg viewBox="0 0 16 16" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6">
        <line x1="8" y1="2" x2="8" y2="14" strokeLinecap="round" />
        <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  { id: 'fib', icon: <GitBranch className="w-4 h-4 rotate-90" /> },
  { id: 'rect', icon: <Square className="w-4 h-4" /> },
  {
    id: 'long',
    icon: (
      <div className="flex flex-col items-center leading-none">
        <ArrowUpRight className="w-4 h-4 text-[#089981]" />
      </div>
    ),
  },
  {
    id: 'short',
    icon: (
      <div className="flex flex-col items-center leading-none">
        <ArrowDownRight className="w-4 h-4 text-[#F23645]" />
      </div>
    ),
  },
  { id: 'measure', icon: <Ruler className="w-4 h-4" /> },
  { id: 'text', icon: <Type className="w-4 h-4" /> },
];

export const TradingLeftToolbar: React.FC<Props> = ({
  activeTool,
  onSelectTool,
  color,
  onCycleColor,
  drawingCount,
  onUndo,
  onClearAll,
  onClose,
}) => {
  const nextColorIdx = (DRAWING_COLORS.indexOf(color) + 1) % DRAWING_COLORS.length;
  const nextColor = DRAWING_COLORS[nextColorIdx];

  return (
    <aside
      aria-label="Drawing Tools"
      className="absolute top-1 bottom-1 left-1 z-30 w-[34px] rounded-xl bg-[#131722]/95 border border-zinc-800/90 backdrop-blur-md flex flex-col items-center py-0.5 gap-0.5 overflow-y-auto no-scrollbar shadow-2xl"
    >
      {TOOL_BUTTONS.map((btn) => {
        const active = activeTool === btn.id;
        return (
          <button
            key={btn.id}
            type="button"
            onClick={() => onSelectTool(btn.id)}
            title={TOOL_META[btn.id].label}
            aria-label={TOOL_META[btn.id].label}
            className={`w-[28px] h-[25px] shrink-0 rounded-md flex items-center justify-center transition ${
              active
                ? 'bg-[#2962FF] text-white shadow-sm'
                : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
            }`}
          >
            {btn.icon}
          </button>
        );
      })}

      <div className="w-4 h-px bg-zinc-800 my-0.5 shrink-0" />

      <button
        type="button"
        onClick={onCycleColor}
        title="Color (tap to switch)"
        aria-label="Switch drawing color"
        className="w-[28px] h-[24px] shrink-0 rounded-md flex items-center justify-center hover:bg-zinc-800 transition"
      >
        <span
          className="w-3.5 h-3.5 rounded-full border-2 border-white/60 shadow-inner"
          style={{ backgroundColor: color, boxShadow: `0 0 0 1px ${nextColor}33` }}
        />
      </button>

      <button
        type="button"
        disabled={drawingCount === 0}
        onClick={onUndo}
        title="Undo last drawing"
        aria-label="Undo last drawing"
        className="w-[28px] h-[23px] shrink-0 rounded-md flex items-center justify-center text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-30 transition"
      >
        <Undo2 className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        disabled={drawingCount === 0}
        onClick={onClearAll}
        title="Clear all drawings"
        aria-label="Clear all drawings"
        className="w-[28px] h-[23px] shrink-0 rounded-md flex items-center justify-center text-zinc-400 hover:bg-[#F23645]/20 hover:text-[#F23645] disabled:opacity-30 transition"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>

      <div className="flex-1 min-h-[1px]" />

      <button
        type="button"
        onClick={onClose}
        title="Close toolbar"
        aria-label="Close drawing toolbar"
        className="w-[28px] h-[22px] shrink-0 rounded-md flex items-center justify-center text-zinc-500 hover:bg-zinc-800 hover:text-white transition"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </aside>
  );
};
