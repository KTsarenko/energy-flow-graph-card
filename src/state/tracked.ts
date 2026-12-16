import type { Graph } from '../core/types';
import type { HassLike } from './resolver';

const ENTITY_RE = /^[a-z_]+\.[a-z0-9_]+$/;

/**
 * Усі рядки графа, схожі на entity id. Навмисно без переліку полів: новий ключ конфігу з сутністю
 * потрапить сюди сам. Зайвий рядок (напр. назва служби) нічого не коштує, пропущений заморозив би значення.
 */
export function collectEntityIds(graph: Graph): string[] {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === 'string') { if (ENTITY_RE.test(v)) out.add(v); }
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(graph);
  return [...out];
}

/** Чи може перехід `prev` → `next` змінити картку. HA замінює об'єкт стану лише в сутності, що змінилась. */
export function hassChangeMatters(ids: string[], prev: HassLike | undefined, next: HassLike | undefined): boolean {
  if (!prev || !next || prev === next) return true; // той самий об'єкт: могли змінити на місці
  if (prev.language !== next.language || prev.connection !== next.connection) return true;
  return ids.some((id) => prev.states[id] !== next.states[id]);
}
