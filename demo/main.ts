/**
 * Live demo for GitHub Pages: the real card with a mocked `hass`. All entities and numbers are made up.
 */
import './icons';
import '../src/index';
import type { EnergyGraphCard } from '../src/index';
import type { HassLike } from '../src/state/resolver';

type Lang = 'en' | 'uk';
type ScenarioId = 'sunny' | 'evening' | 'night' | 'outage';

const TEXT = {
  en: {
    lead: 'The real card running in your browser on made-up data. No Home Assistant needed.',
    hint: 'Try the W / kWh switch, or tap a node.',
    moreInfo: 'In Home Assistant this opens more-info for',
    scenario: 'Scenario', sunny: 'Sunny day', evening: 'Evening', night: 'Night charging', outage: 'Grid outage',
    lines: 'Lines', smooth: 'Smooth', orthogonal: 'Orthogonal', straight: 'Straight',
    width: 'Card width', full: 'Full', tablet: 'Tablet', phone: 'Phone',
    theme: 'Theme', light: 'Light', dark: 'Dark', language: 'Language',
    meter: 'Grid', inverter: 'Inverter', solar: 'Solar', east: 'East', west: 'West', battery: 'Battery',
    home: 'Home', backup: 'Backup', heatPump: 'Heat pump', boiler: 'Boiler', ev: 'EV charger',
    fridge: 'Fridge', router: 'Router', lights: 'Lights',
    day: 'Day', nightTariff: 'Night', solarSavings: 'Solar', nightSavings: 'Night tariff',
    voltage: 'Voltage', frequency: 'Frequency', temperature: 'Temp.', load: 'Load', current: 'Current',
    directHome: 'Guest house', pump: 'Well pump', street: 'Street lights', gate: 'Gate',
    aircon: 'Air conditioner', oven: 'Oven', washer: 'Washer',
  },
  uk: {
    lead: 'Справжня картка у твоєму браузері на вигаданих даних. Home Assistant не потрібен.',
    hint: 'Спробуй перемикач W / kWh або натисни на вузол.',
    moreInfo: 'У Home Assistant тут відкриється more-info для',
    scenario: 'Сценарій', sunny: 'Сонячний день', evening: 'Вечір', night: 'Нічний заряд', outage: 'Відключення',
    lines: 'Лінії', smooth: 'Плавні', orthogonal: 'Прямокутні', straight: 'Прямі',
    width: 'Ширина картки', full: 'Повна', tablet: 'Планшет', phone: 'Телефон',
    theme: 'Тема', light: 'Світла', dark: 'Темна', language: 'Мова',
    meter: 'Мережа', inverter: 'Інвертор', solar: 'Сонце', east: 'Схід', west: 'Захід', battery: 'Батарея',
    home: 'Дім', backup: 'Резерв', heatPump: 'Тепловий насос', boiler: 'Бойлер', ev: 'Зарядка авто',
    fridge: 'Холодильник', router: 'Роутер', lights: 'Світло',
    day: 'День', nightTariff: 'Ніч', solarSavings: 'Сонце', nightSavings: 'Нічний тариф',
    voltage: 'Напруга', frequency: 'Частота', temperature: 'Темп.', load: 'Завант.', current: 'Струм',
    directHome: 'Дім 2', pump: 'Насос', street: 'Вуличне світло', gate: 'Ворота',
    aircon: 'Кондиціонер', oven: 'Духовка', washer: 'Пральна',
  },
} as const;

interface Scenario {
  east: number; west: number;
  /** + discharge, - charge */
  battery: number;
  soc: number;
  heatPump: number; boiler: number; ev: number; homeOther: number;
  fridge: number; router: number; lights: number;
  /** fed by the grid directly, bypassing the inverter */
  pump: number; street: number; gate: number;
  aircon: number; oven: number; washer: number;
  gridOnline: boolean;
}

const SCENARIOS: Record<ScenarioId, Scenario> = {
  sunny:   { east: 3100, west: 2500, battery: -1900, soc: 68, heatPump: 850, boiler: 0, ev: 0, homeOther: 310, fridge: 120, router: 18, lights: 40, pump: 420, street: 0, gate: 8, aircon: 540, oven: 0, washer: 310, gridOnline: true },
  evening: { east: 80, west: 520, battery: 1800, soc: 54, heatPump: 1200, boiler: 1500, ev: 0, homeOther: 460, fridge: 110, router: 18, lights: 210, pump: 180, street: 140, gate: 8, aircon: 260, oven: 1650, washer: 0, gridOnline: true },
  night:   { east: 0, west: 0, battery: -2400, soc: 31, heatPump: 640, boiler: 2000, ev: 3600, homeOther: 140, fridge: 95, router: 18, lights: 15, pump: 0, street: 140, gate: 8, aircon: 320, oven: 0, washer: 480, gridOnline: true },
  outage:  { east: 900, west: 700, battery: 0, soc: 17, heatPump: 0, boiler: 0, ev: 0, homeOther: 1400, fridge: 115, router: 18, lights: 67, pump: 0, street: 0, gate: 0, aircon: 0, oven: 0, washer: 0, gridOnline: false },
};

