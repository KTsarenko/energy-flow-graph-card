import type { Graph } from '../core/types';

/** Результат шаблону: готовий текст або помилка. Поки HA не відповів, запису немає. */
export type TemplateResults = ReadonlyMap<string, { text: string } | { error: true }>;

interface Connection {
  subscribeMessage: (cb: (msg: any) => void, params: Record<string, unknown>) => Promise<() => unknown>;
}

/** Усі різні шаблони з `secondary` вузлів і споживачів. */
export function collectTemplates(graph: Graph): string[] {
  const out = new Set<string>();
  for (const n of graph.nodes) {
    for (const s of [...n.secondary, ...n.children.flatMap((c) => c.secondary ?? [])]) if (s.template) out.add(s.template);
  }
  return [...out];
}

/**
 * Тримає по одній підписці `render_template` на кожен шаблон. `sync` ідемпотентний: його можна
 * викликати на кожен апдейт hass. Порожній список або нове з'єднання знімають старі підписки.
 */
export class TemplateSubscriptions {
  private conn?: Connection;
  private subs = new Map<string, { cancelled: boolean; unsub?: () => unknown }>();
  private values = new Map<string, { text: string } | { error: true }>();

  constructor(private readonly onChange: () => void) {}

  get results(): TemplateResults { return this.values; }

  sync(conn: Connection | undefined, templates: string[]): void {
    if (conn !== this.conn) { this.clear(); this.conn = conn; }
    if (!conn || typeof conn.subscribeMessage !== 'function') return;
    const wanted = new Set(templates);
    for (const t of [...this.subs.keys()]) if (!wanted.has(t)) this.drop(t);
    for (const t of wanted) if (!this.subs.has(t)) this.open(conn, t);
  }

  clear(): void {
    for (const t of [...this.subs.keys()]) this.drop(t);
    this.conn = undefined;
  }

  private drop(t: string): void {
    const sub = this.subs.get(t)!;
    sub.cancelled = true;
    sub.unsub?.();
    this.subs.delete(t);
    this.values.delete(t);
  }

  private open(conn: Connection, template: string): void {
    const sub: { cancelled: boolean; unsub?: () => unknown } = { cancelled: false };
    this.subs.set(template, sub);
    const fail = (e: unknown) => {
      if (sub.cancelled) return;
      console.warn('[my-energy-graph-card] template error', template, e);
      this.values.set(template, { error: true });
      this.onChange();
    };
    conn.subscribeMessage((msg) => {
      if (sub.cancelled) return;
      if (msg?.error !== undefined) { if (msg.level !== 'WARNING') fail(msg.error); return; }
      this.values.set(template, { text: msg?.result == null ? '' : String(msg.result).trim() });
      this.onChange();
    }, { type: 'render_template', template }).then((unsub) => {
      // картку могли закрити, поки HA відповідав: тоді підписку одразу знімаємо
      if (sub.cancelled) unsub(); else sub.unsub = unsub;
    }, fail);
  }
}
