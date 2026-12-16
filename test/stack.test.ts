// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import { applyGeneral, generalToForm } from '../src/editor/config-ops';
import type { NodeType } from '../src/core/types';
import { stackOrder } from '../src/render/stack-order';

const cfg = (extra: object = {}, load: object = {}) => ({
  entities: {
    inverter: { entity: 'sensor.i' },
    main_load: { entity: 'sensor.main', label: 'Home', ...load },
  },
  connections: [{ from: 'inverter', to: 'main_load' }],
  ...extra,
});
const st = (state: string) => ({ state, attributes: { unit_of_measurement: 'W' } });
const states = { 'sensor.i': st('900'), 'sensor.main': st('700'), 'sensor.boiler': st('500') };
const mount = async (config: any, avail: number, s: object = states) => {
  const el = document.createElement('my-energy-graph-card') as any;
  el.setConfig(config);
  el.hass = { states: s };
  el._avail = avail;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
};
const resize = async (el: any, w: number) => { el._avail = w; await el.updateComplete; };
const stacked = (el: any) => !!el.shadowRoot.querySelector('.egc-stack');

describe('narrow: конфіг', () => {
  it('за замовчуванням cards нижче 480', () => {
    expect(normalizeConfig(cfg()).narrow).toEqual({ mode: 'cards', below: 480 });
  });
  it('задані значення', () => {
    expect(normalizeConfig(cfg({ narrow: { mode: 'diagram', below: 600 } })).narrow).toEqual({ mode: 'diagram', below: 600 });
  });
  it.each(['cards', { mode: 'tiles' }, { below: 0 }, { below: '480' }])('невалідне значення %j', (v) => {
    expect(() => normalizeConfig(cfg({ narrow: v }))).toThrow(/narrow/);
  });
  it('редактор пише лише відмінне від дефолту', () => {
    let c: any = cfg();
    c = applyGeneral(c, { ...generalToForm(c), narrow_mode: 'diagram' });
    expect(c.narrow).toEqual({ mode: 'diagram' });
    c = applyGeneral(c, { ...generalToForm(c), narrow_below: 600 });
    expect(c.narrow).toEqual({ mode: 'diagram', below: 600 });
    c = applyGeneral(c, { ...generalToForm(c), narrow_mode: 'cards', narrow_below: 480 });
    expect('narrow' in c).toBe(false);
  });
});

describe('порядок карток', () => {
  const ids = (nodes: Array<[string, NodeType, number, number]>, edges: string[] = []) => stackOrder(
    nodes.map(([id, type]) => ({ id, type })),
    edges.map((e) => { const [from, to] = e.split('>'); return { from, to }; }),
    Object.fromEntries(nodes.map(([id, , x, y]) => [id, { x, y }])),
  ).map((n) => n.id);
  it('генерація, мережа, інвертор, накопичення, споживачі, незалежно від місця на схемі', () => {
    expect(ids([
      ['home', 'main_load', 500, 0], ['battery', 'battery', 250, 10], ['inv', 'inverter', 250, 160],
      ['grid', 'grid', 0, 150], ['solar', 'solar', 250, 300],
    ], ['grid>inv', 'solar>inv', 'battery>inv', 'inv>home'])).toEqual(['solar', 'grid', 'inv', 'battery', 'home']);
  });
  it('custom: лише віддає — генератор, бере й віддає — прохідний, лише бере — споживач', () => {
    expect(ids([
      ['pump', 'custom', 0, 0], ['ats', 'custom', 0, 100], ['grid', 'grid', 0, 200], ['generator', 'custom', 0, 300],
    ], ['grid>ats', 'generator>ats', 'ats>pump'])).toEqual(['generator', 'grid', 'ats', 'pump']);
  });
  it('усередині ролі: за напрямком зʼєднань', () => {
    expect(ids([['meter', 'meter', 0, 0], ['grid', 'grid', 0, 100]], ['grid>meter'])).toEqual(['grid', 'meter']);
  });
  it('усередині ролі без зʼєднань: зверху вниз, далі зліва направо', () => {
    expect(ids([['c', 'load', 0, 100], ['b', 'load', 400, 0], ['a', 'load', 0, 0]])).toEqual(['a', 'b', 'c']);
  });
  it('цикл не губить вузли', () => {
    expect(ids([['a', 'load', 0, 0], ['b', 'load', 0, 100]], ['a>b', 'b>a'])).toEqual(['a', 'b']);
  });
  it('порожньо', () => expect(ids([])).toEqual([]));
});

