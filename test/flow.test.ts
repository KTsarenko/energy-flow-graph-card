import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/core/normalize';
import { classifyFlow, parsePower, resolveFlow } from '../src/state/flow';
import type { NodeType } from '../src/core/types';

const graph = normalizeConfig({
  entities: {
    meter: { entity: 'sensor.m' }, inverter: { entity: 'sensor.i' },
    battery: { entity: 'sensor.b' }, solar: { entity: 'sensor.s' },
    main_load: { entity: 'sensor.l' },
  },
  connections: [
    { from: 'meter', to: 'inverter' },
    { from: 'battery', to: 'inverter' },
    { from: 'solar', to: 'inverter' },
    { from: 'inverter', to: 'main_load' },
  ],
});
const types = Object.fromEntries(graph.nodes.map((n) => [n.id, n.type])) as Record<string, NodeType>;
const [grid, batt, pv, load] = graph.connections;

describe('parsePower', () => {
  it('unavailable/unknown/сміття → null', () => {
    for (const s of ['unavailable', 'unknown', '', 'abc', undefined, null]) {
      expect(parsePower(s as any)).toBeNull();
    }
  });
  it('конвертує одиниці у W', () => {
    expect(parsePower('1.5', 'kW')).toBe(1500);
    expect(parsePower('250', 'W')).toBe(250);
    expect(parsePower('0.002', 'MW')).toBe(2000);
    expect(parsePower('1500', 'mW')).toBe(1.5);
    expect(parsePower('42')).toBe(42);
    expect(parsePower('1,5', 'kW')).toBe(1500);
  });
});

describe('resolveFlow', () => {
  it('forward: плюс тече from→to, мінус не малюється', () => {
    const a = resolveFlow(grid, 800, types);
    expect(a).toMatchObject({ from: 'meter', to: 'inverter', power: 800, active: true, kind: 'import' });
    const b = resolveFlow(grid, -800, types);
    expect(b.active).toBe(false);
    expect(b.power).toBe(0);
  });

  it('bidirectional: батарея розряд/заряд за знаком', () => {
    expect(resolveFlow(batt, 1100, types)).toMatchObject({ from: 'battery', to: 'inverter', kind: 'discharge' });
    expect(resolveFlow(batt, -1100, types)).toMatchObject({ from: 'inverter', to: 'battery', kind: 'charge', power: 1100 });
  });

  it('invert міняє конвенцію знака', () => {
    const inverted = { ...batt, invert: true };
    expect(resolveFlow(inverted, 1100, types)).toMatchObject({ from: 'inverter', to: 'battery', kind: 'charge' });
  });

  it('reverse: плюс тече to→from', () => {
    const rev = { ...grid, direction: 'reverse' as const };
    expect(resolveFlow(rev, 500, types)).toMatchObject({ from: 'inverter', to: 'meter', kind: 'export' });
  });

  it('min_power гасить шум', () => {
    expect(resolveFlow({ ...pv, min_power: 20 }, 15, types).active).toBe(false);
    expect(resolveFlow({ ...pv, min_power: 20 }, 25, types).active).toBe(true);
  });

  it('null → unavailable, 0 → idle без unavailable', () => {
    expect(resolveFlow(load, null, types)).toMatchObject({ active: false, unavailable: true });
    expect(resolveFlow(load, 0, types)).toMatchObject({ active: false, unavailable: false });
  });

  it('kind: generation і consumption', () => {
    expect(resolveFlow(pv, 3000, types).kind).toBe('generation');
    expect(resolveFlow(load, 2100, types).kind).toBe('consumption');
  });
});

describe('classifyFlow', () => {
  it('meter→direct_load це import, inverter→grid це export', () => {
    expect(classifyFlow('meter', 'direct_load')).toBe('import');
    expect(classifyFlow('inverter', 'grid')).toBe('export');
  });
});
