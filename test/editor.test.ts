// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import type { EnergyGraphCardEditor } from '../src/editor/egc-editor';
import { normalizeConfig } from '../src/core/normalize';

const config = () => ({
  type: 'custom:my-energy-graph-card',
  layout: 'inverter_centered',
  entities: {
    meter: { entity: 'sensor.grid' },
    inverter: { entity: 'sensor.inv' },
  },
  connections: [{ from: 'meter', to: 'inverter' }],
});

async function mount(lang = 'en') {
  const el = document.createElement('my-energy-graph-card-editor') as EnergyGraphCardEditor;
  el.hass = { language: lang };
  el.setConfig(config());
  document.body.appendChild(el);
  await el.updateComplete;
  const events: any[] = [];
  el.addEventListener('config-changed', (e) => events.push((e as CustomEvent).detail.config));
  return { el, events };
}
const $ = (el: Element, sel: string) => Array.from(el.shadowRoot!.querySelectorAll(sel)) as HTMLElement[];
const tab = async (el: EnergyGraphCardEditor, i: number) => {
  $(el, '.tabs button')[i].click();
  await el.updateComplete;
};
const change = (form: HTMLElement, value: unknown) =>
  form.dispatchEvent(new CustomEvent('value-changed', { detail: { value }, bubbles: true }));

describe('<my-energy-graph-card-editor>', () => {
  it('General: ha-form зі схемою та layout із реєстру', async () => {
    const { el } = await mount();
    const form = $(el, 'ha-form')[0] as any;
    const layoutField = form.schema.find((s: any) => s.name === 'layout');
    expect(layoutField.selector.select.options.map((o: any) => o.value)).toContain('inverter_centered');
    expect(form.data.layout).toBe('inverter_centered');
    expect(form.computeLabel({ name: 'hide_unavailable' })).toBe('Hide unavailable nodes');
  });

  it('локалізація uk', async () => {
    const { el } = await mount('uk');
    expect($(el, '.tabs button').map((b) => b.textContent)).toEqual(['Загальні', 'Вузли', 'З’єднання']);
  });

  it('зміна у формі шле config-changed з оновленим конфігом', async () => {
    const { el, events } = await mount();
    const form = $(el, 'ha-form')[0] as any;
    change(form, { ...form.data, title: 'My Home' });
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe('My Home');
  });

  it('Nodes: панель на кожен вузол, entity picker у схемі, редагування вузла', async () => {
    const { el, events } = await mount();
    await tab(el, 1);
    expect($(el, 'details[data-node]').map((d) => d.dataset.node)).toEqual(['meter', 'inverter']);
    const form = $(el, 'details[data-node="meter"] ha-form')[0] as any;
    expect(form.schema[0].selector).toEqual({ entity: {} });
    change(form, { ...form.data, label: 'Grid Meter' });
    expect(events.at(-1).entities.meter.label).toBe('Grid Meter');
  });

  it('додавання вузла, дитини та з’єднання; видалення вузла чистить з’єднання', async () => {
    const { el, events } = await mount();
    await tab(el, 1);

    const addForm = $(el, '.section ha-form').at(-1) as any;
    change(addForm, { id: 'solar', type: 'solar' });
    await el.updateComplete;
    ($(el, '[data-action="add-node"]')[0]).click();
    await el.updateComplete;
    expect(events.at(-1).entities.solar).toEqual({});

    // дитина з’являється лише після вибору сутності
    ($(el, 'details[data-node="solar"] [data-action="add-child"]')[0]).click();
    await el.updateComplete;
    const draft = $(el, 'details[data-node="solar"] [data-draft] ha-form')[0] as any;
    change(draft, { entity: '', label: 'S1' });
    expect(events.at(-1).entities.solar.children).toBeUndefined();
    change(draft, { entity: 'sensor.string1', label: 'S1' });
    await el.updateComplete;
    expect(events.at(-1).entities.solar.children).toEqual([{ entity: 'sensor.string1', label: 'S1' }]);

    await tab(el, 2);
    ($(el, '[data-action="add-connection"]')[0]).click();
    await el.updateComplete;
    expect(events.at(-1).connections).toHaveLength(2);

    await tab(el, 1);
    ($(el, 'details[data-node="inverter"] [data-action="remove-node"]')[0]).click();
    await el.updateComplete;
    expect(events.at(-1).entities.inverter).toBeUndefined();
    expect(events.at(-1).connections).toEqual([{ from: 'meter', to: 'solar' }]);
    expect(() => normalizeConfig(events.at(-1))).not.toThrow();
  });

  it('невалідний id вузла показує помилку й не шле config-changed', async () => {
    const { el, events } = await mount();
    await tab(el, 1);
    change($(el, '.section ha-form').at(-1) as HTMLElement, { id: 'Bad Id', type: 'load' });
    await el.updateComplete;
    ($(el, '[data-action="add-node"]')[0]).click();
    await el.updateComplete;
    expect($(el, '.error')[0].textContent).toContain('Invalid node id');
    expect(events).toHaveLength(0);
  });

  it('Connections: схема містить вузли, редагування напрямку', async () => {
    const { el, events } = await mount();
    await tab(el, 2);
    const form = $(el, 'details[data-conn="0"] ha-form')[0] as any;
    const from = form.schema[0].schema.find((s: any) => s.name === 'from');
    expect(from.selector.select.options.map((o: any) => o.value)).toEqual(['meter', 'inverter']);
    change(form, { ...form.data, direction: 'bidirectional', invert: true });
    expect(events.at(-1).connections[0]).toEqual({ from: 'meter', to: 'inverter', direction: 'bidirectional', invert: true });
  });

  it('картка віддає редактор через getConfigElement', async () => {
    const Card = customElements.get('my-energy-graph-card') as any;
    expect(Card.getConfigElement().tagName.toLowerCase()).toBe('my-energy-graph-card-editor');
  });
});
