/**
 * Тарифи й вартість. Гроші приходять із лічильників вартості HA (та сама статистика, що й kWh),
 * картка лише складає тарифи між собою. Чисті функції.
 */
import type { TariffItem, TariffsConfig } from '../core/types';
import { readEnergy, type EnergyData } from './energy';
import type { HassLike } from './resolver';

export interface TariffRow {
  label: string;
  color: string;
  cost: number | null;
  /** undefined: лічильник kWh для тарифу не вказано */
  kwh?: number | null;
  /** частка вартості тарифу в загальній, 0..1 */
  share: number;
}

export interface TariffSummary {
  total: number | null;
  unit: string;
  since?: number;
  rows: TariffRow[];
  savings: Array<{ label: string; value: number | null; unit: string }>;
}

const COLORS = ['#e3a21a', '#7480d6', '#2fb39c', '#e0457b', '#9a6bd6'];

const unitOf = (cfg: TariffsConfig, hass: HassLike, id: string): string =>
  cfg.currency ?? hass.states[id]?.attributes?.unit_of_measurement ?? '';

const labelOf = (t: TariffItem): string => t.label ?? t.state ?? t.cost[0];

export function formatMoney(v: number | null, unit: string): string {
  if (v == null) return '—';
  return unit ? `${v.toFixed(2)} ${unit}` : v.toFixed(2);
}

export function tariffSummary(cfg: TariffsConfig, hass: HassLike, data: EnergyData | undefined): TariffSummary {
  const costs = cfg.items.map((t) => readEnergy({ in: t.cost }, data));
  // часткова сума виглядала б як справжня вартість
  const total = costs.every((c) => c?.in != null) ? costs.reduce((s, c) => s + c!.in!, 0) : null;
  const since = readEnergy({ in: cfg.items.flatMap((t) => t.cost) }, data)?.since;
  return {
    total,
    unit: unitOf(cfg, hass, cfg.items[0].cost[0]),
    ...(since !== undefined ? { since } : {}),
    rows: cfg.items.map((t, i) => {
      const cost = costs[i]?.in ?? null;
      return {
        label: labelOf(t),
        color: t.color ?? COLORS[i % COLORS.length],
        cost,
        ...(t.energy ? { kwh: readEnergy(t.energy, data)?.in ?? null } : {}),
        share: cost != null && total ? cost / total : 0,
      };
    }),
    savings: cfg.savings.map((s) => ({
      label: s.label ?? hass.states[s.entity]?.attributes?.friendly_name ?? s.entity,
      value: readEnergy({ in: [s.entity] }, data)?.in ?? null,
      unit: unitOf(cfg, hass, s.entity),
    })),
  };
}

export interface TariffPrice {
  label: string;
  color: string;
  text: string;
  current: boolean;
}

/** Ціни тарифів, у яких вказано `price`; `current` за станом `tariffs.current`. */
export function tariffPrices(cfg: TariffsConfig, hass: HassLike): TariffPrice[] {
  const now = cfg.current ? hass.states[cfg.current]?.state : undefined;
  return cfg.items.flatMap((t, i) => {
    const current = t.state !== undefined && t.state === now;
    const st = t.price ? hass.states[t.price] : undefined;
    const v = st ? Number(st.state) : NaN;
    if (!st || st.state.trim() === '' || !Number.isFinite(v)) return [];
    const unit = cfg.currency ? `${cfg.currency}/kWh` : st.attributes?.unit_of_measurement ?? '';
    return [{ label: labelOf(t), color: t.color ?? COLORS[i % COLORS.length], text: formatMoney(v, unit), current }];
  });
}

