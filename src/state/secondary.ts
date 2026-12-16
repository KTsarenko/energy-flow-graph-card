import type { SecondaryItem, TariffsConfig } from '../core/types';
import { readText, type HassLike } from './resolver';

/** Одиниці фізичних величин, які без `decimals` округлюються самі. Гроші та все інше не чіпаємо. */
const AUTO_UNITS = new Set([
  'W', 'kW', 'MW', 'VA', 'kVA', 'var', 'kvar', 'V', 'mV', 'kV', 'A', 'mA',
  'Wh', 'kWh', 'MWh', 'Ah', 'mAh', 'Hz', '°C', '°F', 'K', '%',
]);

/**
 * Округлює числове значення. З `decimals`: рівно стільки знаків. Без нього, лише для фізичних одиниць,
 * знаків тим менше, чим більше число (14.833 → 14.8, -111.052 → -111, 0.003 → 0.003); нові знаки не додаються.
 */
export function roundText(text: string, unit: string, decimals?: number): string {
  if (!/^-?\d+(\.\d+)?$/.test(text.trim())) return text;
  const v = Number(text);
  let out: string;
  if (decimals !== undefined) out = v.toFixed(decimals);
  else {
    if (!AUTO_UNITS.has(unit)) return text;
    const abs = Math.abs(v);
    const max = abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : 3;
    if ((text.split('.')[1]?.length ?? 0) <= max) return text;
    out = v.toFixed(max);
  }
  return /^-0(\.0+)?$/.test(out) ? out.slice(1) : out;
}

/** Стан словами: підпис тарифу для сутності `tariffs.current`, інакше переклад самого HA. */
function stateWords(hass: HassLike, entity: string, raw: string, tariffs?: TariffsConfig): string {
  if (tariffs?.current === entity) {
    const label = tariffs.items.find((t) => t.state === raw)?.label;
    if (label) return label;
  }
  const format = hass.formatEntityState;
  return typeof format === 'function' ? String(format(hass.states[entity]) || raw) : raw;
}

/** Текст і одиниця `secondary`, прив'язаного до сутності; null = показувати нічого. */
export function entityText(
  s: SecondaryItem, hass: HassLike, tariffs?: TariffsConfig,
): { text: string; unit: string } | null {
  const t = readText(hass, s.entity, s.attribute);
  if (!t) return null;
  const unit = s.unit ?? t.unit;
  if (/^-?\d+(\.\d+)?$/.test(t.text.trim())) return { text: roundText(t.text, unit, s.decimals), unit };
  if (!s.attribute && !unit) return { text: stateWords(hass, s.entity!, t.text, tariffs), unit };
  return { text: t.text, unit };
}
