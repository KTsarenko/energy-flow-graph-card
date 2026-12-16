// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import { buildSnapshot } from '../src/state/snapshot';

const st = (state: string, unit = 'W') => ({ state, attributes: { unit_of_measurement: unit } });
const phases = ['sensor.a', 'sensor.b', 'sensor.c'];
const cfg = (meter: object = {}, conn: object = {}) => ({
  entities: { meter: { entity: phases, ...meter }, inverter: { entity: 'sensor.inv' } },
  connections: [{ from: 'meter', to: 'inverter', ...conn }],
});
const hass = (c = st('0.9', 'kW')) => ({ states: {
  'sensor.a': st('800'), 'sensor.b': st('700'), 'sensor.c': c, 'sensor.inv': st('500'),
} }) as any;
const snap = (config: object, h = hass()) => buildSnapshot(normalizeConfig(config), h);

describe('entity списком: сума', () => {
  it('вузол: сума з різними одиницями, kind calculated', () => {
    expect(snap(cfg()).nodeWatts.meter).toBe(2400);
    expect(normalizeConfig(cfg()).nodes[0].kind).toBe('calculated');
  });
  it('лінія успадковує суму вузла, а не першу сутність і не інвертор', () => {
    const config = { entities: { solar: { entity: phases }, inverter: { entity: 'sensor.inv' } }, connections: [{ from: 'solar', to: 'inverter' }] };
    expect(snap(config).flows['solar->inverter'].power).toBe(2400);
  });
  it('власний список на лінії', () => {
    expect(snap(cfg({}, { entity: ['sensor.a', 'sensor.b'] })).flows['meter->inverter'].power).toBe(1500);
  });
  it('власна одна сутність лінії має пріоритет над сумою вузла', () => {
    expect(snap(cfg({}, { entity: 'sensor.b' })).flows['meter->inverter'].power).toBe(700);
  });
  it('одна недоступна: суми немає', () => {
    expect(snap(cfg(), hass(st('unavailable'))).nodeWatts.meter).toBeNull();
  });
  it('список з одного id це звичайна сутність', () => {
    const n = normalizeConfig(cfg({ entity: ['sensor.a'] })).nodes[0];
    expect(n).toMatchObject({ entity: 'sensor.a', kind: 'measured' });
    expect(n.sum).toBeUndefined();
  });
  it.each([
    [[], /list of entities is empty/],
    [['sensor.a', 'bad'], /entity\[1\]/],
    [['sensor.a', 'sensor.a'], /listed twice/],
  ])('помилка конфігу: %j', (entity, message) => {
    expect(() => normalizeConfig(cfg({ entity }))).toThrow(message);
  });
  it('toggle без явної сутності це помилка: мовчки перемикати першу не можна', () => {
    expect(() => normalizeConfig(cfg({ tap_action: { action: 'toggle' } }))).toThrow(/toggle needs/);
  });
  it('картка: значення, Σ, тап відкриває першу сутність', async () => {
    const el = document.createElement('my-energy-graph-card') as any;
    el.setConfig(cfg());
    el.hass = hass();
    document.body.appendChild(el);
    await el.updateComplete;
    const node = el.shadowRoot!.querySelector('.egc-node[data-id="meter"]') as HTMLElement;
    expect(node.querySelector('.badge')!.textContent).toBe('Σ');
    expect(node.querySelector('.value')!.textContent).toContain('2.4');
    const opened: string[] = [];
    el.addEventListener('hass-more-info', (e: CustomEvent) => opened.push(e.detail.entityId));
    node.click();
    expect(opened).toEqual(['sensor.a']);
  });
});

describe('entity списком: редактор', () => {
  it('вузол: список читається, доповнюється і згортається в рядок', async () => {
    const { applyNodeForm, nodeToForm } = await import('../src/editor/config-ops');
    let c: any = cfg();
    const form = () => nodeToForm(c.entities.meter);
    expect(form()).toMatchObject({ entity: 'sensor.a', entity_more: ['sensor.b', 'sensor.c'] });
    c = applyNodeForm(c, 'meter', { ...form(), label: 'Ввід' });
    expect(c.entities.meter.entity).toEqual(phases);
    c = applyNodeForm(c, 'meter', { ...form(), entity_more: ['sensor.b'] });
    expect(c.entities.meter.entity).toEqual(['sensor.a', 'sensor.b']);
    c = applyNodeForm(c, 'meter', { ...form(), entity_more: [] });
    expect(c.entities.meter.entity).toBe('sensor.a');
    c = applyNodeForm(c, 'meter', { ...form(), entity: '' });
    expect('entity' in c.entities.meter).toBe(false);
  });
  it('лінія: список зберігається при зміні іншого поля', async () => {
    const { applyConnectionForm, connectionToForm } = await import('../src/editor/config-ops');
    let c: any = cfg({}, { entity: ['sensor.a', 'sensor.b'] });
    c = applyConnectionForm(c, 0, { ...connectionToForm(c.connections[0]), invert: true });
    expect(c.connections[0]).toMatchObject({ entity: ['sensor.a', 'sensor.b'], invert: true });
  });
});
