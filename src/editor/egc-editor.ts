import { LitElement, css, html, nothing, type TemplateResult } from 'lit';
import { listLayouts } from '../layout';
import {
  addChild, addConnection, addListItem, addNode, addSource, removeSource, setSourcesMode, sourceForm, sourceItems, updateSource, applyConnectionForm, applyGeneral, applyNodeForm, applyTemplate,
  childForm, configWarnings, connectionToForm, generalToForm, listItemForm, listItems, nodeToForm, removeChild,
  removeConnection, removeListItem, removeNode, renameNode, updateChild, updateListItem, type ListKey, type Raw,
  addTariffItem, applyTariffGeneral, removeTariffItem, tariffGeneralForm, tariffItemForm, tariffList, updateTariffItem, type TariffList,
} from './config-ops';
import {
  badgeSchema, childSchema, connectionSchema, generalSchema, helperFor, labelFor, langOf, newNodeSchema, nodeSchema,
  secondarySchema, sourceSchema, sourcesModeSchema, tariffGeneralSchema, tariffItemSchema, templateSchema, ui,
} from './schema';
import { TEMPLATES } from './templates';
import { normalizeConfig } from '../core/normalize';
import { problemText } from './problems';

/** Чому картка не прийме цей конфіг; undefined, якщо прийме. */
function problemOf(config: Raw): string | undefined {
  try { normalizeConfig(config); return undefined; } catch (e) { return (e as Error).message; }
}

type Tab = 'general' | 'nodes' | 'connections';

export class EnergyGraphCardEditor extends LitElement {
  static properties = {
    hass: { attribute: false },
    _config: { state: true },
    _tab: { state: true },
    _newNode: { state: true },
    _draftChild: { state: true },
    _draftItem: { state: true },
    _draftSource: { state: true },
    _draftTariff: { state: true },
    _draftId: { state: true },
    _template: { state: true },
    _error: { state: true },
    _pending: { state: true },
  };

  static styles = css`
    :host { display: block; }
    .tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--divider-color); margin-bottom: 12px; }
    .tabs button { background: none; border: none; padding: 8px 14px; cursor: pointer; color: var(--secondary-text-color);
      font: inherit; border-bottom: 2px solid transparent; }
    .tabs button[aria-selected="true"] { color: var(--primary-color); border-bottom-color: var(--primary-color); }
    details { border: 1px solid var(--divider-color); border-radius: 8px; margin-bottom: 8px; padding: 0 12px; }
    summary { cursor: pointer; padding: 10px 0; display: flex; justify-content: space-between; align-items: center; }
    summary .id { color: var(--secondary-text-color); font-size: .85em; margin-left: 6px; }
    .row { display: flex; gap: 8px; align-items: flex-start; }
    .row ha-form { flex: 1; }
    .btn { border: 1px solid var(--divider-color); background: none; color: var(--primary-text-color);
      border-radius: 8px; padding: 6px 12px; cursor: pointer; font: inherit; }
    .btn.danger { color: var(--error-color); }
    .btn.primary { background: var(--primary-color); color: var(--text-primary-color, #fff); border-color: transparent; }
    .section { margin: 8px 0 12px; }
    .section h4 { margin: 8px 0; font-weight: 500; color: var(--secondary-text-color); }
    .error { color: var(--error-color); margin: 8px 0; font-size: .9em; }
    .pending { border: 1px solid var(--error-color, #db4437); border-radius: 8px; padding: 8px 12px; margin-bottom: 12px;
      font-size: .9em; white-space: pre-line; position: sticky; top: 0; z-index: 2; background: var(--card-background-color, #fff); }
    .hint { color: var(--secondary-text-color); font-size: .9em; padding: 8px 0; }
    .warnings { border: 1px solid var(--warning-color, #ff9800); border-radius: 8px; padding: 0 12px 4px; margin-bottom: 12px; }
    .warnings ul { margin: 0; padding-left: 18px; font-size: .9em; }
    .warn { color: var(--warning-color, #ff9800); }
  `;

  declare hass?: { language?: string };
  declare _config: Raw;
  declare _tab: Tab;
  declare _newNode: { id: string; type: string };
  declare _draftChild?: { nodeId: string; data: Raw };
  declare _draftItem?: { nodeId: string; key: ListKey; data: Raw };
  declare _draftSource?: { nodeId: string; data: Raw };
  declare _draftTariff?: { key: TariffList; data: Raw };
  declare _template: string;
  declare _draftId?: { nodeId: string; value: string };
  declare _error?: string;
  /** чому поточні зміни ще не віддані в HA; `_config` при цьому вже містить їх, `_saved` ні */
  declare _pending?: string;
  private _saved: Raw = {};

