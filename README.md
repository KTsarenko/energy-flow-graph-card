# my-energy-graph-card (v0.5.0)

Energy flow card for Home Assistant that draws your system as a graph of **nodes** and **connections**.
It is universal: no entity ids, brands or integrations are built in, you pick every entity yourself.
Values come from ready-made HA entities; the frontend only does presentational math (flow direction, percentages, remainder, formatting).

**[Live demo](https://ktsarenko.github.io/energy-flow-graph-card/)**: the real card on made-up data, no Home Assistant needed.

## Features

- **Topology:** grid, meter, inverter, battery, solar, loads and custom nodes, connected however you need (`inverter_centered` layout).
- **Flows:** orthogonal, smooth or straight lines; animated dots whose count and speed follow power; configurable look for idle lines.
- **Consumers:** per-node breakdown (always, collapsible, drawer) or a fan of consumers, with percentages and an "Other" remainder. `tooltip` mode currently behaves as collapsible.
- **Values:** one entity, a sum of several (three phases), a value calculated from other sensors, or several sources in one node (PV strings, batteries). Extra values can come from Home Assistant templates.
- **State:** grid outage detection, status badges (warnings, faults), battery state of charge, secondary values.
- **Energy and cost:** a `W / kWh` switch with today / 24 h / week / month, and cost split by tariff.
- **Display:** number formatting (W/kW thresholds, decimals), conditional hiding, theming via CSS variables and card-mod. Nodes grow to fit long values. Card texts follow the HA language (uk/en); a node without a `label` is named after its id.
- **Light on the dashboard:** the card re-renders only when one of its own entities changes.
- **Actions:** tap, hold and double tap: more-info, navigate, url, toggle, perform-action.
- **Visual editor:** topology templates, entity pickers, consumer statuses, line colors, renaming nodes, field hints and warnings about unfinished nodes (uk/en). Some options are YAML-only.

## Install (manual)
1. `npm install && npm run build` → `dist/my-energy-graph-card.js`
2. Copy it to `/config/www/` and add a Dashboard resource: `/local/my-energy-graph-card.js` (type: JavaScript module). On updates, bump `?v=N` in the resource URL.
3. Add the card via the UI (visual editor: General / Nodes / Connections) or YAML.

## Example
```yaml
type: custom:my-energy-graph-card
layout: inverter_centered
lines: smooth
entities:
  meter:       { entity: sensor.grid_power, label: Grid Meter }
  direct_load:
    entity: sensor.direct_load_power
    kind: calculated
    children:
      - { entity: sensor.kitchen_power, label: Kitchen }
      - { entity: sensor.boiler_power,  label: Boiler }
  inverter:    { entity: sensor.inverter_input_power }
  solar:       { entity: sensor.pv_power }
  battery:
    entity: sensor.battery_power   # + discharge, - charge (invert the connection to flip)
    soc: sensor.battery_soc
  main_load:
    entity: sensor.main_load_power
    breakdown: { mode: fan }
    children:
      - { entity: sensor.living_room_power, label: Living Room }
      - { entity: sensor.heat_pump_power,   label: Heat Pump }
  backup_load: { entity: sensor.backup_load_power }
connections:
  - { from: meter,    to: direct_load }
  - { from: meter,    to: inverter }
  - { from: solar,    to: inverter }
  - { from: battery,  to: inverter, direction: bidirectional }
  - { from: inverter, to: main_load }
  - { from: inverter, to: backup_load }
```
If a connection has no `entity`, it takes the power of the "leaf" end (not inverter/meter/grid).

## More options

Sum of several entities (marked `Σ`; no value if any of them is unavailable):
```yaml
meter:
  entity: [sensor.phase_a, sensor.phase_b, sensor.phase_c]
```

Several sources in one node, with each one shown (`ring` or `rows`):
```yaml
solar:
  sources:
    mode: rows
    items:
      - { entity: sensor.pv1_power, label: East }
      - { entity: sensor.pv2_power, label: West }
```

A node without its own sensor, calculated from others (marked `≈`; inverter losses end up in the result, so a real sensor is better when you have one):
```yaml
main_load:
  derived:
    plus: [sensor.grid_import, sensor.pv_power, sensor.battery_discharge]
    minus: [sensor.grid_export, sensor.battery_charge]
```

A consumer with a share ring and an extra value next to its power:
```yaml
children:
  - entity: sensor.boiler_power
    label: Boiler
    indicator: { type: ring }
    secondary:
      - { entity: sensor.boiler_temperature, unit: °C }
```

An extra value from a Home Assistant template, on a node or a consumer:
```yaml
secondary:
  - label: Price
    template: "{{ states('input_number.price') }} / kWh"
```

A consumer with a status next to its name (`Boiler · heating`), and custom line colors:
```yaml
entities:
  main_load:
    entity: sensor.main_load_power
    breakdown: { mode: always, show: [value, percent, status] }
    children:
      - entity: sensor.boiler_power
        label: Boiler
        status:
          entity: sensor.boiler_mode
          map: { heat: heating, "off": idle }
  solar: { entity: sensor.pv_power }
connections:
  - from: solar
    to: main_load
    colors: { forward: "#ff9800", idle: "#9aa1b0" }
```

Narrow cards: below 480 px the diagram is replaced by a column of full-width cards, one per node, ordered by role: generation (solar, a `custom` generator), grid and meter, inverter and other pass-through nodes, battery, then loads. Consumers are listed inside the card of their node. The width is that of the card itself, so a narrow dashboard column on desktop counts too.

```yaml
narrow:
  mode: cards     # or `diagram` to keep the diagram at any width
  below: 480      # card width in px
```

With `mode: diagram`, a fan of consumers that does not fit becomes a list under the diagram.

Card width: by default the diagram only shrinks to fit. `max_width: full` stretches it to the card, a number limits it in px. 
```yaml
type: custom:my-energy-graph-card
max_width: full
```


## Energy for a period

Add `periods` and point nodes at kWh meters. The card gets a `W / kWh` switch; in kWh mode it shows how much energy each node used or produced today, in the last 24 h, this week or this month.

```yaml
periods: [today, 24h, week, month]
entities:
  solar:
    entity: sensor.pv_power
    energy: sensor.pv_energy
  grid:
    entity: sensor.grid_power
    energy:
      in: [sensor.grid_day, sensor.grid_night]   # added up
      out: sensor.grid_export                    # optional, shown as ↑
```

Values come from Home Assistant long-term statistics, so both daily-reset and lifetime meters work. A node without `energy` shows no value in this view; `—` means a meter is set but has no data. `energy` also works on `children` and `connections`.

## Tariffs and cost

Add `tariffs` to see what the period cost, split by tariff. Tapping the cost tile opens savings and prices next to it. The block is shown only in the kWh view.

```yaml
tariffs:
  current: select.tariff
  items:
    - { state: day,   label: Day,   cost: sensor.day_cost,   energy: sensor.day_energy,   price: input_number.price_day }
    - { state: night, label: Night, cost: sensor.night_cost, energy: sensor.night_energy, price: input_number.price_night }
  savings:
    - { label: Solar, entity: sensor.solar_savings }
```

## How it works
```
hass ──► buildSnapshot ──► node values, flows, breakdown, outage, badges, soc
YAML ──► normalizeConfig ──► Graph ──► pruneGraph ──► LayoutEngine ──► boxes + routes
                                                           │
                                     Lit render: SVG lines + HTML nodes
```

| Folder | Responsibility |
|---|---|
| `src/core/` | types, config normalization and validation, graph pruning |
| `src/state/` | pure logic: flows, breakdown, outage, badges, motion, formatting |
| `src/layout/` | layout registry and presets, line routing, fan geometry |
| `src/render/` | Lit card, line shapes, styles, UI strings |
| `src/editor/` | visual editor on `ha-form`, topology templates |

## Status and roadmap

As of 2026-12-16, version 0.5.0. Everything marked done is covered by tests; not every feature has been verified on a real Home Assistant instance yet.

| Phase | Scope | State |
|---|---|---|
| A | Outage, badges, SoC, number format, flow animation, idle lines, editor builder, actions | Done |
| B | Multiple sources of one type, consumer share ring, card width and narrow screens, multi-entity sums, derived values, templates in secondary values | Done. Not implemented: new layouts (vertical, compact), further consumer rules. Auto-collecting consumers by HA label is deferred |
| C | Energy per period, tariffs and cost, quick buttons | Done. Long-term charts will be a separate card |
| D | Versioning, legacy config tests, rest of the editor, card i18n, performance | Done, except CI (needs a git repository) |
| Later | HACS | Deferred |

## Docs
- [Changelog](CHANGELOG.md)

## Scripts
`npm test` · `npm run typecheck` · `npm run build` · `npm run dev` (build in watch mode) · `npm run dev:demo` (demo page locally) · `npm run build:demo` (demo page into `dist-demo/`)

## License

[MIT](LICENSE)
