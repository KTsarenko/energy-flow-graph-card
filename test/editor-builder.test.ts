// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import type { EnergyGraphCardEditor } from '../src/editor/egc-editor';
import {
  addListItem, addNode, applyNodeForm, applyTemplate, configWarnings, listItemForm, nodeToForm, removeListItem,
  uniqueNodeId, updateListItem,
} from '../src/editor/config-ops';
import { TEMPLATES } from '../src/editor/templates';
import { normalizeConfig } from '../src/core/normalize';

describe('addNode: id із типу', () => {
  it('порожній id бере тип, далі _2, _3', () => {
    let c: any = {};
    c = addNode(c, '', 'battery');
    c = addNode(c, '', 'battery');
    c = addNode(c, '', 'battery');
    expect(Object.keys(c.entities)).toEqual(['battery', 'battery_2', 'battery_3']);
    expect(c.entities.battery_2).toEqual({ type: 'battery' });
    expect(uniqueNodeId({ entities: { a: {} } }, 'a')).toBe('a_2');
  });
  it('явний невалідний id і далі помилка', () => {
    expect(() => addNode({}, 'Bad Id', 'load')).toThrow(/Invalid node id/);
  });
});

describe('шаблони топології', () => {
  it('жодних сутностей: лише вузли й лінії; результат валідний для картки', () => {
    for (const t of TEMPLATES) {
      const c: any = applyTemplate({ type: 'custom:x', layout: 'inverter_centered' }, t.id);
      expect(Object.values(c.entities).every((n: any) => n.entity === undefined)).toBe(true);
      expect(JSON.stringify(c)).not.toMatch(/sensor\.|binary_sensor\./);
      expect(c.connections).toHaveLength(t.connections.length);
      expect(() => normalizeConfig(c)).not.toThrow();
    }
  });
  it('існуючі вузли й лінії не чіпаємо і не дублюємо', () => {
    const base: any = {
      entities: { solar: { entity: 'sensor.my_pv', label: 'Дах' } },
      connections: [{ from: 'inverter', to: 'solar' }],
    };
    const c: any = applyTemplate(base, 'solar_grid');
    expect(c.entities.solar).toEqual({ entity: 'sensor.my_pv', label: 'Дах' });
    expect(c.connections.filter((x: any) => (x.from === 'solar' && x.to === 'inverter') || (x.from === 'inverter' && x.to === 'solar'))).toHaveLength(1);
    expect(applyTemplate(c, 'solar_grid')).toEqual(c);
    expect(() => applyTemplate({}, 'nope')).toThrow(/Unknown template/);
  });
});

describe('soc у формі вузла', () => {
  const base = () => ({ entities: { battery: { entity: 'sensor.p' } } });
  it('коротка форма, low, очищення', () => {
    let c: any = applyNodeForm(base(), 'battery', { ...nodeToForm(base().entities.battery), soc_entity: 'sensor.soc' });
    expect(c.entities.battery.soc).toBe('sensor.soc');
    c = applyNodeForm(c, 'battery', { ...nodeToForm(c.entities.battery), soc_low: 35 });
    expect(c.entities.battery.soc).toEqual({ entity: 'sensor.soc', low: 35 });
    expect(nodeToForm(c.entities.battery)).toMatchObject({ soc_entity: 'sensor.soc', soc_low: 35 });
    c = applyNodeForm(c, 'battery', { ...nodeToForm(c.entities.battery), soc_entity: '' });
    expect('soc' in c.entities.battery).toBe(false);
  });
});

describe('списки secondary і badges', () => {
  const base = (): any => ({ entities: { inverter: { entity: 'sensor.i' } } });
  it('додавання, зміна, видалення; потрібна сутність', () => {
    expect(() => addListItem(base(), 'inverter', 'badges', { entity: '' })).toThrow(/entity/);
    let c: any = addListItem(base(), 'inverter', 'badges', { entity: 'binary_sensor.f', label: 'Fault', when: 'on, Fault', color: '' });
    expect(c.entities.inverter.badges).toEqual([{ entity: 'binary_sensor.f', label: 'Fault', when: ['on', 'Fault'] }]);
    c = updateListItem(c, 'inverter', 'badges', 0, { ...listItemForm('badges', c.entities.inverter.badges[0]), above: 5, when: '' });
    expect(c.entities.inverter.badges[0]).toEqual({ entity: 'binary_sensor.f', label: 'Fault', above: 5 });
    expect(() => normalizeConfig({ ...c, connections: [] , entities: { ...c.entities } })).not.toThrow();
    c = removeListItem(c, 'inverter', 'badges', 0);
    expect('badges' in c.entities.inverter).toBe(false);
  });
  it('secondary як один об’єкт читається як список, зайві ключі зберігаються', () => {
    const c: any = { entities: { n: { entity: 'sensor.a', secondary: { entity: 'sensor.s', label: 'L', attribute: 'x' } } } };
    const u: any = updateListItem(c, 'n', 'secondary', 0, { entity: 'sensor.s', label: 'New', icon: '', unit: '' });
    expect(u.entities.n.secondary).toEqual([{ entity: 'sensor.s', label: 'New', attribute: 'x' }]);
  });
});

