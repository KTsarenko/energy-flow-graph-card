/** Minimal stand-ins for Home Assistant's `ha-icon` and `ha-card`, enough to render the card outside HA. */
const ICONS: Record<string, string> = {
  'mdi:counter': 'M3 5h18v14H3z M7 9v6 M12 9v6 M17 9v6',
  'mdi:transmission-tower': 'M7 21l5-18 5 18 M4 8h16 M6 13h12 M9 21l7-8 M15 21l-7-8',
  'mdi:solar-power': 'M5 3h14v18H5z M13 7l-4 6h6l-4 5',
  'mdi:battery': 'M7 5h10v16H7z M10 2h4v3 M10 10h4 M10 14h4',
  'mdi:white-balance-sunny': 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2',
  'mdi:home': 'M3 11l9-8 9 8 M5 10v11h14V10 M10 21v-6h4v6',
  'mdi:shield-home': 'M12 2l8 3v7c0 5-4 8-8 10-4-2-8-5-8-10V5z M8 12l4-4 4 4 M9 11v5h6v-5',
  'mdi:home-lightning-bolt': 'M3 11l9-8 9 8 M5 10v11h14V10 M13 10l-3 5h4l-3 5',
  'mdi:power-plug': 'M9 2v6 M15 2v6 M6 8h12v3a6 6 0 0 1-12 0z M12 17v5',
  'mdi:heat-pump': 'M3 4h18v16H3z M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M12 8v8 M8 12h8',
  'mdi:water-boiler': 'M7 2h10v17H7z M10 19v3 M14 19v3 M12 8c3 4 2 6 0 6s-3-2 0-6',
  'mdi:fridge': 'M6 2h12v20H6z M6 9h12 M9 5v2 M9 12v4',
  'mdi:car-electric': 'M3 17v-5l2-6h14l2 6v5z M3 12h18 M6 17v3 M18 17v3 M7 14.5h1 M16 14.5h1',
  'mdi:router-wireless': 'M3 14h18v6H3z M7 17h1 M17 14V9 M13 7a6 6 0 0 1 8 0',
  'mdi:lightbulb': 'M9 18h6 M10 22h4 M8 14a6 6 0 1 1 8 0l-1 2H9z',
  'mdi:thermometer': 'M10 4a2 2 0 0 1 4 0v10a4 4 0 1 1-4 0z',
  'mdi:water-pump': 'M12 3c5 6 7 9 7 12a7 7 0 0 1-14 0c0-3 2-6 7-12z',
  'mdi:outdoor-lamp': 'M12 22V9 M8 22h8 M6 9h12l-3-6H9z',
  'mdi:gate': 'M3 21V5 M21 21V5 M3 9h18 M3 17h18 M9 9v8 M15 9v8',
  'mdi:air-conditioner': 'M3 4h18v9H3z M7 9h10 M8 17v3 M12 17v4 M16 17v3',
  'mdi:stove': 'M5 3h14v18H5z M5 9h14 M9 6h.01 M15 6h.01 M8 13h8v5H8z',
  'mdi:washing-machine': 'M5 2h14v20H5z M12 10a5 5 0 1 0 0 10a5 5 0 1 0 0-10 M8 6h.01',
  'mdi:alert': 'M12 3l10 18H2z M12 10v5 M12 18h.01',
};

class DemoIcon extends HTMLElement {
  private _icon = '';

  set icon(value: string) {
    this._icon = value;
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { display: inline-flex; width: var(--mdc-icon-size, 24px); height: var(--mdc-icon-size, 24px); }
        svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.8;
              stroke-linecap: round; stroke-linejoin: round; }
      </style>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[value] ?? 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8'}"/></svg>`;
  }

  get icon(): string {
    return this._icon;
  }
}

class DemoCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: block; box-sizing: border-box; border-radius: 16px;
                border: 1px solid var(--divider-color); }
      </style><slot></slot>`;
  }
}

customElements.define('ha-icon', DemoIcon);
customElements.define('ha-card', DemoCard);
