import type { SourcesConfig } from '../core/types';
import { readWatts, type HassLike } from './resolver';

export interface SourceValue {
  entity: string;
  label: string;
  color?: string;
  /** Вт з урахуванням invert; null, якщо сутність недоступна */
  watts: number | null;
  /** частка модуля серед доступних джерел, 0..1 */
  share: number;
  /** рівень заряду джерела, 0..100; null без `soc` або без даних */
  soc: number | null;
}

function readPercent(hass: HassLike, entity?: string): number | null {
  const raw = entity ? hass.states[entity]?.state.trim() : undefined;
  if (!raw) return null;
  const v = Number(raw.replace(',', '.'));
  return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null;
}

export function readSources(cfg: SourcesConfig, hass: HassLike): SourceValue[] {
  const watts = cfg.items.map((it) => {
    const w = readWatts(hass, it.entity);
    return w == null ? null : it.invert && w !== 0 ? -w : w;
  });
  const total = watts.reduce<number>((s, w) => s + Math.abs(w ?? 0), 0);
  return cfg.items.map((it, i) => ({
    entity: it.entity,
    label: it.label ?? hass.states[it.entity]?.attributes?.friendly_name ?? it.entity,
    color: it.color,
    watts: watts[i],
    share: total > 0 ? Math.abs(watts[i] ?? 0) / total : 0,
    soc: readPercent(hass, it.soc),
  }));
}

/** Сума джерел. Якщо хоч одне недоступне, суми немає: часткова сума виглядала б як справжнє значення. */
export function sumSources(items: SourceValue[]): number | null {
  let sum = 0;
  for (const it of items) {
    if (it.watts == null) return null;
    sum += it.watts;
  }
  return sum;
}
