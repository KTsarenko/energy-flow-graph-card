import type { FormatConfig } from '../state/format';
import type { ZeroLinesConfig } from '../state/zero-lines';
/**
 * Модель даних Energy Graph Card.
 * Картка нічого не рахує: усі значення приходять із готових сутностей HA.
 */

export type NodeType =
  | 'grid' | 'meter' | 'inverter' | 'battery' | 'solar'
  | 'direct_load' | 'main_load' | 'backup_load' | 'load' | 'custom';

export const NODE_TYPES: readonly NodeType[] = [
  'grid', 'meter', 'inverter', 'battery', 'solar',
  'direct_load', 'main_load', 'backup_load', 'load', 'custom',
];

/** measured: фізичний сенсор; calculated: template/helper; virtual: немає entity */
export type NodeKind = 'measured' | 'calculated' | 'virtual';

export type Direction = 'forward' | 'reverse' | 'bidirectional' | 'auto';

export type FlowKind =
  | 'import' | 'export' | 'charge' | 'discharge' | 'generation' | 'consumption' | 'flow';

export interface HideRule {
  zero?: boolean;
  unavailable?: boolean;
  below?: number;
}

export interface SecondaryItem {
  entity?: string;
  attribute?: string;
  label?: string;
  icon?: string;
  unit?: string;
  /** знаків після коми для числового значення сутності; без нього фізичні величини округлюються самі */
  decimals?: number;
  template?: string;
}

export const PERIODS = ['today', '24h', 'week', 'month'] as const;
export type Period = (typeof PERIODS)[number];

/**
 * Лічильники енергії вузла, споживача або лінії. Кілька id в одному напрямку сумуються (день + ніч).
 * `out` є лише у двонапрямкових: мережа (in = взято, out = віддано), батарея (in = заряд, out = розряд).
 */
export interface EnergyConfig {
  in: string[];
  out?: string[];
}

/** Один тариф: гроші беруться з лічильника вартості в HA, картка ціну на kWh не множить. */
export interface TariffItem {
  /** стан `tariffs.current`, коли діє цей тариф */
  state?: string;
  label?: string;
  color?: string;
  /** сутність із ціною за kWh, лише для показу */
  price?: string;
  energy?: EnergyConfig;
  /** лічильники вартості; кілька сумуються */
  cost: string[];
}

export interface TariffsConfig {
  current?: string;
  /** підпис валюти замість одиниці сенсорів */
  currency?: string;
  items: TariffItem[];
  savings: Array<{ entity: string; label?: string }>;
}

export interface ChildConfig {
  entity: string;
  /** лічильники kWh споживача, для режиму «за період» */
  energy?: EnergyConfig;
  label?: string;
  icon?: string;
  /** колір лінії та іконки у віялі (fan) */
  color?: string;
  status?: { entity?: string; attribute?: string; map?: Record<string, string> };
  hide_if?: { zero?: boolean; unavailable?: boolean };
  /** кільце навколо іконки: частка споживача від значення вузла */
  indicator?: { type: 'ring' };
  /** додаткові значення праворуч від потужності */
  secondary?: SecondaryItem[];
}

export const CURVE_MODES = ['orthogonal', 'smooth', 'straight'] as const;
export type CurveMode = (typeof CURVE_MODES)[number];

export type BreakdownMode = 'always' | 'collapsible' | 'drawer' | 'tooltip' | 'fan';

export const FAN_SIDES = ['auto', 'right', 'left', 'top', 'bottom'] as const;
export type FanSide = (typeof FAN_SIDES)[number];
export type BreakdownField = 'value' | 'percent' | 'status' | 'bar';

export interface BreakdownConfig {
  mode: BreakdownMode;
  expanded: boolean;
  show: BreakdownField[];
  sort: 'config' | 'value_desc';
  limit?: number;
  /** сторона віяла споживачів (mode: fan); auto обирає за вільним місцем */
  side?: FanSide;
  /** auto: рахується в картці суто презентаційно; off: не показувати; об'єкт: сутність із HA */
  remainder: 'auto' | 'off' | { entity: string; label?: string };
}

export interface ActionConfig {
  action: string;
  [key: string]: unknown;
}

/**
 * Стан доступності вузла (відключення мережі). Слова станів задає користувач: кожна інтеграція називає їх
 * по-своєму, тому за замовчуванням нічого не вгадується. Значення нормалізовані (trim + нижній регістр).
 */
export interface StatusConfig {
  entity: string;
  /** сирі стани, що означають відключення */
  outage: string[];
  /** сирі стани «все гаразд»; можна опустити */
  ok?: string[];
  /** текст замість значення під час відключення */
  label?: string;
}

/** Бейдж стану на вузлі: горить, лише коли виконується умова (попередження, помилка, захист). */
export interface BadgeConfig {
  entity: string;
  attribute?: string;
  /** сирі стани, при яких бейдж горить (нормалізовані: trim + нижній регістр) */
  when?: string[];
  /** замість `when`: горить, коли число більше порогу */
  above?: number;
  icon?: string;
  color?: string;
  /** підпис і підказка; без нього підказка це значення сутності */
  label?: string;
}

