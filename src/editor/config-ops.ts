/**
 * Чисті операції над «сирим» YAML-конфігом. Нічого не мутують.
 * Форма ha-form віддає повні дані, тому зміни застосовуються diff-ом (prev → next):
 * поля, яких форма не редагує (remainder-об'єкт, hide_if дітей тощо), лишаються недоторканими.
 */
import { NODE_TYPES } from '../core/types';
import { TEMPLATES } from './templates';

export type Raw = Record<string, any>;

const SLUG = /^[a-z][a-z0-9_]*$/;
const isEmpty = (v: unknown) => v === undefined || v === null || v === '';

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function setOrDelete(obj: Raw, key: string, value: unknown): void {
  if (isEmpty(value)) delete obj[key]; else obj[key] = value;
}

// ---------- entity: одна сутність або список (сума) ----------
const entityFields = (v: unknown): Raw => {
  const list = Array.isArray(v) ? v : isEmpty(v) ? [] : [v];
  return { entity: list[0] ?? '', entity_more: list.slice(1) };
};

/** Записує `entity` з двох полів форми; нічого не чіпає, якщо обидва не змінились. */
function applyEntityFields(obj: Raw, next: Raw): void {
  const prev = entityFields(obj.entity);
  const more = next.entity_more ?? prev.entity_more;
  if (next.entity === prev.entity && JSON.stringify(more) === JSON.stringify(prev.entity_more)) return;
  const list = [next.entity, ...more].filter((e, i, all) => !isEmpty(e) && all.indexOf(e) === i);
  if (list.length > 1) obj.entity = list; else setOrDelete(obj, 'entity', list[0]);
}

// ---------- derived: похідне значення ----------
const asList = (v: unknown): string[] => (Array.isArray(v) ? v : isEmpty(v) ? [] : [String(v)]);
const derivedFields = (node: Raw): Raw => ({
  derived_plus: asList(node.derived?.plus), derived_minus: asList(node.derived?.minus),
});

function applyDerivedFields(node: Raw, next: Raw): void {
  const prev = derivedFields(node);
  const plus = asList(next.derived_plus ?? prev.derived_plus);
  const minus = asList(next.derived_minus ?? prev.derived_minus);
  if (JSON.stringify([plus, minus]) === JSON.stringify([prev.derived_plus, prev.derived_minus])) return;
  if (!plus.length && !minus.length) { delete node.derived; return; }
  if (!isEmpty(node.entity)) throw new Error('A node is either measured or derived: clear its entity first');
  if (node.sources) throw new Error('A derived value cannot be combined with sources');
  if (!plus.length) throw new Error('A derived value needs at least one entity to add');
  node.derived = minus.length ? { plus, minus } : { plus };
}

// ---------- energy: лічильники kWh (вузол, лінія) ----------
const energyFields = (v: unknown): Raw => {
  const two = !!v && typeof v === 'object' && !Array.isArray(v);
  return { energy_in: asList(two ? (v as Raw).in : v), energy_out: two ? asList((v as Raw).out) : [] };
};

/** Записує `energy` з двох полів форми найкоротшою формою; нічого не чіпає, якщо поля не змінились. */
function applyEnergyFields(obj: Raw, next: Raw): void {
  const prev = energyFields(obj.energy);
  const inc = asList(next.energy_in ?? prev.energy_in);
  const out = asList(next.energy_out ?? prev.energy_out);
  if (JSON.stringify([inc, out]) === JSON.stringify([prev.energy_in, prev.energy_out])) return;
  if (out.length) obj.energy = { in: inc.length === 1 ? inc[0] : inc, out: out.length === 1 ? out[0] : out };
  else if (inc.length) obj.energy = inc.length === 1 ? inc[0] : inc;
  else delete obj.energy;
}

// ---------- general ----------
/** `display_zero_lines` у конфігу: рядок-режим або об'єкт. */
const zeroRaw = (config: Raw): Raw =>
  typeof config.display_zero_lines === 'string' ? { mode: config.display_zero_lines }
    : config.display_zero_lines && typeof config.display_zero_lines === 'object' ? config.display_zero_lines : {};

export function generalToForm(config: Raw): Raw {
  return {
    title: config.title ?? '',
    layout: config.layout ?? 'inverter_centered',
    max_width: config.max_width == null ? '' : String(config.max_width),
    lines: config.lines ?? 'orthogonal',
    narrow_mode: config.narrow?.mode ?? 'cards',
    narrow_below: config.narrow?.below ?? 480,
    periods: asList(config.periods).filter((p) => p !== 'now'),
    hide_unavailable: config.hide_unavailable === true,
    animation_enabled: config.animation?.enabled !== false,
    max_power: typeof config.animation?.max_power === 'number' ? config.animation.max_power : 5000,
    max_power_entity: typeof config.animation?.max_power === 'string' ? config.animation.max_power : '',
    anim_min_power: config.animation?.min_power ?? 10,
    anim_max_dots: config.animation?.max_dots ?? 5,
    anim_slowest: config.animation?.slowest ?? 5,
    anim_fastest: config.animation?.fastest ?? 1.8,
    anim_scale: config.animation?.scale ?? 'log',
    fmt_kilo_threshold: config.format?.kilo_threshold ?? 1000,
    fmt_base_decimals: config.format?.base_decimals ?? 0,
    fmt_kilo_decimals: config.format?.kilo_decimals ?? 2,
    fmt_keep_zeros: config.format?.keep_trailing_zeros === true,
    fmt_unit_space: config.format?.unit_space !== false,
    zero_mode: zeroRaw(config).mode ?? 'dashed',
    zero_transparency: zeroRaw(config).transparency ?? 50,
    zero_grey_color: typeof zeroRaw(config).grey_color === 'string' ? zeroRaw(config).grey_color : '',
    zero_grey_nodes: zeroRaw(config).grey_out_nodes === true,
  };
}

