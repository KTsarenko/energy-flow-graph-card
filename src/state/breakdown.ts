import type { BreakdownConfig, ChildConfig } from '../core/types';

export interface BreakdownItem {
  key: string;
  label: string;
  icon?: string;
  entity?: string;
  watts: number | null;
  /** частка від значення вузла, % (суто презентаційно) */
  percent: number | null;
  status?: string;
  /** показувати кільце частки */
  ring?: boolean;
  /** готовий текст додаткових значень */
  extra?: string;
  remainder?: boolean;
  /** режим «за період»: kWh споживача (null = немає даних); `watts` тоді це середня потужність */
  kwh?: number | null;
  /** режим «за період»: лічильник енергії споживачу не заданий, значення не показується */
  unmetered?: boolean;
}

export interface BreakdownInput {
  config: BreakdownConfig;
  children: ChildConfig[];
  /** значення самого вузла, W */
  total: number | null;
  childWatts: (number | null)[];
  /** уже перекладені статуси дітей */
  childStatus: (string | undefined)[];
  /** готові тексти додаткових значень дітей */
  childExtra?: (string | undefined)[];
  /** значення сутності залишку з HA, якщо remainder = { entity } */
  remainderWatts?: number | null;
  /** підпис залишку мовою картки, якщо користувач не задав свій */
  otherLabel?: string;
}

export interface BreakdownResult {
  items: BreakdownItem[];
  /** скільки дітей відсічено через `limit` */
  truncated: number;
}

const ZERO = 0.5;

export function computeBreakdown(input: BreakdownInput): BreakdownResult {
  const { config, children, total, childWatts, childStatus } = input;
  if (children.length === 0) return { items: [], truncated: 0 };

  const pct = (w: number | null): number | null =>
    w != null && total != null && Math.abs(total) >= ZERO ? (w / total) * 100 : null;

  let items: BreakdownItem[] = [];
  children.forEach((c, i) => {
    const w = childWatts[i] ?? null;
    if (c.hide_if?.unavailable && w == null) return;
    if (c.hide_if?.zero && w != null && Math.abs(w) < ZERO) return;
    items.push({
      key: c.entity,
      entity: c.entity,
      label: c.label ?? c.entity,
      icon: c.icon,
      watts: w,
      percent: pct(w),
      status: childStatus[i],
      ...(c.indicator ? { ring: true } : {}),
      ...(input.childExtra?.[i] ? { extra: input.childExtra[i] } : {}),
    });
  });

  if (config.sort === 'value_desc') {
    items.sort((a, b) => (b.watts ?? -Infinity) - (a.watts ?? -Infinity));
  }

  let truncated = 0;
  if (config.limit != null && config.limit >= 0 && items.length > config.limit) {
    truncated = items.length - config.limit;
    items = items.slice(0, config.limit);
  }

  const rem = config.remainder;
  if (typeof rem === 'object') {
    const w = input.remainderWatts ?? null;
    items.push({
      key: '__remainder__', entity: rem.entity, label: rem.label ?? input.otherLabel ?? 'Other',
      watts: w, percent: pct(w), remainder: true,
    });
  } else if (rem === 'auto' && total != null && childWatts.every((w) => w != null)) {
    // залишок показуємо лише коли всі діти відомі: інакше він був би завищений
    const sum = childWatts.reduce<number>((s, w) => s + (w as number), 0);
    const left = total - sum;
    if (left > Math.max(1, Math.abs(total) * 0.01)) {
      items.push({ key: '__remainder__', label: input.otherLabel ?? 'Other', watts: left, percent: pct(left), remainder: true });
    }
  }

  return { items, truncated };
}
