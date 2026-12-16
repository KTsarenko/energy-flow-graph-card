// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import { buildSnapshot } from '../src/state/snapshot';

const st = (state: string, unit = 'W') => ({ state, attributes: { unit_of_measurement: unit } });
const ring = { type: 'ring' };
const cfg = (mode = 'always') => ({
  type: 'custom:my-energy-graph-card', layout: 'inverter_centered',
  entities: {
    main_load: { entity: 'sensor.main', breakdown: { mode }, children: [
      { entity: 'sensor.boiler', label: 'Boiler', indicator: ring, secondary: [{ entity: 'sensor.water' }] },
      { entity: 'sensor.ev', label: 'EV', indicator: ring, secondary: [{ entity: 'sensor.soc' }, { entity: 'sensor.range' }] },
      { entity: 'sensor.fridge', label: 'Fridge', indicator: ring },
    ] },
  },
});
const hass = (over: Record<string, any> = {}) => ({ states: {
  'sensor.main': st('2400'), 'sensor.boiler': st('1800'), 'sensor.ev': st('0'), 'sensor.fridge': st('120'),
  'sensor.water': st('58', '°C'), 'sensor.soc': st('64', '%'), 'sensor.range': st('210', 'km'), ...over,
} }) as any;
const items = (h = hass()) => buildSnapshot(normalizeConfig(cfg()), h).breakdowns.main_load.items;

describe('індикатори споживачів: конфіг і snapshot', () => {
  it('частка від вузла, ring лише в дітей з indicator', () => {
    const list = items();
    expect(list.map((i) => i.percent)).toEqual([75, 0, 5, 20]);
    expect(list.map((i) => !!i.ring)).toEqual([true, true, true, false]);
  });
  it('додаткові значення з одиницями, кілька через крапку', () => {
    expect(items().map((i) => i.extra)).toEqual(['58 °C', '64%·210 km'.replace('·', ' · '), undefined, undefined]);
  });
  it('недоступне додаткове значення пропускається', () => {
    expect(items(hass({ 'sensor.soc': st('unavailable', '%') }))[1].extra).toBe('210 km');
  });
  it('secondary одним об’єктом читається як список', () => {
    const g = normalizeConfig({ entities: { load: { children: [{ entity: 'sensor.a', secondary: { entity: 'sensor.b' } }] } } });
    expect(g.nodes[0].children[0].secondary).toEqual([{ entity: 'sensor.b' }]);
  });
  it.each([
    [{ indicator: { type: 'pie' } }, /indicator: must be/],
    [{ indicator: 'ring' }, /indicator: must be/],
    [{ secondary: [{ entity: 'bad' }] }, /secondary\[0\].entity/],
    [{ secondary: ['sensor.x'] }, /secondary\[0\]: must be an object/],
  ])('помилка конфігу: %j', (child, message) => {
    expect(() => normalizeConfig({ entities: { load: { children: [{ entity: 'sensor.a', ...child }] } } })).toThrow(message);
  });
});

describe('індикатори споживачів: картка', () => {
  async function mount(config: any) {
    const el = document.createElement('my-energy-graph-card') as any;
    el.setConfig(config);
    el.hass = hass();
    document.body.appendChild(el);
    await el.updateComplete;
    return el.shadowRoot!;
  }
  it.each(['always', 'fan'])('%s: кільця, потужність і додаткові значення', async (mode) => {
    const root = await mount(cfg(mode));
    const rows = Array.from<HTMLElement>(root.querySelectorAll(mode === 'fan' ? '.egc-fan-item' : '.bd-rich'));
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => !!r.querySelector('.fi-ring'))).toEqual([true, true, true, false]);
    expect(rows.map((r) => r.querySelector('.share')?.getAttribute('stroke-dasharray') ?? null)).toEqual(['75 100', null, '5 100', null]);
    expect(rows[0].querySelector('.fi-val')!.textContent).toContain('1.8');
    expect(rows.map((r) => r.querySelector('.fi-extra')?.textContent ?? null)).toEqual(['58 °C', '64% · 210 km', null, null]);
  });
  it.each(['always', 'fan'])('%s: без indicator і secondary вигляд не змінюється', async (mode) => {
    const root = await mount({ entities: { main_load: { entity: 'sensor.main', breakdown: { mode }, children: [{ entity: 'sensor.boiler' }] } },
      layout: 'inverter_centered' });
    expect(root.querySelector('.fi-ring, .fi-text, .bd-rich, [data-rich]')).toBeNull();
    expect(root.querySelector(mode === 'fan' ? '.egc-fan-item' : '.bd-row')).not.toBeNull();
  });
});

describe('індикатори споживачів: редактор', () => {
  const base = () => ({ entities: { load: { children: [
    { entity: 'sensor.boiler', secondary: [{ entity: 'sensor.water', label: 'Water' }] },
  ] } } });
  it('кільце вмикається й вимикається, label наявного значення зберігається', async () => {
    const { childForm, updateChild } = await import('../src/editor/config-ops');
    let c: any = base();
    const form = () => childForm(c.entities.load.children[0]);
    c = updateChild(c, 'load', 0, { ...form(), ring: true, extra: ['sensor.water', 'sensor.mode'] });
    expect(c.entities.load.children[0]).toEqual({ entity: 'sensor.boiler', indicator: { type: 'ring' },
      secondary: [{ entity: 'sensor.water', label: 'Water' }, { entity: 'sensor.mode' }] });
    c = updateChild(c, 'load', 0, { ...form(), ring: false, extra: [] });
    expect(c.entities.load.children[0]).toEqual({ entity: 'sensor.boiler' });
  });
  it('зміна підпису не чіпає secondary', async () => {
    const { childForm, updateChild } = await import('../src/editor/config-ops');
    const c: any = updateChild(base(), 'load', 0, { ...childForm(base().entities.load.children[0]), label: 'B' });
    expect(c.entities.load.children[0].secondary).toEqual([{ entity: 'sensor.water', label: 'Water' }]);
  });
});