export function applyGeneral(config: Raw, next: Raw): Raw {
  const prev = generalToForm(config);
  const out = clone(config);
  if (next.title !== prev.title) setOrDelete(out, 'title', next.title);
  if (next.layout !== prev.layout) out.layout = next.layout;
  if (next.max_width !== prev.max_width) {
    const t = String(next.max_width ?? '').trim();
    if (t === '') delete out.max_width;
    else if (t === 'full') out.max_width = 'full';
    else if (Number(t) > 0) out.max_width = Number(t);
    else throw new Error('max_width: "full" or a number of pixels');
  }
  if (next.lines !== prev.lines) { if (next.lines === 'orthogonal') delete out.lines; else out.lines = next.lines; }
  if (next.narrow_mode !== prev.narrow_mode || next.narrow_below !== prev.narrow_below) {
    const nr: Raw = { ...(out.narrow ?? {}) };
    if (next.narrow_mode !== prev.narrow_mode) {
      if (next.narrow_mode === 'diagram') nr.mode = 'diagram'; else delete nr.mode;
    }
    if (next.narrow_below !== prev.narrow_below) {
      if (typeof next.narrow_below === 'number' && next.narrow_below > 0 && next.narrow_below !== 480) nr.below = next.narrow_below; else delete nr.below;
    }
    if (Object.keys(nr).length) out.narrow = nr; else delete out.narrow;
  }
  if (next.periods !== undefined && JSON.stringify(next.periods) !== JSON.stringify(prev.periods)) {
    if (next.periods.length) out.periods = next.periods; else delete out.periods;
  }
  if (next.hide_unavailable !== prev.hide_unavailable) {
    if (next.hide_unavailable) out.hide_unavailable = true; else delete out.hide_unavailable;
  }
  const animKeys = ['animation_enabled', 'max_power', 'max_power_entity', 'anim_min_power', 'anim_max_dots', 'anim_slowest', 'anim_fastest', 'anim_scale'];
  if (animKeys.some((k) => next[k] !== prev[k])) {
    const a: Raw = { ...(out.animation ?? {}) };
    if (next.animation_enabled === false) a.enabled = false; else delete a.enabled;
    // max_power: сутність має пріоритет над числом; порожня сутність повертає число
    if (next.max_power_entity !== prev.max_power_entity && next.max_power_entity) a.max_power = next.max_power_entity;
    else if (next.max_power_entity !== prev.max_power_entity) delete a.max_power;
    if (next.max_power !== prev.max_power && typeof next.max_power === 'number') a.max_power = next.max_power;
    // решта: значення за замовчуванням у конфіг не пишемо
    const dflt: Record<string, [string, unknown]> = {
      anim_min_power: ['min_power', 10], anim_max_dots: ['max_dots', 5], anim_slowest: ['slowest', 5],
      anim_fastest: ['fastest', 1.8], anim_scale: ['scale', 'log'],
    };
    for (const [formKey, [key, d]] of Object.entries(dflt)) {
      if (next[formKey] === prev[formKey]) continue;
      if (next[formKey] === d || next[formKey] == null || next[formKey] === '') delete a[key]; else a[key] = next[formKey];
    }
    if (Object.keys(a).length) out.animation = a; else delete out.animation;
  }
  const zeroMap: Record<string, [string, unknown]> = {
    zero_mode: ['mode', 'dashed'], zero_transparency: ['transparency', 50], zero_grey_color: ['grey_color', ''], zero_grey_nodes: ['grey_out_nodes', false],
  };
  if (Object.keys(zeroMap).some((k) => next[k] !== prev[k])) {
    const z: Raw = { ...zeroRaw(out) };
    for (const [formKey, [key, d]] of Object.entries(zeroMap)) {
      if (next[formKey] === prev[formKey]) continue;
      if (next[formKey] === d || next[formKey] == null) delete z[key]; else z[key] = next[formKey];
    }
    if (Object.keys(z).length) out.display_zero_lines = z; else delete out.display_zero_lines;
  }
  const fmtMap: Record<string, [string, unknown]> = {
    fmt_kilo_threshold: ['kilo_threshold', 1000], fmt_base_decimals: ['base_decimals', 0],
    fmt_kilo_decimals: ['kilo_decimals', 2], fmt_keep_zeros: ['keep_trailing_zeros', false], fmt_unit_space: ['unit_space', true],
  };
  if (Object.keys(fmtMap).some((k) => next[k] !== prev[k])) {
    const f: Raw = { ...(out.format ?? {}) };
    for (const [formKey, [key, d]] of Object.entries(fmtMap)) {
      if (next[formKey] === prev[formKey]) continue;
      if (next[formKey] === d || next[formKey] == null || next[formKey] === '') delete f[key]; else f[key] = next[formKey];
    }
    if (Object.keys(f).length) out.format = f; else delete out.format;
  }
  return out;
}