describe('configWarnings', () => {
  it('вузол без сутності, ізольований, висяче з’єднання', () => {
    const w = configWarnings({
      entities: { a: { entity: 'sensor.a' }, b: {}, c: { children: [{ entity: 'sensor.x' }] } },
      connections: [{ from: 'a', to: 'b' }, { from: 'a', to: 'ghost' }],
    });
    expect(w).toEqual([
      { code: 'no_entity', node: 'b' },
      { code: 'isolated', node: 'c' },
      { code: 'dangling', node: 'ghost' },
    ]);
  });
  it('повний конфіг без попереджень; єдиний вузол не ізольований', () => {
    expect(configWarnings({ entities: { a: { entity: 'sensor.a' } } })).toEqual([]);
  });
});

describe('редактор: UI', () => {
  async function mount(config: any, lang = 'en') {
    const el = document.createElement('my-energy-graph-card-editor') as EnergyGraphCardEditor;
    el.hass = { language: lang };
    el.setConfig(config);
    document.body.appendChild(el);
    await el.updateComplete;
    const events: any[] = [];
    el.addEventListener('config-changed', (e) => events.push((e as CustomEvent).detail.config));
    el.shadowRoot!.querySelectorAll<HTMLElement>('.tabs button')[1].click();
    await el.updateComplete;
    return { el, events };
  }
  const $ = (el: Element, sel: string) => Array.from(el.shadowRoot!.querySelectorAll(sel)) as HTMLElement[];
  const change = (form: HTMLElement, value: unknown) =>
    form.dispatchEvent(new CustomEvent('value-changed', { detail: { value }, bubbles: true }));

  it('шаблон створює порожні вузли й показує попередження', async () => {
    const { el, events } = await mount({ type: 'custom:x' });
    $(el, '[data-action="apply-template"]')[0].click();
    await el.updateComplete;
    expect(Object.keys(events.at(-1).entities)).toContain('battery');
    expect($(el, '[data-warning="no_entity"]').length).toBeGreaterThan(5);
    expect($(el, 'details[data-node="battery"] .warn')).toHaveLength(1);
  });
  it('попередження українською з назвою вузла', async () => {
    const { el } = await mount({ entities: { solar: {} }, connections: [] }, 'uk');
    expect($(el, '[data-warning="no_entity"]')[0].textContent).toBe('Вузол «solar» ще без сутності');
  });
  it('форма вузла має soc, підказки задані', async () => {
    const { el } = await mount({ entities: { battery: { entity: 'sensor.b' } } });
    const form = $(el, 'details[data-node="battery"] ha-form')[0] as any;
    expect(form.schema.flatMap((s: any) => (s.schema ? s.schema : [s])).map((s: any) => s.name)).toEqual(expect.arrayContaining(['soc_entity', 'soc_low']));
    expect(form.computeHelper({ name: 'soc_entity' })).toContain('0..100');
    expect(form.computeHelper({ name: 'title' })).toBeUndefined();
  });
  it('бейдж: чернетка стає елементом, щойно обрано сутність', async () => {
    const { el, events } = await mount({ entities: { inverter: { entity: 'sensor.i' } } });
    $(el, '[data-list="badges"] [data-action="add-item"]')[0].click();
    await el.updateComplete;
    const draft = $(el, '[data-list="badges"] [data-draft-item] ha-form')[0];
    change(draft, { entity: '', label: 'F' });
    expect(events).toHaveLength(0);
    change(draft, { entity: 'binary_sensor.fault', label: 'F' });
    await el.updateComplete;
    expect(events.at(-1).entities.inverter.badges).toEqual([{ entity: 'binary_sensor.fault', label: 'F' }]);
    expect($(el, '[data-list="badges"] [data-item]')).toHaveLength(1);
    $(el, '[data-list="badges"] [data-action="remove-item"]')[0].click();
    await el.updateComplete;
    expect(events.at(-1).entities.inverter.badges).toBeUndefined();
  });
  it('додавання вузла без id бере id із типу', async () => {
    const { el, events } = await mount({ entities: { inverter: { entity: 'sensor.i' } } });
    change($(el, '.section ha-form').at(-1)!, { id: '', type: 'battery' });
    await el.updateComplete;
    $(el, '[data-action="add-node"]')[0].click();
    await el.updateComplete;
    expect(Object.keys(events.at(-1).entities)).toEqual(['inverter', 'battery']);
  });
});
