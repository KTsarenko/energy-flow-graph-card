import { nodeTypeMap } from '../core/graph';
import type { FlowState, Graph, NodeConfig, SecondaryItem } from '../core/types';
import { computeBreakdown, type BreakdownResult } from './breakdown';
import { resolveFlow } from './flow';
import { activeBadges, type ActiveBadge } from './badges';
import { evaluateOutage } from './outage';
import { entityText } from './secondary';
import { readDerived, readSum, readText, readWatts, type HassLike } from './resolver';
import { readSources, sumSources, type SourceValue } from './sources';
import type { TemplateResults } from './templates';
import type { EnergyValue } from './energy';
import { cardLang, cardText } from '../render/strings';

export interface SecondaryValue { label?: string; icon?: string; text: string; unit: string }

export interface Snapshot {
  nodeWatts: Record<string, number | null>;
  flows: Record<string, FlowState>;
  breakdowns: Record<string, BreakdownResult>;
  secondary: Record<string, SecondaryValue[]>;
  /** джерела по вузлах із `sources` */
  sources: Record<string, SourceValue[]>;
  hidden: Set<string>;
  /** вузли в стані відключення (зі status) */
  outage: Record<string, boolean>;
  badges: Record<string, ActiveBadge[]>;
  /** рівень заряду по вузлах із `soc`: відсоток (null без даних) і що робить вузол зараз */
  soc: Record<string, { percent: number | null; mode: 'charge' | 'discharge' | 'idle' }>;
  /** є лише в режимі «за період»: kWh по вузлах і лініях */
  energy?: { nodes: Record<string, EnergyValue>; lines: Record<string, number | null> };
}

const ZERO = 0.5;
/** типи вузлів, у яких знак значення має зміст */
const SIGNED_TYPES: ReadonlySet<string> = new Set(['battery', 'grid', 'meter']);

const EMPTY_RESULTS = new Set(['', 'unknown', 'unavailable', 'none']);

/** Текст одного `secondary`: із сутності або з відрендереного HA шаблону; null = показувати нічого. */
function secondaryText(s: SecondaryItem, hass: HassLike, templates: TemplateResults, tariffs: Graph['tariffs']): { text: string; unit: string } | null {
  if (!s.template) return entityText(s, hass, tariffs);
  const r = templates.get(s.template);
  if (!r) return null;
  if ('error' in r) return { text: '⚠', unit: '' };
  return EMPTY_RESULTS.has(r.text.toLowerCase()) ? null : { text: r.text, unit: '' };
}

/** `58 °C · 64%`: недоступні значення пропускаються. */
function extraText(items: SecondaryItem[] | undefined, hass: HassLike, templates: TemplateResults, tariffs: Graph['tariffs']): string | undefined {
  const parts = (items ?? []).flatMap((s) => {
    const t = secondaryText(s, hass, templates, tariffs);
    if (!t) return [];
    const unit = s.unit ?? t.unit;
    const value = unit ? `${t.text}${unit === '%' ? '' : ' '}${unit}` : t.text;
    return [s.label ? `${s.label}: ${value}` : value];
  });
  return parts.length ? parts.join(' · ') : undefined;
}

function isHidden(node: NodeConfig, w: number | null, hideUnavailable: boolean): boolean {
  if (!node.entity && !node.sum && !node.sources && !node.derived) return false; // virtual-вузли не ховаються за значенням
  if (w == null) return hideUnavailable || node.hide_if.unavailable === true;
  if (node.hide_if.zero && Math.abs(w) < ZERO) return true;
  if (node.hide_if.below != null && Math.abs(w) < node.hide_if.below) return true;
  return false;
}

/** hass + Graph → усе, що потрібно відрисувати. Чиста функція. */
export function buildSnapshot(
  graph: Graph, hass: HassLike, outageMemory: Map<string, boolean> = new Map(),
  templates: TemplateResults = new Map(),
): Snapshot {
  const outage = evaluateOutage(graph, hass, outageMemory);
  const types = nodeTypeMap(graph);
  const nodeWatts: Snapshot['nodeWatts'] = {};
  const breakdowns: Snapshot['breakdowns'] = {};
  const secondary: Snapshot['secondary'] = {};
  const sources: Snapshot['sources'] = {};
  const hidden = new Set<string>();
  const badges: Snapshot['badges'] = {};

  for (const n of graph.nodes) {
    if (n.sources) sources[n.id] = readSources(n.sources, hass);
    const w = n.derived ? readDerived(hass, n.derived.plus, n.derived.minus, SIGNED_TYPES.has(n.type))
      : n.sum ? readSum(hass, n.sum)
      : !n.entity && n.sources ? sumSources(sources[n.id]) : readWatts(hass, n.entity);
    nodeWatts[n.id] = w;
    // під час відключення сенсори недоступні, але саме тоді вузол має лишитись видимим
    if (!outage[n.id] && isHidden(n, w, graph.hide_unavailable)) hidden.add(n.id);

    const childWatts = n.children.map((c) => readWatts(hass, c.entity));
    const childStatus = n.children.map((c) => {
      if (!c.status) return undefined;
      const t = readText(hass, c.status.entity, c.status.attribute);
      if (!t) return undefined;
      return c.status.map?.[t.text] ?? t.text;
    });
    const rem = n.breakdown.remainder;
    breakdowns[n.id] = computeBreakdown({
      config: n.breakdown, children: n.children, total: w, childWatts, childStatus,
      otherLabel: cardText(cardLang(hass), 'other'),
      childExtra: n.children.map((c) => extraText(c.secondary, hass, templates, graph.tariffs)),
      remainderWatts: typeof rem === 'object' ? readWatts(hass, rem.entity) : undefined,
    });

    badges[n.id] = activeBadges(n, hass);
    secondary[n.id] = n.secondary.flatMap((s) => {
      const t = secondaryText(s, hass, templates, graph.tariffs);
      return t ? [{ label: s.label, icon: s.icon, text: t.text, unit: s.unit ?? t.unit }] : [];
    });
  }

  const flows: Snapshot['flows'] = {};
  for (const c of graph.connections) {
    const f = resolveFlow(c, c.sum ? readSum(hass, c.sum) : c.sources_of ? nodeWatts[c.sources_of] : readWatts(hass, c.entity), types);
    // з вузла у відключенні нічого не тече, хоч би що показували сенсори
    flows[c.id] = outage[c.from] || outage[c.to]
      ? { ...f, from: null, to: null, power: 0, active: false, unavailable: false }
      : f;
  }

  const soc: Snapshot['soc'] = {};
  for (const n of graph.nodes) {
    if (!n.soc) continue;
    const st = hass.states[n.soc.entity];
    const v = st ? Number(String(st.state).replace(',', '.')) : NaN;
    const percent = st && st.state.trim() !== '' && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null;
    // заряд: активний потік входить у вузол; розряд: виходить із нього
    const active = graph.connections.map((c) => flows[c.id]).filter((f) => f.active);
    const mode = active.some((f) => f.to === n.id) ? 'charge' : active.some((f) => f.from === n.id) ? 'discharge' : 'idle';
    soc[n.id] = { percent, mode };
  }
  return { nodeWatts, flows, breakdowns, secondary, sources, hidden, outage, badges, soc };
}
