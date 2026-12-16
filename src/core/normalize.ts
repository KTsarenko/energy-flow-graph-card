import { FORMAT_DEFAULTS, type FormatConfig } from '../state/format';
import { ZERO_DEFAULTS, ZERO_MODES, parseGrey, type ZeroLinesConfig, type ZeroMode } from '../state/zero-lines';
import {
  CURVE_MODES, ConfigError, FAN_SIDES, NARROW_MODES, NODE_TYPES, type NarrowConfig, type NarrowMode, PERIODS, SOURCE_MODES, type EnergyConfig, type Period, type TariffItem, type TariffsConfig,
  type SourceItem, type SourceMode, type SourcesConfig, type DerivedConfig,
  type BreakdownConfig, type ChildConfig, type ConnectionConfig, type CurveMode, type Direction, type StatusConfig, type BadgeConfig, type SocConfig, type ActionConfig,
  type Graph, type NodeConfig, type NodeKind, type NodeType, type SecondaryItem,
} from './types';

const ENTITY_RE = /^[a-z_]+\.[a-z0-9_]+$/;
const DIRECTION_ALIASES: Record<string, Direction> = {
  forward: 'forward', outgoing: 'forward',
  reverse: 'reverse', incoming: 'reverse',
  bidirectional: 'bidirectional', both: 'bidirectional',
  auto: 'auto',
};

const DEFAULT_BREAKDOWN: BreakdownConfig = {
  mode: 'collapsible', expanded: false, show: ['value', 'percent'],
  sort: 'config', remainder: 'auto',
};

type Raw = Record<string, any>;

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCurve = (v: unknown): v is CurveMode => (CURVE_MODES as readonly unknown[]).includes(v);

/** YAML-конфіг → нормалізований Graph. Кидає ConfigError з усіма проблемами одразу. */
export function normalizeConfig(raw: unknown): Graph {
  const issues: string[] = [];
  if (!isObj(raw)) throw new ConfigError(['config must be an object']);

  const entities = raw.entities;
  if (!isObj(entities) || Object.keys(entities).length === 0) {
    throw new ConfigError(['`entities` must be a non-empty map of nodes']);
  }

  const nodes: NodeConfig[] = [];
  for (const [id, value] of Object.entries(entities)) {
    const n = normalizeNode(id, value, issues);
    if (n) nodes.push(n);
  }

  const ids = new Set(nodes.map((n) => n.id));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const connections = normalizeConnections(raw.connections, ids, byId, issues);

  if (raw.lines !== undefined && !isCurve(raw.lines)) {
    issues.push(`lines: unknown value "${String(raw.lines)}" (use ${CURVE_MODES.join(' | ')})`);
  }

  const mw = raw.max_width;
  if (mw !== undefined && mw !== 'full' && !(typeof mw === 'number' && Number.isFinite(mw) && mw > 0)) {
    issues.push('max_width: must be "full" or a number of pixels greater than 0');
  }

  const narrow = normalizeNarrow(raw.narrow, issues);
  const periods = normalizePeriods(raw.periods, issues);
  const tariffs = normalizeTariffs(raw.tariffs, issues);
  const animation = normalizeAnimation(raw.animation, issues);
  const format = normalizeFormat(raw.format, issues);
  const display_zero_lines = normalizeZeroLines(raw.display_zero_lines, issues);

  if (issues.length) throw new ConfigError(issues);

  return {
    layout: typeof raw.layout === 'string' ? raw.layout : 'inverter_centered',
    ...(mw !== undefined ? { max_width: mw as number | 'full' } : {}),
    title: typeof raw.title === 'string' ? raw.title : undefined,
    hide_unavailable: raw.hide_unavailable === true,
    lines: isCurve(raw.lines) ? raw.lines : 'orthogonal',
    narrow,
    animation,
    format,
    display_zero_lines,
    ...(periods ? { periods } : {}),
    ...(tariffs ? { tariffs } : {}),
    nodes,
    connections,
  };
}

