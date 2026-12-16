// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src/index';
import type { EnergyGraphCard } from '../src/render/egc-card';
import { normalizeConfig } from '../src/core/normalize';
import { flowMotion, MOTION_DEFAULTS } from '../src/state/motion';
import { collectEntityIds, hassChangeMatters } from '../src/state/tracked';

const st = (state: string) => ({ state, attributes: { unit_of_measurement: 'W' } });

describe('collectEntityIds', () => {
  it.each([
    ['вузол', { entity: 'sensor.x' }],
    ['сума', { entity: ['sensor.x', 'sensor.y'] }],
    ['derived', { derived: { plus: ['sensor.y'], minus: ['sensor.x'] } }],
    ['джерело', { sources: { items: [{ entity: 'sensor.x' }] } }],
    ['SoC джерела', { sources: { items: [{ entity: 'sensor.y', soc: 'sensor.x' }] } }],
    ['soc', { soc: 'sensor.x' }],
    ['бейдж', { badges: [{ entity: 'sensor.x' }] }],
    ['відключення', { status: { entity: 'sensor.x', outage: ['off'] } }],
    ['secondary', { secondary: [{ entity: 'sensor.x' }] }],
    ['споживач', { children: [{ entity: 'sensor.x' }] }],
    ['статус споживача', { children: [{ entity: 'sensor.y', status: { entity: 'sensor.x' } }] }],
    ['значення споживача', { children: [{ entity: 'sensor.y', secondary: [{ entity: 'sensor.x' }] }] }],
    ['залишок', { breakdown: { remainder: { entity: 'sensor.x' } } }],
  ])('%s', (_name, node) => {
    expect(collectEntityIds(normalizeConfig({ entities: { a: node } }))).toContain('sensor.x');
  });
  it.each([
    ['лінія', { connections: [{ from: 'a', to: 'b', entity: 'sensor.x' }] }],
    ['max_power', { animation: { max_power: 'sensor.x' } }],
    ['поточний тариф', { tariffs: { current: 'sensor.x', items: [{ cost: 'sensor.c' }] } }],
    ['ціна', { tariffs: { items: [{ cost: 'sensor.c', price: 'sensor.x' }] } }],
    ['економія', { tariffs: { items: [{ cost: 'sensor.c' }], savings: [{ entity: 'sensor.x' }] } }],
  ])('%s', (_name, extra) => {
    expect(collectEntityIds(normalizeConfig({ entities: { a: {}, b: {} }, ...extra }))).toContain('sensor.x');
  });
});

describe('hassChangeMatters', () => {
  const a = st('1');
  const base: any = { language: 'uk', states: { 'sensor.a': a } };
  it('чужа сутність: ні', () => {
    expect(hassChangeMatters(['sensor.a'], base, { ...base, states: { 'sensor.a': a, 'light.x': st('on') } })).toBe(false);
  });
  it('своя, поява, зникнення, мова, зʼєднання: так', () => {
    expect(hassChangeMatters(['sensor.a'], base, { ...base, states: { 'sensor.a': st('2') } })).toBe(true);
    expect(hassChangeMatters(['sensor.a', 'sensor.b'], base, { ...base, states: { 'sensor.a': a, 'sensor.b': st('1') } })).toBe(true);
    expect(hassChangeMatters(['sensor.a'], base, { ...base, states: {} })).toBe(true);
    expect(hassChangeMatters(['sensor.a'], base, { ...base, language: 'en' })).toBe(true);
    expect(hassChangeMatters(['sensor.a'], base, { ...base, connection: {} })).toBe(true);
  });
});

const names = ['grid', 'meter', 'inverter', 'solar', 'battery', 'direct_load', 'main_load', 'backup_load'];
const config = {
  animation: { max_power: 1000 },
  entities: Object.fromEntries(names.map((n) => [n, { entity: `sensor.${n}` }])),
  connections: [['grid', 'meter'], ['meter', 'direct_load'], ['meter', 'inverter'], ['solar', 'inverter'],
    ['battery', 'inverter'], ['inverter', 'main_load'], ['inverter', 'backup_load']].map(([from, to]) => ({ from, to })),
};
const states = Object.fromEntries(names.map((n) => [`sensor.${n}`, st('1500')]));

async function mount() {
  const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
  el.setConfig(config);
  el.hass = { language: 'uk', states } as any;
  document.body.appendChild(el);
  await el.updateComplete;
  await el.updateComplete;
  return el;
}
afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

