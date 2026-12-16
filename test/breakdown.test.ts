import { describe, expect, it } from 'vitest';
import { computeBreakdown } from '../src/state/breakdown';
import { formatPower } from '../src/state/format';
import type { BreakdownConfig, ChildConfig } from '../src/core/types';

const cfg = (o: Partial<BreakdownConfig> = {}): BreakdownConfig => ({
  mode: 'collapsible', expanded: false, show: ['value', 'percent'], sort: 'config', remainder: 'auto', ...o,
});
const kids: ChildConfig[] = [
  { entity: 'sensor.kitchen', label: 'Kitchen' },
  { entity: 'sensor.boiler', label: 'Boiler' },
  { entity: 'sensor.garage', label: 'Garage' },
];
const run = (o: Partial<Parameters<typeof computeBreakdown>[0]> & { config?: BreakdownConfig }) =>
  computeBreakdown({
    config: cfg(), children: kids, total: 1000,
    childWatts: [200, 500, 100], childStatus: [undefined, 'heating', undefined], ...o,
  });

describe('computeBreakdown', () => {
  it('відсотки й залишок (auto)', () => {
    const r = run({});
    expect(r.items.map((i) => i.label)).toEqual(['Kitchen', 'Boiler', 'Garage', 'Other']);
    expect(r.items[0].percent).toBeCloseTo(20);
    expect(r.items[1].status).toBe('heating');
    const other = r.items[3];
    expect(other.remainder).toBe(true);
    expect(other.watts).toBe(200);
  });

  it('без дітей — порожній breakdown (вузол показує лише загальне значення)', () => {
    expect(run({ children: [], childWatts: [], childStatus: [] }).items).toEqual([]);
  });

  it('залишок не показується, якщо є unavailable-дитина, або він незначний', () => {
    expect(run({ childWatts: [200, null, 100] }).items.some((i) => i.remainder)).toBe(false);
    expect(run({ childWatts: [400, 500, 100] }).items.some((i) => i.remainder)).toBe(false);
    expect(run({ total: 800, childWatts: [400, 500, 100] }).items.some((i) => i.remainder)).toBe(false);
  });

  it('remainder: off / сутність із HA', () => {
    expect(run({ config: cfg({ remainder: 'off' }) }).items).toHaveLength(3);
    const r = run({ config: cfg({ remainder: { entity: 'sensor.rest', label: 'Rest' } }), remainderWatts: 150 });
    expect(r.items[3]).toMatchObject({ label: 'Rest', watts: 150, remainder: true });
  });

  it('sort value_desc: null в кінці, залишок завжди останній', () => {
    const r = run({ config: cfg({ sort: 'value_desc' }), childWatts: [200, null, 700], total: 1000 });
    expect(r.items.map((i) => i.label)).toEqual(['Garage', 'Kitchen', 'Boiler']);
  });

  it('limit рахує відсічених', () => {
    const r = run({ config: cfg({ limit: 2, remainder: 'off' }) });
    expect(r.items).toHaveLength(2);
    expect(r.truncated).toBe(1);
  });

  it('hide_if у дитини', () => {
    const children: ChildConfig[] = [
      { entity: 'sensor.a', hide_if: { zero: true } },
      { entity: 'sensor.b', hide_if: { unavailable: true } },
      { entity: 'sensor.c' },
    ];
    const r = run({ children, childWatts: [0, null, 50], childStatus: [], config: cfg({ remainder: 'off' }) });
    expect(r.items.map((i) => i.entity)).toEqual(['sensor.c']);
  });

  it('нульове значення вузла не дає ділення на нуль', () => {
    const r = run({ total: 0, childWatts: [0, 0, 0] });
    expect(r.items.every((i) => i.percent === null)).toBe(true);
  });
});

describe('formatPower', () => {
  it('auto перемикає W/kW', () => {
    expect(formatPower(850)).toEqual({ value: '850', unit: 'W' });
    expect(formatPower(3200)).toEqual({ value: '3.2', unit: 'kW' });
    expect(formatPower(-1100)).toEqual({ value: '-1.1', unit: 'kW' });
    expect(formatPower(null)).toEqual({ value: '—', unit: '' });
  });
  it('примусова одиниця й decimals', () => {
    expect(formatPower(500, { unit: 'kW' })).toEqual({ value: '0.5', unit: 'kW' });
    expect(formatPower(1234.5, { unit: 'W', decimals: 1 })).toEqual({ value: '1234.5', unit: 'W' });
  });
});
