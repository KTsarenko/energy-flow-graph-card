import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/core/normalize';
import { pruneGraph } from '../src/core/graph';
import { getLayout } from '../src/layout';
import type { Box, LayoutResult, Point, Route } from '../src/layout';

const userCase = () => normalizeConfig({
  layout: 'inverter_centered',
  entities: {
    meter: { entity: 'sensor.grid_meter_power' },
    direct_load: { entity: 'sensor.direct_load_power' },
    inverter: { entity: 'sensor.inverter_input_power' },
    solar: { entity: 'sensor.pv_power' },
    battery: { entity: 'sensor.battery_power' },
    main_load: { entity: 'sensor.main_load_power' },
    backup_load: { entity: 'sensor.backup_load_power' },
  },
  connections: [
    { from: 'meter', to: 'direct_load' },
    { from: 'meter', to: 'inverter' },
    { from: 'solar', to: 'inverter' },
    { from: 'battery', to: 'inverter' },
    { from: 'inverter', to: 'main_load' },
    { from: 'inverter', to: 'backup_load' },
  ],
});

const layout = (graph = userCase(), sizes?: Record<string, { w: number; h: number }>) =>
  getLayout('inverter_centered').compute({ graph, sizes });

type Seg = { a: Point; b: Point };
const segs = (r: Route): Seg[] => r.points.slice(1).map((p, i) => ({ a: r.points[i], b: p }));
const horiz = (s: Seg) => Math.abs(s.a.y - s.b.y) < 1e-6;
const vert = (s: Seg) => Math.abs(s.a.x - s.b.x) < 1e-6;
const lo = (a: number, b: number) => Math.min(a, b);
const hi = (a: number, b: number) => Math.max(a, b);

/** перетин чи накладання відрізків різних ліній */
function conflict(s: Seg, t: Seg): boolean {
  if (horiz(s) && vert(t)) return cross(s, t);
  if (vert(s) && horiz(t)) return cross(t, s);
  if (horiz(s) && horiz(t)) {
    return Math.abs(s.a.y - t.a.y) < 1e-6 &&
      Math.min(hi(s.a.x, s.b.x), hi(t.a.x, t.b.x)) - Math.max(lo(s.a.x, s.b.x), lo(t.a.x, t.b.x)) > 1e-6;
  }
  return Math.abs(s.a.x - t.a.x) < 1e-6 &&
    Math.min(hi(s.a.y, s.b.y), hi(t.a.y, t.b.y)) - Math.max(lo(s.a.y, s.b.y), lo(t.a.y, t.b.y)) > 1e-6;
}
function cross(h: Seg, v: Seg): boolean {
  const x = v.a.x, y = h.a.y;
  return x > lo(h.a.x, h.b.x) + 1e-6 && x < hi(h.a.x, h.b.x) - 1e-6 &&
         y > lo(v.a.y, v.b.y) + 1e-6 && y < hi(v.a.y, v.b.y) - 1e-6;
}

function expectNoConflicts(res: LayoutResult) {
  for (let i = 0; i < res.routes.length; i++) {
    for (let j = i + 1; j < res.routes.length; j++) {
      for (const s of segs(res.routes[i])) {
        for (const t of segs(res.routes[j])) {
          expect(conflict(s, t), `${res.routes[i].connectionId} × ${res.routes[j].connectionId}`).toBe(false);
        }
      }
    }
  }
}

function expectOrthogonalAndAttached(res: LayoutResult, graph = userCase()) {
  for (const r of res.routes) {
    for (const s of segs(r)) expect(horiz(s) || vert(s), r.connectionId).toBe(true);
    const c = graph.connections.find((x) => x.id === r.connectionId)!;
    const on = (p: Point, b: Box) =>
      p.x >= b.x - 1e-6 && p.x <= b.x + b.w + 1e-6 && p.y >= b.y - 1e-6 && p.y <= b.y + b.h + 1e-6;
    expect(on(r.points[0], res.boxes[c.from])).toBe(true);
    expect(on(r.points[r.points.length - 1], res.boxes[c.to])).toBe(true);
  }
}

function overlap(a: Box, b: Box) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe('inverter_centered: ваш кейс', () => {
  const res = layout();
  const b = res.boxes;

  it('розташування вузлів за схемою', () => {
    expect(b.meter.x + b.meter.w).toBeLessThan(b.inverter.x);          // meter ліворуч
    expect(b.solar.y + b.solar.h).toBeLessThan(b.inverter.y);          // PV зверху
    expect(b.battery.y).toBeGreaterThan(b.inverter.y + b.inverter.h);  // battery знизу
    expect(b.inverter.x + b.inverter.w).toBeLessThan(b.main_load.x);   // навантаження праворуч
    expect(b.main_load.x).toBeCloseTo(b.backup_load.x);
    expect(b.main_load.y).toBeLessThan(b.backup_load.y);
    expect(b.direct_load.y).toBeGreaterThan(b.meter.y + b.meter.h);    // direct_load під meter
    expect(b.direct_load.x).toBeCloseTo(b.meter.x);
  });

  it('inverter, solar і battery на одній вертикалі; meter на одному рівні з inverter', () => {
    const c = (x: Box) => x.x + x.w / 2;
    expect(c(b.solar)).toBeCloseTo(c(b.inverter));
    expect(c(b.battery)).toBeCloseTo(c(b.inverter));
    expect(b.meter.y + b.meter.h / 2).toBeCloseTo(b.inverter.y + b.inverter.h / 2);
  });

  it('жодні два вузли не перекриваються, усе в межах полотна', () => {
    const list = Object.values(b);
    for (let i = 0; i < list.length; i++) {
      expect(list[i].x).toBeGreaterThanOrEqual(0);
      expect(list[i].y).toBeGreaterThanOrEqual(0);
      expect(list[i].x + list[i].w).toBeLessThanOrEqual(res.width);
      expect(list[i].y + list[i].h).toBeLessThanOrEqual(res.height);
      for (let j = i + 1; j < list.length; j++) expect(overlap(list[i], list[j])).toBe(false);
    }
  });

  it('лінії ортогональні, починаються й закінчуються на вузлах', () => {
    expectOrthogonalAndAttached(res);
  });

  it('прямі лінії там, де вузли вирівняні', () => {
    const pts = (id: string) => res.routes.find((r) => r.connectionId === id)!.points;
    expect(pts('meter->inverter')).toHaveLength(2);
    expect(pts('meter->direct_load')).toHaveLength(2);
    expect(pts('solar->inverter')).toHaveLength(2);
    expect(pts('battery->inverter')).toHaveLength(2);
    expect(pts('inverter->main_load').length).toBeGreaterThan(2);
  });

  it('жодних перетинів і накладань ліній', () => {
    expectNoConflicts(res);
  });
});

