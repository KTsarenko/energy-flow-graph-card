import type { CurveMode } from '../core/types';
import type { Point, Route, Side } from '../layout';

/** Вектор «назовні» від сторони вузла. */
const outward = (s: Side): [number, number] =>
  s === 'right' ? [1, 0] : s === 'left' ? [-1, 0] : s === 'top' ? [0, -1] : [0, 1];

const MIN_REACH = 24;
const MAX_REACH = 120;
/** значення на лінії не ставимо, якщо вона коротша */
const MIN_LABEL_LEN = 48;

interface Bezier { s: Point; c1: Point; c2: Point; e: Point }

/**
 * Плавна крива між тими самими портами, що дав router: дотичні перпендикулярні до сторони вузла,
 * виліт контрольної точки дорівнює половині відстані між портами вздовж головної осі (від 24 до 120 px).
 * Порти відсортовані за положенням іншого кінця, тому лінії не перетинаються.
 */
function bezierOf(route: Route): Bezier {
  const s = route.points[0];
  const e = route.points[route.points.length - 1];
  const horizontal = route.fromSide === 'left' || route.fromSide === 'right';
  const span = horizontal ? Math.abs(e.x - s.x) : Math.abs(e.y - s.y);
  const k = Math.min(MAX_REACH, Math.max(MIN_REACH, span * 0.5));
  const [ax, ay] = outward(route.fromSide);
  const [bx, by] = outward(route.toSide);
  return {
    s, e,
    c1: { x: s.x + ax * k, y: s.y + ay * k },
    c2: { x: e.x + bx * k, y: e.y + by * k },
  };
}

/** Атрибут `d` для SVG-лінії; порти (початок і кінець) однакові для всіх режимів. */
export function linePath(route: Route, mode: CurveMode): string {
  const pts = route.points;
  const s = pts[0];
  const e = pts[pts.length - 1];
  if (mode === 'straight') return `M${s.x} ${s.y} L${e.x} ${e.y}`;
  if (mode === 'smooth') {
    const b = bezierOf(route);
    return `M${b.s.x} ${b.s.y} C${b.c1.x} ${b.c1.y} ${b.c2.x} ${b.c2.y} ${b.e.x} ${b.e.y}`;
  }
  return pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
}

/** Точка, де ставимо значення потужності; null, якщо лінія закоротка. */
export function labelPoint(route: Route, mode: CurveMode): Point | null {
  const pts = route.points;
  if (mode === 'orthogonal') {
    let best: [Point, Point] | null = null;
    let bestLen = 0;
    for (let i = 1; i < pts.length; i++) {
      const len = Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
      if (len > bestLen) { bestLen = len; best = [pts[i - 1], pts[i]]; }
    }
    if (!best || bestLen < MIN_LABEL_LEN) return null;
    return { x: (best[0].x + best[1].x) / 2, y: (best[0].y + best[1].y) / 2 };
  }
  const s = pts[0];
  const e = pts[pts.length - 1];
  if (Math.abs(e.x - s.x) + Math.abs(e.y - s.y) < MIN_LABEL_LEN) return null;
  if (mode === 'straight') return { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 };
  const b = bezierOf(route);
  // t = 0.5 для кубічної кривої Безьє
  return {
    x: (b.s.x + 3 * b.c1.x + 3 * b.c2.x + b.e.x) / 8,
    y: (b.s.y + 3 * b.c1.y + 3 * b.c2.y + b.e.y) / 8,
  };
}
