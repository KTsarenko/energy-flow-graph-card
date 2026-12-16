import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/core/normalize';
import { energySnapshot } from '../src/state/energy';
import { roundText } from '../src/state/secondary';
import { buildSnapshot } from '../src/state/snapshot';

describe('roundText', () => {
  it.each([
    ['14.833', '°C', '14.8'], ['-111.052', 'W', '-111'], ['26.485', 'V', '26.5'], ['-4.193', 'A', '-4.19'],
    ['0.003', 'V', '0.003'], ['0.0', 'A', '0.0'], ['18', '°C', '18'], ['-0.0004', 'A', '0.000'],
    ['152.37', 'грн', '152.37'], ['123.456', '', '123.456'], ['day', 'W', 'day'],
  ])('%s %s → %s', (raw, unit, out) => {
    expect(roundText(raw, unit)).toBe(out);
  });
  it('decimals задає точну кількість знаків для будь-якої одиниці', () => {
    expect(roundText('14.833', '°C', 0)).toBe('15');
    expect(roundText('152.375', 'грн', 0)).toBe('152');
    expect(roundText('-0.2', 'W', 0)).toBe('0');
  });
});

describe('secondary у snapshot', () => {
  const st = (state: string, unit?: string) => ({ state, attributes: unit ? { unit_of_measurement: unit } : {} });
  const graph = (secondary: object[]) => normalizeConfig({
    tariffs: { current: 'select.t', items: [{ state: 'day', label: 'День', cost: 'sensor.c' }] },
    entities: { grid: { secondary } },
  });
  const read = (secondary: object[], formatEntityState?: (s: any) => string) => buildSnapshot(graph(secondary), {
    states: { 'select.t': st('day'), 'select.other': st('eco'), 'sensor.temp': st('14.833', '°C') },
    ...(formatEntityState ? { formatEntityState } : {}),
  }).secondary.grid.map((s) => s.text);

  it('поточний тариф показується підписом із tariffs', () => {
    expect(read([{ entity: 'select.t' }], () => 'day')).toEqual(['День']);
  });
  it('інші нечислові стани перекладає HA; без його функції лишається сирий стан', () => {
    expect(read([{ entity: 'select.other' }], () => 'Економний')).toEqual(['Економний']);
    expect(read([{ entity: 'select.other' }])).toEqual(['eco']);
  });
  it('decimals із конфігу', () => {
    expect(read([{ entity: 'sensor.temp' }])).toEqual(['14.8']);
    expect(read([{ entity: 'sensor.temp', decimals: 2 }])).toEqual(['14.83']);
  });
  it.each([-1, 1.5, 'two'])('невалідний decimals %j', (decimals) => {
    expect(() => graph([{ entity: 'sensor.temp', decimals }])).toThrow(/decimals/);
  });
});

describe('споживачі в kWh', () => {
  it('без лічильника позначені unmetered, з лічильником ні', () => {
    const g = normalizeConfig({ periods: ['today'], entities: { grid: { breakdown: { mode: 'fan', remainder: 'off' }, children: [
      { entity: 'sensor.a' }, { entity: 'sensor.b', energy: 'sensor.b_kwh' },
    ] } } });
    const s = energySnapshot(g, buildSnapshot(g, { states: {} }), { period: 'today', start: 0, end: 1, totals: {} });
    const by = Object.fromEntries(s.breakdowns.grid.items.map((it) => [it.entity, it]));
    expect(by['sensor.a'].unmetered).toBe(true);
    expect(by['sensor.b'].unmetered).toBeUndefined();
    expect(by['sensor.b'].kwh).toBeNull();
  });
});
