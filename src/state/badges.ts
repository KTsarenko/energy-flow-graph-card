import type { BadgeConfig, NodeConfig } from '../core/types';
import type { HassLike } from './resolver';

export interface ActiveBadge { icon: string; color?: string; label?: string; text: string }

const NO_INFO = new Set(['unavailable', 'unknown', 'unsupported', '']);

/**
 * Чи горить бейдж. Правила за пріоритетом:
 *  1. `when`: стан (нормалізований) входить у список;
 *  2. `above`: числовий стан більший за поріг;
 *  3. за замовчуванням: стан `on` або число більше нуля (binary_sensor, лічильники попереджень).
 * unavailable/unknown/відсутня сутність: бейдж не горить (немає інформації не означає проблема).
 */
export function badgeActive(cfg: BadgeConfig, raw: unknown): boolean {
  const s = String(raw ?? '').trim().toLowerCase();
  if (NO_INFO.has(s)) return false;
  if (cfg.when) return cfg.when.includes(s);
  const num = Number(s.replace(',', '.'));
  if (cfg.above != null) return Number.isFinite(num) && num > cfg.above;
  return s === 'on' || (Number.isFinite(num) && num > 0);
}

export function activeBadges(node: NodeConfig, hass: HassLike): ActiveBadge[] {
  const out: ActiveBadge[] = [];
  for (const b of node.badges) {
    const st = hass.states[b.entity];
    if (!st) continue;
    const raw = b.attribute ? st.attributes?.[b.attribute] : st.state;
    if (!badgeActive(b, raw)) continue;
    const text = String(raw);
    out.push({ icon: b.icon ?? 'mdi:alert-circle-outline', color: b.color, label: b.label, text });
  }
  return out;
}