// ---------- nodes ----------
/** `breakdown.show`; без ключа діє дефолт нормалізатора. */
const SHOW_DEFAULT = ['value', 'percent'];
const showOf = (node: Raw): string[] => (Array.isArray(node.breakdown?.show) ? node.breakdown.show : SHOW_DEFAULT);

function setShowStatus(node: Raw, on: boolean): void {
  const show = showOf(node);
  if (show.includes('status') === on) return;
  const next = on ? [...show, 'status'] : show.filter((s) => s !== 'status');
  const b: Raw = { ...(node.breakdown ?? {}) };
  if (JSON.stringify(next) === JSON.stringify(SHOW_DEFAULT)) delete b.show; else b.show = next;
  if (Object.keys(b).length) node.breakdown = b; else delete node.breakdown;
}

export function nodeToForm(node: Raw): Raw {
  return {
    ...entityFields(node.entity),
    ...derivedFields(node),
    ...energyFields(node.energy),
    label: node.label ?? '',
    icon: node.icon ?? '',
    kind: node.kind ?? (node.entity ? 'measured' : 'virtual'),
    color: node.color ?? '',
    unit: node.unit ?? 'auto',
    decimals: node.decimals,
    hide_zero: node.hide_if?.zero === true,
    hide_if_unavailable: node.hide_if?.unavailable === true,
    breakdown_mode: node.breakdown?.mode ?? 'collapsible',
    breakdown_remainder: typeof node.breakdown?.remainder === 'string' ? node.breakdown.remainder : 'auto',
    breakdown_side: node.breakdown?.side ?? 'auto',
    breakdown_status: showOf(node).includes('status'),
    ...actionFields(node),
    soc_entity: typeof node.soc === 'string' ? node.soc : node.soc?.entity ?? '',
    soc_low: typeof node.soc === 'object' ? node.soc?.low : undefined,
    status_entity: node.status?.entity ?? '',
    status_outage: listToText(node.status?.outage),
    status_ok: listToText(node.status?.ok),
    status_label: node.status?.label ?? '',
  };
}

/**
 * Дії вузла: для кожної (tap, hold, double_tap) форма дає три поля: `<p>_action`, `<p>_path` і `<p>_entity`.
 * `_path` це navigation_path (navigate), url_path (url), service (call-service) або perform_action (perform-action);
 * `_entity` це entity (toggle, more-info) або target.entity_id (служби).
 * «default» прибирає ключ зовсім: тап тоді відкриває more-info сутності вузла.
 * Інші ключі вже наявної дії (data, target, ...) зберігаються.
 */
const ACTION_PREFIXES = ['tap', 'hold', 'double_tap'] as const;
type ActionPrefix = (typeof ACTION_PREFIXES)[number];
const SERVICE_ACTIONS = ['perform-action', 'call-service'];

function actionPath(a: Raw | undefined): string {
  return a?.navigation_path ?? a?.url_path ?? a?.perform_action ?? a?.service ?? '';
}
function actionEntity(a: Raw | undefined): string {
  if (!a) return '';
  if (SERVICE_ACTIONS.includes(a.action)) return typeof a.target?.entity_id === 'string' ? a.target.entity_id : '';
  return typeof a.entity === 'string' ? a.entity : '';
}
function actionFields(node: Raw): Raw {
  const out: Raw = {};
  for (const p of ACTION_PREFIXES) {
    const a: Raw | undefined = node[`${p}_action`];
    out[`${p}_action`] = a?.action ?? 'default';
    out[`${p}_path`] = actionPath(a);
    out[`${p}_entity`] = actionEntity(a);
  }
  return out;
}

function applyNodeAction(node: Raw, p: ActionPrefix, prev: Raw, next: Raw): void {
  const key = `${p}_action`;
  const [fa, fp, fe] = [`${p}_action`, `${p}_path`, `${p}_entity`];
  if (prev[fa] === next[fa] && prev[fp] === next[fp] && prev[fe] === next[fe]) return;
  const action: string = next[fa];
  if (action === 'default') { delete node[key]; return; }
  const t: Raw = { ...(node[key] ?? {}), action };
  const path: string = next[fp] ?? '';
  delete t.navigation_path; delete t.url_path; delete t.service; delete t.perform_action;
  if (action === 'navigate' && path) t.navigation_path = path;
  if (action === 'url' && path) t.url_path = path;
  if (action === 'call-service' && path) t.service = path;
  if (action === 'perform-action' && path) t.perform_action = path;
  if (prev[fe] !== next[fe]) {
    const e: string = next[fe] ?? '';
    if (SERVICE_ACTIONS.includes(action)) {
      const target: Raw = { ...(t.target ?? {}) };
      if (e) target.entity_id = e; else delete target.entity_id;
      if (Object.keys(target).length) t.target = target; else delete t.target;
    } else if (e) t.entity = e; else delete t.entity;
  }
  node[key] = t;
}

