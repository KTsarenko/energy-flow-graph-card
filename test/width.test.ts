// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import { applyGeneral, generalToForm } from '../src/editor/config-ops';

const cfg = (extra: object = {}) => ({ entities: { inverter: { entity: 'sensor.i' } }, ...extra });
const mount = async (config: any, avail: number) => {
  const el = document.createElement('my-energy-graph-card') as any;
  el.setConfig(config);
  el.hass = { states: {} };
  el._avail = avail;
  document.body.appendChild(el);
  await el.updateComplete;
  const canvas = el.shadowRoot!.querySelector('.canvas') as HTMLElement;
  return {
    el, width: parseFloat(canvas.style.width),
    scale: parseFloat(/scale\((.+)\)/.exec(canvas.style.transform)![1]), left: parseFloat(canvas.style.left),
  };
};

describe('max_width', () => {
  it('без ключа: не збільшується і стоїть зліва', async () => {
    expect(await mount(cfg(), 2000)).toMatchObject({ scale: 1, left: 0 });
  });
  it('full: на всю ширину картки', async () => {
    const r = await mount(cfg({ max_width: 'full' }), 1024);
    expect(r.width * r.scale).toBeCloseTo(1000);
    expect(r.left).toBeCloseTo(0);
  });
  it('число: до цієї ширини, по центру', async () => {
    const r = await mount(cfg({ max_width: 600 }), 1024);
    expect(r.width * r.scale).toBeCloseTo(600);
    expect(r.left).toBeCloseTo(200);
  });
  it.each([0, -5, 'wide', true])('невалідне значення %j', (v) => {
    expect(() => normalizeConfig(cfg({ max_width: v }))).toThrow(/max_width/);
  });
  it('редактор: full, число, очищення', () => {
    let c: any = cfg();
    c = applyGeneral(c, { ...generalToForm(c), max_width: 'full' });
    expect(c.max_width).toBe('full');
    c = applyGeneral(c, { ...generalToForm(c), max_width: '900' });
    expect(c.max_width).toBe(900);
    c = applyGeneral(c, { ...generalToForm(c), max_width: '' });
    expect('max_width' in c).toBe(false);
  });
});

describe('layout за замовчуванням', () => {
  it('картка без ключа layout малюється', async () => {
    const { el } = await mount(cfg(), 500);
    expect(el.shadowRoot!.querySelector('.error')).toBeNull();
    expect(el.shadowRoot!.querySelector('.egc-node')).not.toBeNull();
  });
});

describe('віяло на вузькому екрані', () => {
  // схема на вузькій картці: за замовчуванням там уже колонка карток (test/stack.test.ts)
  const fan = (ring = false) => ({ narrow: { mode: 'diagram' }, entities: { main_load: {
    entity: 'sensor.main', breakdown: { mode: 'fan', side: 'right' },
    children: [{ entity: 'sensor.boiler', label: 'Boiler', ...(ring ? { indicator: { type: 'ring' } } : {}) }, { entity: 'sensor.ev', label: 'EV' }],
  } } });
  it('вузько: віяла немає, споживачі списком під схемою', async () => {
    const { el } = await mount(fan(), 360);
    const r = el.shadowRoot!;
    expect(r.querySelectorAll('.egc-fan-item:not([data-side="list"])')).toHaveLength(0);
    expect(r.querySelectorAll('.egc-conn[data-fan]')).toHaveLength(0);
    expect(Array.from<Element>(r.querySelectorAll('.egc-fan-list .fi-name')).map((e) => e.textContent)).toEqual(['Boiler', 'EV']);
  });
  it('широко: віяло як раніше, списку немає', async () => {
    const { el } = await mount(fan(), 1200);
    expect(el.shadowRoot!.querySelector('.egc-fan-list')).toBeNull();
    expect(el.shadowRoot!.querySelectorAll('.egc-conn[data-fan]').length).toBeGreaterThan(0);
  });
  it('зміна ширини перемикає туди й назад', async () => {
    const { el } = await mount(fan(), 1200);
    el._avail = 360; await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.egc-fan-list')).not.toBeNull();
    el._avail = 1200; await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.egc-fan-list')).toBeNull();
  });
  it('кільце зберігається у списку, тап відкриває сутність', async () => {
    const { el } = await mount(fan(true), 360);
    const r = el.shadowRoot!;
    expect(r.querySelector('.egc-fan-list .fi-ring')).not.toBeNull();
    const opened: string[] = [];
    el.addEventListener('hass-more-info', (e: CustomEvent) => opened.push(e.detail.entityId));
    (r.querySelector('.egc-fan-list .egc-fan-item') as HTMLElement).click();
    expect(opened).toEqual(['sensor.boiler']);
  });
});
