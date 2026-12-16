// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';

const T = "{{ states('sensor.temp') }} °C";
const cfg = (secondary: any[] = [{ template: T, label: 'T' }], children: any[] = []) => ({
  entities: { main_load: { entity: 'sensor.main', secondary, children, breakdown: { mode: 'always' } } },
});
function fakeConn() {
  const subs: { template: string; push: (msg: any) => void; unsub: ReturnType<typeof vi.fn> }[] = [];
  return {
    subs,
    subscribeMessage: vi.fn((cb: (m: any) => void, p: any) => {
      const unsub = vi.fn();
      subs.push({ template: p.template, push: cb, unsub });
      return Promise.resolve(unsub);
    }),
  };
}
const flush = async (el: any) => { await new Promise((r) => setTimeout(r)); await el.updateComplete; };
async function mount(config: any, connection: any) {
  const el = document.createElement('my-energy-graph-card') as any;
  el.setConfig(config);
  el.hass = { states: { 'sensor.main': { state: '500', attributes: {} } }, connection };
  document.body.appendChild(el);
  await flush(el);
  return el;
}
const secondary = (el: any) => Array.from<Element>(el.shadowRoot.querySelectorAll('.secondary')).map((e) => e.textContent!.trim());
afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

describe('шаблони у secondary', () => {
  it('до відповіді HA нічого, далі результат, далі оновлення', async () => {
    const conn = fakeConn();
    const el = await mount(cfg(), conn);
    expect(secondary(el)).toEqual([]);
    conn.subs[0].push({ result: '20 °C' });
    await flush(el);
    expect(secondary(el)).toEqual(['T: 20 °C']);
    conn.subs[0].push({ result: '21 °C' });
    await flush(el);
    expect(secondary(el)).toEqual(['T: 21 °C']);
  });
  it.each(['', '  ', 'unknown', 'None'])('результат %j не показується', async (result) => {
    const conn = fakeConn();
    const el = await mount(cfg(), conn);
    conn.subs[0].push({ result });
    await flush(el);
    expect(secondary(el)).toEqual([]);
  });
  it('помилка шаблону видна як ⚠', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const conn = { subscribeMessage: () => Promise.reject(new Error('bad template')) };
    const el = await mount(cfg(), conn);
    await flush(el);
    expect(secondary(el)).toEqual(['T: ⚠']);
  });
  it('у споживача, поруч зі значенням сутності', async () => {
    const conn = fakeConn();
    const el = await mount(cfg([], [{ entity: 'sensor.boiler', secondary: [{ template: T }] }]), conn);
    conn.subs[0].push({ result: 58 });
    await flush(el);
    expect(el.shadowRoot.querySelector('.fi-extra').textContent).toBe('58');
  });
  it('одна підписка на однаковий шаблон і жодної нової на апдейт hass', async () => {
    const conn = fakeConn();
    const el = await mount(cfg([{ template: T }, { template: T, label: 'B' }]), conn);
    el.hass = { ...el._hass };
    await flush(el);
    expect(conn.subscribeMessage).toHaveBeenCalledTimes(1);
  });
  it('зміна конфігу знімає стару підписку', async () => {
    const conn = fakeConn();
    const el = await mount(cfg(), conn);
    el.setConfig(cfg([{ template: '{{ 2 }}' }]));
    await flush(el);
    expect(conn.subs[0].unsub).toHaveBeenCalledOnce();
    expect(conn.subs.map((s) => s.template)).toEqual([T, '{{ 2 }}']);
  });
  it('картку прибрали: підписку знято; повернули: підписка знову', async () => {
    const conn = fakeConn();
    const el = await mount(cfg(), conn);
    el.remove();
    expect(conn.subs[0].unsub).toHaveBeenCalledOnce();
    document.body.appendChild(el);
    await flush(el);
    expect(conn.subscribeMessage).toHaveBeenCalledTimes(2);
  });
  it('картку прибрали до відповіді HA: підписка не лишається висіти', async () => {
    let resolve!: (u: () => void) => void;
    const conn = { subscribeMessage: () => new Promise<() => void>((r) => { resolve = r; }) };
    const el = await mount(cfg(), conn);
    el.remove();
    const unsub = vi.fn();
    resolve(unsub);
    await new Promise((r) => setTimeout(r));
    expect(unsub).toHaveBeenCalledOnce();
  });
  it('без connection картка працює як раніше', async () => {
    const el = await mount(cfg(), undefined);
    expect(el.shadowRoot.querySelector('.egc-node')).not.toBeNull();
  });
  it.each([
    [[{ template: '' }], /template: must be a non-empty string/],
    [[{ template: T, entity: 'sensor.x' }], /either "entity" or "template"/],
  ])('помилка конфігу: %j', (items, message) => {
    expect(() => normalizeConfig(cfg(items))).toThrow(message);
  });
});

describe('шаблони: редактор', () => {
  const node = (c: any) => c.entities.main_load;
  it('споживач: зміна списку сутностей не стирає шаблон', async () => {
    const { updateChild, childForm } = await import('../src/editor/config-ops');
    let c: any = cfg([], [{ entity: 'sensor.boiler', secondary: [{ entity: 'sensor.t1' }, { template: T, label: 'T' }] }]);
    const set = (patch: object) => updateChild(c, 'main_load', 0, { ...childForm(node(c).children[0]), ...patch });
    c = set({ extra: ['sensor.t1', 'sensor.t2'] });
    expect(node(c).children[0].secondary).toEqual([{ entity: 'sensor.t1' }, { entity: 'sensor.t2' }, { template: T, label: 'T' }]);
    c = set({ extra: [] });
    expect(node(c).children[0].secondary).toEqual([{ template: T, label: 'T' }]);
    c = set({ extra_template: '{{ 3 }}' });
    expect(node(c).children[0].secondary).toEqual([{ template: '{{ 3 }}', label: 'T' }]);
    c = set({ extra_template: '' });
    expect('secondary' in node(c).children[0]).toBe(false);
  });
  it('вузол: правка підпису не видаляє рядок із шаблоном, стертий текст теж', async () => {
    const { updateListItem, removeListItem, listItemForm } = await import('../src/editor/config-ops');
    let c: any = cfg();
    const set = (patch: object) => updateListItem(c, 'main_load', 'secondary', 0, { ...listItemForm('secondary', node(c).secondary[0]), ...patch });
    c = set({ label: 'Нова' });
    expect(node(c).secondary).toEqual([{ template: T, label: 'Нова' }]);
    c = set({ template: '' });
    expect(node(c).secondary).toEqual([{ template: T, label: 'Нова' }]);
    c = removeListItem(c, 'main_load', 'secondary', 0);
    expect('secondary' in node(c)).toBe(false);
  });
  it('вузол: шаблон додається', async () => {
    const { addListItem } = await import('../src/editor/config-ops');
    const c: any = addListItem(cfg([]), 'main_load', 'secondary', { template: '{{ 1 }}' });
    expect(node(c).secondary).toEqual([{ template: '{{ 1 }}' }]);
  });
});