const state = {
  scenario: 'sunny' as ScenarioId,
  lines: 'smooth',
  width: 'full',
  theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  lang: (navigator.language.startsWith('uk') ? 'uk' : 'en') as Lang,
};

function buildStates(): HassLike['states'] {
  const s = SCENARIOS[state.scenario];
  const jitter = (w: number) => Math.round(w * (0.96 + Math.random() * 0.08));
  const east = jitter(s.east), west = jitter(s.west), battery = jitter(s.battery);
  const heatPump = jitter(s.heatPump), boiler = jitter(s.boiler), ev = jitter(s.ev);
  const fridge = jitter(s.fridge), router = jitter(s.router), lights = jitter(s.lights);
  const home = heatPump + boiler + ev + jitter(s.homeOther);
  const backup = fridge + router + lights + 25;
  // without the grid the battery covers whatever solar does not
  const batteryW = s.gridOnline ? battery : home + backup - east - west;
  const inverterGrid = s.gridOnline ? home + backup - east - west - batteryW : 0;
  const pump = jitter(s.pump), street = jitter(s.street), gate = jitter(s.gate);
  const aircon = jitter(s.aircon), oven = jitter(s.oven), washer = jitter(s.washer);
  const directHome = aircon + oven + washer + (s.gridOnline ? 90 : 0);
  const gridW = inverterGrid + pump + street + gate + directHome;

  const states: HassLike['states'] = {};
  const power = (id: string, w: number) => {
    states[`sensor.${id}`] = { state: String(w), attributes: { unit_of_measurement: 'W' } };
  };
  power('grid_power', gridW);
  power('inverter_grid_power', inverterGrid);
  power('direct_home_power', directHome);
  power('pump_power', pump);
  power('street_power', street);
  power('gate_power', gate);
  power('aircon_power', aircon);
  power('oven_power', oven);
  power('washer_power', washer);
  power('pv_east_power', east);
  power('pv_west_power', west);
  power('pv_power', east + west);
  power('battery_power', batteryW);
  power('inverter_power', home + backup);
  power('home_power', home);
  power('heat_pump_power', heatPump);
  power('boiler_power', boiler);
  power('ev_power', ev);
  power('backup_power', backup);
  power('fridge_power', fridge);
  power('router_power', router);
  power('lights_power', lights);
  const value = (id: string, v: number, unit: string, decimals = 0) => {
    states[`sensor.${id}`] = { state: v.toFixed(decimals), attributes: { unit_of_measurement: unit } };
  };
  const wobble = (v: number, by: number) => v + (Math.random() * 2 - 1) * by;
  const batteryV = wobble(48 + s.soc * 0.06, 0.2);
  value('grid_voltage', s.gridOnline ? wobble(231, 3) : 0, 'V');
  value('grid_frequency', s.gridOnline ? wobble(50, 0.04) : 0, 'Hz', 2);
  value('inverter_temperature', wobble(34 + (home + backup) / 400, 0.6), '°C');
  value('inverter_load', (home + backup) / 80, '%');
  value('battery_voltage', batteryV, 'V', 1);
  value('battery_current', batteryW / batteryV, 'A', 1);
  value('battery_temperature', wobble(24, 0.4), '°C');
  states['sensor.battery_soc'] = { state: String(s.soc), attributes: { unit_of_measurement: '%' } };
  states['binary_sensor.grid_online'] = { state: s.gridOnline ? 'on' : 'off', attributes: {} };
  states['select.tariff'] = { state: state.scenario === 'night' ? 'night' : 'day', attributes: {} };
  states['input_number.price_day'] = { state: '0.28', attributes: { unit_of_measurement: '€/kWh' } };
  states['input_number.price_night'] = { state: '0.14', attributes: { unit_of_measurement: '€/kWh' } };
  for (const id of ['day_cost', 'night_cost', 'solar_savings', 'night_savings']) {
    states[`sensor.${id}`] = { state: '0', attributes: { unit_of_measurement: '€' } };
  }
  return states;
}

