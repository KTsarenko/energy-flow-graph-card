import { parsePower } from './flow';

export interface HassState { state: string; attributes: Record<string, any> }
export interface HassLike {
  states: Record<string, HassState | undefined>;
  [key: string]: any;
}

export function readWatts(hass: HassLike, entity?: string): number | null {
  if (!entity) return null;
  const st = hass.states[entity];
  return st ? parsePower(st.state, st.attributes?.unit_of_measurement) : null;
}

/** Сума потужностей у W. Якщо хоч одна сутність недоступна, суми немає: часткова виглядала б як справжнє значення. */
export function readSum(hass: HassLike, entities: string[]): number | null {
  let sum = 0;
  for (const e of entities) {
    const w = readWatts(hass, e);
    if (w == null) return null;
    sum += w;
  }
  return sum;
}

/**
 * Похідне значення: сума `plus` мінус сума `minus`. Без будь-якого з доданків значення немає.
 * `signed: false` (споживачі, сонце): від'ємний результат дає 0, бо це розбіжність між сенсорами, а не потік назад.
 */
export function readDerived(hass: HassLike, plus: string[], minus: string[], signed: boolean): number | null {
  const a = readSum(hass, plus);
  const b = readSum(hass, minus);
  if (a == null || b == null) return null;
  return signed ? a - b : Math.max(0, a - b);
}

/** Текст для secondary/status: стан або атрибут сутності + одиниця. */
export function readText(
  hass: HassLike, entity?: string, attribute?: string,
): { text: string; unit: string } | null {
  if (!entity) return null;
  const st = hass.states[entity];
  if (!st) return null;
  const raw = attribute ? st.attributes?.[attribute] : st.state;
  if (raw == null || raw === 'unavailable' || raw === 'unknown') return null;
  return { text: String(raw), unit: attribute ? '' : (st.attributes?.unit_of_measurement ?? '') };
}
