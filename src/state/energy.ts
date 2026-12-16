/**
 * Енергія за період: лічильники kWh + довготривала статистика recorder HA (лише читання).
 *
 * Значення за період це сума `change` лічильника, тож однаково працюють добові лічильники, вічні
 * та ті, що зараз `unavailable`. Все, крім `loadEnergy`, чисті функції.
 */
import { nodeTypeMap } from '../core/graph';
import type { ChildConfig, ConnectionConfig, EnergyConfig, FlowState, Graph, NodeConfig, NodeType, Period } from '../core/types';
import { computeBreakdown, type BreakdownResult } from './breakdown';
import { classifyFlow } from './flow';
import type { Snapshot } from './snapshot';

const HOUR = 3600_000;
const DAY = 24 * HOUR;

export interface EnergyTotal {
  /** kWh за період */
  kwh: number;
  /** початок найпершого запису (ms); немає, якщо записів за період немає */
  first?: number;
}

/** Завантажені дані одного періоду. id без статистики в HA у `totals` відсутній. */
export interface EnergyData {
  period: Period;
  start: number;
  end: number;
  totals: Record<string, EnergyTotal>;
}

export interface EnergyValue {
  in: number | null;
  /** лише для двонапрямкових */
  out?: number | null;
  /** дані починаються помітно пізніше за початок періоду */
  since?: number;
}