/** `narrow: { mode: cards | diagram, below: px }`; пропущені поля беруть значення за замовчуванням. */
function normalizeNarrow(raw: unknown, issues: string[]): NarrowConfig {
  const out: NarrowConfig = { mode: 'cards', below: 480 };
  if (raw == null) return out;
  if (!isObj(raw)) { issues.push('narrow: must be an object with "mode" and / or "below"'); return out; }
  if (raw.mode !== undefined) {
    if (!(NARROW_MODES as readonly unknown[]).includes(raw.mode)) {
      issues.push(`narrow.mode: unknown value "${String(raw.mode)}" (use ${NARROW_MODES.join(' | ')})`);
    } else out.mode = raw.mode as NarrowMode;
  }
  if (raw.below !== undefined) {
    if (!(typeof raw.below === 'number' && Number.isFinite(raw.below) && raw.below > 0)) {
      issues.push('narrow.below: must be a number of pixels greater than 0');
    } else out.below = raw.below;
  }
  return out;
}

/** `periods: [today, 24h, week, month]`. `now` дозволений і нічого не додає: режим W є завжди. */
function normalizePeriods(raw: unknown, issues: string[]): Period[] | undefined {
  if (raw == null) return undefined;
  if (!Array.isArray(raw)) { issues.push(`periods: must be a list (${PERIODS.join(' | ')})`); return undefined; }
  const out: Period[] = [];
  for (const p of raw) {
    if (p === 'now') continue;
    if (!(PERIODS as readonly unknown[]).includes(p)) issues.push(`periods: unknown value "${String(p)}" (use ${PERIODS.join(' | ')})`);
    else if (!out.includes(p)) out.push(p);
  }
  return out.length ? out : undefined;
}

/** `tariffs: { current, currency, items: [{ state, label, color, price, energy, cost }], savings: [{ label, entity }] }` */
function normalizeTariffs(raw: unknown, issues: string[]): TariffsConfig | undefined {
  if (raw == null) return undefined;
  if (!isObj(raw)) { issues.push('tariffs: must be an object with "items"'); return undefined; }
  if (raw.current != null) checkEntity(raw.current, 'tariffs.current', issues);
  if (raw.currency != null && typeof raw.currency !== 'string') issues.push('tariffs.currency: must be a string');
  const items: TariffItem[] = [];
  if (!Array.isArray(raw.items) || raw.items.length === 0) issues.push('tariffs.items: list at least one tariff');
  else raw.items.forEach((it: unknown, i: number) => {
    const w = `tariffs.items[${i}]`;
    if (!isObj(it)) { issues.push(`${w}: must be an object`); return; }
    const cost: unknown[] = Array.isArray(it.cost) ? it.cost : it.cost == null ? [] : [it.cost];
    if (cost.length === 0) issues.push(`${w}.cost: choose the cost sensor of this tariff`);
    cost.forEach((e) => checkEntity(e, `${w}.cost`, issues));
    if (new Set(cost).size !== cost.length) issues.push(`${w}.cost: the same entity is listed twice`);
    if (it.price != null) checkEntity(it.price, `${w}.price`, issues);
    for (const k of ['label', 'color'] as const) {
      if (it[k] != null && typeof it[k] !== 'string') issues.push(`${w}.${k}: must be a string`);
    }
    const energy = normalizeEnergy(it.energy, `${w}.energy`, issues);
    if (energy?.out) issues.push(`${w}.energy: a tariff has one direction, use an id or a list`);
    items.push({
      ...(it.state != null && it.state !== '' ? { state: String(it.state) } : {}),
      ...(it.label ? { label: it.label as string } : {}),
      ...(it.color ? { color: it.color as string } : {}),
      ...(it.price ? { price: it.price as string } : {}),
      ...(energy ? { energy } : {}),
      cost: cost as string[],
    });
  });
  const savings: TariffsConfig['savings'] = [];
  if (raw.savings != null && !Array.isArray(raw.savings)) issues.push('tariffs.savings: must be a list');
  else (raw.savings ?? []).forEach((s: unknown, i: number) => {
    const w = `tariffs.savings[${i}]`;
    if (!isObj(s)) { issues.push(`${w}: must be an object with "entity"`); return; }
    if (!checkEntity(s.entity, `${w}.entity`, issues)) return;
    savings.push({ entity: s.entity, ...(s.label ? { label: String(s.label) } : {}) });
  });
  return {
    ...(raw.current ? { current: raw.current as string } : {}),
    ...(raw.currency ? { currency: raw.currency as string } : {}),
    items, savings,
  };
}

