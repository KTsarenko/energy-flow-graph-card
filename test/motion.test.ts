// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import type { EnergyGraphCard } from '../src/render/egc-card';
import { normalizeConfig } from '../src/core/normalize';
import { MOTION_DEFAULTS, flowMotion, polylineLength, powerFraction } from '../src/state/motion';
import { applyGeneral, generalToForm } from '../src/editor/config-ops';

const cfg = MOTION_DEFAULTS;

describe('powerFraction', () => {
  it('нижче мінімуму 0, від максимуму 1, монотонно між ними', () => {
    expect(powerFraction(5, cfg)).toBe(0);
    expect(powerFraction(10, cfg)).toBe(0);
    expect(powerFraction(5000, cfg)).toBe(1);
    expect(powerFraction(99999, cfg)).toBe(1);
    const a = powerFraction(100, cfg), b = powerFraction(1000, cfg);
    expect(a).toBeGreaterThan(0); expect(b).toBeGreaterThan(a); expect(b).toBeLessThan(1);
  });
  it('log розрізняє малі потужності краще за linear', () => {
    expect(powerFraction(100, cfg)).toBeGreaterThan(powerFraction(100, { ...cfg, scale: 'linear' }));
  });
});

describe('flowMotion', () => {
  it('кількість точок росте з потужністю від 1 до max_dots', () => {
    expect(flowMotion(20, 175, cfg).dots).toBe(1);
    expect(flowMotion(5000, 175, cfg).dots).toBe(5);
    expect(flowMotion(800, 175, cfg).dots).toBeGreaterThan(1);
    expect(flowMotion(5000, 175, { ...cfg, max_dots: 2 }).dots).toBe(2);
  });
  it('швидкість: slowest при мінімумі, fastest при максимумі, для 175 px і 1 точки', () => {
    expect(flowMotion(10.1, 175, cfg).period).toBeCloseTo(5, 0);
    expect(flowMotion(5000, 175, { ...cfg, max_dots: 1 }).period).toBeCloseTo(1.8, 5);
  });
  it('однакова швидкість у px/с: довша лінія дає довший період', () => {
    const s = flowMotion(5000, 175, { ...cfg, max_dots: 1 });
    const l = flowMotion(5000, 350, { ...cfg, max_dots: 1 });
    expect(l.period).toBeCloseTo(s.period * 2, 5);
  });
  it('нижче min_power не анімується; gap = 100 / dots; період не нижче мінімуму', () => {
    expect(flowMotion(3, 175, cfg).animate).toBe(false);
    expect(flowMotion(0, 175, cfg).animate).toBe(false);
    const m = flowMotion(5000, 175, cfg);
    expect(m.gap).toBe(20);
    expect(flowMotion(5000, 20, { ...cfg, fastest: 0.2 }).period).toBeGreaterThanOrEqual(0.25);
  });
  it('перевизначення з’єднання: фіксовані dots і seconds', () => {
    const m = flowMotion(5000, 175, cfg, { dots: 3, seconds: 9 });
    expect(m.dots).toBe(3);
    expect(m.period).toBeCloseTo(175 / 3 * 9 / 175, 5);
  });
  it('коротка лінія: точок менше, щоб не зливались; явне dots не обмежується', () => {
    expect(flowMotion(5000, 60, cfg).dots).toBe(2);
    expect(flowMotion(5000, 20, cfg).dots).toBe(1);
    expect(flowMotion(5000, 60, cfg, { dots: 4 }).dots).toBe(4);
  });
  it('polylineLength', () => {
    expect(polylineLength([{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: 30, y: 140 }])).toBe(150);
  });
});

describe('normalize animation', () => {
  const base = (animation: any) => ({
    layout: 'inverter_centered', animation,
    entities: { meter: { entity: 'sensor.a' }, inverter: { entity: 'sensor.b' } },
    connections: [{ from: 'meter', to: 'inverter' }],
  });
  it('значення за замовчуванням і задані; max_power як сутність', () => {
    expect(normalizeConfig(base(undefined)).animation).toEqual({
      enabled: true, max_power: 5000, min_power: 10, max_dots: 5, slowest: 5, fastest: 1.8, scale: 'log',
    });
    const a = normalizeConfig(base({ max_power: 'sensor.rated', max_dots: 3, scale: 'linear', fastest: 1 })).animation;
    expect(a).toMatchObject({ max_power: 5000, max_power_entity: 'sensor.rated', max_dots: 3, scale: 'linear', fastest: 1 });
  });
  it('помилки', () => {
    expect(() => normalizeConfig(base({ max_dots: 11 }))).toThrow(/max_dots/);
    expect(() => normalizeConfig(base({ max_dots: 2.5 }))).toThrow(/max_dots/);
    expect(() => normalizeConfig(base({ slowest: 1, fastest: 2 }))).toThrow(/fastest/);
    expect(() => normalizeConfig(base({ scale: 'exp' }))).toThrow(/scale/);
    expect(() => normalizeConfig(base({ max_power: 'bad' }))).toThrow(/max_power/);
    expect(() => normalizeConfig(base({ max_power: -5 }))).toThrow(/max_power/);
  });
});

