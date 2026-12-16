// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import type { EnergyGraphCard } from '../src/render/egc-card';
import { normalizeConfig } from '../src/core/normalize';
import { badgeActive } from '../src/state/badges';
import { buildSnapshot } from '../src/state/snapshot';

const st = (state: string, unit = 'W', attributes: Record<string, any> = {}) =>
  ({ state, attributes: { unit_of_measurement: unit, ...attributes } });

const config = (badges: any) => ({
  layout: 'inverter_centered',
  entities: {
    meter: { entity: 'sensor.grid' },
    inverter: { entity: 'sensor.inv', badges },
    main_load: { entity: 'sensor.main' },
  },
  connections: [{ from: 'meter', to: 'inverter' }, { from: 'inverter', to: 'main_load' }],
});

const hass = (over: Record<string, any> = {}) => ({
  states: {
    'sensor.grid': st('1000'), 'sensor.inv': st('1000'), 'sensor.main': st('1000'),
    'binary_sensor.fault': { state: 'off', attributes: {} },
    'sensor.warn_count': { state: '0', attributes: {} },
    ...over,
  },
});

describe('badgeActive', () => {
  it('за замовчуванням: on або число більше нуля', () => {
    expect(badgeActive({ entity: 'x' }, 'on')).toBe(true);
    expect(badgeActive({ entity: 'x' }, 'off')).toBe(false);
    expect(badgeActive({ entity: 'x' }, '2')).toBe(true);
    expect(badgeActive({ entity: 'x' }, '0')).toBe(false);
  });
  it('unavailable/unknown не горять', () => {
    expect(badgeActive({ entity: 'x' }, 'unavailable')).toBe(false);
    expect(badgeActive({ entity: 'x', when: ['unavailable'] }, 'unavailable')).toBe(false);
  });
  it('when і above', () => {
    expect(badgeActive({ entity: 'x', when: ['fault', 'warning'] }, ' Fault ')).toBe(true);
    expect(badgeActive({ entity: 'x', when: ['fault'] }, 'ok')).toBe(false);
    expect(badgeActive({ entity: 'x', above: 50 }, '60.5')).toBe(true);
    expect(badgeActive({ entity: 'x', above: 50 }, '50')).toBe(false);
  });
});

describe('normalize badges', () => {
  it('один об’єкт або список; when нормалізується', () => {
    const g = normalizeConfig(config({ entity: 'binary_sensor.fault', when: ['ON', ' Fault '], icon: 'mdi:alert' }));
    expect(g.nodes.find((n) => n.id === 'inverter')!.badges).toEqual([{ entity: 'binary_sensor.fault', when: ['on', 'fault'], icon: 'mdi:alert' }]);
    expect(normalizeConfig(config(undefined)).nodes[0].badges).toEqual([]);
  });
  it('помилки конфігу', () => {
    expect(() => normalizeConfig(config([{ entity: 'bad' }]))).toThrow(/inverter\.badges\[0\]\.entity/);
    expect(() => normalizeConfig(config([{ entity: 'sensor.a', when: [] }]))).toThrow(/badges\[0\]\.when/);
    expect(() => normalizeConfig(config([{ entity: 'sensor.a', above: 'x' }]))).toThrow(/badges\[0\]\.above/);
  });
});

describe('картка з бейджами', () => {
  const badges = [
    { entity: 'binary_sensor.fault', icon: 'mdi:alert-octagon', color: '#db4437', label: 'Fault' },
    { entity: 'sensor.warn_count', label: 'Warning' },
  ];
  async function mount(h: any) {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig(config(badges));
    el.hass = h;
    document.body.appendChild(el);
    await el.updateComplete;
    return el;
  }
  const inv = (el: Element) => el.shadowRoot!.querySelector('.egc-badges[data-for="inverter"]');
  const chipsOf = (el: Element) => Array.from(inv(el)?.querySelectorAll('.egc-badge') ?? []);

  it('без активних умов бейджів немає', async () => {
    expect(chipsOf(await mount(hass()))).toHaveLength(0);
  });
  it('кілька бейджів горять незалежно; прибираються, коли умова зникає', async () => {
    const el = await mount(hass({ 'binary_sensor.fault': { state: 'on', attributes: {} }, 'sensor.warn_count': { state: '3', attributes: {} } }));
    const chips = chipsOf(el);
    expect(chips.map((c) => c.textContent?.trim())).toEqual(['Fault', 'Warning']);
    expect((chips[0] as HTMLElement).style.getPropertyValue('--egc-badge-color')).toBe('#db4437');
    el.hass = hass({ 'sensor.warn_count': { state: '1', attributes: {} } }) as any;
    await el.updateComplete;
    expect(chipsOf(el).map((c) => c.textContent?.trim())).toEqual(['Warning']);
  });
  it('бейджі лежать поза вузлом: вузол має overflow hidden і обрізав би їх', async () => {
    const el = await mount(hass({ 'binary_sensor.fault': { state: 'on', attributes: {} } }));
    expect(el.shadowRoot!.querySelector('.egc-badges')).not.toBeNull();
    expect(el.shadowRoot!.querySelector('.egc-node .egc-badges')).toBeNull();
  });
  it('snapshot: відсутня сутність не ламає', () => {
    const g = normalizeConfig(config(badges));
    const s = buildSnapshot(g, { states: { 'sensor.grid': st('1'), 'sensor.inv': st('1'), 'sensor.main': st('1') } } as any);
    expect(s.badges.inverter).toEqual([]);
  });
});
