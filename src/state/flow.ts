import type { ConnectionConfig, FlowKind, FlowState, NodeType } from '../core/types';

const UNAVAILABLE = new Set(['unavailable', 'unknown', 'none', '']);

/**
 * Рядок стану HA → потужність у W.
 * null = unavailable/unknown/некоректне число.
 */
export function parsePower(state: string | undefined | null, unit?: string): number | null {
  if (state == null) return null;
  const s = String(state).trim().toLowerCase();
  if (UNAVAILABLE.has(s)) return null;
  const n = Number(s.replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const u = unit?.trim();
  if (!u) return n;
  switch (u) {
    case 'W': return n;
    case 'kW': return n * 1000;
    case 'MW': return n * 1_000_000;
    case 'mW': return n / 1000;
    default: return n; // невідома одиниця: не вгадуємо множник
  }
}

/** Семантичний вид потоку за типами вузлів на фактичних кінцях лінії. */
export function classifyFlow(from: NodeType, to: NodeType): FlowKind {
  const gridish = (t: NodeType) => t === 'grid' || t === 'meter';
  if (gridish(from) && !gridish(to)) return 'import';
  if (gridish(to) && !gridish(from)) return 'export';
  if (from === 'battery') return 'discharge';
  if (to === 'battery') return 'charge';
  if (from === 'solar') return 'generation';
  if (/load$/.test(to)) return 'consumption';
  return 'flow';
}

/**
 * Єдина арифметика картки: значення + direction/invert → напрямок і модуль потужності.
 *  forward:  + → from→to, − не малюється
 *  reverse:  + → to→from, − не малюється
 *  bidirectional/auto: + → from→to, − → to→from
 *  invert змінює знак перед усім іншим.
 */
export function resolveFlow(
  conn: ConnectionConfig,
  watts: number | null,
  nodeTypes: Record<string, NodeType>,
): FlowState {
  const idle = (unavailable: boolean): FlowState => ({
    connectionId: conn.id, from: null, to: null, power: 0,
    active: false, unavailable, kind: 'flow',
  });

  if (watts == null) return idle(true);

  const signed = conn.invert ? -watts : watts;
  const power = Math.abs(signed);
  if (power === 0 || power < conn.min_power) return idle(false);

  let from: string | null = null;
  let to: string | null = null;
  const positive = signed > 0;

  switch (conn.direction) {
    case 'forward':
      if (positive) { from = conn.from; to = conn.to; }
      break;
    case 'reverse':
      if (positive) { from = conn.to; to = conn.from; }
      break;
    default: // bidirectional | auto
      if (positive) { from = conn.from; to = conn.to; } else { from = conn.to; to = conn.from; }
  }

  if (!from || !to) return idle(false);

  return {
    connectionId: conn.id, from, to, power,
    active: true, unavailable: false,
    kind: classifyFlow(nodeTypes[from] ?? 'custom', nodeTypes[to] ?? 'custom'),
  };
}
