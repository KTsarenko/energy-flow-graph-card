// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import type { EnergyGraphCard } from '../src/render/egc-card';
import { normalizeConfig } from '../src/core/normalize';
import { buildSnapshot } from '../src/state/snapshot';

const st = (state: string, unit = 'W') => ({ state, attributes: { unit_of_measurement: unit } });
const config = (soc: any) => ({
  layout: 'inverter_centered',
  entities: {
    inverter: { entity: 'sensor.inv' },
    battery: { entity: 'sensor.bat', soc },
    main_load: { entity: 'sensor.main' },
  },
  connections: [{ from: 'battery', to: 'inverter' }, { from: 'inverter', to: 'main_load' }],
});
// battery->inverter: плюс = розряд (від батареї)
const hass = (bat: string, soc: string) => ({
  states: { 'sensor.inv': st('1000'), 'sensor.bat': st(bat), 'sensor.main': st('1000'), 'sensor.soc': { state: soc, attributes: {} } },
});

describe('soc: конфіг і snapshot', () => {
  it('рядок або об’єкт; low за замовчуванням 20', () => {
    expect(normalizeConfig(config('sensor.soc')).nodes.find((n) => n.id === 'battery')!.soc).toEqual({ entity: 'sensor.soc', low: 20 });
    expect(normalizeConfig(config({ entity: 'sensor.soc', low: 35 })).nodes.find((n) => n.id === 'battery')!.soc!.low).toBe(35);
    expect(() => normalizeConfig(config({ entity: 'sensor.soc', low: 150 }))).toThrow(/soc\.low/);
    expect(() => normalizeConfig(config('bad'))).toThrow(/soc\.entity/);
  });
  it('режим за потоком: розряд, заряд, спокій; нечислове це null', () => {
    const g = normalizeConfig(config('sensor.soc'));
    expect(buildSnapshot(g, hass('800', '72') as any).soc.battery).toEqual({ percent: 72, mode: 'discharge' });
    expect(buildSnapshot(g, hass('-800', '72') as any).soc.battery.mode).toBe('charge');
    expect(buildSnapshot(g, hass('0', '72') as any).soc.battery.mode).toBe('idle');
    expect(buildSnapshot(g, hass('0', 'unavailable') as any).soc.battery.percent).toBeNull();
  });
});

describe('soc: картка', () => {
  async function mount(h: any, c: any = config('sensor.soc')) {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig(c);
    el.hass = h;
    document.body.appendChild(el);
    await el.updateComplete;
    return el.shadowRoot!.querySelector('.egc-node[data-id="battery"]')!;
  }
  it('смужка й текст, колір за станом', async () => {
    const n = await mount({ ...hass('-800', '72'), language: 'uk' });
    expect(n.querySelector('.soc-text')?.textContent).toBe('72% · заряд');
    expect((n.querySelector('.soc-bar i') as HTMLElement).style.width).toBe('72%');
    expect(n.querySelector('.soc')?.getAttribute('data-state')).toBe('charge');
  });
  it('розряд і низький SoC', async () => {
    expect((await mount(hass('800', '60'))).querySelector('.soc')?.getAttribute('data-state')).toBe('discharge');
    const low = await mount(hass('800', '12'));
    expect(low.querySelector('.soc')?.getAttribute('data-state')).toBe('low');
    expect(low.querySelector('.soc-text')?.textContent).toBe('12% · discharging');
  });
  it('низький SoC під час заряду не червоніє; без даних смужки немає', async () => {
    expect((await mount(hass('-800', '12'))).querySelector('.soc')?.getAttribute('data-state')).toBe('charge');
    expect((await mount(hass('800', 'unavailable'))).querySelector('.soc')).toBeNull();
  });
  it('без soc у конфігу нічого не малюється', async () => {
    expect((await mount(hass('800', '50'), config(undefined))).querySelector('.soc')).toBeNull();
  });
});
