// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import { buildSnapshot } from '../src/state/snapshot';

const st = (state: string, unit = 'W') => ({ state, attributes: { unit_of_measurement: unit } });
const cfg = (mode = 'ring', solar: object = {}) => ({
  type: 'custom:my-energy-graph-card', layout: 'inverter_centered',
  entities: {
    inverter: { entity: 'sensor.inv' },
    solar: { sources: { mode, items: [
      { entity: 'sensor.pv1', label: 'Roof' },
      { entity: 'sensor.pv2', label: 'Garage', color: '#ff0000' },
    ] }, ...solar },
  },
  connections: [{ from: 'solar', to: 'inverter' }],
});
const hass = (pv2 = st('0.9', 'kW')) => ({
  states: { 'sensor.inv': st('2450'), 'sensor.pv1': st('2100'), 'sensor.pv2': pv2, 'sensor.total': st('2950') },
}) as any;

describe('sources: нормалізація', () => {
  it('без entity вузол calculated, лінія бере суму вузла, а не інвертор', () => {
    const g = normalizeConfig(cfg());
    expect(g.nodes.find((n) => n.id === 'solar')!.kind).toBe('calculated');
    expect(g.connections[0].entity).toBeUndefined();
    expect(g.connections[0].sources_of).toBe('solar');
  });
  it('з entity лінія бере сутність вузла', () => {
    const g = normalizeConfig(cfg('rows', { entity: 'sensor.total' }));
    expect(g.connections[0].entity).toBe('sensor.total');
    expect(g.connections[0].sources_of).toBeUndefined();
  });
  it('mode за замовчуванням ring', () => {
    const g = normalizeConfig({ entities: { solar: { sources: { items: [{ entity: 'sensor.a' }] } } } });
    expect(g.nodes[0].sources!.mode).toBe('ring');
  });
  it.each([
    [{ mode: 'pie', items: [{ entity: 'sensor.a' }] }, /mode: unknown/],
    [{ items: [] }, /items: must be a non-empty/],
    [{ items: [{ entity: 'bad' }] }, /items\[0\].entity/],
    [{ items: [{ entity: 'sensor.a', soc: 'bad' }] }, /items\[0\].soc/],
    [{ items: [{ entity: 'sensor.a', invert: 'yes' }] }, /invert: must be true or false/],
  ])('помилка конфігу: %j', (sources, message) => {
    expect(() => normalizeConfig({ entities: { solar: { sources } } })).toThrow(message);
  });
});

describe('sources: snapshot', () => {
  it('сума з різними одиницями, частки, потік', () => {
    const s = buildSnapshot(normalizeConfig(cfg()), hass());
    expect(s.nodeWatts.solar).toBe(3000);
    expect(s.sources.solar.map((x) => x.share)).toEqual([0.7, 0.3]);
    expect(s.flows['solar->inverter']).toMatchObject({ active: true, power: 3000, kind: 'generation' });
  });
  it('власна entity вузла має пріоритет над сумою', () => {
    const s = buildSnapshot(normalizeConfig(cfg('ring', { entity: 'sensor.total' })), hass());
    expect(s.nodeWatts.solar).toBe(2950);
  });
  it('недоступне джерело: суми немає, лінія unavailable', () => {
    const s = buildSnapshot(normalizeConfig(cfg()), hass(st('unavailable')));
    expect(s.nodeWatts.solar).toBeNull();
    expect(s.flows['solar->inverter'].unavailable).toBe(true);
  });
  it('invert і soc джерела', () => {
    const g = normalizeConfig({ entities: { battery: { sources: { items: [
      { entity: 'sensor.b1', invert: true, soc: 'sensor.s1' }, { entity: 'sensor.b2', soc: 'sensor.s2' },
    ] } } } });
    const s = buildSnapshot(g, { states: {
      'sensor.b1': st('380'), 'sensor.b2': st('-170'), 'sensor.s1': st('72', '%'), 'sensor.s2': st('unknown', '%'),
    } } as any);
    expect(s.nodeWatts.battery).toBe(-550);
    expect(s.sources.battery.map((x) => x.soc)).toEqual([72, null]);
  });
  it('hide_if.zero працює для суми', () => {
    const h = hass(st('0'));
    h.states['sensor.pv1'] = st('0');
    expect(buildSnapshot(normalizeConfig(cfg('ring', { hide_if: { zero: true } })), h).hidden.has('solar')).toBe(true);
  });
});

