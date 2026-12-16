import { css } from 'lit';

/**
 * Усі кольори й розміри — через CSS custom properties, ключові елементи мають part= і data-*.
 * card-mod: `.egc-node[data-type="main_load"] { ... }`, `--egc-import-color: ...` на ha-card.
 */
export const cardStyles = css`
  :host {
    display: block;
    --egc-bg: var(--ha-card-background, var(--card-background-color, #fff));
    --egc-node-bg: var(--secondary-background-color, #f4f6f8);
    --egc-node-border: var(--divider-color, #d0d5da);
    --egc-text: var(--primary-text-color, #1c2430);
    --egc-text-dim: var(--secondary-text-color, #6b7684);
    --egc-idle-color: var(--disabled-text-color, #b8c0c9);
    --egc-import-color: #488fc2;
    --egc-export-color: #a280db;
    --egc-generation-color: #ff9800;
    --egc-charge-color: #e8548c;
    --egc-discharge-color: #2fb59f;
    --egc-consumption-color: #5c7cfa;
    --egc-flow-color: #5c7cfa;
    --egc-line-width: 3px;
    --egc-flow-duration: 2s;
    --egc-radius: 12px;
  }
  ha-card { padding: 12px; overflow: hidden; background: var(--egc-bg); }
  .title { font-size: 1.1rem; font-weight: 500; padding: 0 4px 8px; color: var(--egc-text); }
  /* перемикачі W / kWh і періоду */
  .egc-header { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; padding: 0 0 8px; }
  .egc-header .title { padding: 0 4px; }
  .egc-controls { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; margin-left: auto; }
  .egc-seg { display: flex; background: var(--egc-node-bg); border: 1px solid var(--egc-node-border); border-radius: 999px; padding: 2px; }
  .egc-seg button { border: 0; background: none; color: var(--egc-text-dim); font: inherit; font-size: .75rem;
    padding: 4px 10px; border-radius: 999px; cursor: pointer; white-space: nowrap; }
  .egc-seg button[aria-pressed="true"] { background: var(--egc-switch-color, var(--primary-color, #5c7cfa)); color: var(--text-primary-color, #fff); }
  .egc-energy-error { margin: 0 0 8px; font-size: .78rem; color: var(--error-color, #db4437); text-align: center; }
  .value.two { display: flex; flex-direction: column; font-size: .88rem; line-height: 17px; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .energy-since { font-size: .68rem; line-height: 14px; color: var(--egc-text-dim); }

  /* тарифи й вартість під схемою */
  .egc-tariffs { container-type: inline-size; margin-top: 8px; padding-top: 10px; border-top: 1px solid var(--egc-node-border);
    color: var(--egc-text); font-variant-numeric: tabular-nums; }
  .t-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-items: stretch; }
  @container (min-width: 900px) { .t-grid { max-width: max(50%, 680px); } }
  @container (max-width: 460px) { .t-grid { grid-template-columns: minmax(0, 1fr); } }
  .t-tile { display: flex; flex-direction: column; gap: 3px; min-width: 0; box-sizing: border-box; padding: 8px 10px;
    background: var(--egc-node-bg); border: 1px solid var(--egc-node-border); border-radius: var(--egc-radius);
    color: inherit; font: inherit; text-align: left; }
  button.t-tile { cursor: pointer; }
  button.t-tile[aria-expanded="true"] { border-color: var(--egc-switch-color, var(--primary-color, #5c7cfa)); }
  .t-tile strong { font-size: calc(1.1rem * var(--egc-ui-scale, 1)); font-weight: 600; }
  .t-title { display: flex; justify-content: space-between; gap: 8px; font-size: calc(.75rem * var(--egc-ui-scale, 1)); color: var(--egc-text-dim); }
  .t-details .t-title:not(:first-child) { margin-top: 6px; }
  .t-chevron { font-size: calc(1rem * var(--egc-ui-scale, 1)); line-height: 1; }
  .t-bar { display: flex; height: 6px; border-radius: 3px; overflow: hidden; background: var(--egc-node-border); margin: 3px 0 1px; }
  .t-row { display: flex; align-items: center; gap: 6px; font-size: calc(.72rem * var(--egc-ui-scale, 1)); color: var(--egc-text-dim); }
  .t-row i, .t-line i { flex: none; width: 8px; height: 8px; border-radius: 50%; }
  .t-line { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: calc(.78rem * var(--egc-ui-scale, 1)); }
  .t-line > span:first-child { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .t-line b { font-weight: 600; white-space: nowrap; color: var(--egc-savings-color, var(--success-color, #2e9e5b)); }
  .t-line.price > span:last-child { white-space: nowrap; color: var(--egc-text-dim); }
  .t-line.price[data-current] { font-weight: 500; }

  .viewport { position: relative; width: 100%; }
  .canvas { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
  svg.lines { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }

  .egc-conn path { fill: none; stroke-linejoin: round; }
  .egc-conn .base { stroke: var(--egc-line-color, var(--egc-idle-color)); stroke-width: var(--egc-line-width); opacity: .28; stroke-linecap: round; }
  .egc-conn[data-state="idle"] .base { stroke-dasharray: 3 6; opacity: .5; }
  /* режими ліній без потоку (display_zero_lines): dashed лишається як було, решта суцільні */
  .egc-conn[data-state="idle"][data-zero]:not([data-zero="dashed"]) .base {
    stroke-dasharray: none; opacity: var(--egc-zero-opacity, 1);
    stroke: var(--egc-zero-color, var(--egc-line-color, var(--egc-idle-color)));
  }
  .egc-conn[data-state="idle"][data-zero="hide"] { display: none; }
  .egc-conn[data-state="unavailable"] .base { stroke-dasharray: 1 5; opacity: .35; }
  .egc-conn .flow {
    stroke: var(--egc-line-color); stroke-linecap: round;
    stroke-width: var(--egc-flow-width, var(--egc-line-width));
    stroke-dasharray: 0.1 var(--egc-dash-gap, 12);
  }
  .egc-conn[data-anim="on"][data-dir="fwd"] .flow { animation: egc-fwd var(--egc-flow-duration) linear infinite; }
  .egc-conn[data-anim="on"][data-dir="rev"] .flow { animation: egc-rev var(--egc-flow-duration) linear infinite; }
  .egc-conn text { font-size: 11px; fill: var(--egc-text-dim); text-anchor: middle; paint-order: stroke; stroke: var(--egc-bg); stroke-width: 4px; }
  @keyframes egc-fwd { to { stroke-dashoffset: var(--egc-dash-gap-neg, -12); } }
  @keyframes egc-rev { to { stroke-dashoffset: var(--egc-dash-gap, 12); } }
  :host([data-paused]) .egc-conn .flow { animation-play-state: paused !important; }
  @media (prefers-reduced-motion: reduce) {
    .egc-conn .flow { animation: none !important; }
  }

  /* віяло споживачів (breakdown.mode: fan) */
  .egc-fan-hub { fill: var(--egc-text-dim); }
  .egc-fan-item { position: absolute; box-sizing: border-box; display: flex; align-items: center; gap: 8px;
    color: var(--egc-text); font-size: .82rem; --egc-fan-item-color: var(--egc-flow-color); }
  .egc-fan-item[data-clickable] { cursor: pointer; }
  .egc-fan-item[data-state="idle"], .egc-fan-item[data-rest] { color: var(--egc-text-dim); }
  .egc-fan-item[data-state="unavailable"] { opacity: .55; }
  .fi-icon { flex: none; width: 26px; height: 26px; box-sizing: border-box; border-radius: 50%;
    border: 2px solid var(--egc-fan-item-color); color: var(--egc-fan-item-color); display: grid; place-items: center; }
  .fi-icon ha-icon { --mdc-icon-size: 16px; }
  .fi-dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
  .fi-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fi-val { flex: none; width: 64px; text-align: right; font-variant-numeric: tabular-nums; }
  .egc-fan-item[data-side="left"] { flex-direction: row-reverse; }
  .egc-fan-item[data-side="left"] .fi-name { text-align: right; }
  /* значення стоїть біля іконки, назва зовні: зліва «назва значення ●», справа «● значення назва» */
  .egc-fan-item:not([data-rich]):is([data-side="left"], [data-side="right"]) .fi-name { order: 1; }
  /* одна колонка значень на віяло, шириною найдовшого значення (виміряна в картці) */
  .egc-fan-item:not([data-rich]):is([data-side="left"], [data-side="right"]) .fi-val { width: var(--egc-fan-val-w, auto); white-space: nowrap; }
  .egc-fan-item[data-novalue] .fi-val { display: none; }
  .egc-fan-item[data-side="top"], .egc-fan-item[data-side="bottom"] { gap: 2px; align-items: center; text-align: center; }
  .egc-fan-item[data-side="bottom"] { flex-direction: column; align-items: center; justify-content: flex-start; }
  .egc-fan-item[data-side="top"] { flex-direction: column-reverse; align-items: center; justify-content: flex-start; }
  .egc-fan-item[data-side="top"] .fi-name, .egc-fan-item[data-side="bottom"] .fi-name,
  .egc-fan-item[data-side="top"] .fi-val, .egc-fan-item[data-side="bottom"] .fi-val { flex: none; width: 100%; text-align: center; }

  /* вузький екран: споживачі віяла списком під схемою */
  .egc-fan-list { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; padding-top: 10px; border-top: 1px solid var(--egc-node-border); }
  .fl-title { font-size: .75rem; color: var(--egc-text-dim); }
  .egc-fan-item[data-side="list"] { position: static; min-height: 30px; }
  .egc-fan-item[data-side="list"] .fi-val { width: auto; }

  /* дворядкові споживачі: кільце частки, потужність і додаткові значення (у віялі та списку) */
  .bd-rich { display: flex; align-items: center; gap: 8px; height: 40px; --egc-fan-item-color: var(--egc-flow-color); }
  .bd-rich[data-remainder] { --egc-fan-item-color: var(--egc-idle-color); }
  .bd-rich .fi-icon, .egc-fan-item[data-rich] .fi-icon { position: relative; width: 34px; height: 34px; border-color: transparent; }
  .bd-rich .fi-icon:not([data-ring]):has(ha-icon), .egc-fan-item[data-rich] .fi-icon:not([data-ring]):has(ha-icon) { border-color: var(--egc-fan-item-color); }
  .fi-ring { position: absolute; left: -2px; top: -2px; width: 34px; height: 34px; transform: rotate(-90deg); }
  .fi-ring circle { fill: none; stroke-width: 3.5; }
  .fi-ring .track { stroke: var(--egc-node-border); }
  .fi-ring .share { stroke: var(--egc-fan-item-color); stroke-linecap: round; }
  .fi-text { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 16px; font-size: .78rem; }
  .fi-text .fi-name { flex: none; }
  .fi-line { display: flex; gap: 8px; align-items: baseline; min-width: 0; font-size: .72rem; }
  .fi-line .fi-val, .egc-fan-item .fi-line .fi-val { flex: none; width: auto; font-weight: 600; text-align: left; font-variant-numeric: tabular-nums; }
  .fi-extra { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--egc-text-dim); font-variant-numeric: tabular-nums; }
  .egc-fan-item[data-rich][data-side="left"] .fi-line { justify-content: flex-end; }
  .egc-fan-item[data-rich][data-side="top"] .fi-text, .egc-fan-item[data-rich][data-side="bottom"] .fi-text { flex: none; width: 100%; }
  .egc-fan-item[data-rich][data-side="top"] .fi-line, .egc-fan-item[data-rich][data-side="bottom"] .fi-line { justify-content: center; }

  /* відключення мережі */
  .egc-node[data-outage] { border-color: var(--egc-outage-color, #db4437); }
  .egc-node[data-outage] .head ha-icon { color: var(--egc-outage-color, #db4437); }
  .value.outage { font-size: .8rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--egc-outage-color, #db4437); }

  .egc-node {
    position: absolute; box-sizing: border-box; overflow: hidden;
    display: flex; flex-direction: column; gap: 2px;
    padding: 8px 10px; border-radius: var(--egc-radius);
    background: var(--egc-node-bg); border: 1px solid var(--egc-node-border);
    color: var(--egc-text); cursor: pointer;
    --egc-node-color: var(--egc-flow-color);
  }
  /* діти не стискаються: інакше переповнення не можна було б виміряти */
  .egc-node > * { flex-shrink: 0; }
  .egc-node[data-type="solar"] { --egc-node-color: var(--egc-generation-color); }
  .egc-node[data-type="grid"], .egc-node[data-type="meter"] { --egc-node-color: var(--egc-import-color); }
  .egc-node[data-type="battery"] { --egc-node-color: var(--egc-discharge-color); }
  .egc-node[data-state="unavailable"] { opacity: .55; }
  .egc-node[data-state="active"]:not([data-outage]) { border-color: var(--egc-node-color); }
  .soc { margin-top: 3px; --soc-color: var(--egc-text-dim); }
  .soc[data-state="charge"] { --soc-color: var(--egc-soc-charge, var(--success-color, #2e9e5b)); }
  .soc[data-state="discharge"] { --soc-color: var(--egc-soc-discharge, var(--warning-color, #ff9800)); }
  .soc[data-state="low"] { --soc-color: var(--egc-soc-low, var(--error-color, #db4437)); }
  .soc-text { font-size: .7rem; color: var(--egc-text-dim); line-height: 14px; }
  .soc-bar { height: 5px; margin-top: 3px; border-radius: 3px; background: var(--egc-node-border); overflow: hidden; }
  .soc-bar i { display: block; height: 100%; border-radius: 3px; background: var(--soc-color); }
  .egc-badges { position: absolute; transform: translateX(-100%); width: max-content; display: flex; gap: 4px; z-index: 2; pointer-events: none; }
  .egc-badge { display: inline-flex; align-items: center; gap: 3px; height: 18px; padding: 0 6px; border-radius: 9px;
    background: var(--egc-badge-color, var(--warning-color, #ff9800)); color: #fff; font-size: .68rem; font-weight: 500; line-height: 1; }
  .egc-badge ha-icon { --mdc-icon-size: 14px; }
  .head { display: flex; align-items: center; gap: 6px; min-height: 20px; }
  .head ha-icon { --mdc-icon-size: 20px; color: var(--egc-node-color); flex: none; }
  .label { flex: 1; font-size: .8rem; color: var(--egc-text-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .badge { font-size: .7rem; color: var(--egc-text-dim); border: 1px solid var(--egc-node-border); border-radius: 6px; padding: 0 4px; }
  .value { font-size: 1.25rem; font-weight: 600; line-height: 1.2; }
  .value small { font-size: .75rem; font-weight: 400; margin-left: 2px; color: var(--egc-text-dim); }
  .secondary { font-size: .72rem; color: var(--egc-text-dim); display: flex; gap: 4px; align-items: center; }
  .secondary ha-icon { --mdc-icon-size: 12px; }

  /* кілька джерел у вузлі (sources) */
  .src-top { display: flex; align-items: center; gap: 8px; }
  .src-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .src-ring { position: relative; flex: none; width: 44px; height: 44px; display: grid; place-items: center; }
  .src-ring svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
  .src-ring circle { fill: none; stroke-width: 5; }
  .src-ring .track { stroke: var(--egc-node-border); opacity: .5; }
  .src-ring ha-icon { --mdc-icon-size: 20px; color: var(--egc-node-color); }
  .src-list { display: flex; flex-direction: column; margin-top: 4px; }
  .src-item { display: flex; flex-wrap: wrap; align-items: center; gap: 0 6px; font-size: .72rem; box-sizing: border-box; }
  .src-list[data-mode="ring"] .src-item { height: 19px; }
  .src-list[data-mode="rows"] .src-item { height: 32px; align-content: center; }
  .src-item[data-state="unavailable"] { opacity: .55; }
  .src-item .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 16px; }
  .src-item .val { flex: none; font-variant-numeric: tabular-nums; }
  .src-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--egc-src-color); }
  .src-bar { flex-basis: 100%; height: 5px; margin-top: 3px; border-radius: 3px; background: var(--egc-node-border); overflow: hidden; }
  .src-bar i { display: block; height: 100%; border-radius: 3px; background: var(--egc-src-color); }

  .bd-toggle { display: flex; align-items: center; justify-content: space-between; margin-top: 2px;
    font-size: .72rem; color: var(--egc-text-dim); border-top: 1px solid var(--egc-node-border); padding-top: 3px; }
  .bd-list { display: flex; flex-direction: column; gap: 0; }
  /* drawer: панель поверх сусідніх елементів, не змінює розмір вузла й layout */
  .egc-drawer { position: absolute; z-index: 5; box-sizing: border-box; padding: 6px 10px;
    background: var(--egc-node-bg); border: 1px solid var(--egc-node-border); border-radius: var(--egc-radius);
    box-shadow: 0 4px 12px rgba(0, 0, 0, .18); }
  .bd-row { display: grid; grid-template-columns: 1fr auto auto; gap: 6px; align-items: center; height: 20px; font-size: .74rem; }
  .bd-row .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bd-row .val { font-variant-numeric: tabular-nums; }
  .bd-row .pct { color: var(--egc-text-dim); min-width: 2.2em; text-align: right; font-variant-numeric: tabular-nums; }
  .bd-row .status { grid-column: 1 / -1; font-size: .66rem; color: var(--egc-text-dim); margin-top: -4px; display: none; }
  .bd-row[data-remainder] .name { font-style: italic; color: var(--egc-text-dim); }
  .bd-bar { grid-column: 1 / -1; height: 3px; border-radius: 2px; background: var(--egc-node-border); margin-top: -3px; }
  .bd-bar i { display: block; height: 100%; border-radius: 2px; background: var(--egc-node-color); }
  /* вузький екран: вузли колонкою карток */
  .egc-stack { display: flex; flex-direction: column; gap: 8px; }
  .egc-card-node {
    box-sizing: border-box; min-height: 56px; min-width: 0;
    display: flex; flex-direction: column; justify-content: center; gap: 4px;
    padding: 10px 12px; border-radius: var(--egc-radius);
    background: var(--egc-node-bg); border: 1px solid var(--egc-node-border); border-left-width: 3px;
    color: var(--egc-text); cursor: pointer;
    --egc-node-color: var(--egc-flow-color);
  }
  .egc-card-node[data-type="solar"] { --egc-node-color: var(--egc-generation-color); }
  .egc-card-node[data-type="grid"], .egc-card-node[data-type="meter"] { --egc-node-color: var(--egc-import-color); }
  .egc-card-node[data-type="battery"] { --egc-node-color: var(--egc-discharge-color); }
  .egc-card-node[data-state="unavailable"] { opacity: .55; }
  .egc-card-node[data-state="active"]:not([data-outage]) { border-left-color: var(--egc-node-color); }
  .egc-card-node[data-outage] { border-color: var(--egc-outage-color, #db4437); }
  .sn-top { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .sn-icon { position: relative; flex: none; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center;
    color: var(--egc-node-color); isolation: isolate; }
  .sn-icon::before { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: 50%; background: currentColor; opacity: .14; }
  .sn-icon ha-icon { --mdc-icon-size: 22px; }
  .egc-card-node[data-outage] .sn-icon { color: var(--egc-outage-color, #db4437); }
  .sn-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .egc-card-node .label { flex: 0 1 auto; min-width: 0; font-size: .86rem; color: var(--egc-text); }
  .egc-card-node .secondary { min-width: 0; overflow-wrap: anywhere; }
  .sn-badges { display: flex; flex-wrap: wrap; gap: 4px; }
  .sn-value { flex: none; max-width: 55%; display: flex; flex-direction: column; align-items: flex-end; text-align: right;
    font-variant-numeric: tabular-nums; }
  .sn-value:empty { display: none; }
  .sn-value .value.outage { white-space: normal; }
  .egc-card-node .soc { margin-top: 0; }
  .egc-card-node .bd-toggle { min-height: 28px; }
  .egc-card-node .bd-row { min-height: 28px; height: auto; font-size: .8rem; }
  .egc-card-node .egc-fan-list { margin-top: 0; padding-top: 6px; cursor: default; }
  .egc-card-node .fi-val { white-space: nowrap; }
  .error { padding: 12px; color: var(--error-color, #db4437); white-space: pre-wrap; font-size: .85rem; }
`;