describe('колонка карток', () => {
  it('вузько: картки замість схеми', async () => {
    const r = (await mount(cfg(), 375)).shadowRoot!;
    expect(r.querySelectorAll('.egc-card-node')).toHaveLength(2);
    expect(r.querySelector('.canvas')).toBeNull();
    expect(r.querySelector('.egc-node')).toBeNull();
    expect(r.querySelector('.egc-conn')).toBeNull();
    expect(r.querySelector('[data-id="main_load"] .value')!.textContent).toContain('700');
  });
  it.each([0, 480, 900])('ширина %i: схема', async (w) => {
    expect(stacked(await mount(cfg(), w))).toBe(false);
  });
  it('mode: diagram лишає схему', async () => {
    expect(stacked(await mount(cfg({ narrow: { mode: 'diagram' } }), 320))).toBe(false);
  });
  it('свій поріг', async () => {
    expect(stacked(await mount(cfg({ narrow: { below: 700 } }), 650))).toBe(true);
  });
  it('гістерезис: назад до схеми лише з запасом 16 px', async () => {
    const el = await mount(cfg(), 470);
    await resize(el, 490);
    expect(stacked(el)).toBe(true);
    await resize(el, 500);
    expect(stacked(el)).toBe(false);
    await resize(el, 484);
    expect(stacked(el)).toBe(false);
  });
  it('активний стан і unavailable', async () => {
    const el = await mount(cfg(), 375, { 'sensor.i': st('900') });
    const r = el.shadowRoot!;
    expect(r.querySelector('[data-id="inverter"]').dataset.state).toBe('active');
    expect(r.querySelector('[data-id="main_load"]').dataset.state).toBe('unavailable');
  });
  it('secondary, SoC, бейдж стану', async () => {
    const el = await mount(cfg({}, {
      secondary: [{ entity: 'sensor.temp', label: 'T' }], soc: 'sensor.soc',
      badges: [{ entity: 'binary_sensor.fault', label: 'Fault' }],
    }), 375, { ...states, 'sensor.temp': { state: '21', attributes: {} }, 'sensor.soc': st('72'), 'binary_sensor.fault': { state: 'on', attributes: {} } });
    const card = el.shadowRoot!.querySelector('[data-id="main_load"]');
    expect(card.querySelector('.secondary').textContent).toContain('21');
    expect(card.querySelector('.soc').textContent).toContain('72%');
    expect(card.querySelector('.sn-badges').textContent).toContain('Fault');
  });
  it('відключення', async () => {
    const el = await mount(cfg({}, { status: { entity: 'binary_sensor.grid', outage: ['off'], label: 'No power' } }), 375,
      { ...states, 'binary_sensor.grid': { state: 'off', attributes: {} } });
    const card = el.shadowRoot!.querySelector('[data-id="main_load"]');
    expect(card.dataset.state).toBe('outage');
    expect(card.querySelector('.value.outage').textContent).toBe('No power');
  });
  it('режим kWh: значення з лічильника', async () => {
    const el = await mount(cfg({ periods: ['today'] }, { energy: 'sensor.main_kwh' }), 375);
    (el.shadowRoot!.querySelector('[data-key="energy"]') as HTMLElement).click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-id="main_load"] .value')!.textContent).toContain('—');
    expect(el.shadowRoot!.querySelector('[data-id="inverter"] .value')).toBeNull();
  });
  it('тап по картці відкриває сутність вузла', async () => {
    const el = await mount(cfg(), 375);
    const opened: string[] = [];
    el.addEventListener('hass-more-info', (e: CustomEvent) => opened.push(e.detail.entityId));
    (el.shadowRoot!.querySelector('[data-id="main_load"]') as HTMLElement).click();
    expect(opened).toEqual(['sensor.main']);
  });
});

describe('споживачі в картці', () => {
  const load = (mode: string) => ({ breakdown: { mode }, children: [{ entity: 'sensor.boiler', label: 'Boiler' }] });
  it.each(['collapsible', 'drawer'])('%s: розгортається на місці, тап по перемикачу не є тапом по картці', async (mode) => {
    const el = await mount(cfg({}, load(mode)), 375);
    const opened: string[] = [];
    el.addEventListener('hass-more-info', (e: CustomEvent) => opened.push(e.detail.entityId));
    const r = el.shadowRoot!;
    expect(r.querySelector('.bd-list')).toBeNull();
    (r.querySelector('.bd-toggle') as HTMLElement).click();
    await el.updateComplete;
    expect(r.querySelector('[data-id="main_load"] .bd-list')!.textContent).toContain('Boiler');
    expect(r.querySelector('.egc-drawer')).toBeNull();
    expect(opened).toEqual([]);
  });
  it('always: список відкритий, перемикача немає', async () => {
    const r = (await mount(cfg({}, load('always')), 375)).shadowRoot!;
    expect(r.querySelector('.bd-list')).not.toBeNull();
    expect(r.querySelector('.bd-toggle')).toBeNull();
  });
  it('fan: список у картці свого вузла, тап відкриває лише споживача', async () => {
    const el = await mount(cfg({}, load('fan')), 375);
    const r = el.shadowRoot!;
    const opened: string[] = [];
    el.addEventListener('hass-more-info', (e: CustomEvent) => opened.push(e.detail.entityId));
    (r.querySelector('[data-id="main_load"] .egc-fan-list [data-clickable]') as HTMLElement).click();
    expect(opened).toEqual(['sensor.boiler']);
    expect(r.querySelectorAll('.egc-fan-list')).toHaveLength(1);
  });
});
