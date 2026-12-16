import { describe, expect, it } from 'vitest';
import {
  addChild, addConnection, addNode, applyConnectionForm, applyGeneral, applyNodeForm,
  connectionToForm, generalToForm, nodeToForm, removeChild, removeConnection, removeNode, updateChild,
} from '../src/editor/config-ops';
import { normalizeConfig } from '../src/core/normalize';

const base = () => ({
  type: 'custom:my-energy-graph-card',
  layout: 'inverter_centered',
  entities: {
    meter: { entity: 'sensor.grid' },
    inverter: { entity: 'sensor.inv' },
    direct_load: {
      entity: 'sensor.direct',
      breakdown: { mode: 'collapsible', remainder: { entity: 'sensor.rest', label: 'Rest' } },
      children: [{ entity: 'sensor.kitchen', label: 'Kitchen', status: { entity: 'sensor.k_mode' } }],
    },
  },
  connections: [{ from: 'meter', to: 'inverter', min_power: 10 }, { from: 'meter', to: 'direct_load' }],
});

describe('config-ops', () => {
  it('не мутують вхідний конфіг', () => {
    const c = base();
    const snapshot = JSON.stringify(c);
    applyNodeForm(c, 'meter', { ...nodeToForm(c.entities.meter), label: 'Grid' });
    addNode(c, 'ev', 'load');
    removeNode(c, 'meter');
    expect(JSON.stringify(c)).toBe(snapshot);
  });

  it('applyNodeForm: змінює лише змінені поля, зберігає невідомі', () => {
    const c = base();
    const next = applyNodeForm(c, 'direct_load', { ...nodeToForm(c.entities.direct_load), label: 'Direct', hide_zero: true });
    const n = next.entities.direct_load;
    expect(n.label).toBe('Direct');
    expect(n.hide_if).toEqual({ zero: true });
    // remainder-об'єкт і status дитини не зачеплені
    expect(n.breakdown.remainder).toEqual({ entity: 'sensor.rest', label: 'Rest' });
    expect(n.children[0].status).toEqual({ entity: 'sensor.k_mode' });
  });

  it('очищення поля видаляє ключ; hide_if зникає, коли порожній', () => {
    const c = applyNodeForm(base(), 'meter', { ...nodeToForm(base().entities.meter), hide_zero: true });
    const c2 = applyNodeForm(c, 'meter', { ...nodeToForm(c.entities.meter), hide_zero: false, label: '' });
    expect(c2.entities.meter.hide_if).toBeUndefined();
    expect('label' in c2.entities.meter).toBe(false);
  });

  it('unit auto не записується, decimals очищається', () => {
    let c = applyNodeForm(base(), 'meter', { ...nodeToForm(base().entities.meter), unit: 'kW', decimals: 1 });
    expect(c.entities.meter).toMatchObject({ unit: 'kW', decimals: 1 });
    c = applyNodeForm(c, 'meter', { ...nodeToForm(c.entities.meter), unit: 'auto', decimals: undefined });
    expect('unit' in c.entities.meter).toBe(false);
    expect('decimals' in c.entities.meter).toBe(false);
  });

  it('addNode: валідація id, дублікати, type лише коли відрізняється від id', () => {
    const c = base();
    expect(() => addNode(c, 'Bad Id')).toThrow(/Invalid node id/);
    expect(() => addNode(c, 'meter')).toThrow(/already exists/);
    expect(addNode(c, 'ev', 'load').entities.ev).toEqual({ type: 'load' });
    expect(addNode(c, 'solar', 'solar').entities.solar).toEqual({});
  });

  it('removeNode прибирає і пов’язані з’єднання', () => {
    const next = removeNode(base(), 'direct_load');
    expect(next.entities.direct_load).toBeUndefined();
    expect(next.connections).toEqual([{ from: 'meter', to: 'inverter', min_power: 10 }]);
  });

  it('діти: додати, змінити, очищення сутності = видалення', () => {
    let c = addChild(base(), 'meter', { entity: 'sensor.a', label: 'A' });
    expect(c.entities.meter.children).toEqual([{ entity: 'sensor.a', label: 'A' }]);
    c = updateChild(c, 'meter', 0, { entity: 'sensor.a', label: 'AA', icon: '' });
    expect(c.entities.meter.children[0].label).toBe('AA');
    c = removeChild(c, 'meter', 0);
    expect('children' in c.entities.meter).toBe(false);
    expect(() => addChild(base(), 'meter', { entity: '' })).toThrow();
  });

  it('з’єднання: редагування, direction default, додавання/видалення', () => {
    const c = base();
    let n = applyConnectionForm(c, 0, { ...connectionToForm(c.connections[0]), direction: 'bidirectional', invert: true, min_power: 0 });
    expect(n.connections[0]).toEqual({ from: 'meter', to: 'inverter', direction: 'bidirectional', invert: true });
    n = applyConnectionForm(n, 0, { ...connectionToForm(n.connections[0]), direction: 'default' });
    expect('direction' in n.connections[0]).toBe(false);
    expect(addConnection(c).connections).toHaveLength(3);
    // обирає ще не з'єднану пару: meter–inverter і meter–direct_load зайняті → inverter–direct_load
    expect(addConnection(c).connections[2]).toEqual({ from: 'inverter', to: 'direct_load' });
    expect(removeConnection(c, 0).connections).toEqual([{ from: 'meter', to: 'direct_load' }]);
    expect(() => addConnection({ entities: { a: {} } })).toThrow();
  });

  it('general: lines — orthogonal це дефолт і не пишеться в конфіг', () => {
    const c = base();
    expect(generalToForm(c).lines).toBe('orthogonal');
    let n = applyGeneral(c, { ...generalToForm(c), lines: 'smooth' });
    expect(n.lines).toBe('smooth');
    n = applyGeneral(n, { ...generalToForm(n), lines: 'orthogonal' });
    expect('lines' in n).toBe(false);
  });

  it('general: layout, анімація, дефолти не засмічують конфіг', () => {
    const c = base();
    let n = applyGeneral(c, { ...generalToForm(c), title: 'Home', hide_unavailable: true, animation_enabled: false, max_power: 8000 });
    expect(n).toMatchObject({ title: 'Home', hide_unavailable: true, animation: { enabled: false, max_power: 8000 } });
    n = applyGeneral(n, { ...generalToForm(n), title: '', hide_unavailable: false, animation_enabled: true });
    expect('title' in n).toBe(false);
    expect('hide_unavailable' in n).toBe(false);
    expect(n.animation).toEqual({ max_power: 8000 });
  });

  it('breakdown_side: auto це дефолт і не пишеться; видалення останнього ключа прибирає breakdown', () => {
    const c: any = { entities: { n: { entity: 'sensor.a' } }, connections: [] };
    expect(nodeToForm(c.entities.n).breakdown_side).toBe('auto');
    let n = applyNodeForm(c, 'n', { ...nodeToForm(c.entities.n), breakdown_side: 'left' });
    expect(n.entities.n.breakdown).toEqual({ side: 'left' });
    n = applyNodeForm(n, 'n', { ...nodeToForm(n.entities.n), breakdown_mode: 'fan' });
    expect(n.entities.n.breakdown).toEqual({ side: 'left', mode: 'fan' });
    n = applyNodeForm(n, 'n', { ...nodeToForm(n.entities.n), breakdown_side: 'auto' });
    expect(n.entities.n.breakdown).toEqual({ mode: 'fan' });
    const empty = applyNodeForm(applyNodeForm(c, 'n', { ...nodeToForm(c.entities.n), breakdown_side: 'top' }), 'n', { ...nodeToForm({ breakdown: { side: 'top' } }), breakdown_side: 'auto' });
    expect('breakdown' in empty.entities.n).toBe(false);
  });

  it('tap_action: форма ↔ конфіг, «default» прибирає ключ, зайві ключі зберігаються', () => {
    const c = base();
    expect(nodeToForm(c.entities.meter)).toMatchObject({ tap_action: 'default', tap_path: '' });

    let n: any = applyNodeForm(c, 'meter', { ...nodeToForm(c.entities.meter), tap_action: 'navigate', tap_path: '/lovelace/energy' });
    expect(n.entities.meter.tap_action).toEqual({ action: 'navigate', navigation_path: '/lovelace/energy' });

    n = applyNodeForm(n, 'meter', { ...nodeToForm(n.entities.meter), tap_action: 'url', tap_path: 'https://example.com' });
    expect(n.entities.meter.tap_action).toEqual({ action: 'url', url_path: 'https://example.com' });

    // ручний ключ entity у more-info не губиться при зміні дії
    const withEntity = applyNodeForm(c, 'meter', { ...nodeToForm(c.entities.meter), tap_action: 'more-info' });
    expect(withEntity.entities.meter.tap_action).toEqual({ action: 'more-info' });
    const m = { ...c, entities: { ...c.entities, meter: { ...c.entities.meter, tap_action: { action: 'more-info', entity: 'sensor.x' } } } };
    const m2 = applyNodeForm(m, 'meter', { ...nodeToForm(m.entities.meter), tap_action: 'none' });
    expect(m2.entities.meter.tap_action).toEqual({ action: 'none', entity: 'sensor.x' });

    const back = applyNodeForm(n, 'meter', { ...nodeToForm(n.entities.meter), tap_action: 'default', tap_path: '' });
    expect('tap_action' in back.entities.meter).toBe(false);
    expect(normalizeConfig(n).nodes.find((x) => x.id === 'meter')!.tap_action).toEqual({ action: 'url', url_path: 'https://example.com' });
  });

  it('hold_action: та сама логіка, що й tap_action, незалежно від нього', () => {
    const c = base();
    let n: any = applyNodeForm(c, 'meter', { ...nodeToForm(c.entities.meter), hold_action: 'navigate', hold_path: '/energy' });
    expect(n.entities.meter.hold_action).toEqual({ action: 'navigate', navigation_path: '/energy' });
    expect('tap_action' in n.entities.meter).toBe(false);
    n = applyNodeForm(n, 'meter', { ...nodeToForm(n.entities.meter), hold_action: 'default', hold_path: '' });
    expect('hold_action' in n.entities.meter).toBe(false);
    expect(normalizeConfig(c).nodes.find((x) => x.id === 'meter')!.hold_action).toBeUndefined();
  });

  it('результат усіх операцій лишається валідним для normalizeConfig', () => {
    let c: any = base();
    c = addNode(c, 'solar', 'solar');
    c = applyNodeForm(c, 'solar', { ...nodeToForm(c.entities.solar), entity: 'sensor.pv' });
    c = addConnection(c);
    c = applyConnectionForm(c, 2, { ...connectionToForm(c.connections[2]), from: 'solar', to: 'inverter' });
    c = addChild(c, 'solar', { entity: 'sensor.string1', label: 'String 1' });
    const g = normalizeConfig(c);
    expect(g.connections[2].entity).toBe('sensor.pv');
    expect(g.nodes.find((n) => n.id === 'solar')!.children).toHaveLength(1);
  });
});
