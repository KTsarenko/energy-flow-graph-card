import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/core/normalize';
import { buildSnapshot } from '../src/state/snapshot';
import { generalSchema } from '../src/editor/schema';

describe('i18n', () => {
  const graph = (remainder: unknown) => normalizeConfig({ entities: { main_load: {
    entity: 'sensor.load', breakdown: { remainder }, children: [{ entity: 'sensor.kitchen' }],
  } } });
  const st = (state: string) => ({ state, attributes: { unit_of_measurement: 'W' } });
  const last = (language: string, remainder: unknown) => buildSnapshot(graph(remainder), {
    language, states: { 'sensor.load': st('1000'), 'sensor.kitchen': st('400'), 'sensor.rest': st('600') },
  } as any).breakdowns.main_load.items.at(-1)!.label;

  it.each([['uk', 'Інше'], ['en', 'Other'], ['de', 'Other']])('залишок, %s → %s', (lang, text) => {
    expect(last(lang, 'auto')).toBe(text);
    expect(last(lang, { entity: 'sensor.rest' })).toBe(text);
  });
  it('власний підпис залишку не перекладається', () => {
    expect(last('uk', { entity: 'sensor.rest', label: 'Решта' })).toBe('Решта');
  });
  it.each([
    ['uk', ['Сьогодні', '24 год', 'Тиждень', 'Місяць']],
    ['en', ['Today', '24 h', 'Week', 'Month']],
  ] as const)('періоди в редакторі, %s', (lang, labels) => {
    const f: any = generalSchema([], lang).find((x) => x.name === 'periods');
    expect(f.selector.select.options.map((o: any) => o.label)).toEqual(labels);
    expect(f.selector.select.options.map((o: any) => o.value)).toEqual(['today', '24h', 'week', 'month']);
  });
});
