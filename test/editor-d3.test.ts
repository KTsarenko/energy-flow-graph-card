// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import * as ops from '../src/editor/config-ops';
import { childSchema, helperFor, labelFor } from '../src/editor/schema';

describe('статуси споживачів', () => {
  const cfg = (child: object = {}, node: object = {}) => ({
    entities: { home: { type: 'main_load', ...node, children: [{ entity: 'sensor.boiler', ...child }] } },
  });
  const edit = (c: any, patch: object) =>
    ops.updateChild(c, 'home', 0, { ...ops.childForm(c.entities.home.children[0]), ...patch });
  const home = (c: any) => c.entities.home;

  it('перша сутність статусу вмикає показ статусів', () => {
    const next = edit(cfg(), { status_entity: 'sensor.boiler_mode' });
    expect(home(next).children[0].status).toEqual({ entity: 'sensor.boiler_mode' });
    expect(home(next).breakdown).toEqual({ show: ['value', 'percent', 'status'] });
  });
  it('власний show доповнюється', () => {
    const next = edit(cfg({}, { breakdown: { mode: 'fan', show: ['value'] } }), { status_entity: 'sensor.m' });
    expect(home(next).breakdown).toEqual({ mode: 'fan', show: ['value', 'status'] });
  });
  it('вимкнений вручну показ не вмикається назад від інших правок', () => {
    const c = cfg({ status: { entity: 'sensor.m' } });
    expect(home(edit(c, { status_attribute: 'mode' })).breakdown).toBeUndefined();
    expect(home(edit(c, { label: 'Бойлер' })).breakdown).toBeUndefined();
  });
  it('перемикач на вузлі: увімкнути й вимкнути назад до дефолту', () => {
    let c: any = cfg();
    c = ops.applyNodeForm(c, 'home', { ...ops.nodeToForm(home(c)), breakdown_status: true });
    expect(home(c).breakdown).toEqual({ show: ['value', 'percent', 'status'] });
    c = ops.applyNodeForm(c, 'home', { ...ops.nodeToForm(home(c)), breakdown_status: false });
    expect(home(c).breakdown).toBeUndefined();
  });
  it('атрибут і словник', () => {
    const c = cfg({ status: { entity: 'sensor.m' } });
    expect(home(edit(c, { status_attribute: 'mode', status_map: { heat: 'гріє' } })).children[0].status)
      .toEqual({ entity: 'sensor.m', attribute: 'mode', map: { heat: 'гріє' } });
  });
  it('недописаний YAML не стирає словник, порожній стирає', () => {
    const c = cfg({ status: { entity: 'sensor.m', map: { heat: 'гріє' } } });
    expect(home(edit(c, { status_map: 'hea' })).children[0].status.map).toEqual({ heat: 'гріє' });
    expect(home(edit(c, { status_map: {} })).children[0].status).toEqual({ entity: 'sensor.m' });
  });
  it('очищена сутність прибирає status', () => {
    const c = cfg({ status: { entity: 'sensor.m', map: { a: 'b' } } });
    expect(home(edit(c, { status_entity: '' })).children[0].status).toBeUndefined();
  });
  it('новий споживач одразу зі статусом', () => {
    const next = ops.addChild({ entities: { home: {} } }, 'home', { entity: 'sensor.b', status_entity: 'sensor.m' });
    expect(home(next).children[0].status).toEqual({ entity: 'sensor.m' });
    expect(home(next).breakdown.show).toContain('status');
  });
  it('підпис поля не плутається зі статусом відключення вузла', () => {
    const f: any = childSchema().find((x) => x.name === 'status_entity');
    expect(labelFor('uk', f.name, f.scope)).toMatch(/Сутність статусу/);
    expect(labelFor('uk', 'status_entity')).toMatch(/відключення/);
    expect(helperFor('uk', f.name, f.scope)).toMatch(/поруч із назвою/);
  });
});