/** Daily totals of the fake meters; longer periods are multiples of them. */
const DAILY: Record<string, number> = {
  'sensor.grid_import': 7.4, 'sensor.grid_export': 3.1, 'sensor.pv_energy': 24.6,
  'sensor.battery_charge': 6.8, 'sensor.battery_discharge': 5.9,
  'sensor.home_energy': 23.7, 'sensor.heat_pump_energy': 9.8, 'sensor.boiler_energy': 5.2, 'sensor.ev_energy': 6.1,
  'sensor.backup_energy': 4.3, 'sensor.fridge_energy': 1.9, 'sensor.router_energy': 0.4, 'sensor.lights_energy': 1.3,
  'sensor.direct_home_energy': 8.9, 'sensor.aircon_energy': 4.2, 'sensor.oven_energy': 2.1, 'sensor.washer_energy': 1.5,
  'sensor.pump_energy': 2.3, 'sensor.street_energy': 1.1, 'sensor.gate_energy': 0.2,
  'sensor.day_energy': 4.6, 'sensor.night_energy': 2.8,
  'sensor.day_cost': 1.29, 'sensor.night_cost': 0.39, 'sensor.solar_savings': 4.85, 'sensor.night_savings': 0.39,
};

async function callWS(msg: Record<string, any>): Promise<unknown> {
  if (msg.type === 'recorder/get_statistics_metadata') {
    return (msg.statistic_ids as string[]).map((statistic_id) => ({ statistic_id }));
  }
  if (msg.type === 'recorder/statistics_during_period') {
    const start = Date.parse(msg.start_time);
    const days = Math.max((Date.parse(msg.end_time) - start) / 86_400_000, 0.05);
    return Object.fromEntries((msg.statistic_ids as string[]).map((id) => [
      id, [{ start, change: (DAILY[id] ?? 0) * days }],
    ]));
  }
  return {};
}

function buildConfig() {
  const t = TEXT[state.lang];
  const child = (id: string, label: string, icon: string) =>
    ({ entity: `sensor.${id}_power`, energy: `sensor.${id}_energy`, label, icon });
  return {
    type: 'custom:my-energy-graph-card',
    layout: 'inverter_centered',
    lines: state.lines,
    max_width: 'full',
    periods: ['today', '24h', 'week', 'month'],
    entities: {
      meter: {
        entity: 'sensor.grid_power', label: t.meter, icon: 'mdi:transmission-tower',
        energy: { in: 'sensor.grid_import', out: 'sensor.grid_export' },
        status: { entity: 'binary_sensor.grid_online', outage: ['off'] },
        secondary: [
          { entity: 'sensor.grid_voltage', label: t.voltage },
          { entity: 'sensor.grid_frequency', label: t.frequency, decimals: 2 },
        ],
        // the meter also feeds the inverter and the second house, so a remainder would be misleading
        breakdown: { mode: 'fan', side: 'top', remainder: 'off' },
        children: [
          child('pump', t.pump, 'mdi:water-pump'),
          child('street', t.street, 'mdi:outdoor-lamp'),
          child('gate', t.gate, 'mdi:gate'),
        ],
      },
      direct_load: {
        entity: 'sensor.direct_home_power', label: t.directHome, icon: 'mdi:home', energy: 'sensor.direct_home_energy',
        breakdown: { mode: 'fan', side: 'bottom' },
        children: [
          child('aircon', t.aircon, 'mdi:air-conditioner'),
          child('oven', t.oven, 'mdi:stove'),
          child('washer', t.washer, 'mdi:washing-machine'),
        ],
      },
      inverter: {
        entity: 'sensor.inverter_power', label: t.inverter,
        secondary: [
          { entity: 'sensor.inverter_temperature', label: t.temperature },
          { entity: 'sensor.inverter_load', label: t.load },
        ],
      },
      solar: {
        label: t.solar, energy: 'sensor.pv_energy',
        sources: {
          mode: 'rows',
          items: [
            { entity: 'sensor.pv_east_power', label: t.east },
            { entity: 'sensor.pv_west_power', label: t.west },
          ],
        },
      },
      battery: {
        entity: 'sensor.battery_power', label: t.battery, soc: 'sensor.battery_soc',
        energy: { in: 'sensor.battery_charge', out: 'sensor.battery_discharge' },
        secondary: [
          { entity: 'sensor.battery_voltage', label: t.voltage, decimals: 1 },
          { entity: 'sensor.battery_current', label: t.current, decimals: 1 },
          { entity: 'sensor.battery_temperature', label: t.temperature },
        ],
      },
      main_load: {
        entity: 'sensor.home_power', label: t.home, energy: 'sensor.home_energy',
        breakdown: { mode: 'fan' },
        children: [
          child('heat_pump', t.heatPump, 'mdi:heat-pump'),
          child('boiler', t.boiler, 'mdi:water-boiler'),
          child('ev', t.ev, 'mdi:car-electric'),
        ],
      },
      backup_load: {
        entity: 'sensor.backup_power', label: t.backup, energy: 'sensor.backup_energy',
        breakdown: { mode: 'fan', side: 'right', remainder: 'off' },
        children: [
          child('fridge', t.fridge, 'mdi:fridge'),
          child('router', t.router, 'mdi:router-wireless'),
          child('lights', t.lights, 'mdi:lightbulb'),
        ],
      },
    },
    connections: [
      {
        from: 'meter', to: 'inverter', entity: 'sensor.inverter_grid_power', direction: 'bidirectional',
        energy: { in: 'sensor.grid_import', out: 'sensor.grid_export' },
      },
      { from: 'meter', to: 'direct_load' },
      { from: 'solar', to: 'inverter' },
      { from: 'battery', to: 'inverter', direction: 'bidirectional' },
      { from: 'inverter', to: 'main_load' },
      { from: 'inverter', to: 'backup_load' },
    ],
    tariffs: {
      current: 'select.tariff',
      items: [
        { state: 'day', label: t.day, cost: 'sensor.day_cost', energy: 'sensor.day_energy', price: 'input_number.price_day' },
        { state: 'night', label: t.nightTariff, cost: 'sensor.night_cost', energy: 'sensor.night_energy', price: 'input_number.price_night' },
      ],
      savings: [
        { label: t.solarSavings, entity: 'sensor.solar_savings' },
        { label: t.nightSavings, entity: 'sensor.night_savings' },
      ],
    },
  };
}

