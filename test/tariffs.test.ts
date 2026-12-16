// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import * as ops from '../src/editor/config-ops';
import { problemText } from '../src/editor/problems';
import { energyIds, type EnergyData } from '../src/state/energy';
import { tariffPrices, tariffSummary } from '../src/state/tariffs';

const tariffs = {
  current: 'select.tariff',
  currency: 'грн',
  items: [
    { state: 'day', label: 'День', price: 'input_number.day', energy: 'sensor.day_kwh', cost: 'sensor.day_cost' },
    { state: 'night', label: 'Ніч', price: 'input_number.night', energy: 'sensor.night_kwh', cost: 'sensor.night_cost' },
  ],
  savings: [{ label: 'Сонце', entity: 'sensor.solar_savings' }],
};
const raw = { periods: ['today'], tariffs, entities: { grid: {} } };
const cfg = normalizeConfig(raw).tariffs!;
const st = (state: string, unit?: string) => ({ state, attributes: unit ? { unit_of_measurement: unit } : {} });
const hass = { states: {
  'select.tariff': st('night'), 'input_number.day': st('4.32', 'UAH/kWh'), 'input_number.night': st('2.16', 'UAH/kWh'),
  'sensor.day_cost': st('1', 'UAH'), 'sensor.solar_savings': st('1', 'грн'),
} };
const values: Record<string, number> = {
  'sensor.day_kwh': 8.78, 'sensor.night_kwh': 1.73, 'sensor.day_cost': 37.93, 'sensor.night_cost': 3.74, 'sensor.solar_savings': 1.78,
};
const data = (without: string[] = []): EnergyData => ({
  period: 'today', start: 0, end: 1,
  totals: Object.fromEntries(Object.entries(values).filter(([k]) => !without.includes(k)).map(([k, kwh]) => [k, { kwh }])),
});

describe('конфіг tariffs', () => {
  it('без ключа у графі нічого немає', () => {
    expect('tariffs' in normalizeConfig({ entities: { a: {} } })).toBe(false);
  });
  it('приводить cost і energy до списків', () => {
    expect(cfg.items[0]).toMatchObject({ cost: ['sensor.day_cost'], energy: { in: ['sensor.day_kwh'] } });
  });
  it.each([
    [{ items: [] }, /list at least one tariff/],
    [{ items: [{ label: 'x' }] }, /choose the cost sensor/],
    [{ items: [{ cost: 'bad' }] }, /not a valid entity id/],
    [{ items: [{ cost: ['sensor.a', 'sensor.a'] }] }, /listed twice/],
    [{ items: [{ cost: 'sensor.a', energy: { in: 'sensor.b', out: 'sensor.c' } }] }, /one direction/],
    [{ items: [{ cost: 'sensor.a' }], savings: [{ entity: 'nope' }] }, /savings\[0\]/],
  ])('відхиляє %j', (t, message) => {
    expect(() => normalizeConfig({ entities: { a: {} }, tariffs: t })).toThrow(message);
  });
  it('лічильники тарифів і економії йдуть у той самий запит статистики', () => {
    expect(energyIds(normalizeConfig(raw))).toEqual(Object.keys(values).sort());
  });
});

describe('tariffSummary', () => {
  it('складає тарифи і рахує частки', () => {
    const s = tariffSummary(cfg, hass, data());
    expect(s.total).toBeCloseTo(41.67);
    expect(s.rows.map((r) => [r.label, r.kwh, r.cost])).toEqual([['День', 8.78, 37.93], ['Ніч', 1.73, 3.74]]);
    expect(s.rows[0].share + s.rows[1].share).toBeCloseTo(1);
    expect(s.savings).toEqual([{ label: 'Сонце', value: 1.78, unit: 'грн' }]);
  });
  it('без одного лічильника загальної суми немає', () => {
    const s = tariffSummary(cfg, hass, data(['sensor.night_cost']));
    expect(s.total).toBeNull();
    expect(s.rows[0].cost).toBe(37.93);
    expect(s.rows[1].cost).toBeNull();
  });
  it('поки даних немає, все порожнє', () => {
    expect(tariffSummary(cfg, hass, undefined).total).toBeNull();
  });
  it('без currency береться одиниця сенсора', () => {
    const { currency: _c, ...plain } = cfg;
    expect(tariffSummary(plain, hass, data()).unit).toBe('UAH');
  });
  it('since для місяця з короткою історією', () => {
    const d: EnergyData = { period: 'month', start: 0, end: 30 * 864e5, totals: { 'sensor.day_cost': { kwh: 1, first: 12 * 864e5 }, 'sensor.night_cost': { kwh: 1 } } };
    expect(tariffSummary(cfg, hass, d).since).toBe(12 * 864e5);
  });
});

