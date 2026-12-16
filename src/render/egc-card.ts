import { LitElement, html, nothing, svg, type TemplateResult } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { pruneGraph } from '../core/graph';
import { normalizeConfig } from '../core/normalize';
import {
  ConfigError, type ActionConfig, type ConnectionConfig, type FlowState, type Graph, type NodeConfig, type NodeType, type Period,
} from '../core/types';
import { energyIds, energySnapshot, loadEnergy, type EnergyData, type EnergyValue } from '../state/energy';
import {
  fanItemBox, fanPath, fanPathLength, getLayout, placeFans,
  type FanPlacement, type FanRequest, type LayoutResult, type Route, type Size,
} from '../layout';
import type { BreakdownItem } from '../state/breakdown';
import { formatEnergy, formatPercent, formatPower, joinUnit, type FormatOptions } from '../state/format';
import { flowMotion, polylineLength, type MotionConfig } from '../state/motion';
import { restoreFromHistory } from '../state/outage';
import { zeroLineStyle } from '../state/zero-lines';
import { formatMoney, tariffPrices, tariffSummary } from '../state/tariffs';
import { readWatts, type HassLike } from '../state/resolver';
import { collectEntityIds, hassChangeMatters } from '../state/tracked';
import type { SourceValue } from '../state/sources';
import { TemplateSubscriptions, collectTemplates } from '../state/templates';
import { buildSnapshot, type Snapshot } from '../state/snapshot';
import { labelPoint, linePath } from './path';
import { cardLang, cardText } from './strings';
import { cardStyles } from './styles';
import { stackOrder } from './stack-order';

const HOLD_MS = 500;
const DOUBLE_TAP_MS = 250;
/** палітра ліній віяла; перевизначається через --egc-fan-color-0..5 або children[].color */
const FAN_COLORS = ['#7480d6', '#9a6bd6', '#2fb39c', '#e0457b', '#a98a7a', '#d9a441'];
/** відступ панелі drawer від нижнього краю вузла */
const DRAWER_GAP = 4;
/** вужче за це (px) віяло, яке не влазить у картку, стає списком під схемою */
const NARROW_W = 600;
/** назад до схеми лише з таким запасом: поява смуги прокрутки не має перемикати вигляд туди-сюди */
const STACK_HYSTERESIS = 16;

const DEFAULT_ICONS: Record<NodeType, string> = {
  grid: 'mdi:transmission-tower', meter: 'mdi:counter', inverter: 'mdi:solar-power',
  battery: 'mdi:battery', solar: 'mdi:white-balance-sunny', direct_load: 'mdi:home-lightning-bolt',
  main_load: 'mdi:home', backup_load: 'mdi:shield-home', load: 'mdi:power-plug', custom: 'mdi:circle-outline',
};
const SIGNED: ReadonlySet<NodeType> = new Set<NodeType>(['battery', 'grid', 'meter']);

import { drawerTop } from './drawer';
import { autoNodeWidth, SECONDARY_FONT } from './node-width';

const NODE_W = 136;
const NODE_W_BD = 168;
const BASE_H = 70;
/** нижній padding вузла і дві рамки: скільки додати до низу контенту, щоб отримати висоту вузла */
const NODE_PAD_B = 8;
const NODE_BORDERS = 2;
/** рядок значення; у режимі kWh вузол без лічильника його не має */
const VALUE_H = 26;
const SECONDARY_H = 16;
const SOC_H = 26; // рядок «72% · заряд» + смужка
const BD_HEADER_H = 22;
const BD_ROW_H = 20;
const BD_RICH_ROW_H = 40; // назва + рядок «потужність  додаткові»
const NODE_W_RICH = 220;
const SRC_LEGEND_ROW_H = 19;
const SRC_ROW_H = 32;
/** режим kWh: другий рядок значення (in/out) і підпис «з ДД.ММ» */
const ENERGY_ROW_H = 16;
/** статистика в HA оновлюється раз на 5 хвилин */
const ENERGY_REFRESH_MS = 5 * 60_000;
/** кольори другого й наступних джерел; перше бере колір вузла. Перевизначається через items[].color */
const SRC_COLORS = ['#e0662b', '#4a8fe0', '#9a6bd6', '#e0457b', '#a98a7a'];

export class EnergyGraphCard extends LitElement {
  static properties = {
    _hass: { state: true },
    _graph: { state: true },
    _error: { state: true },
    _expanded: { state: true },
    _avail: { state: true },
    _period: { state: true },
    _tariffOpen: { state: true },
  };
  static styles = cardStyles;

  declare _hass?: HassLike;
  declare _graph?: Graph;
  declare _error?: string;
  declare _expanded: Set<string>;
  declare _avail: number;
  /** обраний період; null = режим «зараз», W */
  declare _period: Period | null;
  /** чи відкриті деталі вартості (економія, ціни) */
  declare _tariffOpen: boolean;

  private _ro?: ResizeObserver;
  private _holdTimer?: number;
  private _tapTimer?: number;
  private _tapNode?: string;
  private _held = false; // hold_action уже спрацював, наступний click цього натискання ігноруємо
  private _layoutKey = '';
  /** висота вузлів, чий контент не вліз в оцінку з констант (виміряна після рендера) */
  private _measured = new Map<string, number>();
  /** виміряна висота відкритих панелей drawer, за id вузла */
  private _drawerH = new Map<string, number>();
  private _estimated: Record<string, number> = {};
  /** сутності з конфігу: зміни решти hass картку не стосуються */
  private _tracked: string[] = [];
  /** був requestUpdate() без властивості (шаблон, статистика, історія): такий рендер пропускати не можна */
  private _forced = false;
  private _layout?: LayoutResult;
  private _visible?: Graph;
  private _snap?: Snapshot;
  private _fans: FanPlacement[] = [];
  /** картка вужча за `narrow.below`: замість схеми колонка карток */
  private _stacked = false;
  /** віяла, які на вузькому екрані показуються списком під схемою */
  private _listFans: FanRequest[] = [];
  /** останній відомий стан відключення по вузлах: `unavailable` його не скидає */
  private _outageMemory = new Map<string, boolean>();
  private _outageAsked = new Set<string>();

  constructor() {
    super();
    this._expanded = new Set();
    this._avail = 0;
    this._period = null;
    this._tariffOpen = false;
  }

  // ---------- Home Assistant API ----------
  static getConfigElement(): HTMLElement {
    return document.createElement('my-energy-graph-card-editor');
  }

  static getStubConfig() {
    return {
      type: 'custom:my-energy-graph-card',
      layout: 'inverter_centered',
      entities: {
        meter: { entity: 'sensor.grid_power', label: 'Grid Meter' },
        direct_load: { entity: 'sensor.direct_load_power', kind: 'calculated' },
        inverter: { entity: 'sensor.inverter_input_power' },
        solar: { entity: 'sensor.pv_power' },
        battery: { entity: 'sensor.battery_power' },
        main_load: { entity: 'sensor.main_load_power' },
        backup_load: { entity: 'sensor.backup_load_power' },
      },
      connections: [
        { from: 'meter', to: 'direct_load' }, { from: 'meter', to: 'inverter' },
        { from: 'solar', to: 'inverter' }, { from: 'battery', to: 'inverter' },
        { from: 'inverter', to: 'main_load' }, { from: 'inverter', to: 'backup_load' },
      ],
    };
  }

  setConfig(config: unknown): void {
    try {
      this._graph = normalizeConfig(config);
      this._error = undefined;
      this._tracked = collectEntityIds(this._graph);
      this._measured = new Map();
      this._expanded = new Set(this._graph.nodes.filter((n) => n.breakdown.expanded).map((n) => n.id));
      this._outageMemory = new Map();
      this._outageAsked = new Set();
      this._layoutKey = '';
      if (this._period && !this._graph.periods?.includes(this._period)) this._period = null;
      this._resetEnergy();
    } catch (e) {
      this._graph = undefined;
      this._error = e instanceof ConfigError ? e.message : String(e);
    }
  }

