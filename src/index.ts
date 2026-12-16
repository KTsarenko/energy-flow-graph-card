import './layout'; // реєструє вбудовані layouts
import { EnergyGraphCardEditor } from './editor/egc-editor';
import { EnergyGraphCard } from './render/egc-card';

if (!customElements.get('my-energy-graph-card')) {
  customElements.define('my-energy-graph-card', EnergyGraphCard);
}

if (!customElements.get('my-energy-graph-card-editor')) {
  customElements.define('my-energy-graph-card-editor', EnergyGraphCardEditor);
}

declare global {
  interface Window { customCards?: Array<Record<string, unknown>> }
}
window.customCards = window.customCards || [];
window.customCards.push({
  type: 'my-energy-graph-card',
  name: 'Energy Graph Card',
  description: 'Energy flow as a configurable graph of nodes and connections',
  preview: false,
});

export { EnergyGraphCard, EnergyGraphCardEditor };