describe('ціни', () => {
  it('ціна без числового стану пропускається', () => {
    expect(tariffPrices(cfg, { states: { ...hass.states, 'input_number.day': st('unknown') } }).map((p) => p.label)).toEqual(['Ніч']);
  });
});

describe('картка', () => {
  async function mount(config: object = raw) {
    const el = document.createElement('my-energy-graph-card') as any;
    el.setConfig(config);
    el.hass = {
      ...hass, language: 'uk',
      callWS: vi.fn(async (msg: any) => (msg.type === 'recorder/get_statistics_metadata'
        ? msg.statistic_ids.map((id: string) => ({ statistic_id: id }))
        : Object.fromEntries(msg.statistic_ids.map((id: string) => [id, [{ start: Date.parse(msg.start_time), change: values[id] }]])))),
    };
    document.body.appendChild(el);
    const settle = async () => {
      for (let i = 0; i < 4; i++) { await el.updateComplete; await new Promise((r) => setTimeout(r, 0)); }
    };
    await settle();
    const q = (sel: string) => el.shadowRoot.querySelector(sel);
    const click = async (sel: string) => { q(sel).click(); await settle(); };
    return { el, q, click };
  }
  const kwh = 'button[data-key="energy"]';
  const tile = 'button.t-tile';

  it('у W блока тарифів немає', async () => {
    const { el, q } = await mount();
    expect(q('.egc-tariffs')).toBeNull();
    el.remove();
  });
  it('у kWh одна плитка вартості, деталей не видно до кліку', async () => {
    const { el, q, click } = await mount();
    await click(kwh);
    expect(el.shadowRoot.querySelectorAll('.t-tile')).toHaveLength(1);
    expect(q('[data-total]').textContent).toMatch(/^41\.6\d грн$/);
    expect(q('.t-details')).toBeNull();
    el.remove();
  });
  it('клік відкриває економію й ціни, другий клік ховає', async () => {
    const { el, q, click } = await mount();
    await click(kwh);
    await click(tile);
    expect(q('.t-details').textContent).toContain('Сонце');
    expect(q('.t-details').textContent).toContain('1.78 грн');
    expect(q('.t-details').textContent).toContain('4.32 грн/kWh');
    expect(q(tile).getAttribute('aria-expanded')).toBe('true');
    await click(tile);
    expect(q('.t-details')).toBeNull();
    el.remove();
  });
  it('без економії й цін плитка не клікається', async () => {
    const { el, q, click } = await mount({ ...raw, tariffs: { items: [{ cost: 'sensor.day_cost' }] } });
    await click(kwh);
    expect(q(tile)).toBeNull();
    expect(q('div.t-tile')).not.toBeNull();
    el.remove();
  });
  it('без tariffs блоку немає', async () => {
    const { el, q } = await mount({ periods: ['today'], entities: { grid: {} } });
    expect(q('.egc-tariffs')).toBeNull();
    el.remove();
  });
});

describe('редактор', () => {
  it('додає, змінює й видаляє тариф', () => {
    let c: any = ops.addTariffItem({}, 'items', { cost: ['sensor.a'], energy: [], price: '', label: 'День', state: 'day', color: '' });
    expect(c).toEqual({ tariffs: { items: [{ cost: 'sensor.a', label: 'День', state: 'day' }] } });
    c = ops.updateTariffItem(c, 'items', 0, { ...ops.tariffItemForm('items', c.tariffs.items[0]), price: 'input_number.p', label: '' });
    expect(c.tariffs.items[0]).toEqual({ cost: 'sensor.a', state: 'day', price: 'input_number.p' });
    expect(ops.removeTariffItem(c, 'items', 0)).toEqual({});
  });
  it('очищена сутність економії видаляє рядок', () => {
    const c = { tariffs: { items: [{ cost: 'sensor.a' }], savings: [{ entity: 'sensor.s' }] } };
    expect(ops.updateTariffItem(c, 'savings', 0, { entity: '', label: '' })).toEqual({ tariffs: { items: [{ cost: 'sensor.a' }] } });
  });
  it('поточний тариф і валюта', () => {
    const c = ops.applyTariffGeneral({}, { current: 'select.t', currency: 'грн' });
    expect(c).toEqual({ tariffs: { current: 'select.t', currency: 'грн' } });
    let message = '';
    try { normalizeConfig({ entities: { a: {} }, ...c }); } catch (e) { message = (e as Error).message; }
    expect(problemText('uk', message)).toContain('Додайте хоча б один тариф');
  });
  it('секція є у вкладці «Загальні»', async () => {
    const el = document.createElement('my-energy-graph-card-editor') as any;
    el.hass = { language: 'uk' };
    el.setConfig(raw);
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot.querySelectorAll('[data-tariff-list="items"] [data-tariff-item]')).toHaveLength(2);
    expect(el.shadowRoot.querySelectorAll('[data-tariff-list="savings"] [data-tariff-item]')).toHaveLength(1);
    el.remove();
  });
});