const listToText = (v: unknown): string => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v));
const textToList = (v: unknown): string[] =>
  String(v ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '');

export function applyNodeForm(config: Raw, id: string, next: Raw): Raw {
  const out = clone(config);
  const node: Raw = { ...(out.entities?.[id] ?? {}) };
  const prev = nodeToForm(node);
  const changed = (k: string) => next[k] !== prev[k];

  applyEntityFields(node, next);
  applyDerivedFields(node, next);
  applyEnergyFields(node, next);
  for (const k of ['label', 'icon', 'color'] as const) {
    if (changed(k)) setOrDelete(node, k, next[k]);
  }
  if (changed('kind')) node.kind = next.kind;
  if (changed('unit')) { if (next.unit === 'auto') delete node.unit; else node.unit = next.unit; }
  if (changed('decimals')) setOrDelete(node, 'decimals', typeof next.decimals === 'number' ? next.decimals : undefined);

  for (const [formKey, key] of [['hide_zero', 'zero'], ['hide_if_unavailable', 'unavailable']] as const) {
    if (changed(formKey)) {
      const h: Raw = { ...(node.hide_if ?? {}) };
      if (next[formKey]) h[key] = true; else delete h[key];
      if (Object.keys(h).length) node.hide_if = h; else delete node.hide_if;
    }
  }
  if (changed('breakdown_mode')) node.breakdown = { ...(node.breakdown ?? {}), mode: next.breakdown_mode };
  if (changed('breakdown_remainder')) {
    const b: Raw = { ...(node.breakdown ?? {}) };
    if (next.breakdown_remainder === 'auto') delete b.remainder; else b.remainder = next.breakdown_remainder;
    if (Object.keys(b).length) node.breakdown = b; else delete node.breakdown;
  }
  if (changed('breakdown_side')) {
    const b: Raw = { ...(node.breakdown ?? {}) };
    if (next.breakdown_side === 'auto') delete b.side; else b.side = next.breakdown_side;
    if (Object.keys(b).length) node.breakdown = b; else delete node.breakdown;
  }
  if (next.breakdown_status !== undefined && changed('breakdown_status')) setShowStatus(node, next.breakdown_status);
  for (const p of ACTION_PREFIXES) applyNodeAction(node, p, prev, next);
  if (changed('soc_entity') || changed('soc_low')) {
    if (!next.soc_entity) {
      delete node.soc; // без сутності рівня заряду блок не має сенсу
    } else if (typeof next.soc_low === 'number') {
      node.soc = { entity: next.soc_entity, low: next.soc_low };
    } else {
      node.soc = next.soc_entity; // коротка форма, low за замовчуванням
    }
  }
  if (['status_entity', 'status_outage', 'status_ok', 'status_label'].some(changed)) {
    if (!next.status_entity) {
      delete node.status; // без сутності статусу блок не має сенсу
    } else {
      const st: Raw = { ...(node.status ?? {}), entity: next.status_entity };
      const outage = textToList(next.status_outage);
      const ok = textToList(next.status_ok);
      if (outage.length) st.outage = outage; else delete st.outage;
      if (ok.length) st.ok = ok; else delete st.ok;
      setOrDelete(st, 'label', next.status_label);
      node.status = st;
    }
  }

  out.entities = { ...(out.entities ?? {}), [id]: node };
  return out;
}

/** Вільний id для типу: `battery`, далі `battery_2`, `battery_3`. */
export function uniqueNodeId(config: Raw, base: string): string {
  const ids = config.entities ?? {};
  const b = SLUG.test(base) ? base : 'node';
  if (!ids[b]) return b;
  for (let i = 2; ; i++) if (!ids[`${b}_${i}`]) return `${b}_${i}`;
}

/** Порожній `id` означає «візьми з типу»; явний id перевіряється. */
export function addNode(config: Raw, id: string, type?: string): Raw {
  const finalId = id === '' ? uniqueNodeId(config, type ?? 'custom') : id;
  if (!SLUG.test(finalId)) throw new Error(`Invalid node id "${finalId}": use lowercase letters, digits and _`);
  if (config.entities?.[finalId]) throw new Error(`Node "${finalId}" already exists`);
  const out = clone(config);
  const node: Raw = {};
  if (type && type !== finalId) node.type = type;
  out.entities = { ...(out.entities ?? {}), [finalId]: node };
  return out;
}

/**
 * Додає вузли й лінії шаблону топології. Вузли, id яких уже є, лишаються як є (їхні сутності не чіпаємо),
 * лінії, що вже існують (в обидва боки), не дублюються. Сутностей шаблон не задає.
 */