describe('inverter_centered: адаптація', () => {
  it('ховання direct_load стискає схему й лишає лінії чистими', () => {
    const g = pruneGraph(userCase(), new Set(['direct_load']));
    const res = layout(g);
    expect(res.boxes.direct_load).toBeUndefined();
    expect(res.routes.map((r) => r.connectionId)).not.toContain('meter->direct_load');
    expectOrthogonalAndAttached(res, g);
    expectNoConflicts(res);
  });

  it('розгорнутий breakdown збільшує висоту без перекриттів і перетинів', () => {
    const sizes = {
      direct_load: { w: 150, h: 230 },
      main_load: { w: 150, h: 260 },
      backup_load: { w: 150, h: 180 },
    };
    const small = layout();
    const big = layout(userCase(), sizes);
    expect(big.height).toBeGreaterThan(small.height);
    const list = Object.values(big.boxes);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) expect(overlap(list[i], list[j])).toBe(false);
    }
    expectOrthogonalAndAttached(big);
    expectNoConflicts(big);
  });

  it('кілька PV і батарей у ряд, довільна кількість навантажень праворуч', () => {
    const g = normalizeConfig({
      entities: {
        meter: { entity: 'sensor.m' }, inverter: { entity: 'sensor.i' },
        pv1: { type: 'solar', entity: 'sensor.p1' }, pv2: { type: 'solar', entity: 'sensor.p2' },
        bat1: { type: 'battery', entity: 'sensor.b1' }, bat2: { type: 'battery', entity: 'sensor.b2' },
        main_load: { entity: 'sensor.l1' }, backup_load: { entity: 'sensor.l2' },
        ev: { type: 'load', entity: 'sensor.ev' }, pump: { type: 'load', entity: 'sensor.hp' },
        panel: { type: 'custom', label: 'Panel' },
      },
      connections: [
        { from: 'meter', to: 'inverter' },
        { from: 'pv1', to: 'inverter' }, { from: 'pv2', to: 'inverter' },
        { from: 'bat1', to: 'inverter' }, { from: 'bat2', to: 'inverter' },
        { from: 'inverter', to: 'main_load' }, { from: 'inverter', to: 'backup_load' },
        { from: 'inverter', to: 'ev' }, { from: 'inverter', to: 'pump' }, { from: 'inverter', to: 'panel' },
      ],
    });
    const res = layout(g);
    expectOrthogonalAndAttached(res, g);
    expectNoConflicts(res);
    const list = Object.values(res.boxes);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) expect(overlap(list[i], list[j])).toBe(false);
    }
  });

  it('є grid і meter: дві колонки джерел, direct_load під meter', () => {
    const g = normalizeConfig({
      entities: {
        grid: { entity: 'sensor.g' }, meter: { entity: 'sensor.m' },
        direct_load: { entity: 'sensor.d' }, inverter: { entity: 'sensor.i' },
        main_load: { entity: 'sensor.l' },
      },
      connections: [
        { from: 'grid', to: 'meter' }, { from: 'meter', to: 'direct_load' },
        { from: 'meter', to: 'inverter' }, { from: 'inverter', to: 'main_load' },
      ],
    });
    const res = layout(g);
    expect(res.boxes.grid.x).toBeLessThan(res.boxes.meter.x);
    expect(res.boxes.direct_load.x).toBeCloseTo(res.boxes.meter.x);
    expectOrthogonalAndAttached(res, g);
    expectNoConflicts(res);
  });

  it('детермінований результат', () => {
    expect(layout()).toEqual(layout());
  });

  it('порожній граф не падає', () => {
    const g = { layout: 'x', hide_unavailable: false, lines: 'orthogonal' as const, narrow: { mode: 'cards', below: 480 } as const, format: { kilo_threshold: 1000, base_decimals: 0, kilo_decimals: 2, keep_trailing_zeros: false, unit_space: true }, display_zero_lines: { mode: 'dashed' as const, transparency: 50, grey_out_nodes: false }, animation: { enabled: true, max_power: 5000, min_power: 10, max_dots: 5, slowest: 5, fastest: 1.8, scale: 'log' as const }, nodes: [], connections: [] };
    const res = getLayout('inverter_centered').compute({ graph: g });
    expect(res.routes).toEqual([]);
  });
});

describe('registry', () => {
  it('невідомий layout дає зрозумілу помилку', () => {
    expect(() => getLayout('nope')).toThrow(/inverter_centered/);
  });
});