  set hass(hass: HassLike) {
    this._hass = hass;
  }

  override requestUpdate(...args: Parameters<LitElement['requestUpdate']>): void {
    if (args[0] === undefined) this._forced = true;
    super.requestUpdate(...args);
  }

  /** HA віддає новий `hass` на зміну будь-якої сутності в домі; перемальовуємось лише через свої. */
  protected override shouldUpdate(changed: Map<PropertyKey, unknown>): boolean {
    const forced = this._forced;
    this._forced = false;
    if (forced || !this.hasUpdated || changed.size !== 1 || !changed.has('_hass')) return true;
    return hassChangeMatters(this._tracked, changed.get('_hass') as HassLike | undefined, this._hass);
  }

  protected override updated(): void {
    this._measureNodes();
    this._measureDrawers();
  }

  /** Від висоти панелі залежить, куди вона відкривається, а знати її можна лише після рендера. */
  private _measureDrawers(): void {
    const next = new Map<string, number>();
    for (const el of Array.from(this.renderRoot.querySelectorAll<HTMLElement>('.egc-drawer'))) {
      next.set(el.dataset.for!, el.offsetHeight);
    }
    const same = next.size === this._drawerH.size && [...next].every(([id, h]) => this._drawerH.get(id) === h);
    if (same) return;
    this._drawerH = next;
    this.requestUpdate();
  }

  private _drawerTop(id: string, L: LayoutResult): number {
    return drawerTop(L.boxes[id], this._drawerH.get(id) ?? 0, L.height, DRAWER_GAP);
  }

  /**
   * Висота вузла спершу оцінюється за константами. Якщо реальний контент не вліз (довгий текст
   * перенісся, інший шрифт), вузол росте до контенту. Коли все влазить, діє оцінка.
   */
  private _measureNodes = (): void => {
    if (this._stacked) return; // картки колонки самі беруть висоту контенту
    const next = new Map<string, number>();
    for (const el of Array.from(this.renderRoot.querySelectorAll<HTMLElement>('.egc-node'))) {
      const last = el.lastElementChild as HTMLElement | null;
      const id = el.dataset.id;
      if (!last || !id) continue;
      if (!last.offsetHeight) { // картку не видно: міряти нічого, лишаємо що було
        const prev = this._measured.get(id);
        if (prev) next.set(id, prev);
        continue;
      }
      const bottom = last.offsetTop + last.offsetHeight;
      if (bottom > this._estimated[id] - NODE_BORDERS + 1) next.set(id, Math.ceil(bottom + NODE_PAD_B + NODE_BORDERS));
    }
    const same = next.size === this._measured.size && [...next].every(([id, h]) => this._measured.get(id) === h);
    if (same) return;
    this._measured = next;
    this.requestUpdate();
  };