  constructor() {
    super();
    this._config = {};
    this._tab = 'general';
    this._newNode = { id: '', type: 'custom' };
    this._template = TEMPLATES[0].id;
  }

  setConfig(config: Raw): void {
    this._config = config ?? {};
    this._saved = this._config;
    this._pending = undefined;
  }

  private get _lang() { return langOf(this.hass); }
  private _label = (s: { name: string; scope?: string }) => labelFor(this._lang, s.name, s.scope);
  private _helper = (s: { name: string; scope?: string }) => helperFor(this._lang, s.name, s.scope);

  private _emit(config: Raw): void {
    this._config = config;
    this._error = undefined;
    // Робочий конфіг не підміняємо зламаним: багато полів заповнюються у два кроки (дія, потім її сутність).
    // Якщо ж конфіг був невалідний і до цього (збирають з нуля, лагодять YAML), не заважаємо.
    const problem = problemOf(config);
    if (problem && !problemOf(this._saved)) { this._pending = problem; return; }
    this._pending = undefined;
    this._saved = config;
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config }, bubbles: true, composed: true }));
  }

  private _try(fn: () => Raw): void {
    try { this._emit(fn()); } catch (e) { this._error = problemText(this._lang, (e as Error).message); }
  }

  protected render(): TemplateResult {
    const t = (k: string) => ui(this._lang, k);
    const tabs: Tab[] = ['general', 'nodes', 'connections'];
    return html`
      ${this._pending ? html`
        <div class="pending" role="alert" data-pending>
          <b>${t('not_saved')}</b> ${problemText(this._lang, this._pending)}
        </div>` : nothing}
      <div class="tabs" role="tablist">
        ${tabs.map((id) => html`
          <button role="tab" aria-selected=${this._tab === id} @click=${() => { this._tab = id; }}>${t(id)}</button>`)}
      </div>
      ${this._tab === 'general' ? this._general() : nothing}
      ${this._tab === 'nodes' ? this._nodes() : nothing}
      ${this._tab === 'connections' ? this._connections() : nothing}
      ${this._error ? html`<div class="error">${this._error}</div>` : nothing}`;
  }

  private _form(data: Raw, schema: unknown[], onChange: (v: Raw) => void, cls = '') {
    return html`<ha-form class=${cls} .hass=${this.hass} .data=${data} .schema=${schema}
      .computeLabel=${this._label} .computeHelper=${this._helper} @value-changed=${(e: CustomEvent) => { e.stopPropagation(); onChange(e.detail.value); }}></ha-form>`;
  }

  private _general() {
    const t = (k: string) => ui(this._lang, k);
    return html`
      ${this._form(
        generalToForm(this._config), generalSchema(listLayouts(), this._lang),
        (v) => this._try(() => applyGeneral(this._config, v)),
      )}
      <details data-tariffs>
        <summary>${t('tariffs')}</summary>
        <div class="hint">${t('tariffs_hint')}</div>
        ${this._form(tariffGeneralForm(this._config), tariffGeneralSchema(),
          (v) => this._try(() => applyTariffGeneral(this._config, v)))}
        ${this._tariffSection('items')}
        ${this._tariffSection('savings')}
      </details>`;
  }

  /** Список тарифів або економії; чернетка стає рядком, щойно обрано лічильник. */
  private _tariffSection(key: TariffList) {
    const t = (k: string) => ui(this._lang, k);
    const draft = this._draftTariff?.key === key ? this._draftTariff : undefined;
    const schema = tariffItemSchema(key);
    return html`
      <div class="section" data-tariff-list=${key}>
        <h4>${t(`tariff_${key}`)}</h4>
        ${tariffList(this._config, key).map((it, i) => html`
          <div class="row" data-tariff-item=${i}>
            ${this._form(tariffItemForm(key, it), schema, (v) => this._try(() => updateTariffItem(this._config, key, i, v)))}
            <button class="btn danger" data-action="remove-tariff" @click=${() =>
              this._try(() => removeTariffItem(this._config, key, i))}>${t('remove')}</button>
          </div>`)}
        ${draft ? html`
          <div class="row" data-draft-tariff>
            ${this._form(draft.data, schema, (v) => {
              if (key === 'items' ? v.cost?.length : v.entity) {
                this._draftTariff = undefined;
                this._try(() => addTariffItem(this._config, key, v));
              } else {
                this._draftTariff = { key, data: v };
              }
            })}
          </div>` : html`
          <button class="btn" data-action="add-tariff" @click=${() => {
            this._draftTariff = { key, data: tariffItemForm(key, {}) };
          }}>${t('add_item')}</button>`}
      </div>`;
  }

  private _nodes() {
    const t = (k: string) => ui(this._lang, k);
    const entities: Raw = this._config.entities ?? {};
    const ids = Object.keys(entities);
    const warnings = configWarnings(this._config);
    const tplIds = TEMPLATES.map((x) => x.id);
    return html`
      ${ids.length === 0 ? html`<div class="hint">${t('empty_nodes')}</div>` : nothing}
      ${warnings.length ? html`
        <div class="warnings" data-warnings>
          <h4>${t('warnings')}</h4>
          <ul>${warnings.map((w) => html`<li data-warning=${w.code}>${t(`w_${w.code}`).replace('{node}', w.node)}</li>`)}</ul>
        </div>` : nothing}
      ${ids.map((id) => this._nodePanel(id, entities[id] ?? {}, warnings.some((w) => w.node === id)))}
      <div class="section">
        <h4>${t('template')}</h4>
        <div class="hint">${t('templates_hint')}</div>
        <div class="row">
          ${this._form({ template: this._template }, templateSchema(tplIds, this._lang), (v) => { this._template = v.template; })}
          <button class="btn" data-action="apply-template" @click=${() =>
            this._try(() => applyTemplate(this._config, this._template))}>${t('apply_template')}</button>
        </div>
      </div>
      <div class="section">
        <h4>${t('add_node')}</h4>
        <div class="row">
          ${this._form(this._newNode, newNodeSchema(), (v) => { this._newNode = { ...this._newNode, ...v }; })}
          <button class="btn primary" data-action="add-node" @click=${() => {
            const { id, type } = this._newNode;
            this._try(() => addNode(this._config, id.trim(), type));
            if (!this._error) this._newNode = { id: '', type: this._newNode.type };
          }}>${t('add_node')}</button>
        </div>
      </div>`;
  }

  private _nodePanel(id: string, node: Raw, warn = false) {
    const t = (k: string) => ui(this._lang, k);
    const children: Raw[] = node.children ?? [];
    const draft = this._draftChild?.nodeId === id ? this._draftChild : undefined;
    return html`
      <details data-node=${id}>
        <summary>
          <span>${warn ? html`<span class="warn" title=${t('warnings')}>⚠ </span>` : nothing}${node.label ?? id}<span class="id">${id}</span></span>
          <button class="btn danger" data-action="remove-node" @click=${(e: Event) => {
            e.preventDefault(); this._try(() => removeNode(this._config, id));
          }}>${t('remove')}</button>
        </summary>
        ${this._form(nodeToForm(node), nodeSchema(), (v) => this._try(() => applyNodeForm(this._config, id, v)))}
        ${this._sourcesSection(id, node)}
        ${this._itemsSection(id, node, 'secondary', secondarySchema)}
        ${this._itemsSection(id, node, 'badges', badgeSchema)}
        <div class="section">
          <h4>${t('children')}</h4>
          ${children.map((c, i) => html`
            <div class="row" data-child=${i}>
              ${this._form(childForm(c), childSchema(), (v) => this._try(() => updateChild(this._config, id, i, v)))}
              <button class="btn danger" data-action="remove-child" @click=${() =>
                this._try(() => removeChild(this._config, id, i))}>${t('remove')}</button>
            </div>`)}
          ${draft ? html`
            <div class="row" data-draft>
              ${this._form(draft.data, childSchema(), (v) => {
                if (v.entity) {
                  this._draftChild = undefined;
                  this._try(() => addChild(this._config, id, v)); // дитина з'являється, щойно обрано сутність
                } else {
                  this._draftChild = { nodeId: id, data: v };
                }
              })}
            </div>` : html`
            <button class="btn" data-action="add-child" @click=${() => {
              this._draftChild = { nodeId: id, data: { entity: '', label: '', icon: '' } };
            }}>${t('add_child')}</button>`}
        </div>
        ${this._renameSection(id)}
      </details>`;
  }

  /** Id вузла змінюється кнопкою, а не на кожну літеру: проміжні значення зачепили б з'єднання. */
  private _renameSection(id: string) {
    const t = (k: string) => ui(this._lang, k);
    const value = this._draftId?.nodeId === id ? this._draftId.value : id;
    return html`
      <div class="section" data-rename>
        <div class="row">
          ${this._form({ node_id: value }, [{ name: 'node_id', selector: { text: {} } }],
            (v) => { this._draftId = { nodeId: id, value: v.node_id ?? '' }; })}
          ${value === id ? nothing : html`
            <button class="btn primary" data-action="rename-node" @click=${() => {
              this._try(() => renameNode(this._config, id, value.trim()));
              if (this._error) return;
              this._draftId = undefined;
              this._draftChild = this._draftItem = this._draftSource = undefined;
            }}>${t('rename')}</button>`}
        </div>
        ${value === id ? nothing : html`<div class="hint">${t('rename_hint')}</div>`}
      </div>`;
  }

  /** Джерела у вузлі: вигляд (ring/rows) і список; чернетка стає джерелом, щойно обрано сутність. */
  private _sourcesSection(id: string, node: Raw) {
    const t = (k: string) => ui(this._lang, k);
    const items = sourceItems(node);
    const draft = this._draftSource?.nodeId === id ? this._draftSource : undefined;
    return html`
      <div class="section" data-sources>
        <h4>${t('sources')}</h4>
        ${items.length ? this._form({ sources_mode: node.sources.mode ?? 'ring' }, sourcesModeSchema(),
          (v) => this._try(() => setSourcesMode(this._config, id, v.sources_mode))) : nothing}
        ${items.map((it, i) => html`
          <div class="row" data-source=${i}>
            ${this._form(sourceForm(it), sourceSchema(), (v) => this._try(() => updateSource(this._config, id, i, v)))}
            <button class="btn danger" data-action="remove-source" @click=${() =>
              this._try(() => removeSource(this._config, id, i))}>${t('remove')}</button>
          </div>`)}
        ${draft ? html`
          <div class="row" data-draft-source>
            ${this._form(draft.data, sourceSchema(), (v) => {
              if (v.entity) {
                this._draftSource = undefined;
                this._try(() => addSource(this._config, id, v));
              } else {
                this._draftSource = { nodeId: id, data: v };
              }
            })}
          </div>` : html`
          <button class="btn" data-action="add-source" @click=${() => {
            this._draftSource = { nodeId: id, data: sourceForm({}) };
          }}>${t('add_item')}</button>`}
      </div>`;
  }

  /** Список `secondary` або `badges` на вузлі: рядки з формою, чернетка з'являється як рядок, коли обрано сутність. */
  private _itemsSection(id: string, node: Raw, key: ListKey, schema: (item: Raw) => unknown[]) {
    const t = (k: string) => ui(this._lang, k);
    const items = listItems(node, key);
    const draft = this._draftItem?.nodeId === id && this._draftItem.key === key ? this._draftItem : undefined;
    return html`
      <div class="section" data-list=${key}>
        <h4>${t(key)}</h4>
        ${items.map((it, i) => html`
          <div class="row" data-item=${i}>
            ${this._form(listItemForm(key, it), schema(it), (v) => this._try(() => updateListItem(this._config, id, key, i, v)))}
            <button class="btn danger" data-action="remove-item" @click=${() =>
              this._try(() => removeListItem(this._config, id, key, i))}>${t('remove')}</button>
          </div>`)}
        ${draft ? html`
          <div class="row" data-draft-item>
            ${this._form(draft.data, schema(draft.data), (v) => {
              if (v.entity && draft.data.template === undefined) {
                this._draftItem = undefined;
                this._try(() => addListItem(this._config, id, key, v));
              } else {
                this._draftItem = { nodeId: id, key, data: v };
              }
            })}
            ${draft.data.template === undefined ? nothing : html`
              <button class="btn primary" data-action="save-template" @click=${() => {
                const data = draft.data;
                if (!String(data.template ?? '').trim()) return;
                this._draftItem = undefined;
                this._try(() => addListItem(this._config, id, key, data));
              }}>${t('add_item')}</button>`}
          </div>` : html`
          <button class="btn" data-action="add-item" @click=${() => {
            this._draftItem = { nodeId: id, key, data: { entity: '' } };
          }}>${t('add_item')}</button>
          ${key !== 'secondary' ? nothing : html`
            <button class="btn" data-action="add-template" @click=${() => {
              this._draftItem = { nodeId: id, key, data: { template: '' } };
            }}>${t('add_template')}</button>`}`}
      </div>`;
  }

  private _connections() {
    const t = (k: string) => ui(this._lang, k);
    const ids = Object.keys(this._config.entities ?? {});
    const list: Raw[] = this._config.connections ?? [];
    return html`
      ${list.map((c, i) => html`
        <details data-conn=${i}>
          <summary>
            <span>${c.from} → ${c.to}</span>
            <button class="btn danger" data-action="remove-connection" @click=${(e: Event) => {
              e.preventDefault(); this._try(() => removeConnection(this._config, i));
            }}>${t('remove')}</button>
          </summary>
          ${this._form(connectionToForm(c), connectionSchema(ids), (v) => this._try(() => applyConnectionForm(this._config, i, v)))}
        </details>`)}
      ${ids.length < 2 ? html`<div class="hint">${t('need_two')}</div>` : html`
        <button class="btn primary" data-action="add-connection" @click=${() =>
          this._try(() => addConnection(this._config))}>${t('add_connection')}</button>`}`;
  }
}
