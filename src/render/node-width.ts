import type { SecondaryValue } from '../state/snapshot';

/** ширше за це вузол сам не росте: довший текст переноситься */
export const NODE_W_AUTO_MAX = 224;
/** бокові padding вузла і дві рамки */
const NODE_PAD_X = 22;
/** іконка додаткового значення разом із відступом */
const ICON_W = 16;
/** розмір шрифту `.secondary` (.72rem) */
export const SECONDARY_FONT = 11.52;

/** Текст рядка додаткового значення, як його виводить картка. */
export const secondaryLine = (s: SecondaryValue): string =>
  `${s.label ? `${s.label}: ` : ''}${s.text}${s.unit ? ` ${s.unit}` : ''}`;

/**
 * Ширина, за якої найдовше додаткове значення влазить в один рядок, у межах [min, NODE_W_AUTO_MAX].
 * Округлюється до 8 px, аби зміна цифри не перераховувала layout щоразу.
 * `measure` повертає ширину тексту в px або undefined, якщо виміряти нічим.
 */
export function autoNodeWidth(
  items: readonly SecondaryValue[], min: number, measure: (text: string) => number | undefined,
): number {
  let need = min;
  for (const s of items) {
    const w = measure(secondaryLine(s));
    if (w == null) return min;
    need = Math.max(need, w + NODE_PAD_X + (s.icon ? ICON_W : 0) + 2);
  }
  return need === min ? min : Math.max(min, Math.min(NODE_W_AUTO_MAX, Math.ceil(need / 8) * 8));
}
