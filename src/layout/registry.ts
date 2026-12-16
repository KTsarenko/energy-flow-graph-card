import type { LayoutEngine } from './types';

const layouts = new Map<string, LayoutEngine>();

/** Нові layout додаються без зміни ядра, зокрема із зовнішнього файлу. */
export function registerLayout(engine: LayoutEngine): void {
  layouts.set(engine.id, engine);
}

export function getLayout(id: string): LayoutEngine {
  const engine = layouts.get(id);
  if (!engine) {
    throw new Error(`Unknown layout "${id}". Available: ${[...layouts.keys()].join(', ') || '(none)'}`);
  }
  return engine;
}

export const listLayouts = (): string[] => [...layouts.keys()];
