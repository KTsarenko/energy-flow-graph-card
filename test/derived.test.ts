// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import { buildSnapshot } from '../src/state/snapshot';

const st = (state: string, unit = 'W') => ({ state, attributes: { unit_of_measurement: unit } });
const derived = { plus: ['sensor.grid', 'sensor.pv'], minus: ['sensor.charge'] };
const cfg = (node: object = { derived }, type = 'main_load') => ({
  entities: { inverter: { entity: 'sensor.inv' }, home: { type, ...node } },
  connections: [{ from: 'inverter', to: 'home' }],
});
const hass = (charge = st('0.4', 'kW'), pv = st('900')) => ({ states: {
  'sensor.inv': st('5000'), 'sensor.grid': st('1200'), 'sensor.pv': pv, 'sensor.charge': charge,
} }) as any;
const snap = (config: object, h = hass()) => buildSnapshot(normalizeConfig(config), h);

describe('derived', () => {
  it('plus − minus з різними одиницями; kind calculated', () => {
    expect(snap(cfg()).nodeWatts.home).toBe(1700);
    expect(normalizeConfig(cfg()).nodes[1].kind).toBe('calculated');
  });
  it('лінія бере обчислене значення вузла, а не інвертор', () => {
    expect(snap(cfg()).flows['inverter->home'].power).toBe(1700);
  });
  it.each([['plus', hass(undefined, st('unavailable'))], ['minus', hass(st('unknown'))]])('недоступний доданок у %s: значення немає', (_k, h) => {
    const s = snap(cfg(), h);
    expect(s.nodeWatts.home).toBeNull();
    expect(s.flows['inverter->home'].unavailable).toBe(true);
  });
  it('від’ємний результат: у споживача 0, у батареї знак зберігається', () => {
    expect(snap(cfg(), hass(st('3000'))).nodeWatts.home).toBe(0);
    expect(snap(cfg({ derived }, 'battery'), hass(st('3000'))).nodeWatts.home).toBe(-900);
  });
  it('minus необов’язковий', () => {
    expect(snap(cfg({ derived: { plus: 'sensor.grid' } })).nodeWatts.home).toBe(1200);
  });
  it.each([
    [{ entity: 'sensor.x', derived }, /either measured or derived/],
    [{ entity: ['sensor.x', 'sensor.y'], derived }, /either measured or derived/],
    [{ sources: { items: [{ entity: 'sensor.x' }] }, derived }, /cannot be combined with "sources"/],
    [{ derived: { minus: ['sensor.x'] } }, /plus: list at least one/],
    [{ derived: { plus: ['bad'] } }, /plus\[0\]/],
    [{ derived: { plus: ['sensor.x'], minus: ['sensor.x'] } }, /listed twice/],
    [{ derived, tap_action: { action: 'toggle' } }, /toggle needs/],
  ])('помилка конфігу: %j', (node, message) => {
    expect(() => normalizeConfig(cfg(node))).toThrow(message);
  });
  it('картка: значення, ≈ з формулою в підказці, тап відкриває перший доданок', async () => {
    const el = document.createElement('my-energy-graph-card') as any;
    el.setConfig(cfg());
    el.hass = hass();
    document.body.appendChild(el);
    await el.updateComplete;
    const node = el.shadowRoot!.querySelector('.egc-node[data-id="home"]') as HTMLElement;
    const badge = node.querySelector('.badge')!;
    expect(badge.textContent).toBe('≈');
    expect(badge.getAttribute('title')).toBe('sensor.grid + sensor.pv − sensor.charge');
    expect(node.querySelector('.value')!.textContent).toContain('1.7');
    const opened: string[] = [];
    el.addEventListener('hass-more-info', (e: CustomEvent) => opened.push(e.detail.entityId));
    node.click();
    expect(opened).toEqual(['sensor.grid']);
  });
});

describe('derived: редактор', () => {
  it('задати, доповнити, очистити; з entity не дозволяє', async () => {
    const { applyNodeForm, nodeToForm, configWarnings } = await import('../src/editor/config-ops');
    let c: any = { entities: { home: { type: 'main_load' } } };
    const set = (patch: object) => applyNodeForm(c, 'home', { ...nodeToForm(c.entities.home), ...patch });
    c = set({ derived_plus: ['sensor.grid'] });
    expect(c.entities.home.derived).toEqual({ plus: ['sensor.grid'] });
    expect(configWarnings(c)).toEqual([]);
    c = set({ derived_minus: ['sensor.charge'] });
    expect(c.entities.home.derived).toEqual({ plus: ['sensor.grid'], minus: ['sensor.charge'] });
    expect(() => set({ derived_plus: [] })).toThrow(/at least one/);
    c = set({ label: 'Дім' });
    expect(c.entities.home.derived).toEqual({ plus: ['sensor.grid'], minus: ['sensor.charge'] });
    c = set({ derived_plus: [], derived_minus: [] });
    expect('derived' in c.entities.home).toBe(false);
    c = set({ entity: 'sensor.real' });
    expect(() => set({ derived_plus: ['sensor.grid'] })).toThrow(/clear its entity/);
  });
});
