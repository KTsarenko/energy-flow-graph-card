// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/index';
import type { EnergyGraphCard } from '../src/render/egc-card';
import { normalizeConfig } from '../src/core/normalize';
import { applyNodeForm, nodeToForm } from '../src/editor/config-ops';

const st = (state: string) => ({ state, attributes: { unit_of_measurement: 'W' } });
const cfg = (meter: any, solar: any = {}) => ({
  layout: 'inverter_centered',
  entities: { meter: { entity: 'sensor.g', ...meter }, inverter: { entity: 'sensor.i' }, solar: { entity: 'sensor.s', ...solar } },
  connections: [{ from: 'meter', to: 'inverter' }, { from: 'solar', to: 'inverter' }],
});

async function mount(config: any) {
  const calls: any[][] = [];
  const infos: string[] = [];
  const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
  el.setConfig(config);
  el.hass = { states: { 'sensor.g': st('1'), 'sensor.i': st('1'), 'sensor.s': st('1') }, callService: (...a: any[]) => { calls.push(a); return Promise.resolve(); } } as any;
  el.addEventListener('hass-more-info', (e: any) => infos.push(e.detail.entityId));
  document.body.appendChild(el);
  await el.updateComplete;
  const node = (id: string) => el.shadowRoot!.querySelector(`.egc-node[data-id="${id}"]`) as HTMLElement;
  return { el, calls, infos, node };
}

afterEach(() => { vi.useRealTimers(); });

describe('normalize: дії', () => {
  it('toggle: сутність у дії або у вузла; помилки нових дій', () => {
    expect(() => normalizeConfig(cfg({ tap_action: { action: 'toggle', entity: 'switch.boiler' } }))).not.toThrow();
    expect(() => normalizeConfig(cfg({ tap_action: { action: 'toggle' } }))).not.toThrow(); // є сутність вузла
    expect(() => normalizeConfig({ ...cfg({}), entities: { a: { tap_action: { action: 'toggle' } }, b: { entity: 'sensor.b' } }, connections: [] }))
      .toThrow(/toggle needs "entity"/);
    expect(() => normalizeConfig(cfg({ tap_action: { action: 'toggle', entity: 'bad' } }))).toThrow(/tap_action\.entity/);
    expect(() => normalizeConfig(cfg({ hold_action: { action: 'perform-action' } }))).toThrow(/hold_action: perform_action/);
    expect(() => normalizeConfig(cfg({ tap_action: { action: 'call-service', service: 'nodot' } }))).toThrow(/service must look like/);
    expect(() => normalizeConfig(cfg({ tap_action: { action: 'perform-action', perform_action: 'light.turn_on', data: 5 } }))).toThrow(/data/);
    expect(() => normalizeConfig(cfg({ double_tap_action: 'x' }))).toThrow(/double_tap_action/);
  });
  it('невідома назва дії не ламає картку (як і раніше)', () => {
    expect(() => normalizeConfig(cfg({ tap_action: { action: 'assist' } }))).not.toThrow();
  });
});

describe('виконання дій', () => {
  it('toggle: сутність із дії; без неї сутність вузла', async () => {
    const a = await mount(cfg({ tap_action: { action: 'toggle', entity: 'switch.boiler' } }));
    a.node('meter').click();
    expect(a.calls).toEqual([['homeassistant', 'toggle', { entity_id: 'switch.boiler' }, undefined]]);
    expect(a.infos).toEqual([]);
    const b = await mount(cfg({ tap_action: { action: 'toggle' } }));
    b.node('meter').click();
    expect(b.calls[0].slice(0, 3)).toEqual(['homeassistant', 'toggle', { entity_id: 'sensor.g' }]);
  });
  it('perform-action і call-service: domain, service, data, target', async () => {
    const a = await mount(cfg({ tap_action: { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness: 100 }, target: { entity_id: 'light.x' } } }));
    a.node('meter').click();
    expect(a.calls).toEqual([['light', 'turn_on', { brightness: 100 }, { entity_id: 'light.x' }]]);
    const b = await mount(cfg({ tap_action: { action: 'call-service', service: 'script.run', service_data: { a: 1 } } }));
    b.node('meter').click();
    expect(b.calls).toEqual([['script', 'run', { a: 1 }, undefined]]);
  });
  it('hold_action теж може бути службою; без callService нічого не падає', async () => {
    vi.useFakeTimers();
    const a = await mount(cfg({ hold_action: { action: 'toggle', entity: 'switch.s' } }));
    a.node('meter').dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(600);
    expect(a.calls).toEqual([['homeassistant', 'toggle', { entity_id: 'switch.s' }, undefined]]);
    a.node('meter').click(); // click після довгого натискання ігнорується
    expect(a.calls).toHaveLength(1);
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig(cfg({ tap_action: { action: 'toggle', entity: 'switch.s' } }));
    el.hass = { states: { 'sensor.g': st('1'), 'sensor.i': st('1'), 'sensor.s': st('1') } } as any;
    document.body.appendChild(el);
    await el.updateComplete;
    expect(() => (el.shadowRoot!.querySelector('.egc-node[data-id="meter"]') as HTMLElement).click()).not.toThrow();
  });
});