export function applyTemplate(config: Raw, templateId: string): Raw {
  const tpl = TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) throw new Error(`Unknown template "${templateId}"`);
  const out = clone(config);
  const entities: Raw = { ...(out.entities ?? {}) };
  for (const n of tpl.nodes) {
    if (entities[n.id]) continue;
    entities[n.id] = n.type !== n.id ? { type: n.type } : {};
  }
  out.entities = entities;
  const list: Raw[] = [...(out.connections ?? [])];
  for (const c of tpl.connections) {
    if (!list.some((x) => (x.from === c.from && x.to === c.to) || (x.from === c.to && x.to === c.from))) list.push({ ...c });
  }
  out.connections = list;
  return out;
}

/**
 * Змінює id вузла: ключ у `entities` (на тому ж місці) і `from`/`to` у з'єднаннях.
 * Без `type` тип вузла виводиться з id, тому за потреби тип записується явно: перейменування його не міняє.
 */
export function renameNode(config: Raw, id: string, newId: string): Raw {
  if (newId === id || !config.entities || !(id in config.entities)) return config;
  if (!SLUG.test(newId)) throw new Error(`Invalid node id "${newId}": use lowercase letters, digits and _`);
  if (newId in config.entities) throw new Error(`Node "${newId}" already exists`);
  const out = clone(config);
  const typeFrom = (key: string) => ((NODE_TYPES as readonly string[]).includes(key) ? key : 'custom');
  out.entities = Object.fromEntries(Object.entries<Raw | null>(out.entities).map(([key, node]) => {
    if (key !== id) return [key, node];
    const keep = node?.type === undefined && typeFrom(id) !== typeFrom(newId);
    return [newId, keep ? { type: typeFrom(id), ...(node ?? {}) } : node];
  }));
  if (Array.isArray(out.connections)) {
    out.connections = out.connections.map((c: Raw) => ({
      ...c, ...(c.from === id ? { from: newId } : {}), ...(c.to === id ? { to: newId } : {}),
    }));
  }
  return out;
}

/** Видаляє вузол і всі з'єднання, що його торкаються. */
export function removeNode(config: Raw, id: string): Raw {
  const out = clone(config);
  const { [id]: _removed, ...rest } = out.entities ?? {};
  out.entities = rest;
  if (Array.isArray(out.connections)) {
    out.connections = out.connections.filter((c: Raw) => c.from !== id && c.to !== id);
  }
  return out;
}

// ---------- children ----------
const childSecondary = (c: Raw): Raw[] =>
  Array.isArray(c.secondary) ? c.secondary : c.secondary ? [c.secondary] : [];
const childForm = (c: Raw): Raw => ({
  entity: c.entity ?? '', label: c.label ?? '', icon: c.icon ?? '',
  ring: c.indicator?.type === 'ring',
  status_entity: c.status?.entity ?? '',
  status_attribute: c.status?.attribute ?? '',
  status_map: c.status?.map,
  energy_in: energyFields(c.energy).energy_in,
  extra: childSecondary(c).filter((s) => s.template === undefined).map((s) => s.entity),
  extra_template: childSecondary(c).find((s) => s.template !== undefined)?.template ?? '',
});
export { childForm };

function applyChildStatus(c: Raw, prev: Raw, next: Raw): void {
  const differs = (k: string) => k in next && JSON.stringify(next[k] ?? '') !== JSON.stringify(prev[k] ?? '');
  if (!['status_entity', 'status_attribute', 'status_map'].some(differs)) return;
  if (differs('status_entity') && isEmpty(next.status_entity)) { delete c.status; return; }
  const st: Raw = { ...(c.status ?? {}) };
  if (differs('status_entity')) st.entity = next.status_entity;
  if (differs('status_attribute')) setOrDelete(st, 'attribute', next.status_attribute);
  if (differs('status_map')) {
    const m = next.status_map;
    if (isEmpty(m)) delete st.map;
    else if (typeof m === 'object' && !Array.isArray(m)) {
      if (Object.keys(m).length) st.map = m; else delete st.map;
    } // інше це недописаний YAML: чекаємо, поки стане словником
  }
  if (Object.keys(st).length) c.status = st; else delete c.status;
}

/** Кільце й додаткові значення з форми; label/unit/attribute уже наявних значень зберігаються. */
function applyChildExtras(c: Raw, next: Raw): void {
  const prev = childForm(c);
  if (next.ring !== undefined && next.ring !== prev.ring) {
    if (next.ring) c.indicator = { type: 'ring' }; else delete c.indicator;
  }
  if (next.energy_in !== undefined) applyEnergyFields(c, { energy_in: next.energy_in });
  applyChildStatus(c, prev, next);
  const old = childSecondary(c);
  let list = old;
  if (Array.isArray(next.extra) && JSON.stringify(next.extra) !== JSON.stringify(prev.extra)) {
    list = [
      ...next.extra.filter((e: unknown) => !isEmpty(e)).map((e: string) => old.find((s) => s.entity === e) ?? { entity: e }),
      ...old.filter((s) => s.template !== undefined),
    ];
  }
  // поле форми редагує перший шаблон; решта (задані в YAML) лишаються як є
  const template = next.extra_template ?? '';
  if (next.extra_template !== undefined && template !== prev.extra_template) {
    const i = list.findIndex((s) => s.template !== undefined);
    const blank = String(template).trim() === '';
    if (i < 0) list = blank ? list : [...list, { template }];
    else list = blank ? list.filter((_, j) => j !== i) : list.map((s, j) => (j === i ? { ...s, template } : s));
  }
  if (list !== old) { if (list.length) c.secondary = list; else delete c.secondary; }
}

