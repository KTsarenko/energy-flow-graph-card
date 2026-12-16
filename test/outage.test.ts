// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import type { EnergyGraphCard } from '../src/render/egc-card';
import { normalizeConfig } from '../src/core/normalize';
import { classifyState, evaluateOutage, restoreFromHistory } from '../src/state/outage';
import { buildSnapshot } from '../src/state/snapshot';
import { applyNodeForm, nodeToForm } from '../src/editor/config-ops';

const cfg = { entity: 'binary_sensor.grid', outage: ['off'] };
const st = (state: string, unit = 'W', attributes: Record<string, any> = {}) =>
  ({ state, attributes: { unit_of_measurement: unit, ...attributes } });

const config = (status: any = cfg) => ({
  layout: 'inverter_centered',
  entities: {
    meter: { entity: 'sensor.grid', label: 'Grid Meter', status },
    inverter: { entity: 'sensor.inv' },
    main_load: { entity: 'sensor.main' },
  },
  connections: [{ from: 'meter', to: 'inverter' }, { from: 'inverter', to: 'main_load' }],
});

const hass = (grid: string, over: Record<string, any> = {}) => ({
  states: {
    'binary_sensor.grid': { state: grid, attributes: {} },
    'sensor.grid': st(grid === 'off' ? 'unavailable' : '1500'), 'sensor.inv': st('1500'), 'sensor.main': st('1500'),
    ...over,
  },
});

describe('classifyState', () => {
  it('стан зі списку outage це відключення; інший реальний стан це «все гаразд»', () => {
    expect(classifyState(cfg as any, 'off')).toBe(true);
    expect(classifyState(cfg as any, ' OFF ')).toBe(true);
    expect(classifyState(cfg as any, 'on')).toBe(false);
  });
  it('unavailable/unknown нічого не стверджують', () => {
    expect(classifyState(cfg as any, 'unavailable')).toBeUndefined();
    expect(classifyState(cfg as any, 'unknown')).toBeUndefined();
  });
  it('з ok або options «все гаразд» лише перелічені стани', () => {
    expect(classifyState({ ...cfg, ok: ['ok'] } as any, 'ok')).toBe(false);
    expect(classifyState({ ...cfg, ok: ['ok'] } as any, 'weird')).toBeUndefined();
    expect(classifyState(cfg as any, 'ok', ['ok', 'off'])).toBe(false);
    expect(classifyState(cfg as any, 'weird', ['ok', 'off'])).toBeUndefined();
  });
});

describe('outage: пам’ять і історія', () => {
  const g = (normalizeConfig(config()));
  it('unavailable не скидає відключення', () => {
    const mem = new Map<string, boolean>();
    expect(evaluateOutage(g, hass('off') as any, mem).meter).toBe(true);
    expect(evaluateOutage(g, hass('unavailable') as any, mem).meter).toBe(true);
    expect(evaluateOutage(g, hass('on') as any, mem).meter).toBe(false);
    expect(evaluateOutage(g, hass('unavailable') as any, mem).meter).toBe(false);
  });
  it('без жодного стану нічого не стверджуємо (false)', () => {
    expect(evaluateOutage(g, hass('unavailable') as any, new Map()).meter).toBe(false);
  });
  it('історія: береться останній змістовний стан з кінця', () => {
    const c = normalizeConfig(config()).nodes[0].status!;
    expect(restoreFromHistory(c, [{ s: 'on' }, { s: 'off' }, { s: 'unavailable' }])).toBe(true);
    expect(restoreFromHistory(c, [{ s: 'off' }, { s: 'on' }])).toBe(false);
    expect(restoreFromHistory(c, [{ s: 'unavailable' }])).toBeUndefined();
    expect(restoreFromHistory(c, undefined)).toBeUndefined();
  });
});

describe('normalize status', () => {
  it('нормалізує стани й вимагає outage', () => {
    const n = normalizeConfig(config({ entity: 'binary_sensor.grid', outage: ['Off', ' NOT_DETECTED '], ok: ['ok'], label: 'X' }));
    expect(n.nodes[0].status).toEqual({ entity: 'binary_sensor.grid', outage: ['off', 'not_detected'], ok: ['ok'], label: 'X' });
    expect(() => normalizeConfig(config({ entity: 'binary_sensor.grid' }))).toThrow(/meter\.status\.outage/);
    expect(() => normalizeConfig(config({ entity: 'nope', outage: ['off'] }))).toThrow(/meter\.status\.entity/);
  });
});

describe('snapshot під час відключення', () => {
  it('вузол не ховається, потоки з нього нульові', () => {
    const g = (normalizeConfig({ ...config(), entities: { ...config().entities, meter: { ...config().entities.meter, hide_if: { unavailable: true } } } }));
    const s = buildSnapshot(g, hass('off') as any, new Map());
    expect(s.outage.meter).toBe(true);
    expect(s.hidden.has('meter')).toBe(false);
    expect(s.flows['meter->inverter'].active).toBe(false);
    expect(s.flows['inverter->main_load'].active).toBe(true);
  });
});