/** `energy`: id, список id (сума) або `{ in, out }`. */
function normalizeEnergy(raw: unknown, where: string, issues: string[]): EnergyConfig | undefined {
  if (raw == null) return undefined;
  const before = issues.length;
  const list = (v: unknown, w: string): string[] => {
    const items: unknown[] = Array.isArray(v) ? v : v == null ? [] : [v];
    items.forEach((e) => checkEntity(e, w, issues));
    if (new Set(items).size !== items.length) issues.push(`${w}: the same entity is listed twice`);
    return items as string[];
  };
  const two = isObj(raw);
  const inc = list(two ? raw.in : raw, two ? `${where}.in` : where);
  const out = two ? list(raw.out, `${where}.out`) : [];
  if (inc.length === 0) issues.push(two ? `${where}.in: list at least one energy meter` : `${where}: the list of entities is empty`);
  if (issues.length !== before) return undefined;
  return out.length ? { in: inc, out } : { in: inc };
}

function checkEntity(value: unknown, where: string, issues: string[]): value is string {
  if (typeof value !== 'string' || !ENTITY_RE.test(value)) {
    issues.push(`${where}: "${String(value)}" is not a valid entity id`);
    return false;
  }
  return true;
}

/** `entity`: один id або список id, значення яких сумуються. Список з одного id це звичайна сутність. */
function parseEntity(value: unknown, where: string, issues: string[]): { entity?: string; sum?: string[] } {
  if (value == null) return {};
  if (!Array.isArray(value)) return checkEntity(value, where, issues) ? { entity: value } : {};
  if (value.length === 0) { issues.push(`${where}: the list of entities is empty`); return {}; }
  const ok = value.map((v, i) => checkEntity(v, `${where}[${i}]`, issues)).every(Boolean);
  if (!ok) return {};
  if (new Set(value).size !== value.length) { issues.push(`${where}: the same entity is listed twice`); return {}; }
  return value.length === 1 ? { entity: value[0] as string } : { sum: value as string[] };
}

const SERVICE_RE = /^[a-z0-9_]+\.[a-z0-9_]+$/;

/**
 * Дія на вузлі. Невідомі назви дій не помилка (як і раніше, тоді відкривається more-info);
 * нові дії перевіряються, щоб помилка в конфігу була видна одразу, а не при кліку.
 *  - toggle: потрібна сутність у дії або в самого вузла;
 *  - perform-action / call-service: `perform_action` (або `service`) у вигляді domain.service.
 */
function normalizeAction(raw: unknown, where: string, nodeEntity: string | undefined, issues: string[]): ActionConfig | undefined {
  if (raw == null) return undefined;
  if (!isObj(raw) || typeof raw.action !== 'string') { issues.push(`${where}: must be an object with "action"`); return undefined; }
  const a = raw as ActionConfig;
  if (a.action === 'toggle') {
    if (a.entity !== undefined) checkEntity(a.entity, `${where}.entity`, issues);
    else if (!nodeEntity) issues.push(`${where}: toggle needs "entity" (the node has none)`);
  }
  if (a.action === 'perform-action' || a.action === 'call-service') {
    const svc = a.action === 'call-service' ? (a.service ?? a.perform_action) : (a.perform_action ?? a.service);
    if (typeof svc !== 'string' || !SERVICE_RE.test(svc)) {
      issues.push(`${where}: ${a.action === 'call-service' ? 'service' : 'perform_action'} must look like "domain.service"`);
    }
    if (a.data !== undefined && !isObj(a.data)) issues.push(`${where}.data: must be an object`);
    if (a.target !== undefined && !isObj(a.target)) issues.push(`${where}.target: must be an object`);
  }
  return a;
}