const card = document.createElement('my-energy-graph-card') as EnergyGraphCard;

function pushHass(): void {
  card.hass = { states: buildStates(), language: state.lang, callWS };
}

type Key = keyof typeof state;
const GROUPS: Array<{ key: Key; title: keyof typeof TEXT.en; options: Array<[string, string]> }> = [
  { key: 'scenario', title: 'scenario', options: [['sunny', 'sunny'], ['evening', 'evening'], ['night', 'night'], ['outage', 'outage']] },
  { key: 'lines', title: 'lines', options: [['smooth', 'smooth'], ['orthogonal', 'orthogonal'], ['straight', 'straight']] },
  { key: 'width', title: 'width', options: [['full', 'full'], ['700px', 'tablet'], ['375px', 'phone']] },
  { key: 'theme', title: 'theme', options: [['light', 'light'], ['dark', 'dark']] },
  { key: 'lang', title: 'language', options: [['en', 'EN'], ['uk', 'UK']] },
];

function renderPage(): void {
  const t = TEXT[state.lang];
  const label = (k: string) => (t as Record<string, string>)[k] ?? k;
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.lang = state.lang;
  document.getElementById('lead')!.textContent = t.lead;
  document.getElementById('hint')!.textContent = t.hint;
  document.getElementById('frame')!.style.width = state.width === 'full' ? '100%' : state.width;
  document.getElementById('controls')!.replaceChildren(...GROUPS.map((g) => {
    const set = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = label(g.title);
    const seg = document.createElement('div');
    seg.className = 'seg';
    seg.append(...g.options.map(([value, text]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label(text);
      b.setAttribute('aria-pressed', String(state[g.key] === value));
      b.addEventListener('click', () => select(g.key, value));
      return b;
    }));
    set.append(legend, seg);
    return set;
  }));
}

function select(key: Key, value: string): void {
  (state as Record<Key, string>)[key] = value;
  if (key === 'lines' || key === 'lang') card.setConfig(buildConfig());
  if (key === 'scenario' || key === 'lang') pushHass();
  renderPage();
}

let toastTimer = 0;
card.addEventListener('hass-more-info', (e) => {
  const el = document.getElementById('toast')!;
  el.textContent = `${TEXT[state.lang].moreInfo} ${(e as CustomEvent).detail.entityId}`;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('on'), 2500);
});

card.setConfig(buildConfig());
pushHass();
renderPage();
document.getElementById('frame')!.append(card);
setInterval(() => { if (!document.hidden) pushHass(); }, 2500);
