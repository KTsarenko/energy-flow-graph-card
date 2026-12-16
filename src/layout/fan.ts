import type { CurveMode, FanSide } from '../core/types';
import type { Box, LayoutResult, Point, Route, Side } from './types';

/**
 * Віяло споживачів: від вузла розходяться лінії до списку (іконка, назва, значення).
 * Це чиста геометрія: вона бачить лише розташування вузлів і кількість рядків, не значення сенсорів.
 * Віяло не змінює розташування вузлів: сторона `auto` обирається там, де вільно, а полотно
 * розширюється й зсувається, якщо віяло виходить за його межі.
 */
export const FAN = {
  /** відстань хаб → якір для сторін left/right і top/bottom */
  DIST_H: 96,
  DIST_V: 72,
  /** крок рядків (left/right) і колонок (top/bottom) */
  ROW_H: 30,
  COL_W: 104,
  ICON: 26,
  GAP: 8,
  NAME_W: 104,
  VAL_W: 64,
  /** висота підпису (назва + значення) під/над іконкою для top/bottom */
  TEXT_V: 36,
  /** відступ від краю полотна */
  PAD: 16,
  /** мінімальний зазор до сусідніх вузлів і віял */
  CLEAR: 6,
} as const;

/** Розміри одного елемента: звичайний рядок або дворядковий (кільце, додаткові значення). */
const metrics = (rich?: boolean, textW?: number) => {
  const icon = rich ? 34 : FAN.ICON;
  const maxRowW = rich ? 232 : FAN.ICON + FAN.GAP + FAN.NAME_W + FAN.GAP + FAN.VAL_W;
  const colW = rich ? 148 : FAN.COL_W;
  return {
    icon, colW,
    rowH: rich ? 46 : FAN.ROW_H,
    rowW: textW == null ? maxRowW : Math.min(maxRowW, icon + FAN.GAP + textW),
    vItemW: colW - 8,
    vItemH: icon + 2 + FAN.TEXT_V,
  };
};

export interface FanRequest {
  nodeId: string;
  nodeType: string;
  side: FanSide;
  /** кількість рядків (разом із «Other») */
  count: number;
  /** дворядкові елементи: кільце частки та/або додаткові значення */
  rich?: boolean;
  /** виміряна ширина тексту найширшого елемента, px; без неї резервується максимум (left/right) */
  textW?: number;
}

export interface FanPlacement {
  nodeId: string;
  side: Side;
  rich?: boolean;
  textW?: number;
  /** точка на краю вузла, з якої розходяться лінії */
  hub: Point;
  /** центр іконки кожного споживача */
  anchors: Point[];
  /** охоплююча рамка (лінії, іконки, підписи) */
  rect: Box;
}

const outward = (s: Side): [number, number] =>
  s === 'right' ? [1, 0] : s === 'left' ? [-1, 0] : s === 'top' ? [0, -1] : [0, 1];

/** Рамка елемента списку (іконка + підпис) навколо якоря. */
export function fanItemBox(side: Side, a: Point, rich?: boolean, textW?: number): Box {
  const { icon, rowW, vItemW, vItemH } = metrics(rich, textW);
  switch (side) {
    case 'right': return { x: a.x - icon / 2, y: a.y - icon / 2, w: rowW, h: icon };
    case 'left': return { x: a.x + icon / 2 - rowW, y: a.y - icon / 2, w: rowW, h: icon };
    case 'bottom': return { x: a.x - vItemW / 2, y: a.y - icon / 2, w: vItemW, h: vItemH };
    default: return { x: a.x - vItemW / 2, y: a.y + icon / 2 - vItemH, w: vItemW, h: vItemH };
  }
}

/**
 * Лінія від хаба до якоря у тій самій формі, що й лінії між вузлами. `smooth`: S-крива з дотичними
 * вздовж осі виходу; `orthogonal`: злам посередині вздовж цієї осі, спільний для всього віяла.
 */
export function fanPath(f: FanPlacement, i: number, mode: CurveMode): string {
  const a = f.anchors[i];
  const h = f.hub;
  if (mode === 'straight') return `M${h.x} ${h.y} L${a.x} ${a.y}`;
  const [ox, oy] = outward(f.side);
  if (mode === 'orthogonal') {
    if (a.x === h.x || a.y === h.y) return `M${h.x} ${h.y} L${a.x} ${a.y}`;
    if (ox !== 0) {
      const x = (h.x + a.x) / 2;
      return `M${h.x} ${h.y} L${x} ${h.y} L${x} ${a.y} L${a.x} ${a.y}`;
    }
    const y = (h.y + a.y) / 2;
    return `M${h.x} ${h.y} L${h.x} ${y} L${a.x} ${y} L${a.x} ${a.y}`;
  }
  const span = ox !== 0 ? Math.abs(a.x - f.hub.x) : Math.abs(a.y - f.hub.y);
  const k = Math.max(24, span * 0.5);
  return `M${f.hub.x} ${f.hub.y} C${f.hub.x + ox * k} ${f.hub.y + oy * k} ${a.x - ox * k} ${a.y - oy * k} ${a.x} ${a.y}`;
}

/** Приблизна довжина лінії `fanPath` для швидкості анімації. */
export function fanPathLength(f: FanPlacement, i: number, mode: CurveMode): number {
  const dx = f.anchors[i].x - f.hub.x;
  const dy = f.anchors[i].y - f.hub.y;
  if (mode === 'orthogonal') return Math.abs(dx) + Math.abs(dy);
  return Math.hypot(dx, dy) * (mode === 'smooth' ? 1.15 : 1);
}

