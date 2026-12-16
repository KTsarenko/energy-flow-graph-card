// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import type { EnergyGraphCard } from '../src/render/egc-card';
import { normalizeConfig } from '../src/core/normalize';
import { parseGrey, zeroLineStyle, ZERO_DEFAULTS } from '../src/state/zero-lines';
import { applyGeneral, generalToForm } from '../src/editor/config-ops';

describe('zeroLineStyle', () => {
  const s = (o: any) => zeroLineStyle({ ...ZERO_DEFAULTS, ...o });
  it('режими', () => {
    expect(s({})).toEqual({ hidden: false, dashed: true });
    expect(s({ mode: 'show' })).toEqual({ hidden: false, dashed: false, opacity: 1 });
    expect(s({ mode: 'hide' }).hidden).toBe(true);
    expect(s({ mode: 'transparency', transparency: 70 })).toMatchObject({ opacity: expect.closeTo(0.3, 5), hidden: false });
    expect(s({ mode: 'transparency', transparency: 100 }).hidden).toBe(true);
    expect(s({ mode: 'grey_out', grey_color: '#999' })).toEqual({ hidden: false, dashed: false, opacity: 1, color: '#999' });
    expect(s({ mode: 'custom', transparency: 20, grey_color: '#999' })).toMatchObject({ opacity: 0.8, color: '#999' });
  });
  it('parseGrey', () => {
    expect(parseGrey(undefined)).toBeUndefined();
    expect(parseGrey(' #999 ')).toBe('#999');
    expect(parseGrey([1, 2, 3])).toBe('rgb(1, 2, 3)');
    expect(parseGrey([1, 2])).toBeNull();
    expect(parseGrey([1, 2, 300])).toBeNull();
    expect(parseGrey(5)).toBeNull();
  });
});

const base = (display_zero_lines: any) => ({
  layout: 'inverter_centered', display_zero_lines,
  entities: { meter: { entity: 'sensor.g' }, inverter: { entity: 'sensor.i' }, solar: { entity: 'sensor.s' } },
  connections: [{ from: 'meter', to: 'inverter' }, { from: 'solar', to: 'inverter' }],
});

describe('normalize display_zero_lines', () => {
  it('за замовчуванням dashed; рядок і об’єкт; помилки', () => {
    expect(normalizeConfig(base(undefined)).display_zero_lines).toEqual({ mode: 'dashed', transparency: 50, grey_out_nodes: false });
    expect(normalizeConfig(base('hide')).display_zero_lines.mode).toBe('hide');
    expect(normalizeConfig(base({ mode: 'custom', transparency: 80, grey_color: [10, 20, 30], grey_out_nodes: true })).display_zero_lines)
      .toEqual({ mode: 'custom', transparency: 80, grey_color: 'rgb(10, 20, 30)', grey_out_nodes: true });
    expect(() => normalizeConfig(base('wavy'))).toThrow(/display_zero_lines\.mode/);
    expect(() => normalizeConfig(base({ transparency: 150 }))).toThrow(/transparency/);
    expect(() => normalizeConfig(base({ grey_color: [1] }))).toThrow(/grey_color/);
    expect(() => normalizeConfig(base({ grey_out_nodes: 'yes' }))).toThrow(/grey_out_nodes/);
    expect(() => normalizeConfig(base(5))).toThrow(/display_zero_lines/);
  });
});

describe('картка: лінії без потоку', () => {
  const st = (s: string) => ({ state: s, attributes: { unit_of_measurement: 'W' } });
  async function mount(zero: any) {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig(base(zero));
    el.hass = { states: { 'sensor.g': st('1500'), 'sensor.i': st('1500'), 'sensor.s': st('0') } } as any;
    document.body.appendChild(el);
    await el.updateComplete;
    const r = el.shadowRoot!;
    return {
      idle: r.querySelector('.egc-conn[data-id="solar->inverter"]') as SVGElement,
      active: r.querySelector('.egc-conn[data-id="meter->inverter"]') as SVGElement,
      solar: r.querySelector('.egc-node[data-id="solar"]') as HTMLElement,
      meter: r.querySelector('.egc-node[data-id="meter"]') as HTMLElement,
    };
  }
  it('dashed: атрибут режиму є лише в idle-лінії, змінних немає', async () => {
    const r = await mount(undefined);
    expect(r.idle.getAttribute('data-zero')).toBe('dashed');
    expect(r.active.hasAttribute('data-zero')).toBe(false);
    expect(r.idle.style.getPropertyValue('--egc-zero-opacity')).toBe('');
  });
  it('transparency 70: прозорість, active не змінюється', async () => {
    const r = await mount({ mode: 'transparency', transparency: 70 });
    expect(r.idle.getAttribute('data-zero')).toBe('transparency');
    expect(Number(r.idle.style.getPropertyValue('--egc-zero-opacity'))).toBeCloseTo(0.3, 5);
    expect(r.active.style.getPropertyValue('--egc-zero-opacity')).toBe('');
  });
  it('grey_out: сірий колір; hide: режим hide', async () => {
    expect((await mount({ mode: 'grey_out', grey_color: '#9aa1b0' })).idle.style.getPropertyValue('--egc-zero-color')).toBe('#9aa1b0');
    expect((await mount('hide')).idle.getAttribute('data-zero')).toBe('hide');
  });
  it('grey_out_nodes: сіра іконка вузла без потоку, активний вузол не змінюється', async () => {
    const r = await mount({ mode: 'grey_out', grey_color: '#9aa1b0', grey_out_nodes: true });
    expect(r.solar.style.getPropertyValue('--egc-node-color')).toBe('#9aa1b0');
    expect(r.meter.style.getPropertyValue('--egc-node-color')).toBe('');
    expect((await mount({ mode: 'hide' })).solar.style.getPropertyValue('--egc-node-color')).toBe('');
  });
});

describe('редактор: display_zero_lines', () => {
  it('значення за замовчуванням не пишуться; рядок у конфігу читається; повернення прибирає ключ', () => {
    const c0: any = { entities: {} };
    let c: any = applyGeneral(c0, { ...generalToForm(c0), zero_mode: 'transparency', zero_transparency: 70 });
    expect(c.display_zero_lines).toEqual({ mode: 'transparency', transparency: 70 });
    expect(generalToForm({ display_zero_lines: 'hide' })).toMatchObject({ zero_mode: 'hide', zero_transparency: 50 });
    c = applyGeneral(c, { ...generalToForm(c), zero_mode: 'dashed', zero_transparency: 50 });
    expect('display_zero_lines' in c).toBe(false);
    c = applyGeneral({ display_zero_lines: 'hide', entities: {} }, { ...generalToForm({ display_zero_lines: 'hide' }), zero_grey_nodes: true });
    expect(c.display_zero_lines).toEqual({ mode: 'hide', grey_out_nodes: true });
  });
});
