/** Налаштування числових значень на рівні картки (`format:`); вузол може перевизначити unit і decimals. */
export interface FormatConfig {
  /** від якої потужності (Вт, за модулем) показувати кВт; 0 = завжди кВт */
  kilo_threshold: number;
  /** знаків після коми для Вт */
  base_decimals: number;
  /** знаків після коми для кВт */
  kilo_decimals: number;
  /** лишати нулі в кінці: `1.50` замість `1.5`, `1.0` замість `1` */
  keep_trailing_zeros: boolean;
  /** пробіл між значенням і одиницею в текстових підписах (лінії, списки) */
  unit_space: boolean;
}

export const FORMAT_DEFAULTS: FormatConfig = {
  kilo_threshold: 1000, base_decimals: 0, kilo_decimals: 2, keep_trailing_zeros: false, unit_space: true,
};

export interface FormatOptions extends Partial<FormatConfig> {
  unit?: 'auto' | 'W' | 'kW';
  /** перевизначає base_decimals і kilo_decimals (налаштування вузла) */
  decimals?: number;
}

export function formatPower(w: number | null, opts: FormatOptions = {}): { value: string; unit: string } {
  if (w == null) return { value: '—', unit: '' };
  const f = { ...FORMAT_DEFAULTS, ...stripUndefined(opts) };
  const unit = opts.unit ?? 'auto';
  const useKw = unit === 'kW' || (unit === 'auto' && Math.abs(w) >= f.kilo_threshold);
  const d = opts.decimals ?? (useKw ? f.kilo_decimals : f.base_decimals);
  const n = useKw ? w / 1000 : w;
  const fixed = n.toFixed(d);
  // Number() прибирає нулі в кінці і знак мінуса в «-0»
  const value = f.keep_trailing_zeros ? fixed.replace(/^-(0(\.0+)?)$/, '$1') : String(Number(fixed));
  return { value, unit: useKw ? 'kW' : 'W' };
}

/** «1.5 kW» або «1.5kW» за unit_space; без одиниці лише значення. */
export function joinUnit(v: { value: string; unit: string }, space = true): string {
  return v.unit ? `${v.value}${space ? ' ' : ''}${v.unit}` : v.value;
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export function formatPercent(p: number | null): string {
  return p == null ? '' : `${Math.round(p)}%`;
}

/** kWh за період: до 100 з одним знаком, далі цілі; менше 0.1 з двома, щоб не виглядало нулем. */
export function formatEnergy(kwh: number | null, space = true): string {
  if (kwh == null) return '—';
  const a = Math.abs(kwh);
  const d = a >= 99.95 ? 0 : a > 0 && a < 0.095 ? 2 : 1;
  return joinUnit({ value: String(Number(kwh.toFixed(d))), unit: 'kWh' }, space);
}