/** Рівень заряду на вузлі (батарея): смужка під значенням і рядок із відсотком. */
export interface SocConfig {
  entity: string;
  /** відсоток, нижче якого (і без заряду) вузол червоніє; за замовчуванням 20 */
  low: number;
}

/** Одне джерело всередині вузла (PV-рядок, окрема батарея). */
export interface SourceItem {
  entity: string;
  label?: string;
  color?: string;
  /** сутність рівня заряду цього джерела, % */
  soc?: string;
  invert?: boolean;
}

export const SOURCE_MODES = ['ring', 'rows'] as const;
export type SourceMode = (typeof SOURCE_MODES)[number];

/** Кілька джерел одного типу в одному вузлі. Без `entity` вузла значення вузла це сума джерел. */
export interface SourcesConfig {
  mode: SourceMode;
  items: SourceItem[];
}

/** Похідне значення вузла без власного сенсора: сума `plus` мінус сума `minus`. */
export interface DerivedConfig {
  plus: string[];
  minus: string[];
}

export interface NodeConfig {
  id: string;
  type: NodeType;
  kind: NodeKind;
  entity?: string;
  /** `entity: [a, b, c]` у конфігу: значення вузла це сума цих сутностей (тоді `entity` порожній) */
  sum?: string[];
  label?: string;
  icon?: string;
  color?: string;
  unit: 'auto' | 'W' | 'kW';
  decimals?: number;
  secondary: SecondaryItem[];
  children: ChildConfig[];
  breakdown: BreakdownConfig;
  hide_if: HideRule;
  status?: StatusConfig;
  badges: BadgeConfig[];
  soc?: SocConfig;
  sources?: SourcesConfig;
  derived?: DerivedConfig;
  energy?: EnergyConfig;
  position?: { col?: number; row?: number; x?: number; y?: number };
  tap_action?: ActionConfig;
  hold_action?: ActionConfig;
  double_tap_action?: ActionConfig;
}

export interface ConnectionColors {
  forward?: string; reverse?: string; idle?: string;
  import?: string; export?: string; charge?: string; discharge?: string;
}

export interface ConnectionConfig {
  id: string;
  from: string;
  to: string;
  entity?: string;
  /** сутності, чия сума є значенням лінії (власні або успадковані від вузла) */
  sum?: string[];
  /** id вузла, чиє обчислене значення (`sources` або `derived`) є значенням лінії */
  sources_of?: string;
  /** власні лічильники kWh лінії */
  energy?: EnergyConfig;
  /** id вузла, чиї лічильники kWh є значенням лінії (у лінії немає ні своїх лічильників, ні своєї сутності) */
  energy_of?: string;
  direction: Direction;
  invert: boolean;
  min_power: number;
  style: { width?: 'fixed' | 'scaled'; dash?: string; curve?: CurveMode };
  animation: { enabled: boolean; particles?: number; speed?: 'auto' | number; shape?: 'dot' | 'chevron' };
  colors: ConnectionColors;
  show_value: boolean;
  label?: string;
}

export const NARROW_MODES = ['cards', 'diagram'] as const;
export type NarrowMode = (typeof NARROW_MODES)[number];

/** Вигляд на картці, вужчій за `below` px: вузли колонкою карток або та сама схема. */
export interface NarrowConfig {
  mode: NarrowMode;
  below: number;
}

export interface Graph {
  layout: string;
  narrow: NarrowConfig;
  title?: string;
  hide_unavailable: boolean;
  /** до якої ширини (px) схема може збільшуватись; 'full' = на всю картку; без ключа не збільшується */
  max_width?: number | 'full';
  /** форма ліній за замовчуванням; кожне з'єднання може перевизначити через style.curve */
  lines: CurveMode;
  format: FormatConfig;
  display_zero_lines: ZeroLinesConfig;
  animation: {
    enabled: boolean;
    /** потужність найшвидшого руху, Вт; якщо задано `max_power_entity`, це запасне значення */
    max_power: number;
    /** сутність, чий стан (Вт/кВт) задає max_power, наприклад номінальна потужність інвертора */
    max_power_entity?: string;
    min_power: number;
    max_dots: number;
    slowest: number;
    fastest: number;
    scale: 'log' | 'linear';
  };
  /** періоди для перемикача W / kWh; без ключа перемикача немає */
  periods?: Period[];
  tariffs?: TariffsConfig;
  nodes: NodeConfig[];
  connections: ConnectionConfig[];
}

/** Результат розрахунку напрямку лінії (єдина арифметика — знак → напрямок). */
export interface FlowState {
  connectionId: string;
  /** фактичний початок потоку; null, якщо потоку немає */
  from: string | null;
  to: string | null;
  /** абсолютна потужність у W (>= 0) */
  power: number;
  active: boolean;
  unavailable: boolean;
  kind: FlowKind;
}

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid configuration:\n- ${issues.join('\n- ')}`);
    this.name = 'ConfigError';
  }
}
