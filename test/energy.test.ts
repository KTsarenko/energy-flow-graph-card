// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import * as ops from '../src/editor/config-ops';
import { problemText } from '../src/editor/problems';
import { energyIds, energySnapshot, loadEnergy, periodStart, readEnergy, statQueries, type EnergyData } from '../src/state/energy';
import { formatEnergy } from '../src/state/format';
import { buildSnapshot } from '../src/state/snapshot';

const HOUR = 3600_000;
const config = {
  periods: ['today', 'week'],
  entities: {
    grid: { entity: 'sensor.grid_w', energy: { in: ['sensor.day', 'sensor.night'], out: 'sensor.export' } },
    inverter: {},
    solar: { entity: 'sensor.pv_w', energy: 'sensor.pv', hide_if: { zero: true } },
    battery: { entity: 'sensor.batt_w', energy: { in: 'sensor.charge', out: 'sensor.discharge' } },
    home: {
      type: 'main_load', entity: 'sensor.home_w', energy: 'sensor.home',
      children: [{ entity: 'sensor.boiler_w', label: 'Boiler', energy: 'sensor.boiler' }],
    },
  },
  connections: [
    { from: 'grid', to: 'inverter' }, { from: 'solar', to: 'inverter' },
    { from: 'battery', to: 'inverter' }, { from: 'inverter', to: 'home' },
  ],
};
const graph = normalizeConfig(config);
const hass = { states: {} as any };
const totals = (v: Record<string, number>): EnergyData => ({
  period: 'today', start: 0, end: 10 * HOUR,
  totals: Object.fromEntries(Object.entries(v).map(([k, kwh]) => [k, { kwh }])),
});
const full = totals({
  'sensor.day': 6, 'sensor.night': 2, 'sensor.export': 0.3, 'sensor.pv': 5, 'sensor.charge': 1, 'sensor.discharge': 3,
  'sensor.home': 10, 'sensor.boiler': 4,
});
const snapOf = (data?: EnergyData, g = graph) => energySnapshot(g, buildSnapshot(g, hass), data);

describe('конфіг', () => {
  it('приводить три форми energy до { in, out }', () => {
    const n = Object.fromEntries(graph.nodes.map((x) => [x.id, x]));
    expect(n.solar.energy).toEqual({ in: ['sensor.pv'] });
    expect(n.grid.energy).toEqual({ in: ['sensor.day', 'sensor.night'], out: ['sensor.export'] });
    expect(n.home.children[0].energy).toEqual({ in: ['sensor.boiler'] });
  });
  it('без periods у графі немає ключа; now ігнорується', () => {
    expect('periods' in normalizeConfig({ entities: { a: {} } })).toBe(false);
    expect(normalizeConfig({ periods: ['now', '24h'], entities: { a: {} } }).periods).toEqual(['24h']);
  });
  it.each([
    [{ periods: ['year'], entities: { a: {} } }, /periods: unknown value "year"/],
    [{ periods: 'today', entities: { a: {} } }, /periods: must be a list/],
    [{ entities: { a: { energy: 'nope' } } }, /not a valid entity id/],
    [{ entities: { a: { energy: { out: 'sensor.x' } } } }, /list at least one energy meter/],
    [{ entities: { a: { energy: ['sensor.x', 'sensor.x'] } } }, /listed twice/],
  ])('відхиляє %j', (raw, message) => {
    expect(() => normalizeConfig(raw)).toThrow(message);
  });
  it('лінія бере лічильник вузла, але не коли має свою сутність', () => {
    expect(graph.connections.map((c) => c.energy_of)).toEqual(['grid', 'solar', 'battery', 'home']);
    const g = normalizeConfig({ ...config, connections: [{ from: 'grid', to: 'home', entity: 'sensor.grid_to_home' }] });
    expect(g.connections[0].energy_of).toBeUndefined();
  });
  it('збирає всі id лічильників', () => {
    expect(energyIds(graph)).toHaveLength(8);
  });
});