describe('кольори ліній', () => {
  const cfg = (extra: object = {}) => ({ entities: { a: {}, b: {} }, connections: [{ from: 'a', to: 'b', ...extra }] });
  const edit = (c: any, patch: object) =>
    ops.applyConnectionForm(c, 0, { ...ops.connectionToForm(c.connections[0]), ...patch }).connections[0];

  it('записуються в colors', () => {
    expect(edit(cfg(), { color_forward: '#f00', color_idle: 'gray' }).colors).toEqual({ forward: '#f00', idle: 'gray' });
  });
  it('ключі з YAML, яких немає у формі, лишаються', () => {
    expect(edit(cfg({ colors: { charge: 'pink', reverse: 'red' } }), { color_reverse: '' }).colors).toEqual({ charge: 'pink' });
  });
  it('останній стертий колір прибирає colors', () => {
    expect('colors' in edit(cfg({ colors: { idle: 'red' } }), { color_idle: '' })).toBe(false);
  });
  it('без змін конфіг не чіпається', () => {
    expect(edit(cfg(), {})).toEqual({ from: 'a', to: 'b' });
  });
});

describe('renameNode', () => {
  const cfg = {
    entities: { meter: { entity: 'sensor.g' }, solar: { entity: 'sensor.pv' }, inverter: null },
    connections: [{ from: 'solar', to: 'inverter', invert: true }, { from: 'meter', to: 'inverter' }],
  };
  it('міняє ключ на тому ж місці й кінці ліній; вхідний конфіг не мутує', () => {
    const before = JSON.stringify(cfg);
    const next = ops.renameNode(cfg, 'solar', 'roof');
    expect(Object.keys(next.entities)).toEqual(['meter', 'roof', 'inverter']);
    expect(next.connections).toEqual([{ from: 'roof', to: 'inverter', invert: true }, { from: 'meter', to: 'inverter' }]);
    expect(JSON.stringify(cfg)).toBe(before);
  });
  it('тип, що виводився з id, зберігається', () => {
    const next = ops.renameNode(cfg, 'solar', 'roof');
    expect(next.entities.roof).toEqual({ type: 'solar', entity: 'sensor.pv' });
    expect(normalizeConfig(next).nodes.find((n) => n.id === 'roof')!.type).toBe('solar');
    expect(ops.renameNode(cfg, 'inverter', 'deye').entities.deye).toEqual({ type: 'inverter' });
  });
  it('custom не стає solar через новий id', () => {
    const next = ops.renameNode({ entities: { shed: {} } }, 'shed', 'battery');
    expect(next.entities.battery).toEqual({ type: 'custom' });
  });
  it('явний type не чіпається', () => {
    expect(ops.renameNode({ entities: { a: { type: 'grid' } } }, 'a', 'b').entities.b).toEqual({ type: 'grid' });
  });
  it.each([['meter', /already exists/], ['Дах', /Invalid node id/], ['', /Invalid node id/]])('відмова: "%s"', (id, msg) => {
    expect(() => ops.renameNode(cfg, 'solar', id)).toThrow(msg);
  });

  it('у редакторі: поле, потім кнопка; до натискання нічого не зберігається', async () => {
    const el = document.createElement('my-energy-graph-card-editor') as any;
    el.hass = { language: 'uk' };
    el.setConfig(cfg);
    const saved: any[] = [];
    el.addEventListener('config-changed', (e: CustomEvent) => saved.push(e.detail.config));
    el._tab = 'nodes';
    document.body.appendChild(el);
    await el.updateComplete;
    const q = (s: string) => el.shadowRoot.querySelector(`details[data-node="solar"] [data-rename] ${s}`);
    expect(q('[data-action="rename-node"]')).toBeNull();
    q('ha-form').dispatchEvent(new CustomEvent('value-changed', { detail: { value: { node_id: 'roof' } } }));
    await el.updateComplete;
    expect(saved).toEqual([]);
    q('[data-action="rename-node"]').click();
    expect(saved).toHaveLength(1);
    expect(Object.keys(saved[0].entities)).toEqual(['meter', 'roof', 'inverter']);
    el.remove();
  });
});