describe('картка: точки на лінії', () => {
  const st = (state: string, unit = 'W') => ({ state, attributes: { unit_of_measurement: unit } });
  async function mount(power: string, animation: any = undefined, extra: Record<string, any> = {}, conn: any = {}) {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig({
      layout: 'inverter_centered', animation,
      entities: { meter: { entity: 'sensor.g' }, inverter: { entity: 'sensor.i' } },
      connections: [{ from: 'meter', to: 'inverter', ...conn }],
    });
    el.hass = { states: { 'sensor.g': st(power), 'sensor.i': st(power), ...extra } } as any;
    document.body.appendChild(el);
    await el.updateComplete;
    return el.shadowRoot!.querySelector('.egc-conn[data-id="meter->inverter"]') as SVGElement;
  }
  it('потік має pathLength=100, gap за кількістю точок, анімація ввімкнена', async () => {
    const c = await mount('5000');
    expect(c.getAttribute('data-anim')).toBe('on');
    expect(c.querySelector('.flow')?.getAttribute('pathLength')).toBe('100');
    const gap = Number(c.style.getPropertyValue('--egc-dash-gap'));
    expect(Number.isInteger(Math.round(100 / gap * 1000) / 1000) || Math.abs(100 / gap - Math.round(100 / gap)) < 0.01).toBe(true);
    expect(100 / gap).toBeGreaterThan(1); // 5 кВт при max 5 кВт: кілька точок (скільки, залежить від довжини лінії)
    expect(100 / gap).toBeLessThanOrEqual(5);
    expect(c.style.getPropertyValue('--egc-dash-gap-neg')).toBe(`-${c.style.getPropertyValue('--egc-dash-gap')}`);
  });
  it('мала потужність: 1 точка; нижче мінімуму анімація вимкнена', async () => {
    expect((await mount('12')).style.getPropertyValue('--egc-dash-gap')).toBe('100.000');
    expect((await mount('4')).getAttribute('data-anim')).toBe('off');
  });
  it('max_dots і max_power із сутності (кВт перераховуються у Вт)', async () => {
    const c = await mount('1000', { max_power: 'sensor.rated', max_dots: 2 }, { 'sensor.rated': st('1', 'kW') });
    expect(c.style.getPropertyValue('--egc-dash-gap')).toBe('50.000'); // 1000 Вт = max → 2 точки
  });
  it('з’єднання перевизначає кількість точок; вимкнена анімація не рухає', async () => {
    expect((await mount('5000', undefined, {}, { animation: { particles: 3 } })).style.getPropertyValue('--egc-dash-gap')).toBe('33.333');
    expect((await mount('5000', { enabled: false })).getAttribute('data-anim')).toBe('off');
  });
});

describe('редактор: animation', () => {
  it('значення за замовчуванням не пишуться, змінені пишуться, сутність має пріоритет', () => {
    const c0: any = { entities: {} };
    let c: any = applyGeneral(c0, { ...generalToForm(c0), anim_max_dots: 3, anim_scale: 'linear' });
    expect(c.animation).toEqual({ max_dots: 3, scale: 'linear' });
    c = applyGeneral(c, { ...generalToForm(c), anim_max_dots: 5, anim_scale: 'log' });
    expect('animation' in c).toBe(false);
    c = applyGeneral(c, { ...generalToForm(c), max_power_entity: 'sensor.rated' });
    expect(c.animation).toEqual({ max_power: 'sensor.rated' });
    expect(generalToForm(c)).toMatchObject({ max_power_entity: 'sensor.rated', max_power: 5000 });
    c = applyGeneral(c, { ...generalToForm(c), max_power_entity: '' });
    expect('animation' in c).toBe(false);
  });
});