describe('періоди', () => {
  const now = new Date(2026, 11, 16, 14, 25); // середа
  it.each([
    ['today', new Date(2026, 11, 16)], ['24h', new Date(2026, 11, 15, 14, 25)],
    ['week', new Date(2026, 11, 14)], ['month', new Date(2026, 11, 1)],
  ] as const)('%s', (p, expected) => {
    expect(periodStart(p, now)).toEqual(expected);
  });
  it('неділя належить тижню, що почався в понеділок', () => {
    expect(periodStart('week', new Date(2026, 11, 20, 9))).toEqual(new Date(2026, 11, 14));
  });
  it('тиждень = повні години + 5-хвилинки поточної', () => {
    expect(statQueries('week', 0, 5 * HOUR + 1000)).toEqual([
      { period: 'hour', start: 0, end: 5 * HOUR }, { period: '5minute', start: 5 * HOUR, end: 5 * HOUR + 1000 },
    ]);
    expect(statQueries('month', 0, 1000)).toEqual([{ period: '5minute', start: 0, end: 1000 }]);
    expect(statQueries('today', 0, 5 * HOUR)).toEqual([{ period: '5minute', start: 0, end: 5 * HOUR }]);
  });
});

describe('завантаження', () => {
  const callWS = async (msg: any) => {
    if (msg.type === 'recorder/get_statistics_metadata') return [{ statistic_id: 'sensor.day' }, { statistic_id: 'sensor.night' }];
    return { 'sensor.night': [{ start: 1000, change: 1.5 }, { start: 2000, change: 0.25 }, { start: 3000, change: null }] };
  };
  it('сумує change; відомий лічильник без записів це 0, невідомий відсутній', async () => {
    const d = await loadEnergy(callWS, ['sensor.day', 'sensor.night', 'sensor.typo'], 'today', new Date(2026, 11, 16, 3));
    expect(d.totals).toEqual({ 'sensor.day': { kwh: 0 }, 'sensor.night': { kwh: 1.75, first: 1000 } });
    expect(readEnergy({ in: ['sensor.day', 'sensor.night'] }, d)?.in).toBe(1.75);
    expect(readEnergy({ in: ['sensor.night', 'sensor.typo'] }, d)?.in).toBeNull();
  });
  it('просить kWh і change', async () => {
    const spy = vi.fn(callWS);
    await loadEnergy(spy, ['sensor.day'], 'today', new Date(2026, 11, 16, 3));
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ types: ['change'], units: { energy: 'kWh' }, period: '5minute' }));
  });
  it('без лічильників нічого не питає', async () => {
    const spy = vi.fn(callWS);
    await loadEnergy(spy, [], 'today', new Date());
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('since', () => {
  const data = (period: any, first: number): EnergyData => ({ period, start: 0, end: 30 * 24 * HOUR, totals: { 'sensor.a': { kwh: 1, first } } });
  it('є, коли історія починається пізніше ніж на добу', () => {
    expect(readEnergy({ in: ['sensor.a'] }, data('month', 9 * 24 * HOUR))?.since).toBe(9 * 24 * HOUR);
  });
  it('немає при звичайному початку і в коротких періодах', () => {
    expect(readEnergy({ in: ['sensor.a'] }, data('month', HOUR))?.since).toBeUndefined();
    expect(readEnergy({ in: ['sensor.a'] }, data('today', 9 * 24 * HOUR))?.since).toBeUndefined();
  });
});

describe('energySnapshot', () => {
  const s = snapOf(full);
  it('значення вузлів', () => {
    expect(s.energy!.nodes.grid).toEqual({ in: 8, out: 0.3 });
    expect(s.energy!.nodes.solar).toEqual({ in: 5 });
    expect(s.energy!.nodes.inverter).toBeUndefined();
  });
  it('напрямки ліній: імпорт, генерація, розряд переважає, споживання', () => {
    const f = Object.values(s.flows).map((x) => `${x.from}>${x.to}:${x.kind}`);
    expect(f).toEqual(['grid>inverter:import', 'solar>inverter:generation', 'battery>inverter:discharge', 'inverter>home:consumption']);
  });
  it('лінія рухається за середньою потужністю періоду', () => {
    expect(s.flows['inverter->home'].power).toBe(1000);
    expect(s.energy!.lines['inverter->home']).toBe(10);
  });
  it('розвертає лінію, коли переважає зворотний напрямок', () => {
    const d = totals({ 'sensor.day': 1, 'sensor.night': 0, 'sensor.export': 7 });
    expect(snapOf(d).flows['grid->inverter']).toMatchObject({ from: 'inverter', to: 'grid', kind: 'export' });
  });
  it('власні лічильники лінії: in іде from → to, out навпаки', () => {
    const g = normalizeConfig({ ...config, connections: [{ from: 'grid', to: 'home', energy: { in: 'sensor.a', out: 'sensor.b' } }] });
    expect(snapOf(totals({ 'sensor.a': 1, 'sensor.b': 0 }), g).flows['grid->home']).toMatchObject({ from: 'grid', to: 'home' });
    expect(snapOf(totals({ 'sensor.a': 1, 'sensor.b': 2 }), g).flows['grid->home']).toMatchObject({ from: 'home', to: 'grid' });
  });
  it('споживачі в kWh із часткою і залишком', () => {
    expect(s.breakdowns.home.items).toMatchObject([
      { label: 'Boiler', kwh: 4, percent: 40 }, { remainder: true, kwh: 6 },
    ]);
  });
  it('споживач без лічильника: немає значення і немає залишку', () => {
    const g = normalizeConfig({ ...config, entities: { ...config.entities, home: { ...config.entities.home, children: [{ entity: 'sensor.x' }] } } });
    expect(snapOf(full, g).breakdowns.home.items).toMatchObject([{ kwh: null, watts: null }]);
  });
  it('поки даних немає, лінії недоступні, значення порожні', () => {
    const e = snapOf(undefined);
    expect(e.energy!.nodes).toEqual({});
    expect(Object.values(e.flows).every((f) => f.unavailable)).toBe(true);
  });
  it('hide_if.zero дивиться на kWh, а не на поточні W', () => {
    const night = { states: { 'sensor.pv_w': { state: '0', attributes: { unit_of_measurement: 'W' } } } };
    const live = buildSnapshot(graph, night);
    expect(live.hidden.has('solar')).toBe(true);
    expect(energySnapshot(graph, live, full).hidden.has('solar')).toBe(false);
    expect(energySnapshot(graph, live, totals({ 'sensor.pv': 0 })).hidden.has('solar')).toBe(true);
  });
});

describe('formatEnergy', () => {
  it.each([[null, '—'], [0, '0 kWh'], [0.04, '0.04 kWh'], [6.44, '6.4 kWh'], [61.25, '61.3 kWh'], [118.4, '118 kWh']])('%s → %s', (v, text) => {
    expect(formatEnergy(v as number | null)).toBe(text);
  });
  it('без пробілу', () => expect(formatEnergy(5, false)).toBe('5kWh'));
});

describe('картка', () => {
  async function mount(cfg: object = config, fail = false) {
    const callWS = vi.fn(async (msg: any) => {
      if (fail) throw new Error('boom');
      if (msg.type === 'recorder/get_statistics_metadata') return msg.statistic_ids.map((id: string) => ({ statistic_id: id }));
      const start = Date.parse(msg.start_time);
      return Object.fromEntries(msg.statistic_ids.map((id: string) => [id, [{ start, change: id === 'sensor.pv' ? 6.4 : 2 }]]));
    });
    const el = document.createElement('my-energy-graph-card') as any;
    el.setConfig(cfg);
    el.hass = {
      language: 'uk', callWS,
      states: { 'sensor.pv_w': { state: '1840', attributes: { unit_of_measurement: 'W' } } },
    };
    document.body.appendChild(el);
    const settle = async () => {
      for (let i = 0; i < 4; i++) { await el.updateComplete; await new Promise((r) => setTimeout(r, 0)); }
    };
    await settle();
    const q = (sel: string) => el.shadowRoot.querySelector(sel);
    const click = async (key: string) => { q(`button[data-key="${key}"]`).click(); await settle(); };
    const value = (id: string) => q(`.egc-node[data-id="${id}"] .value`).textContent.replace(/\s+/g, ' ').trim();
    return { el, callWS, q, click, value };
  }

  it('без periods перемикача немає', async () => {
    const { periods: _p, ...plain } = config;
    const { q, el } = await mount(plain);
    expect(q('.egc-controls')).toBeNull();
    el.remove();
  });
  it('у W ряду періодів немає і статистика не запитується', async () => {
    const { q, callWS, el } = await mount();
    expect(q('[data-seg="mode"]')).not.toBeNull();
    expect(q('[data-seg="period"]')).toBeNull();
    expect(callWS).not.toHaveBeenCalled();
    el.remove();
  });
  it('kWh показує періоди й значення, W повертає все назад', async () => {
    const { q, click, value, el } = await mount();
    const before = value('solar');
    await click('energy');
    expect(q('[data-seg="period"]').textContent).toContain('Сьогодні');
    expect(value('solar')).toBe('6.4kWh');
    expect(value('grid')).toBe('↓ 4 kWh ↑ 2 kWh');
    expect(q('.egc-node[data-id="inverter"] .value')).toBeNull();
    await click('power');
    expect(value('solar')).toBe(before);
    expect(q('[data-seg="period"]')).toBeNull();
    el.remove();
  });
  it('новий період це новий запит; повторний рендер ні', async () => {
    const { click, callWS, el } = await mount();
    await click('energy');
    const calls = callWS.mock.calls.length;
    el.hass = { ...el._hass };
    await el.updateComplete;
    expect(callWS.mock.calls.length).toBe(calls);
    await click('week');
    expect(callWS.mock.calls.length).toBeGreaterThan(calls);
    el.remove();
  });
  it('помилка запиту показується текстом', async () => {
    const { q, click, el } = await mount(config, true);
    await click('energy');
    expect(q('.egc-energy-error').textContent).toContain('Не вдалося');
    el.remove();
  });
});

describe('редактор', () => {
  it('periods у загальних', () => {
    const next = ops.applyGeneral({}, { ...ops.generalToForm({}), periods: ['today'] });
    expect(next).toEqual({ periods: ['today'] });
    expect(ops.applyGeneral(next, { ...ops.generalToForm(next), periods: [] })).toEqual({});
  });
  it.each([
    [['sensor.a'], [], 'sensor.a'],
    [['sensor.a', 'sensor.b'], [], ['sensor.a', 'sensor.b']],
    [['sensor.a'], ['sensor.c'], { in: 'sensor.a', out: 'sensor.c' }],
  ])('вузол: %j + %j', (inc, out, expected) => {
    const cfg = { entities: { g: {} } };
    const next = ops.applyNodeForm(cfg, 'g', { ...ops.nodeToForm({}), energy_in: inc, energy_out: out });
    expect(next.entities.g.energy).toEqual(expected);
  });
  it('інша правка не переписує energy', () => {
    const node = { energy: { in: ['sensor.a'] } };
    const next = ops.applyNodeForm({ entities: { g: node } }, 'g', { ...ops.nodeToForm(node), label: 'X' });
    expect(next.entities.g.energy).toEqual({ in: ['sensor.a'] });
  });
  it('споживач і лінія', () => {
    const cfg = { entities: { h: { children: [{ entity: 'sensor.x' }] } }, connections: [{ from: 'a', to: 'h' }] };
    const c1 = ops.updateChild(cfg, 'h', 0, { ...ops.childForm(cfg.entities.h.children[0]), energy_in: ['sensor.kwh'] });
    expect(c1.entities.h.children[0]).toEqual({ entity: 'sensor.x', energy: 'sensor.kwh' });
    const c2 = ops.applyConnectionForm(cfg, 0, { ...ops.connectionToForm(cfg.connections[0]), energy_in: ['sensor.l'] });
    expect(c2.connections[0]).toEqual({ from: 'a', to: 'h', energy: 'sensor.l' });
  });
  it('лише зворотний напрямок пояснюється зрозуміло', () => {
    let message = '';
    try { normalizeConfig(ops.applyNodeForm({ entities: { g: {} } }, 'g', { ...ops.nodeToForm({}), energy_out: ['sensor.c'] })); } catch (e) { message = (e as Error).message; }
    expect(problemText('uk', message)).toContain('основний');
  });
});

describe('підпис залишку в kWh', () => {
  const g = normalizeConfig({
    layout: 'inverter_centered',
    entities: {
      main_load: {
        entity: 'sensor.main', energy: { in: 'sensor.main_kwh' }, breakdown: { remainder: 'auto' },
        children: [{ entity: 'sensor.kettle', energy: { in: 'sensor.kettle_kwh' } }],
      },
    },
  } as any);
  const data = totals({ 'sensor.main_kwh': 5, 'sensor.kettle_kwh': 2 });
  const label = (other?: string) => energySnapshot(g, buildSnapshot(g, { states: {} }), data, other)
    .breakdowns.main_load.items.find((i) => i.remainder)?.label;

  it('береться переданий текст мови картки', () => expect(label('Інше')).toBe('Інше'));
  it('без нього лишається Other', () => expect(label()).toBe('Other'));
});
