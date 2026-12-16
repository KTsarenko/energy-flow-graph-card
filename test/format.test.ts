// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import type { EnergyGraphCard } from '../src/render/egc-card';
import { normalizeConfig } from '../src/core/normalize';
import { formatPower, joinUnit } from '../src/state/format';
import { applyGeneral, generalToForm } from '../src/editor/config-ops';

describe('formatPower: налаштування', () => {
  it('за замовчуванням як раніше', () => {
    expect(formatPower(850)).toEqual({ value: '850', unit: 'W' });
    expect(formatPower(1500)).toEqual({ value: '1.5', unit: 'kW' });
    expect(formatPower(1234.5678)).toEqual({ value: '1.23', unit: 'kW' });
  });
  it('kilo_threshold: вище, нижче, 0 завжди кВт; межа включно; мінус', () => {
    expect(formatPower(1500, { kilo_threshold: 2000 })).toEqual({ value: '1500', unit: 'W' });
    expect(formatPower(2000, { kilo_threshold: 2000 })).toEqual({ value: '2', unit: 'kW' });
    expect(formatPower(300, { kilo_threshold: 0 })).toEqual({ value: '0.3', unit: 'kW' });
    expect(formatPower(-2500, { kilo_threshold: 2000 })).toEqual({ value: '-2.5', unit: 'kW' });
  });
  it('base_decimals і kilo_decimals; decimals вузла перевизначає обидва', () => {
    expect(formatPower(850.456, { base_decimals: 1 })).toEqual({ value: '850.5', unit: 'W' });
    expect(formatPower(1234, { kilo_decimals: 1 })).toEqual({ value: '1.2', unit: 'kW' });
    expect(formatPower(1234, { kilo_decimals: 1, decimals: 3 })).toEqual({ value: '1.234', unit: 'kW' });
    expect(formatPower(850.456, { base_decimals: 1, decimals: 0 })).toEqual({ value: '850', unit: 'W' });
  });
  it('keep_trailing_zeros: нулі лишаються; «-0» не з’являється', () => {
    expect(formatPower(1500, { keep_trailing_zeros: true })).toEqual({ value: '1.50', unit: 'kW' });
    expect(formatPower(850, { keep_trailing_zeros: true, base_decimals: 1 })).toEqual({ value: '850.0', unit: 'W' });
    expect(formatPower(-0.2, { keep_trailing_zeros: true, base_decimals: 0 }).value).toBe('0');
    expect(formatPower(-0.2).value).toBe('0');
  });
  it('unit вузла примусово; undefined у опціях не затирає значення за замовчуванням', () => {
    expect(formatPower(300, { unit: 'kW' })).toEqual({ value: '0.3', unit: 'kW' });
    expect(formatPower(1500, { unit: 'W', kilo_threshold: undefined })).toEqual({ value: '1500', unit: 'W' });
  });
  it('joinUnit', () => {
    expect(joinUnit({ value: '1.5', unit: 'kW' })).toBe('1.5 kW');
    expect(joinUnit({ value: '1.5', unit: 'kW' }, false)).toBe('1.5kW');
    expect(joinUnit({ value: '—', unit: '' })).toBe('—');
  });
});

const base = (format: any, node: any = {}) => ({
  layout: 'inverter_centered', format,
  entities: { meter: { entity: 'sensor.g', ...node }, inverter: { entity: 'sensor.i' } },
  connections: [{ from: 'meter', to: 'inverter' }],
});

describe('normalize format', () => {
  it('значення за замовчуванням і задані; помилки', () => {
    expect(normalizeConfig(base(undefined)).format).toEqual({
      kilo_threshold: 1000, base_decimals: 0, kilo_decimals: 2, keep_trailing_zeros: false, unit_space: true,
    });
    expect(normalizeConfig(base({ kilo_threshold: 0, base_decimals: 1, unit_space: false })).format)
      .toMatchObject({ kilo_threshold: 0, base_decimals: 1, unit_space: false });
    expect(() => normalizeConfig(base({ base_decimals: 7 }))).toThrow(/base_decimals/);
    expect(() => normalizeConfig(base({ kilo_decimals: 1.5 }))).toThrow(/kilo_decimals/);
    expect(() => normalizeConfig(base({ kilo_threshold: -1 }))).toThrow(/kilo_threshold/);
    expect(() => normalizeConfig(base({ keep_trailing_zeros: 'yes' }))).toThrow(/keep_trailing_zeros/);
  });
});

describe('картка: формат', () => {
  const st = (s: string) => ({ state: s, attributes: { unit_of_measurement: 'W' } });
  async function mount(format: any, node: any = {}) {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig(base(format, node));
    el.hass = { states: { 'sensor.g': st('1500'), 'sensor.i': st('1500') } } as any;
    document.body.appendChild(el);
    await el.updateComplete;
    const r = el.shadowRoot!;
    return {
      value: r.querySelector('.egc-node[data-id="meter"] .value')!.textContent!,
      line: r.querySelector('.egc-conn text')?.textContent ?? '',
    };
  }
  it('за замовчуванням: 1.5 kW у вузлі й «1.5 kW» на лінії', async () => {
    const r = await mount(undefined);
    expect(r.value).toBe('1.5kW');
    expect(r.line).toBe('1.5 kW');
  });
  it('поріг, знаки, нулі та пробіл застосовуються до вузла й лінії', async () => {
    const r = await mount({ kilo_threshold: 5000, base_decimals: 1, keep_trailing_zeros: true, unit_space: false });
    expect(r.value).toBe('1500.0W');
    expect(r.line).toBe('1500.0W');
  });
  it('decimals і unit вузла сильніші за налаштування картки', async () => {
    const r = await mount({ kilo_decimals: 3, keep_trailing_zeros: true }, { unit: 'kW', decimals: 1 });
    expect(r.value).toBe('1.5kW');
  });
});

describe('редактор: format', () => {
  it('значення за замовчуванням не пишуться, змінені пишуться й зникають при поверненні', () => {
    const c0: any = { entities: {} };
    let c: any = applyGeneral(c0, { ...generalToForm(c0), fmt_kilo_threshold: 0, fmt_keep_zeros: true, fmt_unit_space: false });
    expect(c.format).toEqual({ kilo_threshold: 0, keep_trailing_zeros: true, unit_space: false });
    expect(generalToForm(c)).toMatchObject({ fmt_kilo_threshold: 0, fmt_keep_zeros: true, fmt_unit_space: false });
    c = applyGeneral(c, { ...generalToForm(c), fmt_kilo_threshold: 1000, fmt_keep_zeros: false, fmt_unit_space: true });
    expect('format' in c).toBe(false);
  });
});
