import type { NodeConfig, NodeType } from '../../core/types';
import { routeConnections } from '../router';
import {
  DEFAULT_LAYOUT_OPTIONS,
  type Box, type LayoutEngine, type LayoutInput, type LayoutOptions, type LayoutResult, type Size,
} from '../types';

/**
 * Схема:
 *
 *            [solar...]
 *  [grid][meter] ──► [inverter] ──► [main_load]
 *      │             [battery...]   [backup_load]
 *  [direct_load]
 *
 * Колонки: джерела (grid, meter) │ центр (solar / inverter / battery) │ навантаження.
 * direct_load стоїть під крайньою правою колонкою джерел, тому лінія meter → direct_load
 * є прямою вертикаллю, а розгалуження на inverter йде вправо без перетинів.
 * Вузли типу custom потрапляють у праву колонку після навантажень.
 */
export const inverterCentered: LayoutEngine = {
  id: 'inverter_centered',
  compute(input: LayoutInput): LayoutResult {
    const o: LayoutOptions = { ...DEFAULT_LAYOUT_OPTIONS, ...input.options };
    const size = (id: string): Size => input.sizes?.[id] ?? o.default_size;
    const nodes = input.graph.nodes;
    const of = (...types: NodeType[]) => nodes.filter((n) => types.includes(n.type));

    const grids = of('grid');
    const meters = of('meter');
    const solars = of('solar');
    const inverters = of('inverter');
    const batteries = of('battery');
    const directs = of('direct_load');
    const rights = [...of('main_load'), ...of('backup_load'), ...of('load'), ...of('custom')];

    const boxes: Record<string, Box> = {};
    const colWidth = (list: NodeConfig[]) => Math.max(0, ...list.map((n) => size(n.id).w));
    const stackHeight = (list: NodeConfig[], gap: number) =>
      list.reduce((s, n) => s + size(n.id).h, 0) + gap * Math.max(0, list.length - 1);
    const rowWidth = (list: NodeConfig[]) =>
      list.reduce((s, n) => s + size(n.id).w, 0) + o.item_gap * Math.max(0, list.length - 1);

    /** вузли однієї колонки по центру колонки, зверху вниз від y0 */
    const placeStack = (list: NodeConfig[], colX: number, colW: number, y0: number) => {
      let y = y0;
      for (const n of list) {
        const s = size(n.id);
        boxes[n.id] = { x: colX + (colW - s.w) / 2, y, w: s.w, h: s.h };
        y += s.h + o.row_gap;
      }
    };

    let cursor = 0;

    // 1) колонки джерел; direct_load живе в останній з них
    const sourceCols = [grids, meters].filter((c) => c.length > 0);
    if (sourceCols.length === 0 && directs.length > 0) sourceCols.push([]);
    sourceCols.forEach((col, i) => {
      const isLast = i === sourceCols.length - 1;
      const below = isLast ? directs : [];
      const w = colWidth([...col, ...below]);
      const srcH = stackHeight(col, o.row_gap);
      if (col.length > 0) {
        placeStack(col, cursor, w, -srcH / 2);
        placeStack(below, cursor, w, srcH / 2 + (below.length ? o.row_gap : 0));
      } else {
        placeStack(below, cursor, w, -stackHeight(below, o.row_gap) / 2);
      }
      cursor += w + o.col_gap;
    });

    // 2) центральна колонка: ряд solar зверху, inverter посередині, ряд battery знизу
    if (solars.length + inverters.length + batteries.length > 0) {
      const midW = Math.max(rowWidth(solars), rowWidth(inverters), rowWidth(batteries));
      const rowH = (list: NodeConfig[]) => Math.max(0, ...list.map((n) => size(n.id).h));
      const invH = rowH(inverters);
      const half = inverters.length ? invH / 2 + o.row_gap : o.row_gap / 2;

      const placeRow = (list: NodeConfig[], align: 'top' | 'bottom' | 'center', yRef: number) => {
        let x = cursor + (midW - rowWidth(list)) / 2;
        for (const n of list) {
          const s = size(n.id);
          const y = align === 'top' ? yRef : align === 'bottom' ? yRef - s.h : yRef - s.h / 2;
          boxes[n.id] = { x, y, w: s.w, h: s.h };
          x += s.w + o.item_gap;
        }
      };
      placeRow(inverters, 'center', 0);
      placeRow(solars, 'bottom', -half);
      placeRow(batteries, 'top', half);
      cursor += midW + o.col_gap;
    }

    // 3) права колонка навантажень, центрована відносно inverter
    if (rights.length > 0) {
      const w = colWidth(rights);
      placeStack(rights, cursor, w, -stackHeight(rights, o.row_gap) / 2);
      cursor += w + o.col_gap;
    }

    // 4) нормалізація: зсув у (padding, padding)
    const all = Object.values(boxes);
    if (all.length === 0) return { width: o.padding * 2, height: o.padding * 2, boxes, routes: [] };
    const minX = Math.min(...all.map((b) => b.x));
    const minY = Math.min(...all.map((b) => b.y));
    const maxX = Math.max(...all.map((b) => b.x + b.w));
    const maxY = Math.max(...all.map((b) => b.y + b.h));
    for (const b of all) { b.x += o.padding - minX; b.y += o.padding - minY; }

    const routes = routeConnections(
      boxes,
      input.graph.connections.map((c) => ({ id: c.id, from: c.from, to: c.to })),
      { laneSpacing: o.lane_spacing },
    );

    return {
      width: maxX - minX + o.padding * 2,
      height: maxY - minY + o.padding * 2,
      boxes,
      routes,
    };
  },
};
