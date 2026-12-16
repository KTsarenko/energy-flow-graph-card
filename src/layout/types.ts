import type { Graph } from '../core/types';

export interface Size { w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }
export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Route {
  connectionId: string;
  /** ортогональна ламана від порту джерела до порту приймача */
  points: Point[];
  fromSide: Side;
  toSide: Side;
}

export interface LayoutOptions {
  /** відстань між колонками (тут проходять вертикальні відрізки ліній) */
  col_gap: number;
  /** відстань між вузлами по вертикалі */
  row_gap: number;
  /** відстань між вузлами в одному ряду (кілька PV/батарей) */
  item_gap: number;
  padding: number;
  /** зсув між лініями, що виходять з однієї сторони вузла */
  lane_spacing: number;
  default_size: Size;
}

export const DEFAULT_LAYOUT_OPTIONS: LayoutOptions = {
  col_gap: 96,
  row_gap: 40,
  item_gap: 24,
  padding: 16,
  lane_spacing: 14,
  default_size: { w: 128, h: 76 },
};

export interface LayoutInput {
  /** уже відфільтрований граф (див. pruneGraph) */
  graph: Graph;
  /** фактичні розміри вузлів (розгорнутий breakdown робить вузол вищим) */
  sizes?: Record<string, Size>;
  options?: Partial<LayoutOptions>;
}

export interface LayoutResult {
  width: number;
  height: number;
  boxes: Record<string, Box>;
  routes: Route[];
}

/** Layout бачить лише структуру й розміри, не значення сенсорів. */
export interface LayoutEngine {
  readonly id: string;
  compute(input: LayoutInput): LayoutResult;
}
