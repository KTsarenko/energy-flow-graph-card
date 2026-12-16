/**
 * Як малювати лінії, де потужності немає (стан idle).
 *  - dashed: пунктир із напівпрозорістю (вигляд за замовчуванням, як було завжди);
 *  - show: звичайна суцільна лінія;
 *  - hide: лінії не видно;
 *  - transparency: суцільна, прозорість `transparency` %;
 *  - grey_out: суцільна сірим кольором `grey_color`;
 *  - custom: і прозорість, і сірий колір.
 */
export const ZERO_MODES = ['dashed', 'show', 'hide', 'transparency', 'grey_out', 'custom'] as const;
export type ZeroMode = (typeof ZERO_MODES)[number];

export interface ZeroLinesConfig {
  mode: ZeroMode;
  /** 0..100; 100 = лінії не видно; використовується в transparency і custom */
  transparency: number;
  /** колір сірого режиму; без нього беремо `--egc-idle-color` теми */
  grey_color?: string;
  /** сірі кола/іконки вузлів, через які нічого не тече */
  grey_out_nodes: boolean;
}

export const ZERO_DEFAULTS: ZeroLinesConfig = { mode: 'dashed', transparency: 50, grey_out_nodes: false };

export interface ZeroLineStyle {
  hidden: boolean;
  dashed: boolean;
  opacity?: number;
  color?: string;
}

export function zeroLineStyle(c: ZeroLinesConfig): ZeroLineStyle {
  const alpha = Math.max(0, Math.min(1, 1 - c.transparency / 100));
  switch (c.mode) {
    case 'hide': return { hidden: true, dashed: false };
    case 'show': return { hidden: false, dashed: false, opacity: 1 };
    case 'transparency': return { hidden: alpha === 0, dashed: false, opacity: alpha };
    case 'grey_out': return { hidden: false, dashed: false, opacity: 1, color: c.grey_color };
    case 'custom': return { hidden: alpha === 0, dashed: false, opacity: alpha, color: c.grey_color };
    default: return { hidden: false, dashed: true };
  }
}

/** Колір для сірого режиму з hex-рядка, css-кольору або [r, g, b]. */
export function parseGrey(v: unknown): string | undefined | null {
  if (v === undefined) return undefined;
  if (typeof v === 'string' && v.trim() !== '') return v.trim();
  if (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && n >= 0 && n <= 255)) {
    return `rgb(${v.join(', ')})`;
  }
  return null; // невалідне
}