/** `display_zero_lines: hide` або `{ mode, transparency, grey_color, grey_out_nodes }`. */
function normalizeZeroLines(raw: unknown, issues: string[]): ZeroLinesConfig {
  const out: ZeroLinesConfig = { ...ZERO_DEFAULTS };
  if (raw === undefined) return out;
  const r: Raw = typeof raw === 'string' ? { mode: raw } : isObj(raw) ? raw : {};
  if (typeof raw !== 'string' && !isObj(raw)) issues.push('display_zero_lines: must be a mode name or an object');
  if (r.mode !== undefined) {
    if (!(ZERO_MODES as readonly unknown[]).includes(r.mode)) {
      issues.push(`display_zero_lines.mode: unknown value "${String(r.mode)}" (use ${ZERO_MODES.join(' | ')})`);
    } else out.mode = r.mode as ZeroMode;
  }
  if (r.transparency !== undefined) {
    if (typeof r.transparency !== 'number' || r.transparency < 0 || r.transparency > 100) {
      issues.push('display_zero_lines.transparency: must be a number 0..100');
    } else out.transparency = r.transparency;
  }
  const grey = parseGrey(r.grey_color);
  if (grey === null) issues.push('display_zero_lines.grey_color: must be a color string or [r, g, b] (0..255)');
  else if (grey) out.grey_color = grey;
  if (r.grey_out_nodes !== undefined) {
    if (typeof r.grey_out_nodes !== 'boolean') issues.push('display_zero_lines.grey_out_nodes: must be true or false');
    else out.grey_out_nodes = r.grey_out_nodes;
  }
  return out;
}

/** `format:` на рівні картки; пропущені поля беруть значення за замовчуванням. */
function normalizeFormat(raw: unknown, issues: string[]): FormatConfig {
  const f: Raw = isObj(raw) ? raw : {};
  const out: FormatConfig = { ...FORMAT_DEFAULTS };
  const num = (key: 'kilo_threshold' | 'base_decimals' | 'kilo_decimals', min: number, max: number, int: boolean) => {
    if (f[key] === undefined) return;
    const v = f[key];
    if (typeof v !== 'number' || v < min || v > max || (int && !Number.isInteger(v))) {
      issues.push(`format.${key}: must be ${int ? 'an integer' : 'a number'} ${min}..${max}`);
    } else out[key] = v;
  };
  num('kilo_threshold', 0, 1e9, false); num('base_decimals', 0, 4, true); num('kilo_decimals', 0, 4, true);
  for (const key of ['keep_trailing_zeros', 'unit_space'] as const) {
    if (f[key] === undefined) continue;
    if (typeof f[key] !== 'boolean') issues.push(`format.${key}: must be true or false`); else out[key] = f[key];
  }
  return out;
}

const ANIM_DEFAULTS = { min_power: 10, max_dots: 5, slowest: 5, fastest: 1.8 };

/** `animation:` на рівні картки. `max_power` це число (Вт) або id сутності з потужністю. */
function normalizeAnimation(raw: unknown, issues: string[]): Graph['animation'] {
  const a: Raw = isObj(raw) ? raw : {};
  const out: Graph['animation'] = {
    enabled: a.enabled !== false, max_power: 5000, ...ANIM_DEFAULTS, scale: 'log',
  };
  if (typeof a.max_power === 'number') {
    if (a.max_power > 0) out.max_power = a.max_power; else issues.push('animation.max_power: must be greater than 0');
  } else if (typeof a.max_power === 'string') {
    if (checkEntity(a.max_power, 'animation.max_power', issues)) out.max_power_entity = a.max_power;
  } else if (a.max_power !== undefined) issues.push('animation.max_power: must be a number (W) or an entity id');
  const num = (key: 'min_power' | 'slowest' | 'fastest', min: number) => {
    if (a[key] === undefined) return;
    if (typeof a[key] !== 'number' || a[key] < min) issues.push(`animation.${key}: must be a number >= ${min}`);
    else out[key] = a[key];
  };
  num('min_power', 0); num('slowest', 0.2); num('fastest', 0.2);
  if (a.max_dots !== undefined) {
    if (!Number.isInteger(a.max_dots) || a.max_dots < 1 || a.max_dots > 10) issues.push('animation.max_dots: must be an integer 1..10');
    else out.max_dots = a.max_dots;
  }
  if (out.fastest > out.slowest) issues.push('animation.fastest: must not be greater than animation.slowest (seconds)');
  if (a.scale !== undefined) {
    if (a.scale !== 'log' && a.scale !== 'linear') issues.push('animation.scale: must be log | linear');
    else out.scale = a.scale;
  }
  return out;
}