function build(nodeId: string, box: Box, side: Side, n: number, rich?: boolean, textW?: number): FanPlacement {
  const { rowH, colW } = metrics(rich);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const offsets = Array.from({ length: n }, (_, i) => i - (n - 1) / 2);
  let hub: Point;
  let anchors: Point[];
  if (side === 'right' || side === 'left') {
    const s = side === 'right' ? 1 : -1;
    hub = { x: s === 1 ? box.x + box.w : box.x, y: cy };
    anchors = offsets.map((k) => ({ x: hub.x + s * FAN.DIST_H, y: cy + k * rowH }));
  } else {
    const s = side === 'bottom' ? 1 : -1;
    hub = { x: cx, y: s === 1 ? box.y + box.h : box.y };
    anchors = offsets.map((k) => ({ x: cx + k * colW, y: hub.y + s * FAN.DIST_V }));
  }
  const boxes = [{ x: hub.x, y: hub.y, w: 0, h: 0 }, ...anchors.map((a) => fanItemBox(side, a, rich, textW))];
  const x1 = Math.min(...boxes.map((b) => b.x));
  const y1 = Math.min(...boxes.map((b) => b.y));
  const x2 = Math.max(...boxes.map((b) => b.x + b.w));
  const y2 = Math.max(...boxes.map((b) => b.y + b.h));
  return { nodeId, side, ...(rich ? { rich } : {}), ...(textW != null ? { textW } : {}), hub, anchors, rect: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } };
}

/** Порядок перевірки сторін для `auto`: куди віяло природно «дивиться» з цього вузла. */
function candidateOrder(type: string, box: Box, centerX: number): Side[] {
  switch (type) {
    case 'direct_load': return ['bottom', 'left', 'top', 'right'];
    case 'solar': return ['top', 'right', 'left', 'bottom'];
    case 'battery': return ['bottom', 'right', 'left', 'top'];
    default:
      return box.x + box.w / 2 > centerX
        ? ['right', 'bottom', 'top', 'left']
        : ['left', 'bottom', 'top', 'right'];
  }
}

const inflate = (b: Box, m: number): Box => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });

function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

const shiftBox = (b: Box, dx: number, dy: number): Box => ({ ...b, x: b.x + dx, y: b.y + dy });
const shiftPt = (p: Point, dx: number, dy: number): Point => ({ x: p.x + dx, y: p.y + dy });

/**
 * Розставляє віяла навколо вузлів. Явна `side` береться як є; `auto` обирає першу сторону без накладань
 * на сусідні вузли й уже розставлені віяла (інакше ту, де накладання найменше).
 * Повертає layout, зсунутий і розширений так, щоб усі віяла лишились у межах полотна.
 */
export function placeFans(layout: LayoutResult, reqs: FanRequest[]): { layout: LayoutResult; fans: FanPlacement[] } {
  const live = reqs.filter((r) => r.count > 0 && layout.boxes[r.nodeId]);
  if (!live.length) return { layout, fans: [] };

  const centerX = layout.width / 2;
  const placed: FanPlacement[] = [];
  for (const r of live) {
    const box = layout.boxes[r.nodeId];
    const sides: Side[] = r.side === 'auto' ? candidateOrder(r.nodeType, box, centerX) : [r.side];
    const obstacles = [
      ...Object.entries(layout.boxes).filter(([id]) => id !== r.nodeId).map(([, b]) => b),
      ...placed.map((p) => p.rect),
    ].map((b) => inflate(b, FAN.CLEAR));

    let best: FanPlacement | undefined;
    let bestScore = Infinity;
    for (const s of sides) {
      const cand = build(r.nodeId, box, s, r.count, r.rich, r.textW);
      const score = obstacles.reduce((sum, o) => sum + overlapArea(cand.rect, o), 0);
      if (score < bestScore) { best = cand; bestScore = score; }
      if (score === 0) break;
    }
    placed.push(best!);
  }

  const minX = Math.min(...placed.map((p) => p.rect.x));
  const minY = Math.min(...placed.map((p) => p.rect.y));
  const dx = Math.max(0, FAN.PAD - minX);
  const dy = Math.max(0, FAN.PAD - minY);
  const maxX = Math.max(...placed.map((p) => p.rect.x + p.rect.w)) + dx;
  const maxY = Math.max(...placed.map((p) => p.rect.y + p.rect.h)) + dy;

  const boxes: Record<string, Box> = {};
  for (const [id, b] of Object.entries(layout.boxes)) boxes[id] = shiftBox(b, dx, dy);
  const routes: Route[] = layout.routes.map((r) => ({ ...r, points: r.points.map((p) => shiftPt(p, dx, dy)) }));
  const fans: FanPlacement[] = placed.map((p) => ({
    ...p, hub: shiftPt(p.hub, dx, dy), anchors: p.anchors.map((a) => shiftPt(a, dx, dy)), rect: shiftBox(p.rect, dx, dy),
  }));

  return {
    layout: {
      width: Math.max(layout.width + dx, maxX + FAN.PAD),
      height: Math.max(layout.height + dy, maxY + FAN.PAD),
      boxes, routes,
    },
    fans,
  };
}