export function periodStart(period: Period, now: Date): Date {
  if (period === '24h') return new Date(now.getTime() - DAY);
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if (period === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // з понеділка
  if (period === 'month') d.setDate(1);
  return d;
}

/**
 * Які запити покривають період. Погодинна статистика з'являється лише після кінця години,
 * тому тиждень і місяць це повні години плюс 5-хвилинні записи поточної години.
 */
export function statQueries(period: Period, start: number, end: number): Array<{ period: '5minute' | 'hour'; start: number; end: number }> {
  if (period === 'today' || period === '24h') return [{ period: '5minute', start, end }];
  const hour = Math.max(start, Math.floor(end / HOUR) * HOUR);
  return [
    ...(hour > start ? [{ period: 'hour' as const, start, end: hour }] : []),
    ...(end > hour ? [{ period: '5minute' as const, start: hour, end }] : []),
  ];
}

export function energyIds(graph: Graph): string[] {
  const ids = new Set<string>();
  const add = (e?: EnergyConfig) => [...(e?.in ?? []), ...(e?.out ?? [])].forEach((id) => ids.add(id));
  for (const n of graph.nodes) {
    add(n.energy);
    n.children.forEach((c) => add(c.energy));
  }
  graph.connections.forEach((c) => add(c.energy));
  graph.tariffs?.items.forEach((t) => { add(t.energy); t.cost.forEach((id) => ids.add(id)); });
  graph.tariffs?.savings.forEach((s) => ids.add(s.entity));
  return [...ids].sort();
}

type CallWS = (msg: Record<string, unknown>) => Promise<unknown>;
type StatRows = Record<string, Array<{ start: number | string; change?: number | null }> | undefined>;

export async function loadEnergy(callWS: CallWS, ids: string[], period: Period, now: Date): Promise<EnergyData> {
  const start = periodStart(period, now).getTime();
  const end = now.getTime();
  const totals: EnergyData['totals'] = {};
  if (ids.length === 0) return { period, start, end, totals };

  const [meta, ...results] = await Promise.all([
    callWS({ type: 'recorder/get_statistics_metadata', statistic_ids: ids }),
    ...statQueries(period, start, end).map((q) => callWS({
      type: 'recorder/statistics_during_period',
      start_time: new Date(q.start).toISOString(),
      end_time: new Date(q.end).toISOString(),
      statistic_ids: ids,
      period: q.period,
      types: ['change'],
      units: { energy: 'kWh' },
    })),
  ]);

  // лічильник, який HA знає, але без записів за період, це 0 (денний тариф уночі); невідомий HA id це «немає даних»
  for (const m of meta as Array<{ statistic_id: string }>) {
    if (ids.includes(m.statistic_id)) totals[m.statistic_id] = { kwh: 0 };
  }
  for (const rows of results as StatRows[]) {
    for (const [id, list] of Object.entries(rows ?? {})) {
      const t = totals[id];
      if (!t) continue;
      for (const r of list ?? []) {
        const at = typeof r.start === 'number' ? r.start : Date.parse(r.start);
        if (t.first === undefined || at < t.first) t.first = at;
        if (typeof r.change === 'number' && Number.isFinite(r.change)) t.kwh += r.change;
      }
    }
  }
  return { period, start, end, totals };
}

function sumIds(ids: string[], data: EnergyData): number | null {
  let sum = 0;
  for (const id of ids) {
    const t = data.totals[id];
    if (!t) return null; // часткова сума виглядала б як справжнє значення
    sum += t.kwh;
  }
  return Math.max(0, sum);
}

export function readEnergy(e: EnergyConfig | undefined, data: EnergyData | undefined): EnergyValue | undefined {
  if (!e || !data) return undefined;
  const firsts = [...e.in, ...(e.out ?? [])].map((id) => data.totals[id]?.first).filter((t): t is number => t !== undefined);
  const first = firsts.length ? Math.min(...firsts) : undefined;
  const long = data.period === 'week' || data.period === 'month';
  return {
    in: sumIds(e.in, data),
    ...(e.out ? { out: sumIds(e.out, data) } : {}),
    ...(long && first !== undefined && first - data.start > DAY ? { since: first } : {}),
  };
}

const averageWatts = (kwh: number, data: EnergyData) => (kwh * 1000) / Math.max((data.end - data.start) / HOUR, 1 / 12);

function connectionFlow(
  c: ConnectionConfig, v: EnergyValue | undefined, owner: NodeConfig | undefined,
  types: Record<string, NodeType>, data: EnergyData,
): { flow: FlowState; kwh: number | null } {
  const idle = (unavailable: boolean, kwh: number | null) => ({
    flow: { connectionId: c.id, from: null, to: null, power: 0, active: false, unavailable, kind: 'flow' as const }, kwh,
  });
  if (!v || v.in == null || v.out === null) return idle(true, null);

  const outDominates = v.out != null && v.out > v.in;
  const kwh = outDominates ? v.out! : v.in;
  if (kwh <= 0) return idle(false, 0);

  let from: string;
  let to: string;
  if (owner) {
    const other = owner.id === c.from ? c.to : c.from;
    let inward: boolean; // енергія йде у вузол-власник
    if (owner.type === 'battery') inward = !outDominates;
    else if (owner.type === 'grid' || owner.type === 'meter') inward = outDominates;
    else if (owner.type === 'solar') inward = false;
    else if (/load$/.test(owner.type)) inward = true;
    else inward = (c.direction === 'reverse' ? c.from : c.to) === owner.id;
    [from, to] = inward ? [other, owner.id] : [owner.id, other];
  } else {
    // власні лічильники лінії: in = from → to, out = навпаки
    [from, to] = outDominates !== (c.direction === 'reverse') ? [c.to, c.from] : [c.from, c.to];
  }
  return {
    flow: {
      connectionId: c.id, from, to, power: averageWatts(kwh, data), active: true, unavailable: false,
      kind: classifyFlow(types[from] ?? 'custom', types[to] ?? 'custom'),
    },
    kwh,
  };
}

function childBreakdown(
  n: NodeConfig, value: EnergyValue | undefined, data: EnergyData | undefined, otherLabel: string | undefined,
): BreakdownResult {
  const kwhOf = (c: ChildConfig) => readEnergy(c.energy, data)?.in ?? null;
  const total = value && value.out === undefined ? value.in : null;
  const res = computeBreakdown({
    // сутність залишку міряє потужність, за період з неї нічого взяти
    config: { ...n.breakdown, remainder: n.breakdown.remainder === 'auto' ? 'auto' : 'off' },
    children: n.children,
    // computeBreakdown рахує у W (пороги нуля й залишку), тому kWh передаємо як Wh
    total: total == null ? null : total * 1000,
    childWatts: n.children.map((c) => { const k = kwhOf(c); return k == null ? null : k * 1000; }),
    childStatus: n.children.map(() => undefined),
    otherLabel,
  });
  return {
    ...res,
    items: res.items.map((it) => {
      const kwh = it.watts == null ? null : it.watts / 1000;
      const unmetered = !it.remainder && !n.children.find((c) => c.entity === it.entity)?.energy;
      return { ...it, kwh, watts: kwh == null || !data ? null : averageWatts(kwh, data), ...(unmetered ? { unmetered } : {}) };
    }),
  };
}

/**
 * Snapshot «зараз» → snapshot «за період»: kWh замість потужності, лінії за середньою потужністю періоду.
 * Без `data` (ще вантажиться або запит не вдався) значень немає.
 */
export function energySnapshot(graph: Graph, live: Snapshot, data: EnergyData | undefined, otherLabel?: string): Snapshot {
  const types = nodeTypeMap(graph);
  const energy: NonNullable<Snapshot['energy']> = { nodes: {}, lines: {} };
  const breakdowns: Snapshot['breakdowns'] = {};
  const hidden = new Set(live.hidden);

  for (const n of graph.nodes) {
    const v = readEnergy(n.energy, data);
    if (v) energy.nodes[n.id] = v;
    breakdowns[n.id] = childBreakdown(n, v, data, otherLabel);
    if (n.energy) {
      // нульова потужність зараз не означає, що за період нічого не було
      hidden.delete(n.id);
      if (n.hide_if.zero && v && v.in === 0 && !v.out) hidden.add(n.id);
    }
  }

  const flows: Snapshot['flows'] = {};
  for (const c of graph.connections) {
    const owner = c.energy_of ? graph.nodes.find((n) => n.id === c.energy_of) : undefined;
    const r = connectionFlow(c, readEnergy(c.energy ?? owner?.energy, data), owner, types, data!);
    flows[c.id] = r.flow;
    energy.lines[c.id] = r.kwh;
  }

  return { ...live, flows, breakdowns, hidden, energy };
}