export function addChild(config: Raw, nodeId: string, child: Raw): Raw {
  if (isEmpty(child.entity)) throw new Error('Child needs an entity');
  const out = clone(config);
  const node: Raw = { ...(out.entities?.[nodeId] ?? {}) };
  const c: Raw = { entity: child.entity };
  setOrDelete(c, 'label', child.label);
  setOrDelete(c, 'icon', child.icon);
  applyChildExtras(c, child);
  node.children = [...(node.children ?? []), c];
  if (c.status?.entity) setShowStatus(node, true);
  out.entities = { ...out.entities, [nodeId]: node };
  return out;
}

export function updateChild(config: Raw, nodeId: string, index: number, next: Raw): Raw {
  const out = clone(config);
  const node: Raw = { ...(out.entities?.[nodeId] ?? {}) };
  const list: Raw[] = [...(node.children ?? [])];
  if (!list[index]) return config;
  if (isEmpty(next.entity)) {
    list.splice(index, 1); // очищена сутність = видалення (порожній entity зробив би конфіг невалідним)
  } else {
    const c: Raw = { ...list[index] };
    const prev = childForm(c);
    for (const k of ['entity', 'label', 'icon'] as const) {
      if (next[k] !== prev[k]) setOrDelete(c, k, next[k]);
    }
    applyChildExtras(c, next);
    // перша сутність статусу: без `status` у breakdown.show користувач нічого б не побачив
    if (c.status?.entity && !list[index].status?.entity) setShowStatus(node, true);
    list[index] = c;
  }
  if (list.length) node.children = list; else delete node.children;
  out.entities = { ...out.entities, [nodeId]: node };
  return out;
}

export function removeChild(config: Raw, nodeId: string, index: number): Raw {
  return updateChild(config, nodeId, index, { entity: '' });
}

// ---------- connections ----------
export function connectionToForm(c: Raw): Raw {
  return {
    from: c.from, to: c.to, ...entityFields(c.entity), ...energyFields(c.energy),
    direction: c.direction ?? 'default', invert: c.invert === true, min_power: c.min_power ?? 0,
    color_forward: c.colors?.forward ?? '', color_reverse: c.colors?.reverse ?? '', color_idle: c.colors?.idle ?? '',
  };
}

export function applyConnectionForm(config: Raw, index: number, next: Raw): Raw {
  const out = clone(config);
  const list: Raw[] = [...(out.connections ?? [])];
  if (!list[index]) return config;
  const c: Raw = { ...list[index] };
  const prev = connectionToForm(c);
  const changed = (k: string) => next[k] !== prev[k];

  if (changed('from')) c.from = next.from;
  if (changed('to')) c.to = next.to;
  applyEntityFields(c, next);
  applyEnergyFields(c, next);
  if (changed('direction')) { if (next.direction === 'default') delete c.direction; else c.direction = next.direction; }
  if (changed('invert')) { if (next.invert) c.invert = true; else delete c.invert; }
  if (changed('min_power')) { if (next.min_power) c.min_power = next.min_power; else delete c.min_power; }
  const colorKeys = (['forward', 'reverse', 'idle'] as const).filter((k) => (next[`color_${k}`] ?? '') !== prev[`color_${k}`]);
  if (colorKeys.length) {
    const colors: Raw = { ...(c.colors ?? {}) };
    for (const k of colorKeys) setOrDelete(colors, k, next[`color_${k}`]);
    if (Object.keys(colors).length) c.colors = colors; else delete c.colors;
  }

  list[index] = c;
  out.connections = list;
  return out;
}

/** Додає з'єднання між першою ще не з'єднаною парою вузлів (дубль лише якщо всі пари вже з'єднані). */
export function addConnection(config: Raw): Raw {
  const ids = Object.keys(config.entities ?? {});
  if (ids.length < 2) throw new Error('At least two nodes are required');
  const existing: Raw[] = config.connections ?? [];
  const linked = (a: string, b: string) =>
    existing.some((c) => (c.from === a && c.to === b) || (c.from === b && c.to === a));

  let pair: [string, string] = [ids[0], ids[1]];
  outer: for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (!linked(ids[i], ids[j])) { pair = [ids[i], ids[j]]; break outer; }
    }
  }
  const out = clone(config);
  out.connections = [...existing, { from: pair[0], to: pair[1] }];
  return out;
}

export function removeConnection(config: Raw, index: number): Raw {
  const out = clone(config);
  out.connections = (out.connections ?? []).filter((_: Raw, i: number) => i !== index);
  return out;
}

// ---------- списки на вузлі: secondary і badges ----------
export type ListKey = 'secondary' | 'badges';

