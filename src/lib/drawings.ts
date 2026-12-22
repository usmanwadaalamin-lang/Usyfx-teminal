export type DrawingToolType =
  | 'cursor'
  | 'infoline'
  | 'trendline'
  | 'ray'
  | 'hline'
  | 'hray'
  | 'vline'
  | 'fib'
  | 'rect'
  | 'abc'
  | 'long'
  | 'short'
  | 'measure'
  | 'text';

export interface DrawingPoint {
  time: number;
  price: number;
}

export interface ChartDrawing {
  id: string;
  tool: Exclude<DrawingToolType, 'cursor'>;
  points: DrawingPoint[];
  color: string;
  text?: string;
  slPrice?: number;
}

export const DRAWING_COLORS = [
  '#2962FF', // TradingView Blue
  '#089981', // Bullish Teal
  '#F23645', // Bearish Red
  '#F59E0B', // Amber Gold
  '#A855F7', // Purple S/R
  '#E2E8F0', // Crisp White
];

export const FIB_LEVELS = [
  { ratio: 0, color: '#787B86' },
  { ratio: 0.236, color: '#F23645' },
  { ratio: 0.382, color: '#F59E0B' },
  { ratio: 0.5, color: '#089981' },
  { ratio: 0.618, color: '#2962FF' },
  { ratio: 0.786, color: '#A855F7' },
  { ratio: 1, color: '#787B86' },
];

export const TOOL_META: Record<
  DrawingToolType,
  { label: string; pointsNeeded: 0 | 1 | 2 | 3; hint: string }
> = {
  cursor: { label: 'Cursor', pointsNeeded: 0, hint: '' },
  infoline: { label: 'Info Line', pointsNeeded: 2, hint: 'Tap start & end to show pips & bars' },
  trendline: { label: 'Trend Line', pointsNeeded: 2, hint: 'Tap start & end points' },
  ray: { label: 'Extended Ray', pointsNeeded: 2, hint: 'Tap origin & direction' },
  hline: { label: 'Horizontal Line', pointsNeeded: 1, hint: 'Tap chart to place S/R line' },
  hray: { label: 'Horizontal Ray', pointsNeeded: 1, hint: 'Tap chart to start ray' },
  vline: { label: 'Vertical Line', pointsNeeded: 1, hint: 'Tap chart to mark time' },
  fib: { label: 'Fib Retracement', pointsNeeded: 2, hint: 'Tap swing high/low & end' },
  rect: { label: 'Zone / OB Box', pointsNeeded: 2, hint: 'Tap opposite corners of zone' },
  abc: { label: 'ABC Wave', pointsNeeded: 3, hint: 'Tap points A, B, and C' },
  long: { label: 'Long Position', pointsNeeded: 2, hint: 'Tap entry, then TP target' },
  short: { label: 'Short Position', pointsNeeded: 2, hint: 'Tap entry, then TP target' },
  measure: { label: 'Price Ruler', pointsNeeded: 2, hint: 'Tap start & end to measure pips' },
  text: { label: 'Text Note', pointsNeeded: 1, hint: 'Tap chart to add label' },
};

export function createDrawingId(): string {
  return `drw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function loadDrawings(symbol: string): ChartDrawing[] {
  try {
    const raw = localStorage.getItem(`usyfx_drawings_${symbol}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ChartDrawing =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.tool === 'string' &&
        Array.isArray(item.points) &&
        typeof item.color === 'string',
    );
  } catch {
    return [];
  }
}

export function saveDrawings(symbol: string, drawings: ChartDrawing[]): void {
  try {
    localStorage.setItem(`usyfx_drawings_${symbol}`, JSON.stringify(drawings));
  } catch {
    // ignore storage errors
  }
}