  getCardSize(): number {
    if (this._stacked && this._visible) return Math.ceil(this._visible.nodes.length * 1.5) + 1;
    return this._layout ? Math.ceil(this._layout.height / 50) : 6;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: 'auto' };
  }

  /** Прихована вкладка: анімацію ставимо на паузу, щоб не будити відрисовку. */
  private _onVisibility = (): void => {
    if (document.hidden) this.setAttribute('data-paused', ''); else this.removeAttribute('data-paused');
  };

  // ---------- lifecycle ----------
  connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener('visibilitychange', this._onVisibility);
    // шрифт міг довантажитись після першого виміру
    document.fonts?.addEventListener?.('loadingdone', this._measureNodes);
    this._onVisibility();
    if (this.hasUpdated) this.requestUpdate(); // повернення на сторінку: відновити підписки на шаблони
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect.width ?? 0;
        if (Math.abs(w - this._avail) > 1) { this._avail = w; this.requestUpdate(); }
      });
      this._ro.observe(this);
    }
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener('visibilitychange', this._onVisibility);
    document.fonts?.removeEventListener?.('loadingdone', this._measureNodes);
    if (this._tapTimer !== undefined) window.clearTimeout(this._tapTimer);
    this._tapTimer = undefined;
    this._ro?.disconnect();
    this._templates.clear();
    this._stopEnergyTimer();
  }

  // ---------- енергія за період ----------
  private _energyData?: EnergyData;
  private _energyFailed = false;
  /** коли востаннє пішов запит для поточного періоду; 0 = ще не питали */
  private _energyAskedAt = 0;
  private _energyFor: Period | null = null;
  private _energySeq = 0;
  private _energyTimer?: number;

  private _resetEnergy(): void {
    this._energyData = undefined;
    this._energyFailed = false;
    this._energyAskedAt = 0;
    this._energyFor = null;
    this._energySeq++; // відповідь на попередній запит більше не потрібна
  }

  private _stopEnergyTimer(): void {
    if (this._energyTimer !== undefined) window.clearInterval(this._energyTimer);
    this._energyTimer = undefined;
  }

  private _syncEnergy(g: Graph): void {
    const period = this._period;
    if (!period || !this.isConnected) { this._stopEnergyTimer(); return; }
    this._energyTimer ??= window.setInterval(() => { if (!document.hidden) this.requestUpdate(); }, 60_000);
    if (period !== this._energyFor) { this._resetEnergy(); this._energyFor = period; }
    const now = Date.now();
    if (this._energyAskedAt && now - this._energyAskedAt < ENERGY_REFRESH_MS) return;
    const hass = this._hass;
    if (typeof hass?.callWS !== 'function') { this._energyFailed = true; return; }
    this._energyAskedAt = now;
    const seq = ++this._energySeq;
    loadEnergy((msg) => hass.callWS(msg), energyIds(g), period, new Date(now)).then((data) => {
      if (seq !== this._energySeq) return;
      this._energyData = data;
      this._energyFailed = false;
      this.requestUpdate();
    }).catch(() => {
      if (seq !== this._energySeq) return;
      this._energyFailed = true;
      this.requestUpdate();
    });
  }

  private _setPeriod(p: Period | null): void {
    if (p === this._period) return;
    this._period = p;
    this._resetEnergy();
  }

  /** Заголовок і, якщо в конфігу є `periods`, перемикачі W / kWh та періоду. */
  private _renderHeader() {
    const title = this._graph?.title;
    const periods = this._graph?.periods;
    if (!periods) return title ? html`<div class="title">${title}</div>` : nothing;
    const lang = cardLang(this._hass);
    const btn = (on: boolean, label: string, to: Period | null, key: string) => html`
      <button type="button" data-key=${key} aria-pressed=${on} @click=${() => this._setPeriod(to)}>${label}</button>`;
    const p = this._period;
    return html`
      <div class="egc-header" part="header">
        ${title ? html`<div class="title">${title}</div>` : nothing}
        <div class="egc-controls" part="controls">
          ${p ? html`
            <div class="egc-seg" role="group" data-seg="period">
              ${periods.map((x) => btn(x === p, cardText(lang, `period_${x}`), x, x))}
            </div>` : nothing}
          <div class="egc-seg" role="group" data-seg="mode">
            ${btn(!p, 'W', null, 'power')}
            ${btn(!!p, 'kWh', p ?? periods[0], 'energy')}
          </div>
        </div>
      </div>
      ${p && this._energyFailed ? html`<div class="egc-energy-error" part="energy-error" role="status">${cardText(lang, 'energy_error')}</div>` : nothing}`;
  }

  private _energyText(kwh: number | null): string {
    return formatEnergy(kwh, this._graph?.format.unit_space);
  }

  /** Значення споживача: потужність або, в режимі «за період», kWh. */
  private _itemValue(it: BreakdownItem): string {
    if (it.unmetered) return ''; // як у вузла без лічильника: «—» лише коли лічильник є, а даних немає
    return it.kwh !== undefined ? this._energyText(it.kwh) : joinUnit(formatPower(it.watts, this._fmt()), this._graph?.format.unit_space);
  }

  private _renderEnergyValue(v: EnergyValue | undefined) {
    const space = this._graph?.format.unit_space;
    const since = v?.since === undefined ? nothing : html`
      <div class="energy-since" part="energy-since">${cardText(cardLang(this._hass), 'since')} ${shortDate(v.since)}</div>`;
    if (v && v.out !== undefined) {
      return html`
        <div class="value two" part="value">
          <span data-dir="in">↓ ${formatEnergy(v.in, space)}</span>
          <span data-dir="out">↑ ${formatEnergy(v.out, space)}</span>
        </div>${since}`;
    }
    const [num, unit] = v?.in == null ? ['—', ''] : [formatEnergy(v.in, true).replace(' kWh', ''), 'kWh'];
    return html`<div class="value" part="value">${num}${unit ? html`<small>${unit}</small>` : nothing}</div>${since}`;
  }

  protected willUpdate(): void {
    if (!this._graph || !this._hass) return;
    const g = this._graph;
    this._stacked = g.narrow.mode === 'cards' && this._avail > 0
      && this._avail < g.narrow.below + (this._stacked ? STACK_HYSTERESIS : 0);
    if (this.isConnected) this._templates.sync(this._hass.connection, collectTemplates(g));
    const live = buildSnapshot(g, this._hass, this._outageMemory, this._templates.results);
    this._syncEnergy(g);
    const snap = this._period ? energySnapshot(g, live, this._energyData, cardText(cardLang(this._hass), 'other')) : live;
    this._snap = snap;
    this._restoreOutage(g);
    const visible = pruneGraph(g, snap.hidden);
    this._visible = visible;

    const sizes: Record<string, Size> = {};
    this._estimated = {};
    // одна ширина на всі вузли, за найдовшим додатковим значенням: інакше колонка схеми виходить рваною
    // на вузькій картці ширші вузли лише зменшили б усю схему, там текст переноситься як раніше
    const autoW = this._avail > 0 && this._avail < NARROW_W ? NODE_W : autoNodeWidth(
      visible.nodes.flatMap((n) => snap.secondary[n.id] ?? []), NODE_W, (t) => this._textWidth(t, SECONDARY_FONT),
    );
    for (const n of visible.nodes) {
      const s = this._nodeSize(n, snap);
      s.w = Math.max(s.w, autoW);
      this._estimated[n.id] = s.h;
      sizes[n.id] = { w: s.w, h: Math.max(s.h, this._measured.get(n.id) ?? 0) };
    }

    // геометрія перераховується лише коли змінилась структура або розміри, а не на кожен апдейт hass
    // у колонці карток віял немає: споживачі стоять списком у картці свого вузла
    const fanReqs: FanRequest[] = visible.nodes
      .filter((n) => !this._stacked && n.breakdown.mode === 'fan' && snap.breakdowns[n.id].items.length > 0)
      .map((n) => ({
        nodeId: n.id, nodeType: n.type, side: n.breakdown.side ?? 'auto', count: snap.breakdowns[n.id].items.length,
        rich: isRich(snap.breakdowns[n.id].items),
        textW: this._fanTextWidth(n, snap.breakdowns[n.id].items),
      }));
    const narrowW = this._avail > 0 && this._avail < NARROW_W && fanReqs.length ? this._avail : 0;
    const key = JSON.stringify([visible.nodes.map((n) => n.id), visible.connections.map((c) => c.id), sizes, fanReqs, narrowW]);
    if (key !== this._layoutKey || !this._layout) {
      this._layoutKey = key;
      try {
        const base = getLayout(g.layout).compute({ graph: visible, sizes });
        const placed = placeFans(base, fanReqs);
        const asList = narrowW > 0 && placed.layout.width > narrowW - 24;
        this._layout = asList ? base : placed.layout;
        this._fans = asList ? [] : placed.fans;
        this._listFans = asList ? fanReqs : [];
      } catch (e) {
        this._error = (e as Error).message;
        this._layout = undefined;
      }
    }
  }

  /**
   * Якщо стан відключення ще невідомий (картку відкрили під час відключення, сутність unavailable),
   * один раз питаємо recorder про останній реальний стан за 10 днів. Нічого не знайшли означає нічого не стверджуємо.
   */
  private _restoreOutage(g: Graph): void {
    const hass = this._hass as (HassLike & { callWS?: (msg: Record<string, unknown>) => Promise<unknown> }) | undefined;
    if (!hass || typeof hass.callWS !== 'function') return;
    for (const n of g.nodes) {
      const cfg = n.status;
      if (!cfg || this._outageMemory.has(n.id) || this._outageAsked.has(n.id)) continue;
      this._outageAsked.add(n.id);
      const now = Date.now();
      hass.callWS({
        type: 'history/history_during_period',
        start_time: new Date(now - 10 * 24 * 3600 * 1000).toISOString(),
        end_time: new Date(now).toISOString(),
        entity_ids: [cfg.entity],
        include_start_time_state: true,
        significant_changes_only: false,
        minimal_response: true,
        no_attributes: true,
      }).then((res) => {
        const v = restoreFromHistory(cfg, (res as Record<string, unknown> | undefined)?.[cfg.entity]);
        if (v !== undefined && !this._outageMemory.has(n.id)) {
          this._outageMemory.set(n.id, v);
          this.requestUpdate();
        }
      }).catch(() => { /* без історії картка нічого не стверджує */ });
    }
  }

  // ---------- helpers ----------
  private _nodeSize(n: NodeConfig, snap: Snapshot): Size {
    const bd = snap.breakdowns[n.id];
    // у режимі fan список стоїть поза вузлом, сам вузол лишається компактним
    const hasBd = bd.items.length > 0 && n.breakdown.mode !== 'fan';
    const e = snap.energy?.nodes[n.id];
    let h = BASE_H + SECONDARY_H * (snap.secondary[n.id]?.length ?? 0) + (!snap.energy && snap.soc[n.id]?.percent != null ? SOC_H : 0);
    if (snap.energy && !n.energy) h -= VALUE_H;
    if (snap.energy && snap.outage[n.id]) h += SECONDARY_H;
    if (e) h += (e.out !== undefined ? ENERGY_ROW_H : 0) + (e.since !== undefined ? ENERGY_ROW_H : 0);
    const src = snap.outage[n.id] || snap.energy ? 0 : (snap.sources[n.id]?.length ?? 0);
    if (src) h += n.sources?.mode === 'ring' ? src * SRC_LEGEND_ROW_H : src * SRC_ROW_H;
    const rich = hasBd && isRich(bd.items);
    if (hasBd) {
      // у always заголовка немає; для дворядкового списку місце під нього не резервуємо
      if (!(rich && n.breakdown.mode === 'always')) h += BD_HEADER_H;
      // drawer не змінює розмір вузла: список виводиться окремою панеллю під вузлом
      if (this._isOpen(n) && n.breakdown.mode !== 'drawer') h += bd.items.length * (rich ? BD_RICH_ROW_H : BD_ROW_H) + 4;
    }
    return { w: rich ? NODE_W_RICH : hasBd || src ? NODE_W_BD : NODE_W, h };
  }

  /** підписки на шаблони HA у secondary; живуть, поки картка на сторінці */
  private _templates = new TemplateSubscriptions(() => this.requestUpdate());

  private _measureCtx?: CanvasRenderingContext2D | null;

  /** Ширина рядка тексту в px; undefined, якщо виміряти нічим (немає canvas). */
  private _textWidth(text: string, size: number, weight = 400): number | undefined {
    if (typeof CanvasRenderingContext2D === 'undefined') return undefined;
    this._measureCtx ??= document.createElement('canvas').getContext('2d');
    if (!this._measureCtx) return undefined;
    this._measureCtx.font = `${weight} ${size}px ${getComputedStyle(this).fontFamily || 'sans-serif'}`;
    return this._measureCtx.measureText(text).width;
  }

  /**
   * Ширина тексту найширшого споживача у віялі, щоб полотно не резервувало порожнє місце збоку.
   * Округлюється до 8 px, аби зміна цифри не перераховувала layout щоразу.
   */
  private _fanTextWidth(n: NodeConfig, items: BreakdownItem[]): number | undefined {
    const rich = isRich(items);
    // колонка значення така, як її намалює `_fanValueWidth`; мінімум «000 W», щоб полотно не смикалось між 0 W і 156 W
    const valW = rich || !n.breakdown.show.includes('value') ? 0
      : Math.max(this._fanValueWidth(items) ?? 0, this._textWidth('000 W', 13.2) ?? 0);
    let max = 0;
    for (const it of items) {
      const name = `${it.label}${n.breakdown.show.includes('status') && it.status ? ` · ${it.status}` : ''}`;
      const nameW = this._textWidth(name, rich ? 12.5 : 13.2);
      if (nameW == null) return undefined;
      let w: number;
      if (rich) {
        const value = n.breakdown.show.includes('value') ? this._textWidth(this._itemValue(it), 11.6, 600)! : 0;
        const extra = it.extra ? 8 + this._textWidth(it.extra, 11.6)! : 0;
        w = Math.max(nameW, value + extra);
      } else {
        w = nameW + (valW ? 8 + valW : 0);
      }
      max = Math.max(max, w);
    }
    return Math.ceil((max + 6) / 8) * 8;
  }

  /** Ширина найдовшого значення у віялі, px; undefined, якщо виміряти нічим. */
  private _fanValueWidth(items: BreakdownItem[]): number | undefined {
    let max = 0;
    for (const it of items) {
      // цифри міряємо як нулі: з tabular-nums вузька «1» займає стільки ж
      const w = this._textWidth(this._itemValue(it).replace(/\d/g, '0'), 13.2);
      if (w == null) return undefined;
      max = Math.max(max, w);
    }
    return max ? Math.ceil(max) + 1 : undefined;
  }

  private _isOpen(n: NodeConfig): boolean {
    return n.breakdown.mode === 'always' || this._expanded.has(n.id);
  }

  private _toggle(n: NodeConfig, ev: Event): void {
    ev.stopPropagation();
    const next = new Set(this._expanded);
    if (next.has(n.id)) next.delete(n.id); else next.add(n.id);
    this._expanded = next;
  }

  private _fire(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  private _tap(n: NodeConfig): void {
    if (this._held) { this._held = false; return; }
    // тап по іншому вузлу: попередній одинарний тап виконуємо одразу, щоб порядок дій лишався природним
    if (this._tapTimer !== undefined && this._tapNode !== n.id) {
      window.clearTimeout(this._tapTimer);
      const prev = this._nodeById(this._tapNode);
      this._tapTimer = undefined;
      this._runAction(prev, prev.tap_action);
    }
    // без double_tap_action тап спрацьовує одразу; з ним чекаємо DOUBLE_TAP_MS на другий клік
    if (!n.double_tap_action) { this._runAction(n, n.tap_action); return; }
    if (this._tapTimer !== undefined) {
      window.clearTimeout(this._tapTimer);
      this._tapTimer = undefined;
      this._runAction(n, n.double_tap_action);
      return;
    }
    this._tapNode = n.id;
    this._tapTimer = window.setTimeout(() => {
      this._tapTimer = undefined;
      this._runAction(n, n.tap_action);
    }, DOUBLE_TAP_MS);
  }

  private _nodeById(id?: string): NodeConfig {
    return this._graph!.nodes.find((x) => x.id === id) ?? this._graph!.nodes[0];
  }

  /** Довге натискання: якщо задано hold_action, спрацьовує через HOLD_MS, без hold_action нічого не змінює. */
  private _pressStart(n: NodeConfig): void {
    this._pressEnd();
    this._held = false;
    if (!n.hold_action) return;
    this._holdTimer = window.setTimeout(() => {
      this._holdTimer = undefined;
      this._held = true;
      this._runAction(n, n.hold_action);
    }, HOLD_MS);
  }

  private _pressEnd(): void {
    if (this._holdTimer !== undefined) window.clearTimeout(this._holdTimer);
    this._holdTimer = undefined;
  }

  /** Служби HA: сутність береться з дії, для toggle запасною є сутність вузла. */
  private _callService(domain: string, service: string, data?: Record<string, unknown>, target?: Record<string, unknown>): void {
    const hass = this._hass as (HassLike & { callService?: (...args: unknown[]) => unknown }) | undefined;
    if (typeof hass?.callService !== 'function') return;
    Promise.resolve(hass.callService(domain, service, data ?? {}, target)).catch(() => { /* помилку покаже сам HA */ });
  }

  private _runAction(n: NodeConfig, a?: ActionConfig): void {
    if (a?.action === 'none') return;
    if (a?.action === 'toggle') {
      const entityId = (a.entity as string | undefined) ?? n.entity;
      if (entityId) this._callService('homeassistant', 'toggle', { entity_id: entityId });
      return;
    }
    if (a?.action === 'perform-action' || a?.action === 'call-service') {
      const svc = String((a.action === 'call-service' ? (a.service ?? a.perform_action) : (a.perform_action ?? a.service)) ?? '');
      const [domain, service] = svc.split('.');
      if (domain && service) {
        const data = (a.data ?? a.service_data) as Record<string, unknown> | undefined;
        this._callService(domain, service, data, a.target as Record<string, unknown> | undefined);
      }
      return;
    }
    if (a?.action === 'navigate' && typeof a.navigation_path === 'string') {
      history.pushState(null, '', a.navigation_path);
      this._fire('location-changed', { replace: false });
      return;
    }
    if (a?.action === 'url' && typeof a.url_path === 'string') {
      window.open(a.url_path, '_blank');
      return;
    }
    // у відключенні тап відкриває сутність статусу: вона каже, відколи нема мережі
    const entityId = (a?.entity as string | undefined)
      ?? (this._snap?.outage[n.id] ? n.status?.entity : undefined) ?? (this._period ? n.energy?.in[0] : undefined) ?? n.entity ?? n.sum?.[0] ?? n.derived?.plus[0] ?? n.energy?.in[0];
    if (entityId) this._fire('hass-more-info', { entityId });
  }

  private _lineColor(c: ConnectionConfig, f: FlowState): string {
    if (!f.active) return c.colors.idle ?? 'var(--egc-idle-color)';
    const dirColor = f.from === c.from ? c.colors.forward : c.colors.reverse;
    return c.colors[f.kind as keyof typeof c.colors] ?? dirColor ?? `var(--egc-${f.kind}-color, var(--egc-flow-color))`;
  }

  // ---------- render ----------
  protected render(): TemplateResult | typeof nothing {
    if (this._error) {
      return html`<ha-card><div class="error" part="error">${this._error}</div></ha-card>`;
    }
    const g = this._visible;
    const L = this._layout;
    const snap = this._snap;
    if (!g || !L || !snap) return nothing;

    const { scale, offset } = this._fit(L.width);
    const routes = new Map<string, Route>(L.routes.map((r) => [r.connectionId, r]));

    return html`
      <ha-card part="card">
        ${this._renderHeader()}
        ${this._stacked ? this._renderStack(g, L, snap) : html`
        <div class="viewport" style=${styleMap({ height: `${Math.max(L.height, ...[...this._drawerH].map(([id, h]) => (L.boxes[id] ? this._drawerTop(id, L) + h : 0))) * scale}px` })}>
          <div class="canvas" style=${styleMap({ width: `${L.width}px`, height: `${L.height}px`, transform: `scale(${scale})`, left: `${offset}px` })}>
            <svg class="lines" width=${L.width} height=${L.height} viewBox="0 0 ${L.width} ${L.height}">
              ${g.connections.map((c) => this._renderConn(c, routes.get(c.id), snap.flows[c.id]))}
              ${this._fans.map((f) => this._renderFanLines(f, snap))}
            </svg>
            ${g.nodes.map((n) => this._renderNode(n, L, snap))}
            ${this._fans.map((f) => this._renderFanItems(f, snap))}
          </div>
        </div>
        ${this._listFans.map((f) => this._renderFanList(f, g, snap))}`}
        ${this._renderTariffs(this._stacked ? 1 : scale)}
      </ha-card>`;
  }

  /**
   * Під схемою, лише в режимі kWh: плитка вартості за період;
   * клік по ній відкриває праворуч деталі (економія, ціни), якщо є що показати.
   */
  private _renderTariffs(scale: number) {
    // текст під схемою росте разом із нею, але не меншає і не більше ніж у 1.5 раза
    const style = styleMap({ '--egc-ui-scale': String(Math.round(Math.min(1.5, Math.max(1, scale)) * 100) / 100) });
    const cfg = this._graph?.tariffs;
    const hass = this._hass;
    if (!cfg || !hass) return nothing;
    const lang = cardLang(hass);
    if (!this._period) return nothing;
    const s = tariffSummary(cfg, hass, this._energyData);
    const prices = tariffPrices(cfg, hass);
    const hasDetails = s.savings.length > 0 || prices.length > 0;
    const open = hasDetails && this._tariffOpen;
    const space = this._graph?.format.unit_space;
    const body = html`
      <span class="t-title">
        <span>${cardText(lang, 'cost')}${s.since !== undefined ? ` · ${cardText(lang, 'since')} ${shortDate(s.since)}` : ''}</span>
        ${hasDetails ? html`<span class="t-chevron" aria-hidden="true">${open ? '‹' : '›'}</span>` : nothing}
      </span>
      <strong data-total>${formatMoney(s.total, s.unit)}</strong>
      <span class="t-bar">${s.total ? s.rows.map((r) => html`<i style=${styleMap({ width: `${r.share * 100}%`, background: r.color })}></i>`) : nothing}</span>
      ${s.rows.map((r) => html`
        <span class="t-row" data-tariff><i style=${styleMap({ background: r.color })}></i>${[
          r.label, ...(r.kwh !== undefined ? [formatEnergy(r.kwh, space)] : []), formatMoney(r.cost, s.unit),
        ].join(' · ')}</span>`)}`;
    return html`
      <div class="egc-tariffs" part="tariffs" style=${style}>
        <div class="t-grid">
          ${hasDetails ? html`
            <button type="button" class="t-tile" part="tariff-cost" aria-expanded=${open}
                    @click=${() => { this._tariffOpen = !this._tariffOpen; }}>${body}</button>`
            : html`<div class="t-tile" part="tariff-cost">${body}</div>`}
          ${open ? html`
            <div class="t-tile t-details" part="tariff-details">
              ${s.savings.length ? html`
                <span class="t-title">${cardText(lang, 'savings')}</span>
                ${s.savings.map((x) => html`
                  <span class="t-line" data-saving><span>${x.label}</span><b>${formatMoney(x.value, x.unit)}</b></span>`)}` : nothing}
              ${prices.length ? html`
                <span class="t-title">${cardText(lang, 'prices')}</span>
                ${prices.map((p) => html`
                  <span class="t-line price" data-price data-current=${p.current ? '' : nothing}>
                    <span><i style=${styleMap({ background: p.color })}></i>${p.label}${p.current ? ` · ${cardText(lang, 'now')}` : ''}</span><span>${p.text}</span>
                  </span>`)}` : nothing}
            </div>` : nothing}
        </div>
      </div>`;
  }

  /** Масштаб полотна і відступ зліва. Без `max_width` схема лише зменшується і стоїть зліва, як завжди. */
  private _fit(width: number): { scale: number; offset: number } {
    if (this._avail <= 0) return { scale: 1, offset: 0 };
    const inner = this._avail - 24;
    const mw = this._graph?.max_width;
    if (mw === undefined) return { scale: Math.min(1, inner / width), offset: 0 };
    const scale = Math.min(inner, mw === 'full' ? Infinity : mw) / width;
    return { scale, offset: Math.max(0, (inner - width * scale) / 2) };
  }

  /** Рядок «72% · заряд» і смужка заряду; колір за станом: заряд, розряд, низький SoC. */
  private _renderSoc(n: NodeConfig, soc: Snapshot['soc'][string] | undefined, outage: boolean) {
    if (!soc || soc.percent == null || outage) return nothing;
    const lang = cardLang(this._hass);
    const word = soc.mode === 'charge' ? cardText(lang, 'charge')
      : soc.mode === 'discharge' ? cardText(lang, 'discharge') : '';
    const low = soc.percent <= (n.soc?.low ?? 20) && soc.mode !== 'charge';
    return html`
      <div class="soc" part="soc" data-state=${low ? 'low' : soc.mode}>
        <div class="soc-text">${Math.round(soc.percent)}%${word ? ` · ${word}` : ''}</div>
        <div class="soc-bar"><i style=${styleMap({ width: `${soc.percent}%` })}></i></div>
      </div>`;
  }

  // ---------- кілька джерел у вузлі (sources) ----------
  private _srcColor(it: SourceValue, i: number): string {
    if (it.color) return it.color;
    if (i === 0) return 'var(--egc-node-color)';
    const k = (i - 1) % SRC_COLORS.length;
    return `var(--egc-source-color-${k}, ${SRC_COLORS[k]})`;
  }

  /** Кільце часток навколо іконки вузла. */
  private _renderSourceRing(n: NodeConfig, items: SourceValue[]) {
    const gap = items.filter((it) => it.share > 0).length > 1 ? 2.5 : 0;
    let start = 0;
    return html`
      <span class="src-ring" part="source-ring">
        <svg viewBox="0 0 44 44" aria-hidden="true">
          <circle class="track" cx="22" cy="22" r="19"></circle>
          ${items.map((it, i) => {
            const len = it.share * 100;
            const offset = -start;
            start += len;
            return len > 0 ? svg`<circle class="seg" cx="22" cy="22" r="19" pathLength="100"
              style=${styleMap({ stroke: this._srcColor(it, i) })}
              stroke-dasharray=${`${Math.max(0.1, len - gap)} 100`} stroke-dashoffset=${offset}></circle>` : nothing;
          })}
        </svg>
        <ha-icon .icon=${n.icon ?? DEFAULT_ICONS[n.type]}></ha-icon>
      </span>`;
  }

  /** Легенда кільця або рядки зі смужками. Смужка: SoC джерела, якщо він заданий, інакше його частка. */
  private _renderSources(n: NodeConfig, items: SourceValue[]) {
    const ring = n.sources?.mode === 'ring';
    return html`
      <div class="src-list" part="sources" data-mode=${n.sources!.mode}>
        ${items.map((it, i) => {
          const w = it.watts != null && !SIGNED.has(n.type) ? Math.abs(it.watts) : it.watts;
          const v = joinUnit(formatPower(w, this._fmt()), this._graph?.format.unit_space);
          const name = it.soc != null ? `${it.label} · ${Math.round(it.soc)}%` : it.label;
          const pct = it.soc ?? it.share * 100;
          return html`
            <div class="src-item" part="source" style=${styleMap({ '--egc-src-color': this._srcColor(it, i) })}
                 data-entity=${it.entity} data-state=${it.watts == null ? 'unavailable' : 'ok'}
                 @pointerdown=${(e: Event) => e.stopPropagation()}
                 @click=${(e: Event) => { e.stopPropagation(); this._fire('hass-more-info', { entityId: it.entity }); }}>
              ${ring ? html`<i class="src-dot"></i>` : nothing}
              <span class="name" title=${name}>${name}</span>
              <span class="val">${v}</span>
              ${ring ? nothing : html`<div class="src-bar"><i style=${styleMap({ width: `${pct}%` })}></i></div>`}
            </div>`;
        })}
      </div>`;
  }

  private _renderConn(c: ConnectionConfig, route: Route | undefined, f: FlowState | undefined) {
    if (!route || !f) return nothing;
    const mode = c.style.curve ?? this._graph?.lines ?? 'orthogonal';
    const d = linePath(route, mode);
    const state = f.unavailable ? 'unavailable' : f.active ? 'active' : 'idle';
    const cfg = this._motionCfg();
    const ratio = Math.min(1, f.power / cfg.max_power);
    const m = flowMotion(f.power, polylineLength(route.points), cfg, {
      dots: typeof c.animation.particles === 'number' ? c.animation.particles : undefined,
      seconds: typeof c.animation.speed === 'number' ? c.animation.speed : undefined,
    });
    const animOn = f.active && m.animate && c.animation.enabled && (this._graph?.animation.enabled ?? true);
    const width = c.style.width === 'scaled' ? 2 + 3 * ratio : undefined;
    const styles: Record<string, string> = {
      '--egc-line-color': this._lineColor(c, f),
      ...this._motionVars(m),
    };
    if (width) styles['--egc-flow-width'] = `${width.toFixed(1)}px`;
    Object.assign(styles, this._zeroVars(state));
    const mid = f.active && c.show_value ? labelPoint(route, mode) : null;
    const lines = this._snap?.energy?.lines;
    const text = lines ? this._energyText(lines[c.id] ?? null) : joinUnit(formatPower(f.power, this._fmt()), this._graph?.format.unit_space);

    return svg`
      <g class="egc-conn" part="connection" data-id=${c.id} data-state=${state}
         data-kind=${f.kind} data-anim=${animOn ? 'on' : 'off'} data-zero=${this._zeroMode(state)}
         data-dir=${f.from === c.from ? 'fwd' : 'rev'} style=${styleMap(styles)}>
        <path class="base" d=${d} stroke-dasharray=${c.style.dash ?? nothing}></path>
        ${f.active ? svg`<path class="flow" d=${d} pathLength="100"></path>` : nothing}
        ${mid ? svg`<text x=${mid.x} y=${mid.y - 5}>${text}</text>` : nothing}
      </g>`;
  }

  /** Режим відображення лінії без потоку; для активних і недоступних атрибут не ставиться. */
  private _zeroMode(state: string) {
    return state === 'idle' && this._graph ? this._graph.display_zero_lines.mode : nothing;
  }

  private _zeroVars(state: string): Record<string, string> {
    if (state !== 'idle' || !this._graph) return {};
    const s = zeroLineStyle(this._graph.display_zero_lines);
    const vars: Record<string, string> = {};
    if (s.opacity !== undefined) vars['--egc-zero-opacity'] = String(s.opacity);
    if (s.color) vars['--egc-zero-color'] = s.color;
    return vars;
  }

  /** Налаштування чисел картки плюс перевизначення вузла. */
  private _fmt(extra: FormatOptions = {}): FormatOptions {
    return { ...(this._graph?.format ?? {}), ...extra };
  }

  /** Параметри руху з конфігу; `max_power` може братися зі стану сутності (Вт або кВт). */
  private _motionCfg(): MotionConfig {
    const a = this._graph?.animation;
    let maxPower = a?.max_power ?? 5000;
    if (a?.max_power_entity && this._hass) {
      const w = readWatts(this._hass, a.max_power_entity);
      if (w != null && w > 0) maxPower = w;
    }
    return {
      min_power: a?.min_power ?? 10, max_power: maxPower, max_dots: a?.max_dots ?? 5,
      slowest: a?.slowest ?? 5, fastest: a?.fastest ?? 1.8, scale: a?.scale ?? 'log',
    };
  }

  private _motionVars(m: { period: number; gap: number }): Record<string, string> {
    return {
      '--egc-flow-duration': `${m.period.toFixed(2)}s`,
      '--egc-dash-gap': `${m.gap.toFixed(3)}`,
      '--egc-dash-gap-neg': `${(-m.gap).toFixed(3)}`,
    };
  }

  // ---------- віяло споживачів (breakdown.mode: fan) ----------
  private _fanColor(it: BreakdownItem, i: number, color?: string): string {
    if (color) return color;
    if (it.remainder) return 'var(--egc-idle-color)';
    return `var(--egc-fan-color-${i % FAN_COLORS.length}, ${FAN_COLORS[i % FAN_COLORS.length]})`;
  }

  /** Іконка споживача з кільцем частки (якщо ввімкнено) та два рядки тексту. */
  private _renderRichItem(n: NodeConfig, it: BreakdownItem) {
    const pct = Math.max(0, Math.min(100, it.percent ?? 0));
    const show = n.breakdown.show;
    const name = `${it.label}${show.includes('status') && it.status ? ` · ${it.status}` : ''}`;
    return html`
      <span class="fi-icon" data-ring=${it.ring ? '' : nothing}>
        ${it.ring ? html`
          <svg class="fi-ring" viewBox="0 0 34 34" aria-hidden="true">
            <circle class="track" cx="17" cy="17" r="15"></circle>
            ${pct > 0 ? svg`<circle class="share" cx="17" cy="17" r="15" pathLength="100" stroke-dasharray=${`${pct} 100`}></circle>` : nothing}
          </svg>` : nothing}
        ${it.remainder ? html`<i class="fi-dot"></i>` : html`<ha-icon .icon=${it.icon ?? 'mdi:circle-medium'}></ha-icon>`}
      </span>
      <span class="fi-text">
        <span class="fi-name" title=${name}>${name}</span>
        <span class="fi-line">
          ${show.includes('value') ? html`<span class="fi-val">${this._itemValue(it)}</span>` : nothing}
          ${it.extra ? html`<span class="fi-extra" title=${it.extra}>${it.extra}</span>` : nothing}
        </span>
      </span>`;
  }

  private _fanState(w: number | null): 'unavailable' | 'active' | 'idle' {
    return w == null ? 'unavailable' : Math.abs(w) >= 0.5 ? 'active' : 'idle';
  }

  private _renderFanLines(f: FanPlacement, snap: Snapshot) {
    const n = this._graph?.nodes.find((x) => x.id === f.nodeId);
    const bd = snap.breakdowns[f.nodeId];
    if (!n || !bd) return nothing;
    const cfg = this._motionCfg();
    const animAll = this._graph?.animation.enabled ?? true;
    const mode = this._graph?.lines ?? 'orthogonal';
    return svg`
      ${bd.items.map((it, i) => {
        const state = this._fanState(it.watts);
        const color = this._fanColor(it, i, n.children.find((c) => c.entity === it.entity)?.color);
        const m = flowMotion(Math.abs(it.watts ?? 0), fanPathLength(f, i, mode), cfg);
        const styles = { '--egc-line-color': color, ...this._motionVars(m) };
        const d = fanPath(f, i, mode);
        return svg`
          <g class="egc-conn" part="connection" data-id=${`${f.nodeId}#fan${i}`} data-fan=${f.nodeId}
             data-state=${state} data-kind="consumption" data-anim=${state === 'active' && m.animate && animAll ? 'on' : 'off'}
             data-zero=${this._zeroMode(state)}
             data-dir="fwd" style=${styleMap({ ...styles, ...this._zeroVars(state) })}>
            <path class="base" d=${d}></path>
            ${state === 'active' ? svg`<path class="flow" d=${d} pathLength="100"></path>` : nothing}
          </g>`;
      })}
      <circle class="egc-fan-hub" cx=${f.hub.x} cy=${f.hub.y} r="3.5"></circle>`;
  }

  /** Ті самі споживачі, що у віялі, але звичайним списком під схемою (вузький екран). */
  private _renderFanList(f: FanRequest, g: Graph, snap: Snapshot) {
    const n = g.nodes.find((x) => x.id === f.nodeId);
    const bd = snap.breakdowns[f.nodeId];
    if (!n || !bd) return nothing;
    return html`
      <div class="egc-fan-list" part="fan-list" data-node=${f.nodeId}>
        ${this._listFans.length > 1 ? html`<div class="fl-title">${n.label ?? prettify(n.id)}</div>` : nothing}
        ${bd.items.map((it, i) => {
          const color = this._fanColor(it, i, n.children.find((c) => c.entity === it.entity)?.color);
          return html`
            <div class="egc-fan-item" part="fan-item" style=${styleMap({ '--egc-fan-item-color': color })}
                 data-node=${f.nodeId} data-side="list" data-rich=${f.rich ? '' : nothing}
                 data-state=${this._fanState(it.watts)} data-rest=${it.remainder ? '' : nothing}
                 data-clickable=${it.entity ? '' : nothing}
                 @click=${() => { if (it.entity) this._fire('hass-more-info', { entityId: it.entity }); }}>
              ${f.rich ? this._renderRichItem(n, it) : html`
                <span class="fi-icon">${it.remainder
                  ? html`<i class="fi-dot"></i>`
                  : html`<ha-icon .icon=${it.icon ?? 'mdi:circle-medium'}></ha-icon>`}</span>
                <span class="fi-name" title=${it.label}>${it.label}${n.breakdown.show.includes('status') && it.status ? ` · ${it.status}` : ''}</span>
                <span class="fi-val">${this._itemValue(it)}</span>`}
            </div>`;
        })}
      </div>`;
  }

  private _renderFanItems(f: FanPlacement, snap: Snapshot) {
    const n = this._graph?.nodes.find((x) => x.id === f.nodeId);
    const bd = snap.breakdowns[f.nodeId];
    if (!n || !bd) return nothing;
    const showStatus = n.breakdown.show.includes('status');
    const valW = f.rich ? undefined : this._fanValueWidth(bd.items);
    return html`${bd.items.map((it, i) => {
      const b = fanItemBox(f.side, f.anchors[i], f.rich, f.textW);
      const color = this._fanColor(it, i, n.children.find((c) => c.entity === it.entity)?.color);
      const style = {
        left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, '--egc-fan-item-color': color,
        ...(valW ? { '--egc-fan-val-w': `${valW}px` } : {}),
      };
      return html`
        <div class="egc-fan-item" part="fan-item" style=${styleMap(style)} data-rich=${f.rich ? '' : nothing}
             data-node=${f.nodeId} data-side=${f.side} data-state=${this._fanState(it.watts)}
             data-rest=${it.remainder ? '' : nothing} data-clickable=${it.entity ? '' : nothing}
             data-novalue=${bd.items.every((x) => this._itemValue(x) === '') ? '' : nothing}
             @click=${() => { if (it.entity) this._fire('hass-more-info', { entityId: it.entity }); }}>
          ${f.rich ? this._renderRichItem(n, it) : html`
          <span class="fi-icon">${it.remainder
            ? html`<i class="fi-dot"></i>`
            : html`<ha-icon .icon=${it.icon ?? 'mdi:circle-medium'}></ha-icon>`}</span>
          <span class="fi-name" title=${it.label}>${it.label}${showStatus && it.status ? ` · ${it.status}` : ''}</span>
          <span class="fi-val">${this._itemValue(it)}</span>`}
        </div>`;
    })}`;
  }

  /** Спільне для вузла на схемі та картки в колонці: стан, значення, джерела, список споживачів. */
  private _nodeParts(n: NodeConfig, snap: Snapshot) {
    const w = snap.nodeWatts[n.id];
    const shown = w != null && !SIGNED.has(n.type) ? Math.abs(w) : w;
    const hasValue = !!n.entity || !!n.sum || !!n.sources || !!n.derived;
    const v = formatPower(hasValue ? shown : null, this._fmt({ unit: n.unit, decimals: n.decimals }));
    // за період мережа показує kWh і під час відключення, а текст відключення стає окремим рядком
    const outage = !snap.energy && snap.outage[n.id] === true;
    const sources = outage || snap.energy ? undefined : snap.sources[n.id];
    const energy = snap.energy?.nodes[n.id];
    const ring = sources && n.sources?.mode === 'ring' ? sources : undefined;
    const state = outage ? 'outage'
      : snap.energy ? (!n.energy ? 'virtual' : energy?.in == null ? 'unavailable' : energy.in || energy.out ? 'active' : 'idle')
      : !hasValue ? 'virtual' : w == null ? 'unavailable' : Math.abs(w) >= 0.5 ? 'active' : 'idle';
    const lang = cardLang(this._hass);
    const outageText = n.status?.label
      ?? cardText(lang, n.type === 'grid' || n.type === 'meter' ? 'no_grid' : 'offline');
    const badge = snap.energy ? ((n.energy?.in.length ?? 0) > 1 || (n.energy?.out?.length ?? 0) > 1 ? 'Σ' : '') : n.derived ? '≈' : n.sum || (!n.entity && n.sources) ? 'Σ' : n.kind === 'calculated' ? 'ƒ' : n.kind === 'virtual' ? '○' : '';
    const badgeTitle = snap.energy && n.energy ? [...n.energy.in, ...(n.energy.out ?? [])].join(', ') : n.derived
      ? `${n.derived.plus.join(' + ')}${n.derived.minus.map((e) => ` − ${e}`).join('')}`
      : n.kind;
    // вузол без лічильника в режимі kWh значення не має зовсім; «—» лише коли лічильник є, а даних немає
    const value = snap.energy ? (n.energy ? this._renderEnergyValue(energy) : nothing)
      : outage
      ? html`<div class="value outage" part="value">${outageText}</div>`
      : html`<div class="value" part="value">${v.value}${v.unit ? html`<small>${v.unit}</small>` : nothing}</div>`;
    const bd = snap.breakdowns[n.id];
    const open = this._isOpen(n);
    const colors: Record<string, string> = {};
    if (n.color) colors['--egc-node-color'] = n.color;
    const zl = this._graph?.display_zero_lines;
    if (zl?.grey_out_nodes && state === 'idle') colors['--egc-node-color'] = zl.grey_color ?? 'var(--egc-idle-color)';

    const rows = (): TemplateResult => html`
      <div class="bd-list" part="breakdown">
        ${bd.items.map((it, i) => {
          if (isRich(bd.items)) {
            const color = this._fanColor(it, i, n.children.find((c) => c.entity === it.entity)?.color);
            return html`
              <div class="bd-rich" data-remainder=${it.remainder ? '' : nothing}
                   style=${styleMap({ '--egc-fan-item-color': color })}>${this._renderRichItem(n, it)}</div>`;
          }
          const show = n.breakdown.show;
          return html`
            <div class="bd-row" data-remainder=${it.remainder ? '' : nothing}>
              <span class="name">${it.label}${show.includes('status') && it.status ? ` · ${it.status}` : ''}</span>
              <span class="val">${show.includes('value') ? this._itemValue(it) : ''}</span>
              <span class="pct">${show.includes('percent') ? formatPercent(it.percent) : ''}</span>
              ${show.includes('bar') && it.percent != null
                ? html`<div class="bd-bar"><i style=${styleMap({ width: `${Math.max(0, Math.min(100, it.percent))}%` })}></i></div>`
                : nothing}
            </div>`;
        })}
      </div>`;

    return { state, outage, outageText, sources, ring, value, badge, badgeTitle, bd, open, colors, rows };
  }

  /** Вузький екран: вузли колонкою карток на всю ширину, без ліній і масштабування. */
  private _renderStack(g: Graph, L: LayoutResult, snap: Snapshot) {
    return html`
      <div class="egc-stack" part="stack">
        ${stackOrder(g.nodes, g.connections, L.boxes).map((n) => this._renderStackNode(n, g, snap))}
      </div>`;
  }

  private _renderStackNode(n: NodeConfig, g: Graph, snap: Snapshot) {
    const { state, outage, outageText, sources, ring, value, badge, badgeTitle, bd, open, colors, rows } = this._nodeParts(n, snap);
    const mode = n.breakdown.mode;
    const stop = (e: Event) => e.stopPropagation();
    const badges = snap.badges[n.id] ?? [];
    return html`
      <div class="egc-card-node" part="stack-node" style=${styleMap(colors)}
           data-id=${n.id} data-type=${n.type} data-kind=${n.kind} data-state=${state}
           data-outage=${snap.outage[n.id] ? '' : nothing}
           @click=${() => this._tap(n)}
           @pointerdown=${() => this._pressStart(n)}
           @pointerup=${() => this._pressEnd()}
           @pointerleave=${() => this._pressEnd()}
           @pointercancel=${() => this._pressEnd()}>
        <div class="sn-top">
          ${ring ? this._renderSourceRing(n, ring)
            : html`<span class="sn-icon"><ha-icon .icon=${n.icon ?? DEFAULT_ICONS[n.type]}></ha-icon></span>`}
          <div class="sn-main">
            <div class="head">
              <span class="label" part="label">${n.label ?? prettify(n.id)}</span>
              ${badge ? html`<span class="badge" part="badge" title=${badgeTitle}>${badge}</span>` : nothing}
            </div>
            ${badges.length ? html`
              <div class="sn-badges" part="badges">
                ${badges.map((bg) => html`
                  <span class="egc-badge" part="status-badge" title=${bg.label ?? bg.text}
                        style=${styleMap(bg.color ? { '--egc-badge-color': bg.color } : {})}>
                    <ha-icon .icon=${bg.icon}></ha-icon>${bg.label ? html`<span>${bg.label}</span>` : nothing}
                  </span>`)}
              </div>` : nothing}
            ${this._renderSecondary(n, snap)}
          </div>
          <div class="sn-value">${value}</div>
        </div>
        ${snap.energy && snap.outage[n.id] ? html`<div class="value outage" part="outage">${outageText}</div>` : nothing}
        ${snap.energy ? nothing : this._renderSoc(n, snap.soc[n.id], outage)}
        ${sources ? this._renderSources(n, sources) : nothing}
        ${!bd.items.length ? nothing : mode === 'fan' ? html`
          <div class="sn-fan" @click=${stop} @pointerdown=${stop}>
            ${this._renderFanList({ nodeId: n.id, rich: isRich(bd.items) } as FanRequest, g, snap)}
          </div>` : html`
          ${mode === 'always' ? nothing : html`
            <div class="bd-toggle" part="breakdown-toggle" @pointerdown=${stop} @click=${(e: Event) => this._toggle(n, e)}>
              <span>${bd.items.length}${bd.truncated ? `+${bd.truncated}` : ''} ${open ? '▾' : '▸'}</span>
            </div>`}
          ${open ? rows() : nothing}`}
      </div>`;
  }

  private _renderSecondary(n: NodeConfig, snap: Snapshot) {
    return (snap.secondary[n.id] ?? []).map((s) => html`
      <div class="secondary" part="secondary">
        ${s.icon ? html`<ha-icon .icon=${s.icon}></ha-icon>` : nothing}
        <span>${s.label ? `${s.label}: ` : ''}${s.text}${s.unit ? ` ${s.unit}` : ''}</span>
      </div>`);
  }

  private _renderNode(n: NodeConfig, L: LayoutResult, snap: Snapshot) {
    const b = L.boxes[n.id];
    if (!b) return nothing;
    const { state, outage, outageText, sources, ring, value, badge, badgeTitle, bd, open, colors, rows } = this._nodeParts(n, snap);
    const head = html`
      <div class="head">
        ${ring ? nothing : html`<ha-icon .icon=${n.icon ?? DEFAULT_ICONS[n.type]}></ha-icon>`}
        <span class="label" part="label">${n.label ?? prettify(n.id)}</span>
        ${badge ? html`<span class="badge" part="badge" title=${badgeTitle}>${badge}</span>` : nothing}
      </div>`;
    const style: Record<string, string> = {
      left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, ...colors,
    };
    const drawer = n.breakdown.mode === 'drawer' && open && bd.items.length > 0;
    return html`
      ${drawer ? html`
        <div class="egc-drawer" part="drawer" data-for=${n.id}
             style=${styleMap({ left: `${b.x}px`, top: `${this._drawerTop(n.id, L)}px`, width: `${b.w}px` })}>
          ${rows()}
        </div>` : nothing}
      ${(snap.badges[n.id] ?? []).length ? html`
        <!-- поза вузлом: плашка виступає над рамкою, а вузол має overflow: hidden -->
        <div class="egc-badges" part="badges" data-for=${n.id}
             style=${styleMap({ left: `${b.x + b.w - 6}px`, top: `${b.y - 9}px` })}>
          ${snap.badges[n.id].map((bg) => html`
            <span class="egc-badge" part="status-badge" title=${bg.label ?? bg.text}
                  style=${styleMap(bg.color ? { '--egc-badge-color': bg.color } : {})}>
              <ha-icon .icon=${bg.icon}></ha-icon>${bg.label ? html`<span>${bg.label}</span>` : nothing}
            </span>`)}
        </div>` : nothing}
      <div class="egc-node" part="node" style=${styleMap(style)}
           data-id=${n.id} data-type=${n.type} data-kind=${n.kind} data-state=${state}
           data-outage=${snap.outage[n.id] ? '' : nothing}
           @click=${() => this._tap(n)}
           @pointerdown=${() => this._pressStart(n)}
           @pointerup=${() => this._pressEnd()}
           @pointerleave=${() => this._pressEnd()}
           @pointercancel=${() => this._pressEnd()}>
        ${ring
          ? html`<div class="src-top">${this._renderSourceRing(n, ring)}<div class="src-main">${head}${value}</div></div>`
          : html`${head}${value}`}
        ${snap.energy && snap.outage[n.id] ? html`<div class="value outage" part="outage">${outageText}</div>` : nothing}
        ${snap.energy ? nothing : this._renderSoc(n, snap.soc[n.id], outage)}
        ${sources ? this._renderSources(n, sources) : nothing}
        ${this._renderSecondary(n, snap)}
        ${bd.items.length && n.breakdown.mode !== 'fan' ? html`
          ${n.breakdown.mode === 'always' ? nothing : html`
            <div class="bd-toggle" part="breakdown-toggle" @click=${(e: Event) => this._toggle(n, e)}>
              <span>${bd.items.length}${bd.truncated ? `+${bd.truncated}` : ''} ${open ? '▾' : '▸'}</span>
            </div>`}
          ${open && n.breakdown.mode !== 'drawer' ? rows() : nothing}` : nothing}
      </div>`;
  }
}

/** Споживачі показуються дворядково, якщо хоч в одного є кільце або додаткові значення. */
const isRich = (items: BreakdownItem[]) => items.some((it) => it.ring || it.extra);

const shortDate = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const prettify = (id: string) => id.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
