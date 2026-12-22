import React, { useRef, useState } from 'react';
import {
  GripHorizontal,
  Minus,
  MousePointer2,
  Ruler,
  Trash2,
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
  {
    // Info Line (circle-line-square matching TradingView dock)
    id: 'infoline',
    icon: (
      <svg viewBox="0 0 20 20" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="4.5" cy="14.5" r="2" />
        <line x1="6" y1="13" x2="14" y2="5.5" />
        <circle cx="15" cy="4.5" r="1.7" />
        <rect x="11.5" y="12.5" width="5" height="4" rx="1" />
      </svg>
    ),
  },
  {
    // Trend Line
    id: 'trendline',
    icon: (
      <svg viewBox="0 0 20 20" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round">
        <circle cx="4.5" cy="14.5" r="2" />
        <line x1="6" y1="13" x2="13.5" y2="6.5" />
        <circle cx="15" cy="5" r="2" />
      </svg>
    ),
  },
  {
    // Fib Retracement (parallel bars with dot)
    id: 'fib',
    icon: (
      <svg viewBox="0 0 20 20" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
        <line x1="3" y1="5" x2="17" y2="5" />
        <line x1="3" y1="9" x2="17" y2="9" />
        <line x1="3" y1="13" x2="17" y2="13" />
        <circle cx="11.5" cy="9" r="1.8" fill="#131722" />
        <line x1="3" y1="16.5" x2="17" y2="16.5" />
      </svg>
    ),
  },
  {
    // Long Position (horizontal levels with L)
    id: 'long',
    icon: (
      <svg viewBox="0 0 20 20" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
        <line x1="3" y1="5.5" x2="17" y2="5.5" stroke="#089981" />
        <line x1="3" y1="14.5" x2="17" y2="14.5" stroke="#F23645" />
        <text x="10" y="12.6" textAnchor="middle" fill="#089981" stroke="none" fontSize="8.5" fontWeight="800" fontFamily="ui-sans-serif, system-ui">
          L
        </text>
      </svg>
    ),
  },
  {
    // Rectangle / Zone Box with corner handles
    id: 'rect',
    icon: (
      <svg viewBox="0 0 20 20" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
        <rect x="4.5" y="4.5" width="11" height="11" rx="0.5" />
        <circle cx="4.5" cy="4.5" r="1.3" fill="#131722" />
        <circle cx="15.5" cy="4.5" r="1.3" fill="#131722" />
        <circle cx="4.5" cy="15.5" r="1.3" fill="#131722" />
        <circle cx="15.5" cy="15.5" r="1.3" fill="#131722" />
      </svg>
    ),
  },
  {
    // Elliott / ABC Wave
    id: 'abc',
    icon: (
      <svg viewBox="0 0 20 20" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="3.5,14 7.5,9.5 11.5,14.5 16,8" />
        <circle cx="3.5" cy="14" r="1.2" fill="#131722" />
        <circle cx="7.5" cy="9.5" r="1.2" fill="#131722" />
        <circle cx="11.5" cy="14.5" r="1.2" fill="#131722" />
        <circle cx="16" cy="8" r="1.2" fill="#131722" />
        <text x="6.5" y="6.8" textAnchor="middle" fill="currentColor" stroke="none" fontSize="5.5" fontWeight="700">A</text>
        <text x="15.5" y="5.5" textAnchor="middle" fill="currentColor" stroke="none" fontSize="5.5" fontWeight="700">C</text>
      </svg>
    ),
  },
  {
    // Text Note (T)
    id: 'text',
    icon: (
      <svg viewBox="0 0 20 20" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <path d="M4.5 5.5V4h11v1.5" />
        <line x1="10" y1="4" x2="10" y2="16" />
        <line x1="7.5" y1="16" x2="12.5" y2="16" />
      </svg>
    ),
  },
  {
    // Short Position (horizontal levels with S)
    id: 'short',
    icon: (
      <svg viewBox="0 0 20 20" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round">
        <line x1="3" y1="5.5" x2="17" y2="5.5" stroke="#F23645" />
        <line x1="3" y1="14.5" x2="17" y2="14.5" stroke="#089981" />
        <text x="10" y="12.6" textAnchor="middle" fill="#F23645" stroke="none" fontSize="8.5" fontWeight="800" fontFamily="ui-sans-serif, system-ui">
          S
        </text>
      </svg>
    ),
  },
  {
    // Ray / Extended Trendline
    id: 'ray',
    icon: (
      <svg viewBox="0 0 20 20" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round">
        <circle cx="4.5" cy="14.5" r="1.9" />
        <line x1="6" y1="13" x2="16" y2="4.5" />
        <circle cx="11.5" cy="8.3" r="1.4" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  { id: 'hline', icon: <Minus className="w-[17px] h-[17px]" /> },
  {
    id: 'vline',
    icon: (
      <svg viewBox="0 0 16 16" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.5">
        <line x1="8" y1="2" x2="8" y2="14" strokeLinecap="round" strokeDasharray="2 2" />
        <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  { id: 'measure', icon: <Ruler className="w-4 h-4" /> },
  { id: 'cursor', icon: <MousePointer2 className="w-4 h-4" /> },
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
  const dockRef = useRef<HTMLElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const raw = localStorage.getItem('savannah_draw_dock_pos');
      if (raw) {
        const parsed = JSON.parse(raw) as { x?: number; y?: number };
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return { x: parsed.x, y: parsed.y };
        }
      }
    } catch {
      // ignore storage errors
    }
    return { x: 6, y: 108 };
  });

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = pos.x;
    const origY = pos.y;
    const parentRect = dockRef.current?.parentElement?.getBoundingClientRect();
    const dockRect = dockRef.current?.getBoundingClientRect();
    const maxX = parentRect && dockRect ? Math.max(6, parentRect.width - dockRect.width - 62) : 260;
    const maxY = parentRect && dockRect ? Math.max(10, parentRect.height - Math.min(dockRect.height, 260) - 24) : 260;
    let latest = { x: origX, y: origY };

    const onMove = (ev: PointerEvent) => {
      const nx = Math.max(4, Math.min(maxX, origX + (ev.clientX - startX)));
      const ny = Math.max(4, Math.min(maxY, origY + (ev.clientY - startY)));
      latest = { x: Math.round(nx), y: Math.round(ny) };
      setPos(latest);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      try {
        localStorage.setItem('savannah_draw_dock_pos', JSON.stringify(latest));
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const nextColorIdx = (DRAWING_COLORS.indexOf(color) + 1) % DRAWING_COLORS.length;
  const nextColor = DRAWING_COLORS[nextColorIdx];

  return (
    <aside
      ref={dockRef}
      aria-label="Drawing Favorites"
      style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
      className="absolute top-0 left-0 z-30 w-[38px] max-h-[calc(100%-36px)] rounded-2xl bg-[#131722]/90 border border-white/[0.1] backdrop-blur-md flex flex-col items-center pb-1.5 overflow-y-auto no-scrollbar shadow-[0_10px_28px_rgba(0,0,0,0.65)]"
    >
      {/* 6-dot drag grip handle matching TradingView favorites dock */}
      <div
        onPointerDown={handleDragStart}
        title="Drag toolbar"
        aria-label="Drag drawing toolbar"
        className="w-full h-6 shrink-0 flex items-center justify-center text-zinc-400 hover:text-white cursor-grab active:cursor-grabbing touch-none border-b border-white/[0.06] mb-0.5"
      >
        <GripHorizontal className="w-4 h-4" />
      </div>

      <div className="flex flex-col items-center gap-0.5 w-full px-1">
        {TOOL_BUTTONS.map((btn) => {
          const active = activeTool === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={() => onSelectTool(active && btn.id !== 'cursor' ? 'cursor' : btn.id)}
              title={TOOL_META[btn.id].label}
              aria-label={TOOL_META[btn.id].label}
              className={`w-[30px] h-[30px] shrink-0 rounded-lg flex items-center justify-center transition ${
                active
                  ? 'bg-[#2962FF] text-white shadow-sm'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              {btn.icon}
            </button>
          );
        })}

        <div className="w-5 h-px bg-white/10 my-0.5 shrink-0" />

        <button
          type="button"
          onClick={onCycleColor}
          title="Color (tap to switch)"
          aria-label="Switch drawing color"
          className="w-[30px] h-[28px] shrink-0 rounded-lg flex items-center justify-center hover:bg-white/10 transition"
        >
          <span
            className="w-3.5 h-3.5 rounded-full border-2 border-white/70"
            style={{ backgroundColor: color, boxShadow: `0 0 0 1px ${nextColor}40` }}
          />
        </button>

        <button
          type="button"
          disabled={drawingCount === 0}
          onClick={onUndo}
          title="Undo last drawing"
          aria-label="Undo last drawing"
          className="w-[30px] h-[28px] shrink-0 rounded-lg flex items-center justify-center text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-30 transition"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          disabled={drawingCount === 0}
          onClick={onClearAll}
          title="Clear all drawings"
          aria-label="Clear all drawings"
          className="w-[30px] h-[28px] shrink-0 rounded-lg flex items-center justify-center text-zinc-400 hover:bg-[#F23645]/20 hover:text-[#F23645] disabled:opacity-30 transition"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onClose}
          title="Hide toolbar"
          aria-label="Hide drawing toolbar"
          className="w-[30px] h-[26px] shrink-0 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-white/10 hover:text-white transition"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};