describe('double_tap_action', () => {
  const dbl = { double_tap_action: { action: 'toggle', entity: 'switch.d' }, tap_action: { action: 'more-info', entity: 'sensor.info' } };
  it('без double_tap тап спрацьовує одразу', async () => {
    vi.useFakeTimers();
    const a = await mount(cfg({ tap_action: { action: 'more-info', entity: 'sensor.info' } }));
    a.node('meter').click();
    expect(a.infos).toEqual(['sensor.info']);
  });
  it('одинарний тап чекає, потім спрацьовує tap_action', async () => {
    vi.useFakeTimers();
    const a = await mount(cfg(dbl));
    a.node('meter').click();
    expect(a.infos).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(a.infos).toEqual(['sensor.info']);
    expect(a.calls).toEqual([]);
  });
  it('два тапи поспіль дають лише double_tap_action', async () => {
    vi.useFakeTimers();
    const a = await mount(cfg(dbl));
    a.node('meter').click();
    vi.advanceTimersByTime(100);
    a.node('meter').click();
    vi.advanceTimersByTime(500);
    expect(a.calls).toEqual([['homeassistant', 'toggle', { entity_id: 'switch.d' }, undefined]]);
    expect(a.infos).toEqual([]);
  });
  it('тап по іншому вузлу одразу виконує попередній одинарний', async () => {
    vi.useFakeTimers();
    const a = await mount(cfg(dbl, { tap_action: { action: 'more-info', entity: 'sensor.sol' } }));
    a.node('meter').click();
    a.node('solar').click(); // у solar немає double_tap: спрацьовує одразу, але після відкладеного тапу meter
    expect(a.infos).toEqual(['sensor.info', 'sensor.sol']);
    vi.advanceTimersByTime(500);
    expect(a.infos).toEqual(['sensor.info', 'sensor.sol']); // відкладений тап не дублюється
  });
});

describe('редактор: дії', () => {
  const base = (): any => ({ entities: { meter: { entity: 'sensor.g' } } });
  it('toggle: сутність пишеться в entity; повернення в default прибирає ключ', () => {
    let c: any = applyNodeForm(base(), 'meter', { ...nodeToForm(base().entities.meter), tap_action: 'toggle', tap_entity: 'switch.b' });
    expect(c.entities.meter.tap_action).toEqual({ action: 'toggle', entity: 'switch.b' });
    expect(nodeToForm(c.entities.meter)).toMatchObject({ tap_action: 'toggle', tap_entity: 'switch.b' });
    c = applyNodeForm(c, 'meter', { ...nodeToForm(c.entities.meter), tap_action: 'default' });
    expect('tap_action' in c.entities.meter).toBe(false);
  });
  it('perform-action: служба в perform_action, сутність у target.entity_id, data зберігається', () => {
    let c: any = applyNodeForm(base(), 'meter', { ...nodeToForm(base().entities.meter), hold_action: 'perform-action', hold_path: 'script.go', hold_entity: 'light.x' });
    expect(c.entities.meter.hold_action).toEqual({ action: 'perform-action', perform_action: 'script.go', target: { entity_id: 'light.x' } });
    c.entities.meter.hold_action.data = { k: 1 };
    c = applyNodeForm(c, 'meter', { ...nodeToForm(c.entities.meter), hold_entity: '' });
    expect(c.entities.meter.hold_action).toEqual({ action: 'perform-action', perform_action: 'script.go', data: { k: 1 } });
    c = applyNodeForm(c, 'meter', { ...nodeToForm(c.entities.meter), hold_action: 'toggle', hold_path: '' });
    expect(c.entities.meter.hold_action.perform_action).toBeUndefined();
    expect(() => normalizeConfig({ ...c, connections: [] , entities: { meter: c.entities.meter, x: { entity: 'sensor.x' } } })).not.toThrow();
  });
  it('double_tap_action і call-service зі старого конфігу читаються', () => {
    const c: any = applyNodeForm(base(), 'meter', { ...nodeToForm(base().entities.meter), double_tap_action: 'url', double_tap_path: 'https://x.test' });
    expect(c.entities.meter.double_tap_action).toEqual({ action: 'url', url_path: 'https://x.test' });
    expect(nodeToForm({ tap_action: { action: 'call-service', service: 'a.b', target: { entity_id: 'e.f' } } }))
      .toMatchObject({ tap_action: 'call-service', tap_path: 'a.b', tap_entity: 'e.f' });
  });
});
