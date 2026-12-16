// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import '../src/index';
import type { EnergyGraphCard } from '../src/render/egc-card';

const st = (state: string, unit = 'W') => ({ state, attributes: { unit_of_measurement: unit } });

const config = {
  layout: 'inverter_centered',
  entities: {
    meter: { entity: 'sensor.grid', label: 'Grid Meter' },
    direct_load: {
      entity: 'sensor.direct', kind: 'calculated', hide_if: { zero: true },
      children: [{ entity: 'sensor.kitchen', label: 'Kitchen' }, { entity: 'sensor.boiler', label: 'Boiler' }],
    },
    inverter: { entity: 'sensor.inv' },
    solar: { entity: 'sensor.pv' },
    battery: { entity: 'sensor.bat' },
    main_load: {
      entity: 'sensor.main', secondary: [{ entity: 'sensor.main_today', label: 'Today' }],
      breakdown: { mode: 'always', show: ['value', 'percent'] },
      children: [{ entity: 'sensor.living', label: 'Living' }, { entity: 'sensor.office', label: 'Office' }],
    },
    backup_load: { entity: 'sensor.backup' },
  },
  connections: [
    { from: 'meter', to: 'direct_load' }, { from: 'meter', to: 'inverter' },
    { from: 'solar', to: 'inverter' }, { from: 'battery', to: 'inverter' },
    { from: 'inverter', to: 'main_load' }, { from: 'inverter', to: 'backup_load' },
  ],
};

const states = (over: Record<string, any> = {}) => ({
  states: {
    'sensor.grid': st('2500'), 'sensor.direct': st('800'), 'sensor.kitchen': st('300'), 'sensor.boiler': st('400'),
    'sensor.inv': st('1700'), 'sensor.pv': st('3200'), 'sensor.bat': st('-1100'),
    'sensor.main': st('2100'), 'sensor.main_today': st('5.1', 'kWh'), 'sensor.living': st('1000'), 'sensor.office': st('600'),
    'sensor.backup': st('300'),
    ...over,
  },
});

async function mount(hassOver?: Record<string, any>): Promise<EnergyGraphCard> {
  const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
  el.setConfig(config);
  el.hass = states(hassOver) as any;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}
const q = (el: Element, sel: string) => Array.from(el.shadowRoot!.querySelectorAll(sel));

