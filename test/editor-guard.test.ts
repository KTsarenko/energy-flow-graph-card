// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import * as ops from '../src/editor/config-ops';

const cfg = (home: object) => ({ entities: { home: { type: 'main_load', ...home } } });
function mount(config: object) {
  const el = document.createElement('my-energy-graph-card-editor') as any;
  el.hass = { language: 'uk' };
  el.setConfig(config);
  const saved: any[] = [];
  el.addEventListener('config-changed', (e: CustomEvent) => saved.push(e.detail.config));
  const edit = (patch: object) => el._try(() => ops.applyNodeForm(el._config, 'home', { ...ops.nodeToForm(el._config.entities.home), ...patch }));
  return { el, saved, edit };
}
const derived = { derived: { plus: ['sensor.a'] } };
const toggle = { tap_action: { action: 'toggle' } };

describe('редактор не віддає в HA конфіг, який картка не прийме', () => {
  it.each([
    ['порахований вузол + своя сутність', derived, (m: any) => m.edit({ entity: 'sensor.real' }), /власну сутність/],
    ['порахований вузол + сутності для суми', derived, (m: any) => m.edit({ entity_more: ['sensor.x', 'sensor.y'] }), /власну сутність/],
    ['порахований вузол + джерело', derived, (m: any) => m.el._try(() => ops.addSource(m.el._config, 'home', { entity: 'sensor.pv' })), /не може мати джерел/],
    ['toggle + друга сутність', { entity: 'switch.a', ...toggle }, (m: any) => m.edit({ entity_more: ['sensor.b'] }), /не знає, що перемикати/],
    ['toggle + стерта сутність', { entity: 'switch.a', ...toggle }, (m: any) => m.edit({ entity: '' }), /не знає, що перемикати/],
  ])('%s', async (_name, home, act, message) => {
    const m = mount(cfg(home));
    document.body.appendChild(m.el);
    act(m);
    await m.el.updateComplete;
    expect(m.saved).toEqual([]);
    expect(m.el.shadowRoot.querySelector('[data-pending]').textContent).toMatch(message);
    m.el.remove();
  });

  it('зберігає сам, щойно конфіг знову цілий', async () => {
    const m = mount(cfg(derived));
    document.body.appendChild(m.el);
    m.edit({ entity: 'sensor.real' });
    m.edit({ derived_plus: [] });
    await m.el.updateComplete;
    expect(m.saved).toEqual([cfg({ entity: 'sensor.real' })]);
    expect(m.el.shadowRoot.querySelector('[data-pending]')).toBeNull();
  });

  it('двокрокове налаштування працює: perform-action, потім служба', () => {
    const m = mount(cfg({ entity: 'sensor.a' }));
    m.edit({ tap_action: 'perform-action' });
    expect(m.saved).toEqual([]);
    m.edit({ tap_path: 'switch.turn_on' });
    expect(m.saved).toHaveLength(1);
    expect(() => normalizeConfig(m.saved[0])).not.toThrow();
  });

  it('двокрокове налаштування працює: toggle на сумі, потім сутність дії', () => {
    const m = mount(cfg({ entity: ['sensor.a', 'sensor.b'] }));
    m.edit({ tap_action: 'toggle' });
    expect(m.saved).toEqual([]);
    m.edit({ tap_entity: 'switch.a' });
    expect(m.saved).toHaveLength(1);
    expect(() => normalizeConfig(m.saved[0])).not.toThrow();
  });

  it('уже зламаний конфіг редагувати не заважає', () => {
    const m = mount(cfg({ entity: 'sensor.a', derived: { plus: ['sensor.b'] } }));
    m.edit({ label: 'Дім' });
    expect(m.saved).toHaveLength(1);
  });

  it('setConfig іззовні скидає незбережене', () => {
    const m = mount(cfg(derived));
    m.edit({ entity: 'sensor.real' });
    m.el.setConfig(cfg(derived));
    expect(m.el._pending).toBeUndefined();
  });
});
