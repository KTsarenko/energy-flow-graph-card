import type { NodeType } from '../core/types';

interface Box { x: number; y: number }
interface Edge { from: string; to: string }
interface Item { id: string; type: NodeType }

/** генерація, основне живлення, прохідні (інвертор), накопичення, споживання */
const GENERATION = 0, MAINS = 1, PASS = 2, STORAGE = 3, LOAD = 4;
const TYPE_RANK: Partial<Record<NodeType, number>> = {
  solar: GENERATION, grid: MAINS, meter: MAINS, inverter: PASS, battery: STORAGE,
  direct_load: LOAD, main_load: LOAD, backup_load: LOAD, load: LOAD,
};

/** У `custom` роль видно зі з'єднань: лише віддає — генератор, бере й віддає — прохідний, решта — споживач. */
function rankOf(n: Item, edges: readonly Edge[]): number {
  const known = TYPE_RANK[n.type];
  if (known !== undefined) return known;
  if (!edges.some((e) => e.from === n.id)) return LOAD;
  return edges.some((e) => e.to === n.id) ? PASS : GENERATION;
}

/**
 * Порядок карток на вузькому екрані: спершу за роллю вузла. Усередині однієї ролі вузол іде після тих,
 * хто в нього веде, а серед рівноправних — як на схемі, зверху вниз і зліва направо.
 */
export function stackOrder<T extends Item>(
  nodes: readonly T[], edges: readonly Edge[], boxes: Record<string, Box>,
): T[] {
  const left = nodes.filter((n) => boxes[n.id])
    .sort((a, b) => boxes[a.id].y - boxes[b.id].y || boxes[a.id].x - boxes[b.id].x);
  const out: T[] = [];
  while (left.length) {
    const waiting = new Set(left.map((n) => n.id));
    const i = left.findIndex((n) => !edges.some((e) => e.to === n.id && waiting.has(e.from)));
    out.push(...left.splice(Math.max(0, i), 1)); // цикл розривається верхнім вузлом
  }
  return out.sort((a, b) => rankOf(a, edges) - rankOf(b, edges)); // sort стабільний
}