const csv = (v: unknown): string => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v));
const fromCsv = (v: unknown): string[] => String(v ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '');

/** Форма ↔ рядок списку. `secondary` у конфігу може бути й одним об'єктом: читаємо як список. */
const ADAPTERS: Record<ListKey, { fields: string[]; toForm: (i: Raw) => Raw; apply: (i: Raw, next: Raw) => Raw }> = {
  secondary: {
    fields: ['entity', 'template', 'label', 'icon', 'unit', 'decimals'],
    toForm: (i) => (i.template !== undefined
      ? { template: i.template, label: i.label ?? '', icon: i.icon ?? '' }
      : { entity: i.entity ?? '', label: i.label ?? '', icon: i.icon ?? '', unit: i.unit ?? '', decimals: i.decimals }),
    apply: (i, next) => {
      const o: Raw = { ...i };
      for (const k of ['entity', 'template', 'label', 'icon', 'unit']) if (k in next && next[k] !== (i[k] ?? '')) setOrDelete(o, k, next[k]);
      if ('decimals' in next && next.decimals !== i.decimals) { if (typeof next.decimals === 'number') o.decimals = next.decimals; else delete o.decimals; }
      return o;
    },
  },
  badges: {
    fields: ['entity', 'label', 'icon', 'color', 'when', 'above'],
    toForm: (i) => ({
      entity: i.entity ?? '', label: i.label ?? '', icon: i.icon ?? '', color: i.color ?? '',
      when: csv(i.when), above: i.above,
    }),
    apply: (i, next) => {
      const o: Raw = { ...i };
      for (const k of ['entity', 'label', 'icon', 'color']) if (next[k] !== (i[k] ?? '')) setOrDelete(o, k, next[k]);
      if (next.when !== csv(i.when)) { const w = fromCsv(next.when); if (w.length) o.when = w; else delete o.when; }
      if (next.above !== i.above) { if (typeof next.above === 'number') o.above = next.above; else delete o.above; }
      return o;
    },
  },
};

export function listItems(node: Raw, key: ListKey): Raw[] {
  const v = node?.[key];
  return Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [];
}
export const listItemForm = (key: ListKey, item: Raw): Raw => ADAPTERS[key].toForm(item);

export function addListItem(config: Raw, nodeId: string, key: ListKey, form: Raw): Raw {
  if (isEmpty(form.entity) && !String(form.template ?? '').trim()) throw new Error('Item needs an entity or a template');
  const out = clone(config);
  const node: Raw = { ...(out.entities?.[nodeId] ?? {}) };
  node[key] = [...listItems(node, key), ADAPTERS[key].apply({}, form)];
  out.entities = { ...out.entities, [nodeId]: node };
  return out;
}

export function updateListItem(config: Raw, nodeId: string, key: ListKey, index: number, form: Raw): Raw {
  const out = clone(config);
  const node: Raw = { ...(out.entities?.[nodeId] ?? {}) };
  const list = [...listItems(node, key)];
  if (!list[index]) return config;
  if (list[index].template !== undefined) {
    // стертий текст шаблону не видаляє рядок: його якраз переписують; для видалення є кнопка
    if (!String(form.template ?? '').trim()) return config;
  } else if (isEmpty(form.entity)) return removeListItem(config, nodeId, key, index); // очищена сутність = видалення
  list[index] = ADAPTERS[key].apply(list[index], form);
  node[key] = list;
  out.entities = { ...out.entities, [nodeId]: node };
  return out;
}

export function removeListItem(config: Raw, nodeId: string, key: ListKey, index: number): Raw {
  const out = clone(config);
  const node: Raw = { ...(out.entities?.[nodeId] ?? {}) };
  const list = listItems(node, key).filter((_: Raw, i: number) => i !== index);
  if (list.length) node[key] = list; else delete node[key];
  out.entities = { ...out.entities, [nodeId]: node };
  return out;
}

// ---------- джерела у вузлі: sources ----------
export function sourceItems(node: Raw): Raw[] {
  return Array.isArray(node?.sources?.items) ? node.sources.items : [];
}

export const sourceForm = (i: Raw): Raw => ({
  entity: i.entity ?? '', label: i.label ?? '', color: i.color ?? '', soc: i.soc ?? '', invert: i.invert === true,
});

function applySource(item: Raw, next: Raw): Raw {
  const o: Raw = { ...item };
  for (const k of ['entity', 'label', 'color', 'soc']) if (next[k] !== (item[k] ?? '')) setOrDelete(o, k, next[k]);
  if (next.invert) o.invert = true; else delete o.invert;
  return o;
}

function withSources(config: Raw, nodeId: string, update: (items: Raw[]) => Raw[]): Raw {
  const out = clone(config);
  const node: Raw = { ...(out.entities?.[nodeId] ?? {}) };
  const items = update([...sourceItems(node)]);
  // порожній список зробив би конфіг невалідним, тому блок зникає разом з останнім джерелом
  if (items.length) node.sources = { ...(node.sources ?? {}), items }; else delete node.sources;
  out.entities = { ...out.entities, [nodeId]: node };
  return out;
}

