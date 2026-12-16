import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/core/normalize';
import { ConfigError } from '../src/core/types';

const base = () => ({
  layout: 'inverter_centered',
  entities: {
    meter: { entity: 'sensor.grid_power' },
    direct_load: {
      entity: 'sensor.direct_load_power', kind: 'calculated',
      children: [{ entity: 'sensor.kitchen_power', label: 'Kitchen' }],
    },
    inverter: { entity: 'sensor.inverter_input_power' },
    battery: { entity: 'sensor.battery_power' },
    hub: { type: 'custom', label: 'Panel' },
  },
  connections: [
    { from: 'meter', to: 'direct_load', direction: 'outgoing' },
    { from: 'battery', to: 'inverter' },
  ],
});

describe('normalizeConfig', () => {
  it('breakdown.side: валідується, mode fan приймається', () => {
    const c = base();
    (c.entities.direct_load as any).breakdown = { mode: 'fan', side: 'bottom' };
    expect(normalizeConfig(c).nodes.find((n) => n.id === 'direct_load')!.breakdown).toMatchObject({ mode: 'fan', side: 'bottom' });
    (c.entities.direct_load as any).breakdown = { mode: 'fan', side: 'diagonal' };
    expect(() => normalizeConfig(c)).toThrow(/direct_load\.breakdown\.side: unknown value "diagonal"/);
  });

  it('lines: orthogonal за замовчуванням, smooth/straight приймаються, style.curve валідується', () => {
    expect(normalizeConfig(base()).lines).toBe('orthogonal');
    expect(normalizeConfig({ ...base(), lines: 'smooth' }).lines).toBe('smooth');
    expect(() => normalizeConfig({ ...base(), lines: 'wavy' })).toThrow(/lines: unknown value "wavy"/);
    const c = base();
    (c.connections[0] as any).style = { curve: 'zigzag' };
    expect(() => normalizeConfig(c)).toThrow(/connections\[0\]\.style\.curve/);
    (c.connections[0] as any).style = { curve: 'straight' };
    expect(normalizeConfig(c).connections[0].style.curve).toBe('straight');
  });

  it('виводить type з id і kind з наявності entity', () => {
    const g = normalizeConfig(base());
    const n = Object.fromEntries(g.nodes.map((x) => [x.id, x]));
    expect(n.meter.type).toBe('meter');
    expect(n.meter.kind).toBe('measured');
    expect(n.direct_load.kind).toBe('calculated');
    expect(n.hub.type).toBe('custom');
    expect(n.hub.kind).toBe('virtual');
  });

  it('аліас outgoing → forward, батарея за замовчуванням bidirectional', () => {
    const g = normalizeConfig(base());
    expect(g.connections[0].direction).toBe('forward');
    expect(g.connections[1].direction).toBe('bidirectional');
  });

  it('connection успадковує entity «листового» вузла', () => {
    const g = normalizeConfig(base());
    expect(g.connections[0].entity).toBe('sensor.direct_load_power');
    // battery→inverter бере потужність батареї, а не інвертора
    expect(g.connections[1].entity).toBe('sensor.battery_power');
  });

  it('solar→inverter бере solar, meter→inverter бере inverter, inverter→load бере load', () => {
    const g = normalizeConfig({
      entities: {
        meter: { entity: 'sensor.m' }, inverter: { entity: 'sensor.i' },
        solar: { entity: 'sensor.s' }, main_load: { entity: 'sensor.l' },
      },
      connections: [
        { from: 'solar', to: 'inverter' }, { from: 'meter', to: 'inverter' },
        { from: 'inverter', to: 'main_load' },
      ],
    });
    expect(g.connections.map((c) => c.entity)).toEqual(['sensor.s', 'sensor.i', 'sensor.l']);
  });

  it('явний entity у connection має пріоритет', () => {
    const cfg = base();
    (cfg.connections[0] as any).entity = 'sensor.custom_line';
    expect(normalizeConfig(cfg).connections[0].entity).toBe('sensor.custom_line');
  });

  it('дефолти breakdown і layout', () => {
    const cfg: any = base();
    delete cfg.layout;
    const g = normalizeConfig(cfg);
    expect(g.layout).toBe('inverter_centered');
    expect(g.nodes.find((n) => n.id === 'direct_load')!.breakdown).toMatchObject({
      mode: 'collapsible', remainder: 'auto',
    });
  });

  it('унікалізує id однакових з’єднань', () => {
    const cfg: any = base();
    cfg.connections.push({ from: 'meter', to: 'direct_load' });
    const ids = normalizeConfig(cfg).connections.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('збирає всі помилки одразу', () => {
    const cfg: any = base();
    cfg.connections.push({ from: 'meter', to: 'ghost' }, { from: 'meter', to: 'meter' });
    cfg.entities.inverter.entity = 'not an entity';
    try {
      normalizeConfig(cfg);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const issues = (e as ConfigError).issues;
      expect(issues.some((i) => i.includes('ghost'))).toBe(true);
      expect(issues.some((i) => i.includes('not an entity'))).toBe(true);
      expect(issues.some((i) => i.includes('must differ'))).toBe(true);
    }
  });

  it('відхиляє порожній entities', () => {
    expect(() => normalizeConfig({ entities: {} })).toThrow(ConfigError);
    expect(() => normalizeConfig(null)).toThrow(ConfigError);
  });
});
