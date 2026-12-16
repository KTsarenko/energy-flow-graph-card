# Changelog

## 0.5.0 (unreleased)

- Consumer fan: the value sits next to the icon and the name outside (`name value ●` on the left, `● value name` on the right).
- The current tariff line is no longer shown under the diagram in the W view.
- The grid outage banner above the diagram is gone; the node itself shows the outage text, in both W and kWh views.
- Secondary values are rounded for physical units (`14.833 °C` → `14.8 °C`); a row can set its own `decimals`.
- Non-numeric secondary states are shown in words: the tariff label for `tariffs.current`, otherwise Home Assistant's own state translation.
- In kWh mode a consumer without an energy meter shows no value instead of `—`.
- On cards narrower than 480 px the diagram is replaced by a column of full-width node cards. `narrow: { mode: diagram }` keeps the diagram, `narrow.below` changes the threshold.
- Consumer fan: the value column is as wide as the widest value in the fan, so names line up and stay close to the values.
- Nodes widen (up to 224 px) so secondary values fit on one line, on cards 600 px and wider.
- Tariff and cost tiles take half of a wide card, and their text scales with the diagram.
- In kWh mode a node without an energy meter no longer reserves space for a value row.


Everything added since 0.4.1. All new configuration keys are optional.

### Added
- Grid outage detection (`status`), status badges (`badges`), battery state of charge (`soc`).
- Number formatting (`format`), flow animation settings (`animation`), look of idle lines (`display_zero_lines`).
- Smooth and straight lines (`lines`), consumer breakdown as a `drawer` or a `fan`.
- Actions: `toggle`, `perform-action` / `call-service`, `double_tap_action`.
- Several sources in one node (`sources`), sums of entities (`entity: [...]`), calculated nodes (`derived`), Home Assistant templates in secondary values.
- Consumer share ring (`indicator`) and extra values (`children[].secondary`).
- Card width (`max_width`), consumer list on narrow screens.
- Energy per period with a `W / kWh` switch (`periods`, `energy`).
- Tariffs, cost, savings and prices (`tariffs`).
- Visual editor: topology templates, entity pickers, field hints, warnings about unfinished nodes.
- Card texts in Ukrainian and English, including the "Other" remainder and period names in the editor.
- Visual editor: consumer statuses, line colors, renaming a node.
- Backward compatibility tests for older configurations (`test/legacy/`).

### Fixed
- In the kWh view the consumer remainder was always labelled "Other"; it now follows the card language.
- A consumer drawer near the bottom edge was clipped by the card; it now opens upwards, or the card grows while it is open.
- The diagram looked shifted to the right when a consumer fan was on the left: the canvas reserved a fixed 64 px for values that are drawn narrower.
- Consumer fan lines were always smooth; they now follow `lines` (`orthogonal` by default), like the lines between nodes.
- A card without the `layout` key did not render (the default pointed to an unregistered layout).
- The editor could save a configuration that the card rejects.
- Status badges were clipped by the node border: only their lower half was visible.
- Long values that wrapped to another line were cut off; a node now grows to fit its content.
- The card re-rendered on every state change in Home Assistant; it now re-renders only when one of its own entities changes.
- In the kWh view a node without an `energy` meter showed a dash; now it shows no value.