export function addSource(config: Raw, nodeId: string, form: Raw): Raw {
  if (isEmpty(form.entity)) throw new Error('Source needs an entity');
  return withSources(config, nodeId, (items) => [...items, applySource({}, form)]);
}

export function updateSource(config: Raw, nodeId: string, index: number, form: Raw): Raw {
  return withSources(config, nodeId, (items) => {
    if (!items[index]) return items;
    if (isEmpty(form.entity)) items.splice(index, 1); // очищена сутність = видалення
    else items[index] = applySource(items[index], form);
    return items;
  });
}

export const removeSource = (config: Raw, nodeId: string, index: number): Raw =>
  updateSource(config, nodeId, index, { entity: '' });

export function setSourcesMode(config: Raw, nodeId: string, mode: string): Raw {
  const out = clone(config);
  const node = out.entities?.[nodeId];
  if (node?.sources) node.sources.mode = mode;
  return out;
}

// ---------- тарифи й вартість ----------
export type TariffList = 'items' | 'savings';

export const tariffList = (config: Raw, key: TariffList): Raw[] =>
  Array.isArray(config.tariffs?.[key]) ? config.tariffs[key] : [];

export function tariffGeneralForm(config: Raw): Raw {
  return { current: config.tariffs?.current ?? '', currency: config.tariffs?.currency ?? '' };
}

export const tariffItemForm = (key: TariffList, i: Raw): Raw => (key === 'savings'
  ? { entity: i.entity ?? '', label: i.label ?? '' }
  : {
    cost: asList(i.cost), energy: energyFields(i.energy).energy_in, price: i.price ?? '',
    label: i.label ?? '', state: i.state ?? '', color: i.color ?? '',
  });

function applyTariffItem(key: TariffList, item: Raw, next: Raw): Raw {
  const prev = tariffItemForm(key, item);
  const o: Raw = { ...item };
  for (const [k, v] of Object.entries(next)) {
    if (!(k in prev) || JSON.stringify(v) === JSON.stringify(prev[k])) continue;
    if (Array.isArray(v)) { if (v.length) o[k] = v.length === 1 ? v[0] : v; else delete o[k]; }
    else setOrDelete(o, k, v);
  }
  return o;
}

function withTariffs(config: Raw, update: (t: Raw) => void): Raw {
  const out = clone(config);
  const t: Raw = { ...(out.tariffs ?? {}) };
  update(t);
  if (Array.isArray(t.savings) && !t.savings.length) delete t.savings;
  if (Array.isArray(t.items) && !t.items.length) delete t.items;
  if (Object.keys(t).length) out.tariffs = t; else delete out.tariffs;
  return out;
}

export function applyTariffGeneral(config: Raw, next: Raw): Raw {
  const prev = tariffGeneralForm(config);
  return withTariffs(config, (t) => {
    for (const k of ['current', 'currency']) if (next[k] !== prev[k]) setOrDelete(t, k, next[k]);
  });
}

export function addTariffItem(config: Raw, key: TariffList, form: Raw): Raw {
  return withTariffs(config, (t) => { t[key] = [...tariffList(config, key), applyTariffItem(key, {}, form)]; });
}

export function updateTariffItem(config: Raw, key: TariffList, index: number, form: Raw): Raw {
  if (!tariffList(config, key)[index]) return config;
  if (key === 'savings' && isEmpty(form.entity)) return removeTariffItem(config, key, index); // очищена сутність = видалення
  return withTariffs(config, (t) => { t[key] = t[key].map((x: Raw, i: number) => (i === index ? applyTariffItem(key, x, form) : x)); });
}

export function removeTariffItem(config: Raw, key: TariffList, index: number): Raw {
  return withTariffs(config, (t) => { t[key] = tariffList(config, key).filter((_, i) => i !== index); });
}

// ---------- попередження про незаповнені вузли ----------
export type WarningCode = 'no_entity' | 'isolated' | 'dangling';
export interface ConfigWarning { code: WarningCode; node: string }

/**
 * Що в конфігу не доведено до кінця. Не помилки: порожні вузли картка малює як virtual,
 * але зазвичай це означає, що користувач ще не вибрав сутність або не з'єднав вузол.
 */
export function configWarnings(config: Raw): ConfigWarning[] {
  const out: ConfigWarning[] = [];
  const entities: Raw = config.entities ?? {};
  const conns: Raw[] = config.connections ?? [];
  for (const [id, n] of Object.entries<Raw>(entities)) {
    const node = n ?? {};
    const hasData = !isEmpty(node.entity) || (Array.isArray(node.children) && node.children.length > 0) || sourceItems(node).length > 0 || asList(node.derived?.plus).length > 0;
    if (!hasData) out.push({ code: 'no_entity', node: id });
    if (Object.keys(entities).length > 1 && !conns.some((c) => c.from === id || c.to === id)) out.push({ code: 'isolated', node: id });
  }
  for (const c of conns) {
    for (const end of [c.from, c.to]) {
      if (!entities[end] && !out.some((w) => w.code === 'dangling' && w.node === end)) out.push({ code: 'dangling', node: String(end) });
    }
  }
  return out;
}
