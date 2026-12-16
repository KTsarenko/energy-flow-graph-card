/**
 * Шаблони топології для редактора. Це лише форма схеми (які вузли й лінії існують): жодних сутностей,
 * брендів чи імен інтеграцій. Користувач сам підставляє свої сутності у створені порожні вузли.
 */
export interface TopologyTemplate {
  id: string;
  /** вузли: id → тип */
  nodes: Array<{ id: string; type: string }>;
  connections: Array<{ from: string; to: string }>;
}

export const TEMPLATES: TopologyTemplate[] = [
  {
    id: 'hybrid_inverter',
    nodes: [
      { id: 'meter', type: 'meter' }, { id: 'direct_load', type: 'direct_load' },
      { id: 'inverter', type: 'inverter' }, { id: 'solar', type: 'solar' }, { id: 'battery', type: 'battery' },
      { id: 'main_load', type: 'main_load' }, { id: 'backup_load', type: 'backup_load' },
    ],
    connections: [
      { from: 'meter', to: 'direct_load' }, { from: 'meter', to: 'inverter' },
      { from: 'solar', to: 'inverter' }, { from: 'battery', to: 'inverter' },
      { from: 'inverter', to: 'main_load' }, { from: 'inverter', to: 'backup_load' },
    ],
  },
  {
    id: 'solar_grid',
    nodes: [
      { id: 'grid', type: 'grid' }, { id: 'inverter', type: 'inverter' },
      { id: 'solar', type: 'solar' }, { id: 'main_load', type: 'main_load' },
    ],
    connections: [
      { from: 'grid', to: 'inverter' }, { from: 'solar', to: 'inverter' }, { from: 'inverter', to: 'main_load' },
    ],
  },
  {
    id: 'grid_home',
    nodes: [{ id: 'grid', type: 'grid' }, { id: 'main_load', type: 'main_load' }],
    connections: [{ from: 'grid', to: 'main_load' }],
  },
];