describe('оновлення картки', () => {
  const push = async (el: EnergyGraphCard, patch: object, extra: object = {}) => {
    el.hass = { language: 'uk', states: { ...states, ...patch }, ...extra } as any;
    await el.updateComplete;
  };
  it('чужі сутності не перемальовують картку', async () => {
    const el = await mount();
    const render = vi.spyOn(el as any, 'render');
    for (let i = 0; i < 50; i++) await push(el, { 'light.hall': st(String(i)) });
    expect(render).not.toHaveBeenCalled();
  });
  it('своя сутність перемальовує, і значення нове', async () => {
    const el = await mount();
    await push(el, { 'sensor.solar': st('777') });
    expect(el.shadowRoot!.querySelector('.egc-node[data-id="solar"] .value')!.textContent).toContain('777');
  });
  it('своя зміна після серії чужих не губиться', async () => {
    const el = await mount();
    await push(el, { 'light.hall': st('a') });
    await push(el, { 'light.hall': st('b') });
    await push(el, { 'light.hall': st('b'), 'sensor.solar': st('333') });
    expect(el.shadowRoot!.querySelector('.egc-node[data-id="solar"] .value')!.textContent).toContain('333');
  });
  it('requestUpdate (шаблон, статистика) разом із чужою зміною не пропускається', async () => {
    const el = await mount();
    const render = vi.spyOn(el as any, 'render');
    el.requestUpdate();
    await push(el, { 'light.hall': st('x') });
    expect(render).toHaveBeenCalledTimes(1);
  });
  it('зміна мови перемальовує', async () => {
    const el = await mount();
    const render = vi.spyOn(el as any, 'render');
    await push(el, {}, { language: 'en' });
    expect(render).toHaveBeenCalledTimes(1);
  });
});

describe('6+ ліній із 5 точками', () => {
  it('на довгій лінії при максимальній потужності 5 точок', () => {
    expect(flowMotion(5000, 175, MOTION_DEFAULTS).dots).toBe(5);
  });
  it('7 ліній анімуються, а нове значення не пересоздає їхні елементи', async () => {
    const el = await mount();
    const flows = () => Array.from(el.shadowRoot!.querySelectorAll('.egc-conn[data-anim="on"] path.flow'));
    const before = flows();
    expect(before).toHaveLength(7);
    for (let i = 0; i < 20; i++) {
      el.hass = { language: 'uk', states: Object.fromEntries(names.map((n) => [`sensor.${n}`, st(String(1200 + i))])) } as any;
      await el.updateComplete;
    }
    const after = flows();
    expect(after).toHaveLength(7);
    after.forEach((p, i) => expect(p).toBe(before[i]));
  });
});

describe('виміряна висота вузла', () => {
  /** jsdom не верстає: підставляємо, де закінчується контент вузла solar */
  let bottom = 50;
  const stub = () => {
    const isLast = (el: HTMLElement) => el.parentElement?.matches('.egc-node') && el === el.parentElement.lastElementChild;
    const solar = (el: HTMLElement) => (el.parentElement as HTMLElement).dataset.id === 'solar';
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) { return isLast(this) ? (solar(this) ? bottom : 50) - 20 : 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return isLast(this) ? 20 : 0; });
  };
  const settle = async (el: EnergyGraphCard) => {
    el.requestUpdate();
    for (let i = 0; i < 4; i++) await el.updateComplete;
  };
  const height = (el: EnergyGraphCard, id: string) =>
    (el.shadowRoot!.querySelector(`.egc-node[data-id="${id}"]`) as HTMLElement).style.height;

  it('росте до контенту, сусіди не міняються, назад до оцінки коли знову влазить', async () => {
    bottom = 50;
    stub();
    const el = await mount();
    await settle(el);
    expect(height(el, 'solar')).toBe('70px');
    bottom = 135;
    await settle(el);
    expect(height(el, 'solar')).toBe('145px');
    expect(height(el, 'battery')).toBe('70px');
    await settle(el);
    expect(height(el, 'solar')).toBe('145px');
    bottom = 50;
    await settle(el);
    expect(height(el, 'solar')).toBe('70px');
  });
  it('невидима картка (нульові розміри) нічого не міряє', async () => {
    const el = await mount();
    await settle(el);
    expect(height(el, 'solar')).toBe('70px');
  });
});