const stateList = (v: unknown): string[] | null => {
  const list = Array.isArray(v) ? v : v == null ? [] : [v];
  if (!list.every((x) => typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean')) return null;
  return list.map((x) => String(x).trim().toLowerCase()).filter((x) => x !== '');
};

const SOC_LOW_DEFAULT = 20;

/** `soc: sensor.x` або `soc: { entity, low }`. */
function normalizeSoc(raw: unknown, where: string, issues: string[]): SocConfig | undefined {
  if (raw == null) return undefined;
  const o: Raw = typeof raw === 'string' ? { entity: raw } : (raw as Raw);
  if (!isObj(o)) { issues.push(`${where}: must be an entity id or an object`); return undefined; }
  const ok = checkEntity(o.entity, `${where}.entity`, issues);
  let low = SOC_LOW_DEFAULT;
  if (o.low !== undefined) {
    if (typeof o.low !== 'number' || o.low < 0 || o.low > 100) issues.push(`${where}.low: must be a number 0..100`);
    else low = o.low;
  }
  return ok ? { entity: o.entity as string, low } : undefined;
}

/** `sources: { mode: ring | rows, items: [{ entity, label, color, soc, invert }] }` */
function normalizeSources(raw: unknown, where: string, issues: string[]): SourcesConfig | undefined {
  if (raw == null) return undefined;
  if (!isObj(raw)) { issues.push(`${where}: must be an object with "items"`); return undefined; }
  const mode = raw.mode ?? 'ring';
  if (!(SOURCE_MODES as readonly unknown[]).includes(mode)) {
    issues.push(`${where}.mode: unknown value "${String(mode)}" (use ${SOURCE_MODES.join(' | ')})`);
  }
  if (!Array.isArray(raw.items) || raw.items.length === 0) {
    issues.push(`${where}.items: must be a non-empty list`);
    return undefined;
  }
  const items: SourceItem[] = [];
  raw.items.forEach((it: unknown, i: number) => {
    const w = `${where}.items[${i}]`;
    if (!isObj(it)) { issues.push(`${w}: must be an object`); return; }
    if (!checkEntity(it.entity, `${w}.entity`, issues)) return;
    if (it.soc !== undefined && !checkEntity(it.soc, `${w}.soc`, issues)) return;
    for (const k of ['label', 'color'] as const) {
      if (it[k] !== undefined && typeof it[k] !== 'string') { issues.push(`${w}.${k}: must be a string`); return; }
    }
    if (it.invert !== undefined && typeof it.invert !== 'boolean') { issues.push(`${w}.invert: must be true or false`); return; }
    items.push({ ...(it as unknown as SourceItem) });
  });
  return { mode: mode as SourceMode, items };
}

/** `derived: { plus: [...], minus: [...] }`: лише для вузла, у якого немає ні `entity`, ні `sources`. */
function normalizeDerived(node: Raw, where: string, issues: string[]): DerivedConfig | undefined {
  const raw = node.derived;
  if (raw == null) return undefined;
  const w = `${where}.derived`;
  if (node.entity != null) { issues.push(`${w}: remove "entity" or "derived": a node is either measured or derived`); return undefined; }
  if (node.sources != null) { issues.push(`${w}: cannot be combined with "sources"`); return undefined; }
  if (!isObj(raw)) { issues.push(`${w}: must be an object with "plus" and optional "minus"`); return undefined; }
  let ok = true;
  const list = (key: 'plus' | 'minus'): string[] => {
    const v = raw[key];
    if (v == null) return [];
    const items: unknown[] = Array.isArray(v) ? v : [v];
    items.forEach((e, i) => { if (!checkEntity(e, `${w}.${key}[${i}]`, issues)) ok = false; });
    return items as string[];
  };
  const out: DerivedConfig = { plus: list('plus'), minus: list('minus') };
  if (out.plus.length === 0) { issues.push(`${w}.plus: list at least one entity`); return undefined; }
  if (!ok) return undefined;
  const all = [...out.plus, ...out.minus];
  if (new Set(all).size !== all.length) { issues.push(`${w}: the same entity is listed twice`); return undefined; }
  return out;
}

function checkDecimals(s: Raw, where: string, issues: string[]): void {
  const d = s.decimals;
  if (d != null && !(typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6)) issues.push(`${where}.decimals: must be an integer from 0 to 6`);
}

/** Елемент `secondary` вузла або споживача: або `entity`, або `template`. */
function checkSecondary(s: Raw, where: string, issues: string[]): void {
  checkDecimals(s, where, issues);
  if (s.template !== undefined) {
    if (typeof s.template !== 'string' || s.template.trim() === '') issues.push(`${where}.template: must be a non-empty string`);
    if (s.entity != null) issues.push(`${where}: use either "entity" or "template", not both`);
  } else if (s.entity != null) checkEntity(s.entity, `${where}.entity`, issues);
}

function normalizeBadges(raw: unknown, where: string, issues: string[]): BadgeConfig[] {
  if (raw == null) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const out: BadgeConfig[] = [];
  list.forEach((b: unknown, i: number) => {
    const w = `${where}[${i}]`;
    if (!isObj(b)) { issues.push(`${w}: must be an object`); return; }
    if (!checkEntity(b.entity, `${w}.entity`, issues)) return;
    const when = b.when === undefined ? undefined : stateList(b.when);
    if (b.when !== undefined && (!when || when.length === 0)) { issues.push(`${w}.when: must be a non-empty list of states`); return; }
    if (b.above !== undefined && typeof b.above !== 'number') { issues.push(`${w}.above: must be a number`); return; }
    for (const k of ['attribute', 'icon', 'color', 'label'] as const) {
      if (b[k] !== undefined && typeof b[k] !== 'string') { issues.push(`${w}.${k}: must be a string`); return; }
    }
    out.push({
      entity: b.entity as string,
      ...(when ? { when } : {}),
      ...(typeof b.above === 'number' ? { above: b.above } : {}),
      ...(b.attribute ? { attribute: b.attribute as string } : {}),
      ...(b.icon ? { icon: b.icon as string } : {}),
      ...(b.color ? { color: b.color as string } : {}),
      ...(b.label ? { label: b.label as string } : {}),
    });
  });
  return out;
}

function normalizeStatus(raw: unknown, where: string, issues: string[]): StatusConfig | undefined {
  if (raw == null) return undefined;
  if (!isObj(raw)) { issues.push(`${where}: must be an object`); return undefined; }
  const okEntity = checkEntity(raw.entity, `${where}.entity`, issues);
  const outage = stateList(raw.outage);
  if (!outage || outage.length === 0) {
    issues.push(`${where}.outage: list the raw states that mean "no grid" (nothing is guessed: integrations name them differently)`);
  }
  const ok = raw.ok === undefined ? undefined : stateList(raw.ok);
  if (raw.ok !== undefined && (!ok || ok.length === 0)) issues.push(`${where}.ok: must be a non-empty list of states`);
  if (raw.label !== undefined && typeof raw.label !== 'string') issues.push(`${where}.label: must be a string`);
  if (!okEntity || !outage || outage.length === 0) return undefined;
  return {
    entity: raw.entity as string, outage, ...(ok && ok.length ? { ok } : {}),
    ...(typeof raw.label === 'string' ? { label: raw.label } : {}),
  };
}

function normalizeNode(id: string, value: unknown, issues: string[]): NodeConfig | null {
  const where = `entities.${id}`;
  const r: Raw = value == null ? {} : (value as Raw);
  if (!isObj(r)) {
    issues.push(`${where}: must be an object`);
    return null;
  }

  const type: NodeType = (r.type ?? ((NODE_TYPES as readonly string[]).includes(id) ? id : 'custom')) as NodeType;
  if (!NODE_TYPES.includes(type)) {
    issues.push(`${where}.type: unknown node type "${String(r.type)}"`);
  }

  const { entity, sum } = parseEntity(r.entity, `${where}.entity`, issues);

  const sources = normalizeSources(r.sources, `${where}.sources`, issues);

  // без entity вузол virtual, навіть якщо вказано інше; виняток: сума джерел це calculated
  const derived = normalizeDerived(r, where, issues);
  const kind: NodeKind = !entity ? (sources || sum || derived ? 'calculated' : 'virtual') : (r.kind ?? 'measured');
  if (!['measured', 'calculated', 'virtual'].includes(kind)) {
    issues.push(`${where}.kind: must be measured | calculated | virtual`);
  }

  const children: ChildConfig[] = [];
  if (r.children != null && !Array.isArray(r.children)) {
    issues.push(`${where}.children: must be a list`);
  } else {
    (r.children ?? []).forEach((c: unknown, i: number) => {
      const cw = `${where}.children[${i}]`;
      if (!isObj(c) || !checkEntity(c.entity, `${cw}.entity`, issues)) return;
      const child: ChildConfig = { ...(c as unknown as ChildConfig) };
      if (c.energy != null) child.energy = normalizeEnergy(c.energy, `${cw}.energy`, issues);
      if (c.indicator !== undefined && (!isObj(c.indicator) || c.indicator.type !== 'ring')) {
        issues.push(`${cw}.indicator: must be { type: ring }`);
      }
      if (c.secondary != null) {
        const list: unknown[] = Array.isArray(c.secondary) ? c.secondary : [c.secondary];
        list.forEach((s, j) => {
          if (!isObj(s)) issues.push(`${cw}.secondary[${j}]: must be an object with "entity"`);
          else if (s.template !== undefined) checkSecondary(s, `${cw}.secondary[${j}]`, issues);
          else { checkEntity(s.entity, `${cw}.secondary[${j}].entity`, issues); checkDecimals(s, `${cw}.secondary[${j}]`, issues); }
        });
        child.secondary = list.filter(isObj) as SecondaryItem[];
      }
      children.push(child);
    });
  }

  const secondary: SecondaryItem[] = (Array.isArray(r.secondary) ? r.secondary : r.secondary ? [r.secondary] : [])
    .filter(isObj)
    .map((s: Raw) => {
      checkSecondary(s, `${where}.secondary`, issues);
      return s as SecondaryItem;
    });

  const energy = normalizeEnergy(r.energy, `${where}.energy`, issues);
  const soc = normalizeSoc(r.soc, `${where}.soc`, issues);
  const badges = normalizeBadges(r.badges, `${where}.badges`, issues);
  const status = normalizeStatus(r.status, `${where}.status`, issues);

  const breakdown: BreakdownConfig = { ...DEFAULT_BREAKDOWN, ...(isObj(r.breakdown) ? r.breakdown : {}) };
  if (isObj(breakdown.remainder)) {
    checkEntity((breakdown.remainder as Raw).entity, `${where}.breakdown.remainder.entity`, issues);
  }
  if (breakdown.side !== undefined && !(FAN_SIDES as readonly unknown[]).includes(breakdown.side)) {
    issues.push(`${where}.breakdown.side: unknown value "${String(breakdown.side)}" (use ${FAN_SIDES.join(' | ')})`);
  }

  return {
    id, type, kind,
    entity,
    ...(sum ? { sum } : {}),
    label: r.label,
    icon: r.icon,
    color: r.color,
    unit: r.unit ?? 'auto',
    decimals: r.decimals,
    secondary,
    children,
    breakdown,
    hide_if: isObj(r.hide_if) ? r.hide_if : {},
    status,
    badges,
    soc,
    sources,
    ...(derived ? { derived } : {}),
    ...(energy ? { energy } : {}),
    position: isObj(r.position) ? r.position : undefined,
    tap_action: normalizeAction(r.tap_action, `${where}.tap_action`, entity, issues),
    hold_action: normalizeAction(r.hold_action, `${where}.hold_action`, entity, issues),
    double_tap_action: normalizeAction(r.double_tap_action, `${where}.double_tap_action`, entity, issues),
  };
}

function normalizeConnections(
  raw: unknown, ids: Set<string>, byId: Map<string, NodeConfig>, issues: string[],
): ConnectionConfig[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    issues.push('`connections` must be a list');
    return [];
  }

  const out: ConnectionConfig[] = [];
  const used = new Set<string>();

  raw.forEach((c: unknown, i: number) => {
    const where = `connections[${i}]`;
    if (!isObj(c)) { issues.push(`${where}: must be an object`); return; }

    const { from, to } = c;
    let ok = true;
    for (const [key, v] of [['from', from], ['to', to]] as const) {
      if (typeof v !== 'string' || !ids.has(v)) {
        issues.push(`${where}.${key}: unknown node "${String(v)}"`);
        ok = false;
      }
    }
    if (!ok) return;
    if (from === to) { issues.push(`${where}: from and to must differ`); return; }

    const dirRaw = c.direction ?? defaultDirection(byId.get(from)!, byId.get(to)!);
    const direction = DIRECTION_ALIASES[String(dirRaw)];
    if (!direction) {
      issues.push(`${where}.direction: unknown value "${String(dirRaw)}"`);
      return;
    }

    if (isObj(c.style) && c.style.curve !== undefined && !isCurve(c.style.curve)) {
      issues.push(`${where}.style.curve: unknown value "${String(c.style.curve)}" (use ${CURVE_MODES.join(' | ')})`);
      return;
    }

    // entity лінії: власна → сутність «листового» кінця (не inverter/meter/grid) → `to` → `from`
    let { entity, sum } = parseEntity(c.entity, `${where}.entity`, issues);
    let sourcesOf: string | undefined;
    if (c.entity == null) {
      const owner = valueOwner(byId.get(from)!, byId.get(to)!);
      entity = owner?.entity;
      sum = owner?.sum;
      if (owner && !owner.entity && !owner.sum) sourcesOf = owner.id;
    }

    const energy = normalizeEnergy(c.energy, `${where}.energy`, issues);
    // лінія зі своєю сутністю міряє щось своє: лічильник сусіднього вузла їй не підходить
    const energyOf = c.energy == null && c.entity == null
      ? ownerOrder(byId.get(from)!, byId.get(to)!).find((n) => n.energy)?.id : undefined;

    let id = typeof c.id === 'string' ? c.id : `${from}->${to}`;
    for (let n = 2; used.has(id); n++) id = `${c.id ?? `${from}->${to}`}#${n}`;
    used.add(id);

    out.push({
      id, from, to, entity, direction,
      ...(sum ? { sum } : {}),
      ...(sourcesOf ? { sources_of: sourcesOf } : {}),
      ...(energy ? { energy } : {}),
      ...(energyOf ? { energy_of: energyOf } : {}),
      invert: c.invert === true,
      min_power: typeof c.min_power === 'number' ? c.min_power : 0,
      style: isObj(c.style) ? c.style : {},
      animation: { enabled: true, ...(isObj(c.animation) ? c.animation : {}) },
      colors: isObj(c.colors) ? c.colors : {},
      show_value: c.show_value !== false,
      label: c.label,
    });
  });

  return out;
}

function defaultDirection(from: NodeConfig, to: NodeConfig): Direction {
  return from.type === 'battery' || to.type === 'battery' ? 'bidirectional' : 'forward';
}

const HUB_TYPES: ReadonlySet<NodeType> = new Set<NodeType>(['inverter', 'meter', 'grid']);

/**
 * solar→inverter та battery→inverter мають брати потужність solar/battery, а не inverter;
 * inverter→main_load та meter→direct_load беруть навантаження.
 * Якщо обидва кінці однотипні (meter→inverter), береться `to`.
 */
function valueOwner(from: NodeConfig, to: NodeConfig): NodeConfig | undefined {
  return ownerOrder(from, to).find((n) => n.entity || n.sum || n.sources || n.derived);
}

function ownerOrder(from: NodeConfig, to: NodeConfig): NodeConfig[] {
  return !HUB_TYPES.has(from.type) && HUB_TYPES.has(to.type) ? [from, to] : [to, from];
}