describe('sources: картка', () => {
  async function mount(config: any, h = hass()) {
    const el = document.createElement('my-energy-graph-card') as any;
    el.setConfig(config);
    el.hass = h;
    document.body.appendChild(el);
    await el.updateComplete;
    return el.shadowRoot!.querySelector('.egc-node[data-id="solar"]') as HTMLElement;
  }
  it('ring: кільце з сегментом на джерело, легенда, сума з Σ', async () => {
    const node = await mount(cfg('ring'));
    expect(node.querySelectorAll('.src-ring .seg')).toHaveLength(2);
    expect(node.querySelectorAll('.src-bar')).toHaveLength(0);
    expect(node.querySelector('.badge')!.textContent).toBe('Σ');
    expect(node.querySelector('.value')!.textContent).toContain('3');
    expect(Array.from(node.querySelectorAll('.src-item .name')).map((e) => e.textContent)).toEqual(['Roof', 'Garage']);
    expect(node.dataset.state).toBe('active');
  });
  it('rows: смужка частки на кожне джерело', async () => {
    const node = await mount(cfg('rows'));
    expect(node.querySelector('.src-ring')).toBeNull();
    expect(Array.from(node.querySelectorAll<HTMLElement>('.src-bar i')).map((e) => parseFloat(e.style.width))).toEqual([70, 30]);
  });
  it('тап по джерелу відкриває його сутність і не спрацьовує як тап по вузлу', async () => {
    const node = await mount(cfg('rows', { tap_action: { action: 'more-info', entity: 'sensor.total' } }));
    const opened: string[] = [];
    const on = (e: Event) => opened.push((e as CustomEvent).detail.entityId);
    document.addEventListener('hass-more-info', on);
    node.querySelectorAll<HTMLElement>('.src-item')[1].click();
    document.removeEventListener('hass-more-info', on);
    expect(opened).toEqual(['sensor.pv2']);
  });
  it('у відключенні джерела не показуються', async () => {
    const h = hass();
    h.states['binary_sensor.ok'] = { state: 'off', attributes: {} };
    const node = await mount(cfg('ring', { status: { entity: 'binary_sensor.ok', outage: ['off'] } }), h);
    expect(node.dataset.state).toBe('outage');
    expect(node.querySelector('.src-list')).toBeNull();
    expect(node.querySelector('.src-ring')).toBeNull();
  });
});

describe('sources: редактор', () => {
  it('додати, змінити вигляд, видалити останнє', async () => {
    const el = document.createElement('my-energy-graph-card-editor') as any;
    el.setConfig({ entities: { solar: {} }, connections: [] });
    document.body.appendChild(el);
    await el.updateComplete;
    let last: any;
    el.addEventListener('config-changed', (e: CustomEvent) => { last = e.detail.config; });
    const q = (s: string) => el.shadowRoot!.querySelector(s) as any;
    const change = async (s: string, value: unknown) => {
      q(s).dispatchEvent(new CustomEvent('value-changed', { detail: { value } }));
      await el.updateComplete;
    };
    el.shadowRoot!.querySelectorAll('.tabs button')[1].click();
    await el.updateComplete;
    q('[data-action="add-source"]').click();
    await el.updateComplete;
    await change('[data-draft-source] ha-form', { entity: 'sensor.pv1', label: 'Roof', color: '', soc: '', invert: false });
    expect(last.entities.solar.sources).toEqual({ items: [{ entity: 'sensor.pv1', label: 'Roof' }] });
    expect(() => normalizeConfig(last)).not.toThrow();
    await change('[data-sources] > ha-form', { sources_mode: 'rows' });
    expect(last.entities.solar.sources.mode).toBe('rows');
    q('[data-action="remove-source"]').click();
    await el.updateComplete;
    expect(last.entities.solar.sources).toBeUndefined();
  });
});
