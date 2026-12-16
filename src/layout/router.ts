import type { Box, Point, Route, Side } from './types';

export interface RouteRequest { id: string; from: string; to: string }
export interface RouterOptions { laneSpacing: number }

const cx = (b: Box) => b.x + b.w / 2;
const cy = (b: Box) => b.y + b.h / 2;
const isH = (s: Side) => s === 'left' || s === 'right';
const EPS = 0.5;

interface Plan {
  req: RouteRequest;
  a: Box; b: Box;
  fromSide: Side; toSide: Side;
  start: Point; end: Point;
}

/** Горизонтальний розділ має пріоритет; інакше з'єднуємо верх/низ. */
function chooseSides(a: Box, b: Box): [Side, Side] {
  if (b.x >= a.x + a.w) return ['right', 'left'];
  if (b.x + b.w <= a.x) return ['left', 'right'];
  return cy(b) >= cy(a) ? ['bottom', 'top'] : ['top', 'bottom'];
}

function portPoint(box: Box, side: Side, offset: number): Point {
  switch (side) {
    case 'left': return { x: box.x, y: cy(box) + offset };
    case 'right': return { x: box.x + box.w, y: cy(box) + offset };
    case 'top': return { x: cx(box) + offset, y: box.y };
    default: return { x: cx(box) + offset, y: box.y + box.h };
  }
}

/**
 * Ортогональна маршрутизація:
 *  1) сторони за відносним положенням вузлів;
 *  2) порти на кожній стороні розсуваються й сортуються за положенням «іншого кінця»
 *     (так лінії з одного порту не накладаються і не перехрещуються);
 *  3) вертикальні (горизонтальні) відрізки Z-ліній отримують окремі «доріжки» в каналі між колонками.
 */
export function routeConnections(
  boxes: Record<string, Box>,
  requests: RouteRequest[],
  opts: RouterOptions,
): Route[] {
  const plans: Plan[] = [];
  for (const req of requests) {
    const a = boxes[req.from];
    const b = boxes[req.to];
    if (!a || !b) continue;
    const [fromSide, toSide] = chooseSides(a, b);
    plans.push({ req, a, b, fromSide, toSide, start: { x: 0, y: 0 }, end: { x: 0, y: 0 } });
  }

  assignPorts(plans, opts.laneSpacing);
  const mids = assignLanes(plans, Object.values(boxes));

  return plans.map((p, i) => {
    const pts = buildPoints(p, mids.get(i));
    return { connectionId: p.req.id, points: dedupe(pts), fromSide: p.fromSide, toSide: p.toSide };
  });
}

function assignPorts(plans: Plan[], laneSpacing: number): void {
  type Entry = { plan: number; end: 'from' | 'to'; other: number };
  const ports = new Map<string, Entry[]>();
  const add = (key: string, e: Entry) => {
    const list = ports.get(key);
    if (list) list.push(e); else ports.set(key, [e]);
  };

  plans.forEach((p, i) => {
    add(`${p.req.from}:${p.fromSide}`, { plan: i, end: 'from', other: isH(p.fromSide) ? cy(p.b) : cx(p.b) });
    add(`${p.req.to}:${p.toSide}`, { plan: i, end: 'to', other: isH(p.toSide) ? cy(p.a) : cx(p.a) });
  });

  for (const [key, list] of ports) {
    list.sort((x, y) => x.other - y.other || x.plan - y.plan);
    const side = key.slice(key.lastIndexOf(':') + 1) as Side;
    const n = list.length;
    list.forEach((e, idx) => {
      const p = plans[e.plan];
      const box = e.end === 'from' ? p.a : p.b;
      const len = isH(side) ? box.h : box.w;
      const margin = Math.min(12, len * 0.15);
      const spacing = n > 1 ? Math.min(laneSpacing, (len - 2 * margin) / (n - 1)) : 0;
      const pt = portPoint(box, side, (idx - (n - 1) / 2) * spacing);
      if (e.end === 'from') p.start = pt; else p.end = pt;
    });
  }
}

/** Повертає координату «доріжки» (x для горизонтального руху, y для вертикального) для ліній із зламом. */
function assignLanes(plans: Plan[], all: Box[]): Map<number, number> {
  type Item = { idx: number; cross1: number; cross2: number };
  const groups = new Map<string, { p0: number; wall: number; s: 1 | -1; items: Item[]; start: number[] }>();

  plans.forEach((p, idx) => {
    const horizontal = isH(p.fromSide);
    const cross1 = horizontal ? p.start.y : p.start.x;
    const cross2 = horizontal ? p.end.y : p.end.x;
    if (Math.abs(cross1 - cross2) < EPS) return; // пряма лінія без зламу

    const s: 1 | -1 = p.fromSide === 'right' || p.fromSide === 'bottom' ? 1 : -1;
    const start = horizontal ? p.start.x : p.start.y;
    const end = horizontal ? p.end.x : p.end.y;

    // найближча «стіна»: край найближчого вузла далі по ходу руху
    let wall = end;
    for (const bx of all) {
      const near = horizontal ? (s === 1 ? bx.x : bx.x + bx.w) : (s === 1 ? bx.y : bx.y + bx.h);
      if (s === 1 && near >= start + EPS && near < wall) wall = near;
      if (s === -1 && near <= start - EPS && near > wall) wall = near;
    }

    const key = `${horizontal ? 'h' : 'v'}|${s}|${Math.round(wall)}`;
    let g = groups.get(key);
    if (!g) { g = { p0: start, wall, s, items: [], start: [] }; groups.set(key, g); }
    g.p0 = s === 1 ? Math.max(g.p0, start) : Math.min(g.p0, start);
    g.items.push({ idx, cross1, cross2 });
  });

  const result = new Map<number, number>();
  for (const g of groups.values()) {
    // порядок «від джерела до цілі»: спершу лінії з додатним поперечним напрямом
    // (чим нижчий/правіший порт, тим ближче до джерела), потім із від'ємним
    const pos = g.items.filter((i) => i.cross2 > i.cross1).sort((a, b) => b.cross1 - a.cross1);
    const neg = g.items.filter((i) => i.cross2 < i.cross1).sort((a, b) => a.cross1 - b.cross1);
    const ordered = [...pos, ...neg];
    const n = ordered.length;
    ordered.forEach((it, k) => {
      const span = g.wall - g.p0;
      const lane = Math.abs(span) < 2 ? g.p0 + (g.s * 4) : g.p0 + (span * (k + 1)) / (n + 1);
      result.set(it.idx, lane);
    });
  }
  return result;
}

function buildPoints(p: Plan, lane: number | undefined): Point[] {
  const { start, end } = p;
  if (lane === undefined) {
    // пряма лінія: вирівнюємо кінець по поперечній осі
    return isH(p.fromSide)
      ? [start, { x: end.x, y: start.y }]
      : [start, { x: start.x, y: end.y }];
  }
  return isH(p.fromSide)
    ? [start, { x: lane, y: start.y }, { x: lane, y: end.y }, end]
    : [start, { x: start.x, y: lane }, { x: end.x, y: lane }, end];
}

function dedupe(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const pt of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - pt.x) < 1e-6 && Math.abs(last.y - pt.y) < 1e-6) continue;
    out.push(pt);
  }
  return out;
}