describe('<my-energy-graph-card>', () => {
  beforeAll(() => { document.body.innerHTML = ''; });

  it('рендерить усі вузли й лінії', async () => {
    const el = await mount();
    expect(q(el, '.egc-node').map((n) => n.getAttribute('data-id')).sort()).toEqual(
      ['backup_load', 'battery', 'direct_load', 'inverter', 'main_load', 'meter', 'solar']);
    expect(q(el, '.egc-conn')).toHaveLength(6);
  });

  it('значення, kind-бейдж і secondary', async () => {
    const el = await mount();
    const direct = q(el, '.egc-node[data-id="direct_load"]')[0];
    expect(direct.querySelector('.badge')?.textContent).toBe('ƒ');
    const solar = q(el, '.egc-node[data-id="solar"]')[0];
    expect(solar.querySelector('.value')?.textContent).toContain('3.2');
    const main = q(el, '.egc-node[data-id="main_load"]')[0];
    expect(main.querySelector('.secondary')?.textContent).toContain('Today: 5.1 kWh');
  });

  it('батарея: від\u2019ємне значення = заряд, лінія йде від inverter до battery', async () => {
    const el = await mount();
    const c = q(el, '.egc-conn[data-id="battery->inverter"]')[0];
    expect(c.getAttribute('data-kind')).toBe('charge');
    expect(c.getAttribute('data-dir')).toBe('rev');
    expect(c.getAttribute('data-anim')).toBe('on');
  });

  it('meter→inverter: import, анімація вперед', async () => {
    const el = await mount();
    const c = q(el, '.egc-conn[data-id="meter->inverter"]')[0];
    expect(c.getAttribute('data-kind')).toBe('import');
    expect(c.getAttribute('data-dir')).toBe('fwd');
  });

  it('breakdown "always" показує дітей і відсотки', async () => {
    const el = await mount();
    const rows = q(el, '.egc-node[data-id="main_load"] .bd-row');
    expect(rows.map((r) => r.querySelector('.name')?.textContent)).toEqual(['Living', 'Office', 'Other']);
    expect(rows[0].querySelector('.pct')?.textContent).toBe('48%');
  });

  it('collapsible: за замовчуванням згорнуто, клік розгортає й збільшує вузол', async () => {
    const el = await mount();
    const node = () => q(el, '.egc-node[data-id="direct_load"]')[0] as HTMLElement;
    expect(node().querySelectorAll('.bd-row')).toHaveLength(0);
    const h0 = parseFloat(node().style.height);
    (node().querySelector('.bd-toggle') as HTMLElement).click();
    await el.updateComplete;
    expect(node().querySelectorAll('.bd-row').length).toBeGreaterThan(0);
    expect(parseFloat(node().style.height)).toBeGreaterThan(h0);
  });

  it('hide_if zero ховає вузол і його лінію', async () => {
    const el = await mount({ 'sensor.direct': st('0') });
    expect(q(el, '.egc-node[data-id="direct_load"]')).toHaveLength(0);
    expect(q(el, '.egc-conn[data-id="meter->direct_load"]')).toHaveLength(0);
    expect(q(el, '.egc-conn')).toHaveLength(5);
  });

  it('unavailable: вузол позначений, лінія без анімації', async () => {
    const el = await mount({ 'sensor.pv': st('unavailable') });
    expect(q(el, '.egc-node[data-id="solar"]')[0].getAttribute('data-state')).toBe('unavailable');
    const c = q(el, '.egc-conn[data-id="solar->inverter"]')[0];
    expect(c.getAttribute('data-state')).toBe('unavailable');
    expect(c.getAttribute('data-anim')).toBe('off');
  });

  it('клік по вузлу відправляє hass-more-info', async () => {
    const el = await mount();
    let detail: any;
    el.addEventListener('hass-more-info', (e) => { detail = (e as CustomEvent).detail; });
    (q(el, '.egc-node[data-id="solar"]')[0] as HTMLElement).click();
    expect(detail).toEqual({ entityId: 'sensor.pv' });
  });

  it('lines: smooth малює криві в тих самих портах, style.curve перевизначає, за замовчуванням ламані', async () => {
    const d = (el: EnergyGraphCard, id: string) => (q(el, `.egc-conn[data-id="${id}"] .base`)[0] as Element).getAttribute('d')!;
    const make = async (extra: Record<string, unknown>, conns = config.connections) => {
      const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
      el.setConfig({ ...config, ...extra, connections: conns });
      el.hass = states() as any;
      document.body.appendChild(el);
      await el.updateComplete;
      return el;
    };
    const def = await make({});
    const smooth = await make({ lines: 'smooth' });
    const id = 'inverter->main_load';
    expect(d(def, id)).toContain('L');
    expect(d(def, id)).not.toContain('C');
    expect(d(smooth, id)).toContain('C');
    // порти (початок і кінець) збігаються з ортогональним маршрутом
    const nums = (s: string) => (s.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    const a = nums(d(def, id)); const b = nums(d(smooth, id));
    expect([b[0], b[1]]).toEqual([a[0], a[1]]);
    expect([b[b.length - 2], b[b.length - 1]]).toEqual([a[a.length - 2], a[a.length - 1]]);

    const over = await make({ lines: 'smooth' }, config.connections.map((c) =>
      c.to === 'main_load' ? { ...c, style: { curve: 'straight' } } : c) as any);
    expect(d(over, id)).toMatch(/^M[\d. ]+ L[\d. ]+$/);
    expect(d(over, 'inverter->backup_load')).toContain('C');
  });

  it.each([
    ['smooth', /^M[\d. ]+ C[\d. ]+$/],
    ['straight', /^M[\d. ]+ L[\d. ]+$/],
    ['orthogonal', /^M[\d. ]+( L[\d. ]+){3}$/],
  ])('lines: %s задає форму ліній віяла', async (lines, shape) => {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig({ ...config, lines, entities: { ...config.entities, main_load: { ...config.entities.main_load, breakdown: { mode: 'fan' } } } } as any);
    el.hass = states() as any;
    document.body.appendChild(el);
    await el.updateComplete;
    // перша лінія не на одній осі з хабом, тож форму видно
    const first = q(el, '.egc-conn[data-fan="main_load"] .base')[0];
    expect(first.getAttribute('d')).toMatch(shape);
  });

  it('breakdown fan: споживачі поза вузлом, лінії від вузла, клік відкриває more-info дитини', async () => {
    const make = async (breakdown: Record<string, unknown>) => {
      const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
      el.setConfig({ ...config, entities: { ...config.entities, main_load: { ...config.entities.main_load, breakdown } } });
      el.hass = states() as any;
      document.body.appendChild(el);
      await el.updateComplete;
      return el;
    };
    const el = await make({ mode: 'fan', show: ['value'] });
    const items = q(el, '.egc-fan-item[data-node="main_load"]') as HTMLElement[];
    expect(items.map((i) => i.querySelector('.fi-name')!.textContent)).toEqual(['Living', 'Office', 'Other']);
    expect(items[0].querySelector('.fi-val')!.textContent).toBe('1 kW');
    expect(items[2].hasAttribute('data-rest')).toBe(true);

    // вузол компактний: без заголовка й рядків breakdown
    const node = q(el, '.egc-node[data-id="main_load"]')[0] as HTMLElement;
    expect(node.querySelectorAll('.bd-toggle, .bd-list')).toHaveLength(0);
    expect(node.style.height).toBe('86px');

    // по лінії на кожен рядок; без `lines` вони прямокутні, як лінії між вузлами; активні мають анімований шар
    const lines = q(el, '.egc-conn[data-fan="main_load"]');
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(l.querySelector('.base')!.getAttribute('d')).toMatch(/^M[\d. ]+( L[\d. ]+)+$/);
    expect(lines[0].querySelector('.flow')).toBeTruthy();

    // усе віяло в межах полотна
    const canvas = q(el, '.canvas')[0] as HTMLElement;
    const cw = parseFloat(canvas.style.width);
    for (const i of items) {
      expect(parseFloat(i.style.left)).toBeGreaterThanOrEqual(0);
      expect(parseFloat(i.style.left) + parseFloat(i.style.width)).toBeLessThanOrEqual(cw);
    }

    let detail: any;
    el.addEventListener('hass-more-info', (e) => { detail = (e as CustomEvent).detail; });
    items[0].click();
    expect(detail).toEqual({ entityId: 'sensor.living' });
    detail = undefined;
    items[2].click(); // «Other» без сутності
    expect(detail).toBeUndefined();

    const left = await make({ mode: 'fan', side: 'left' });
    const li = q(left, '.egc-fan-item[data-node="main_load"]') as HTMLElement[];
    expect(li.every((i) => i.getAttribute('data-side') === 'left')).toBe(true);
    const ln = q(left, '.egc-node[data-id="main_load"]')[0] as HTMLElement;
    expect(parseFloat(li[0].style.left) + parseFloat(li[0].style.width)).toBeLessThan(parseFloat(ln.style.left) + parseFloat(ln.style.width));

    expect(q(await make({ mode: 'always' }), '.egc-fan-item')).toHaveLength(0);
  });

  it('breakdown drawer: список поза вузлом, розмір вузла та layout не змінюються', async () => {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig({
      ...config,
      entities: { ...config.entities, main_load: { ...config.entities.main_load, breakdown: { mode: 'drawer', show: ['value'] } } },
    });
    el.hass = states() as any;
    document.body.appendChild(el);
    await el.updateComplete;

    const node = () => q(el, '.egc-node[data-id="main_load"]')[0] as HTMLElement;
    const inner = (root: Element, sel: string) => Array.from(root.querySelectorAll(sel)) as HTMLElement[];
    const heightBefore = node().style.height;
    expect(q(el, '.egc-drawer')).toHaveLength(0);
    expect(inner(node(), '.bd-list')).toHaveLength(0);

    (inner(node(), '.bd-toggle')[0]).click();
    await el.updateComplete;

    const drawer = q(el, '.egc-drawer[data-for="main_load"]')[0] as HTMLElement;
    expect(drawer).toBeTruthy();
    expect(inner(drawer, '.bd-row').length).toBeGreaterThanOrEqual(2);
    // список не всередині вузла (той має overflow: hidden)
    expect(inner(node(), '.bd-list')).toHaveLength(0);
    expect(node().style.height).toBe(heightBefore);
    // панель відкривається під вузлом
    expect(drawer.style.top).toBe(`${parseFloat(node().style.top) + parseFloat(node().style.height) + 4}px`);

    (inner(node(), '.bd-toggle')[0]).click();
    await el.updateComplete;
    expect(q(el, '.egc-drawer')).toHaveLength(0);
  });

  it('breakdown drawer біля нижнього краю: відкривається вгору, а якщо місця немає ніде, картка росте', async () => {
    const el: any = document.createElement('my-energy-graph-card');
    el.setConfig({
      ...config,
      entities: { ...config.entities, battery: { entity: 'sensor.bat', breakdown: { mode: 'drawer', expanded: true }, children: [{ entity: 'sensor.living' }] } },
    });
    el.hass = states() as any;
    let height = 60;
    el._measureDrawers = function () {
      if (this._drawerH.get('battery') === height) return;
      this._drawerH = new Map([['battery', height]]);
      this.requestUpdate();
    };
    document.body.appendChild(el);
    const settle = async () => { while (!(await el.updateComplete)); };
    await settle();

    const px = (sel: string, prop: 'top' | 'height') => parseFloat((q(el, sel)[0] as HTMLElement).style[prop]);
    const node = '.egc-node[data-id="battery"]';
    expect(px('.egc-drawer', 'top')).toBe(px(node, 'top') - 4 - 60);
    expect(px('.viewport', 'height')).toBe(px('.canvas', 'height'));

    height = 2000;
    el.requestUpdate();
    await settle();
    expect(px('.egc-drawer', 'top')).toBe(px(node, 'top') + px(node, 'height') + 4);
    expect(px('.viewport', 'height')).toBe(px(node, 'top') + px(node, 'height') + 4 + 2000);
  });

  it('hold_action: довге натискання спрацьовує, наступний click його не дублює', async () => {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig({ ...config, entities: { ...config.entities, solar: { entity: 'sensor.pv', hold_action: { action: 'navigate', navigation_path: '/energy' } } } });
    el.hass = states() as any;
    document.body.appendChild(el);
    await el.updateComplete;

    const pushed: string[] = [];
    const orig = history.pushState.bind(history);
    history.pushState = (_s: any, _t: string, url?: string | URL | null) => { pushed.push(String(url)); };
    try {
      let more = 0;
      el.addEventListener('hass-more-info', () => { more++; });
      const node = q(el, '.egc-node[data-id="solar"]')[0] as HTMLElement;
      node.dispatchEvent(new Event('pointerdown'));
      await new Promise((r) => setTimeout(r, 600));
      expect(pushed).toEqual(['/energy']);
      // відпускання і click, які йдуть після довгого натискання
      node.dispatchEvent(new Event('pointerup'));
      node.click();
      expect(pushed).toHaveLength(1);
      expect(more).toBe(0);
      // звичайний короткий тап після цього знову працює (без hold_action для іншого вузла)
      (q(el, '.egc-node[data-id="inverter"]')[0] as HTMLElement).click();
      expect(more).toBe(1);
    } finally {
      history.pushState = orig;
    }
  });

  it('короткий тап не запускає hold_action', async () => {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig({ ...config, entities: { ...config.entities, solar: { entity: 'sensor.pv', hold_action: { action: 'url', url_path: 'https://x.test' } } } });
    el.hass = states() as any;
    document.body.appendChild(el);
    await el.updateComplete;
    const node = q(el, '.egc-node[data-id="solar"]')[0] as HTMLElement;
    let more: any;
    el.addEventListener('hass-more-info', (e) => { more = (e as CustomEvent).detail; });
    node.dispatchEvent(new Event('pointerdown'));
    node.dispatchEvent(new Event('pointerup'));
    node.click();
    expect(more).toEqual({ entityId: 'sensor.pv' });
  });

  it('оновлення hass оновлює значення без перерахунку структури', async () => {
    const el = await mount();
    el.hass = states({ 'sensor.pv': st('500') }) as any;
    await el.updateComplete;
    expect(q(el, '.egc-node[data-id="solar"] .value')[0].textContent).toContain('500');
  });

  it('помилка конфігу показується в картці', async () => {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig({ entities: { a: { entity: 'bad' } }, connections: [{ from: 'a', to: 'zzz' }] });
    el.hass = states() as any;
    document.body.appendChild(el);
    await el.updateComplete;
    const err = el.shadowRoot!.querySelector('.error')!.textContent!;
    expect(err).toContain('zzz');
    expect(err).toContain('bad');
  });

  it('невідомий layout дає помилку з переліком доступних', async () => {
    const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
    el.setConfig({ ...config, layout: 'nope' });
    el.hass = states() as any;
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.error')!.textContent).toContain('inverter_centered');
  });
});
