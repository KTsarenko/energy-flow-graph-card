import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/core/normalize';
import { buildSnapshot } from '../src/state/snapshot';

const st = (state: string, unit = 'W', extra: Record<string, any> = {}) =>
  ({ state, attributes: { unit_of_measurement: unit, ...extra } });

const graph = normalizeConfig({
  entities: {
    meter: { entity: 'sensor.grid' },
    direct_load: {
      entity: 'sensor.direct', kind: 'calculated', hide_if: { zero: true },
      secondary: [{ entity: 'sensor.direct_today', label: 'Today' }],
      children: [{ entity: 'sensor.kitchen', label: 'Kitchen', status: { entity: 'sensor.k_mode', map: { on: 'Active' } } }],
    },
    inverter: { entity: 'sensor.inv' },
    battery: { entity: 'sensor.bat', hide_if: { unavailable: true } },
  },
  connections: [
    { from: 'meter', to: 'direct_load' },
    { from: 'meter', to: 'inverter' },
    { from: 'battery', to: 'inverter' },
  ],
});

describe('buildSnapshot', () => {
  const hass = {
    states: {
      'sensor.grid': st('2.5', 'kW'),
      'sensor.direct': st('0'),
      'sensor.direct_today': st('4.2', 'kWh'),
      'sensor.kitchen': st('0'),
      'sensor.k_mode': { state: 'on', attributes: {} },
      'sensor.inv': st('1500'),
      'sensor.bat': st('unavailable'),
    },
  };
  const snap = buildSnapshot(graph, hass);

  it('значення у W, одиниці конвертуються', () => {
    expect(snap.nodeWatts.meter).toBe(2500);
    expect(snap.nodeWatts.inverter).toBe(1500);
    expect(snap.nodeWatts.battery).toBeNull();
  });

  it('hide_if zero / unavailable', () => {
    expect([...snap.hidden].sort()).toEqual(['battery', 'direct_load']);
  });

  it('потоки: нуль = idle, значення = active, unavailable = unavailable', () => {
    expect(snap.flows['meter->direct_load'].active).toBe(false);
    expect(snap.flows['meter->inverter']).toMatchObject({ active: true, power: 1500, kind: 'import' });
    expect(snap.flows['battery->inverter'].unavailable).toBe(true);
  });

  it('secondary і статус дитини', () => {
    expect(snap.secondary.direct_load).toEqual([{ label: 'Today', icon: undefined, text: '4.2', unit: 'kWh' }]);
    expect(snap.breakdowns.direct_load.items[0].status).toBe('Active');
  });

  it('відсутня сутність у hass = null, без винятків', () => {
    const s = buildSnapshot(graph, { states: {} });
    expect(s.nodeWatts.meter).toBeNull();
  });
});