describe('картка', () => {
  async function mount(h: any, c: any = config()) {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig(c);
    el.hass = h;
    document.body.appendChild(el);
    await el.updateComplete;
    return el;
  }
  const q = (el: Element, sel: string) => Array.from(el.shadowRoot!.querySelectorAll(sel));

  it('відключення: текст замість значення, стан вузла, без плашки над схемою', async () => {
    const el = await mount({ ...hass('off'), language: 'uk' });
    expect(q(el, '.egc-outage')).toHaveLength(0);
    const node = q(el, '.egc-node[data-id="meter"]')[0];
    expect(node.getAttribute('data-state')).toBe('outage');
    expect(node.querySelector('.value')?.textContent).toBe('Мережа відсутня');
  });
  it('мережа є: значення замість тексту', async () => {
    const el = await mount(hass('on'));
    expect(q(el, '.egc-outage')).toHaveLength(0);
    expect(q(el, '.egc-node[data-id="meter"]')[0].querySelector('.value')?.textContent).toContain('1.5');
  });
  it('unavailable після відключення тримає відключення; повернення мережі його знімає', async () => {
    const el = await mount(hass('off'));
    el.hass = hass('unavailable') as any;
    await el.updateComplete;
    expect(q(el, '.egc-node[data-outage]')).toHaveLength(1);
    el.hass = hass('on') as any;
    await el.updateComplete;
    expect(q(el, '.egc-node[data-outage]')).toHaveLength(0);
  });
  it('власний label і англійська за замовчуванням', async () => {
    const el = await mount(hass('off'), config({ ...cfg, label: 'Blackout' }));
    expect(q(el, '.egc-node[data-id="meter"]')[0].querySelector('.value')?.textContent).toBe('Blackout');
    const en = await mount(hass('off'));
    expect(q(en, '.egc-node[data-id="meter"]')[0].querySelector('.value')?.textContent).toBe('No grid');
  });
  it('стан відновлюється з історії, якщо сутність unavailable', async () => {
    const calls: any[] = [];
    const h: any = { ...hass('unavailable'), callWS: async (m: any) => { calls.push(m); return { 'binary_sensor.grid': [{ s: 'on' }, { s: 'off' }, { s: 'unavailable' }] }; } };
    const el = await mount(h);
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
    expect(calls).toHaveLength(1);
    expect(calls[0].type).toBe('history/history_during_period');
    expect(q(el, '.egc-node[data-outage]')).toHaveLength(1);
    el.hass = { ...h } as any;
    await el.updateComplete;
    expect(calls).toHaveLength(1); // питаємо один раз
  });
  it('у режимі kWh текст відключення лишається на вузлі окремим рядком', async () => {
    const el: any = await mount({ ...hass('off'), language: 'uk' }, { ...config(), periods: ['today'] });
    el._period = 'today';
    await el.updateComplete;
    const node = q(el, '.egc-node[data-id="meter"]')[0];
    expect(node.hasAttribute('data-outage')).toBe(true);
    expect(node.querySelector('[part="outage"]')?.textContent).toBe('Мережа відсутня');
  });
  it('тап під час відключення відкриває сутність статусу', async () => {
    const el = await mount(hass('off'));
    const got: string[] = [];
    el.addEventListener('hass-more-info', (e: any) => got.push(e.detail.entityId));
    (q(el, '.egc-node[data-id="meter"]')[0] as HTMLElement).click();
    expect(got).toEqual(['binary_sensor.grid']);
  });
});

describe('редактор: status', () => {
  const base = () => ({ entities: { meter: { entity: 'sensor.grid' } } });
  it('форма ↔ конфіг, очищення прибирає блок', () => {
    let n: any = applyNodeForm(base(), 'meter', { ...nodeToForm(base().entities.meter), status_entity: 'binary_sensor.grid', status_outage: 'off, Not detected', status_label: 'Blackout' });
    expect(n.entities.meter.status).toEqual({ entity: 'binary_sensor.grid', outage: ['off', 'Not detected'], label: 'Blackout' });
    expect(nodeToForm(n.entities.meter)).toMatchObject({ status_outage: 'off, Not detected', status_ok: '' });
    n = applyNodeForm(n, 'meter', { ...nodeToForm(n.entities.meter), status_ok: 'ok' });
    expect(n.entities.meter.status.ok).toEqual(['ok']);
    n = applyNodeForm(n, 'meter', { ...nodeToForm(n.entities.meter), status_entity: '' });
    expect('status' in n.entities.meter).toBe(false);
  });
});
