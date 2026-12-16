import type { Graph, StatusConfig } from '../core/types';
import type { HassLike } from './resolver';

/** Стани без інформації: не змінюють уже відоме (відключення часто забирає з'єднання разом із собою). */
const NO_INFO = new Set(['unavailable', 'unknown', 'unsupported']);

export const normState = (v: unknown): string => String(v).trim().toLowerCase();

/**
 * Один стан → true (відключення), false (все гаразд) або undefined (стан нічого не каже).
 *  - стан зі списку `outage` це відключення;
 *  - якщо задано `ok`, або сутність сама публікує `options` (enum, input_select), то «все гаразд» це лише
 *    перелічені стани (для options: усе, крім станів відключення);
 *  - інакше будь-який реальний стан, крім станів відключення, це «все гаразд» (binary_sensor: on/off).
 * Стани `unavailable`/`unknown` і всі неперелічені при заданих `ok`/`options` лишають попередній стан.
 */
export function classifyState(cfg: StatusConfig, state: unknown, options?: unknown): boolean | undefined {
  const s = normState(state);
  if (cfg.outage.includes(s)) return true;
  if (NO_INFO.has(s)) return undefined;
  if (cfg.ok) return cfg.ok.includes(s) ? false : undefined;
  if (Array.isArray(options)) return options.map(normState).includes(s) ? false : undefined;
  return false;
}

/**
 * Відновлення з історії recorder (відповідь `history/history_during_period` із `minimal_response`):
 * шукає з кінця перший стан, що щось каже. Нічого не знайшли означає `undefined`: картка нічого не стверджує.
 */
export function restoreFromHistory(cfg: StatusConfig, entries: unknown): boolean | undefined {
  if (!Array.isArray(entries)) return undefined;
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i] as { s?: unknown; state?: unknown } | null;
    const raw = e?.s ?? e?.state;
    if (raw == null) continue;
    const c = classifyState(cfg, raw);
    if (c !== undefined) return c;
  }
  return undefined;
}

/**
 * Стан відключення по вузлах зі `status`. `memory` зберігає останній відомий стан між оновленнями hass,
 * тож `unavailable` не знімає відключення. Мутує лише `memory`.
 */
export function evaluateOutage(
  graph: Graph, hass: HassLike, memory: Map<string, boolean>,
): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const n of graph.nodes) {
    if (!n.status) continue;
    const st = hass.states[n.status.entity];
    const c = st ? classifyState(n.status, st.state, st.attributes?.options) : undefined;
    if (c !== undefined) memory.set(n.id, c);
    out[n.id] = memory.get(n.id) ?? false;
  }
  return out;
}
