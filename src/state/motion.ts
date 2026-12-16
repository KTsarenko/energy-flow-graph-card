/**
 * Модель руху точок на лініях. Чиста функція: потужність і довжина лінії → скільки точок і як швидко.
 *
 * Швидкість задається часом проходу еталонної лінії (REF_PX) і однакова в пікселях на секунду для всіх ліній,
 * тож на довгій лінії точки не «біжать» швидше, ніж на короткій. Від `min_power` до `max_power` час іде
 * від `slowest` до `fastest`, кількість точок від 1 до `max_dots` (на короткій лінії менше: не ближче за MIN_SPACING). Шкала `log` (за замовчуванням) розрізняє
 * малі потужності, `linear` пропорційна.
 */
export type MotionScale = 'log' | 'linear';

export interface MotionConfig {
  /** нижче цієї потужності (Вт) точки не рухаються */
  min_power: number;
  /** потужність (Вт) найшвидшого руху й максимуму точок */
  max_power: number;
  max_dots: number;
  /** секунд на проходження REF_PX при min_power */
  slowest: number;
  /** секунд на проходження REF_PX при max_power */
  fastest: number;
  scale: MotionScale;
}

export const MOTION_DEFAULTS: MotionConfig = {
  min_power: 10, max_power: 5000, max_dots: 5, slowest: 5, fastest: 1.8, scale: 'log',
};

export const REF_PX = 175;
const MIN_PERIOD = 0.25;
/** найменша відстань між точками, px: на короткій лінії точок менше, щоб вони не зливались */
const MIN_SPACING = 28;

export interface FlowMotion {
  /** чи рухати взагалі (потужність не нижча за мінімум) */
  animate: boolean;
  dots: number;
  /** секунд на один цикл зсуву (відстань між сусідніми точками) */
  period: number;
  /** відстань між точками в нормалізованих одиницях pathLength=100 */
  gap: number;
}

/** Де між min_power і max_power лежить потужність: 0..1. */
export function powerFraction(power: number, cfg: MotionConfig): number {
  const { min_power: lo, max_power: hi } = cfg;
  if (!(power > lo)) return 0;
  if (!(hi > lo)) return 1;
  const t = cfg.scale === 'linear' ? (power - lo) / (hi - lo) : Math.log(power / Math.max(lo, 1e-9)) / Math.log(hi / Math.max(lo, 1e-9));
  return Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
}

/**
 * @param override фіксовані значення з конфігу з'єднання: `dots` (кількість) і `seconds` (час проходу REF_PX)
 */
export function flowMotion(
  power: number, lengthPx: number, cfg: MotionConfig, override: { dots?: number; seconds?: number } = {},
): FlowMotion {
  const animate = power >= cfg.min_power && power > 0;
  const t = powerFraction(power, cfg);
  const len = Math.max(lengthPx, 20);
  const fit = Math.max(1, Math.floor(len / MIN_SPACING));
  const wanted = override.dots ?? Math.min(1 + t * (cfg.max_dots - 1), fit);
  const dots = Math.max(1, Math.min(10, Math.round(wanted)));
  const seconds = override.seconds ?? cfg.slowest + (cfg.fastest - cfg.slowest) * t;
  const period = Math.max(MIN_PERIOD, (len / dots) * (seconds / REF_PX));
  return { animate, dots, period, gap: 100 / dots };
}

/** Довжина лінії по ламаній (криві трохи довші, для швидкості різниця не помітна). */
export function polylineLength(points: Array<{ x: number; y: number }>): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return len;
}
