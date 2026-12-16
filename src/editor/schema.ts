import { NODE_TYPES, PERIODS } from '../core/types';
import { cardText } from '../render/strings';

export type FormSchema = Record<string, unknown>;

const select = (values: string[], labels?: Record<string, string>) => ({
  select: { mode: 'dropdown', options: values.map((v) => ({ value: v, label: labels?.[v] ?? v })) },
});

export const generalSchema = (layouts: string[], lang: 'en' | 'uk' = 'en'): FormSchema[] => [
  { name: 'title', selector: { text: {} } },
  { name: 'layout', selector: select(layouts) },
  { name: 'max_width', selector: { text: {} } },
  { name: 'lines', selector: select(['orthogonal', 'smooth', 'straight']) },
  { type: 'grid', name: '', schema: [
    { name: 'narrow_mode', selector: select(['cards', 'diagram'], lang === 'uk' ? { cards: 'Колонка карток', diagram: 'Схема' } : { cards: 'Column of cards', diagram: 'Diagram' }) },
    { name: 'narrow_below', selector: { number: { min: 200, max: 2000, step: 10, mode: 'box', unit_of_measurement: 'px' } } },
  ] },
  { name: 'periods', selector: { select: { multiple: true, options: PERIODS.map((p) => ({ value: p, label: cardText(lang, `period_${p}`) })) } } },
  {
    type: 'grid', name: '', schema: [
      { name: 'hide_unavailable', selector: { boolean: {} } },
      { name: 'animation_enabled', selector: { boolean: {} } },
    ],
  },
  { name: 'max_power', selector: { number: { min: 100, max: 100000, step: 100, mode: 'box', unit_of_measurement: 'W' } } },
  { name: 'max_power_entity', selector: { entity: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'anim_min_power', selector: { number: { min: 0, max: 1000, mode: 'box', unit_of_measurement: 'W' } } },
    { name: 'anim_max_dots', selector: { number: { min: 1, max: 10, mode: 'box' } } },
    { name: 'anim_slowest', selector: { number: { min: 0.2, max: 30, step: 0.1, mode: 'box', unit_of_measurement: 's' } } },
    { name: 'anim_fastest', selector: { number: { min: 0.2, max: 30, step: 0.1, mode: 'box', unit_of_measurement: 's' } } },
  ] },
  { name: 'anim_scale', selector: select(['log', 'linear']) },
  { name: 'zero_mode', selector: select(['dashed', 'show', 'hide', 'transparency', 'grey_out', 'custom']) },
  { type: 'grid', name: '', schema: [
    { name: 'zero_transparency', selector: { number: { min: 0, max: 100, mode: 'box', unit_of_measurement: '%' } } },
    { name: 'zero_grey_color', selector: { text: {} } },
  ] },
  { name: 'zero_grey_nodes', selector: { boolean: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'fmt_kilo_threshold', selector: { number: { min: 0, max: 100000, step: 100, mode: 'box', unit_of_measurement: 'W' } } },
    { name: 'fmt_base_decimals', selector: { number: { min: 0, max: 4, mode: 'box' } } },
    { name: 'fmt_kilo_decimals', selector: { number: { min: 0, max: 4, mode: 'box' } } },
  ] },
  { type: 'grid', name: '', schema: [
    { name: 'fmt_keep_zeros', selector: { boolean: {} } },
    { name: 'fmt_unit_space', selector: { boolean: {} } },
  ] },
];

export const nodeSchema = (): FormSchema[] => [
  { name: 'entity', selector: { entity: {} } },
  { name: 'entity_more', selector: { entity: { multiple: true } } },
  { name: 'derived_plus', selector: { entity: { multiple: true } } },
  { name: 'derived_minus', selector: { entity: { multiple: true } } },
  { name: 'energy_in', selector: { entity: { multiple: true } } },
  { name: 'energy_out', selector: { entity: { multiple: true } } },
  {
    type: 'grid', name: '', schema: [
      { name: 'label', selector: { text: {} } },
      { name: 'icon', selector: { icon: {} } },
      { name: 'kind', selector: select(['measured', 'calculated', 'virtual']) },
      { name: 'color', selector: { text: {} } },
      { name: 'unit', selector: select(['auto', 'W', 'kW']) },
      { name: 'decimals', selector: { number: { min: 0, max: 3, mode: 'box' } } },
      { name: 'hide_zero', selector: { boolean: {} } },
      { name: 'hide_if_unavailable', selector: { boolean: {} } },
      { name: 'breakdown_mode', selector: select(['collapsible', 'drawer', 'fan', 'always']) },
      { name: 'breakdown_side', selector: select(['auto', 'right', 'left', 'top', 'bottom']) },
      { name: 'breakdown_remainder', selector: select(['auto', 'off']) },
      { name: 'breakdown_status', selector: { boolean: {} } },
      ...(['tap', 'hold', 'double_tap'] as const).flatMap((p) => [
        { name: `${p}_action`, selector: select(['default', 'more-info', 'none', 'navigate', 'url', 'toggle', 'perform-action']) },
        { name: `${p}_path`, selector: { text: {} } },
        { name: `${p}_entity`, selector: { entity: {} } },
      ]),
      { name: 'soc_entity', selector: { entity: {} } },
      { name: 'soc_low', selector: { number: { min: 0, max: 100, mode: 'box', unit_of_measurement: '%' } } },
      { name: 'status_entity', selector: { entity: {} } },
      { name: 'status_outage', selector: { text: {} } },
      { name: 'status_ok', selector: { text: {} } },
      { name: 'status_label', selector: { text: {} } },
    ],
  },
];

/** Імена полів, які в споживача означають інше, ніж у вузла: підпис і підказка беруться за ключем `child:<name>`. */
export const childSchema = (): FormSchema[] => [
  { name: 'entity', required: true, selector: { entity: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'label', selector: { text: {} } },
    { name: 'icon', selector: { icon: {} } },
  ] },
  { name: 'ring', selector: { boolean: {} } },
  { name: 'extra', selector: { entity: { multiple: true } } },
  { name: 'extra_template', selector: { template: {} } },
  { name: 'energy_in', selector: { entity: { multiple: true } } },
  { name: 'status_entity', scope: 'child', selector: { entity: {} } },
  { name: 'status_attribute', selector: { text: {} } },
  { name: 'status_map', selector: { object: {} } },
];

export const connectionSchema = (nodeIds: string[]): FormSchema[] => [
  { type: 'grid', name: '', schema: [
    { name: 'from', required: true, selector: select(nodeIds) },
    { name: 'to', required: true, selector: select(nodeIds) },
  ] },
  { name: 'entity', selector: { entity: {} } },
  { name: 'entity_more', selector: { entity: { multiple: true } } },
  { name: 'energy_in', selector: { entity: { multiple: true } } },
  { name: 'energy_out', selector: { entity: { multiple: true } } },
  { type: 'grid', name: '', schema: [
    { name: 'direction', selector: select(['default', 'forward', 'reverse', 'bidirectional', 'auto']) },
    { name: 'invert', selector: { boolean: {} } },
    { name: 'min_power', selector: { number: { min: 0, max: 1000, mode: 'box', unit_of_measurement: 'W' } } },
  ] },
  { type: 'grid', name: '', schema: [
    { name: 'color_forward', selector: { text: {} } },
    { name: 'color_reverse', selector: { text: {} } },
    { name: 'color_idle', selector: { text: {} } },
  ] },
];

export const secondarySchema = (item: Record<string, unknown> = {}): FormSchema[] => (item.template !== undefined ? [
  { name: 'template', selector: { template: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'label', selector: { text: {} } },
    { name: 'icon', selector: { icon: {} } },
  ] },
] : [
  { name: 'entity', selector: { entity: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'label', selector: { text: {} } },
    { name: 'unit', selector: { text: {} } },
  ] },
  { type: 'grid', name: '', schema: [
    { name: 'icon', selector: { icon: {} } },
    { name: 'decimals', selector: { number: { min: 0, max: 6, mode: 'box' } } },
  ] },
]);

export const badgeSchema = (): FormSchema[] => [
  { name: 'entity', selector: { entity: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'label', selector: { text: {} } },
    { name: 'color', selector: { text: {} } },
  ] },
  { name: 'icon', selector: { icon: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'when', selector: { text: {} } },
    { name: 'above', selector: { number: { mode: 'box' } } },
  ] },
];

export const sourceSchema = (): FormSchema[] => [
  { name: 'entity', selector: { entity: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'label', selector: { text: {} } },
    { name: 'color', selector: { text: {} } },
  ] },
  { name: 'soc', selector: { entity: {} } },
  { name: 'invert', selector: { boolean: {} } },
];

export const sourcesModeSchema = (): FormSchema[] => [
  { name: 'sources_mode', selector: select(['ring', 'rows']) },
];

export const tariffGeneralSchema = (): FormSchema[] => [
  { name: 'current', selector: { entity: {} } },
  { name: 'currency', selector: { text: {} } },
];

export const tariffItemSchema = (key: 'items' | 'savings'): FormSchema[] => (key === 'savings' ? [
  { name: 'entity', selector: { entity: {} } },
  { name: 'label', selector: { text: {} } },
] : [
  { name: 'cost', selector: { entity: { multiple: true } } },
  { name: 'energy', selector: { entity: { multiple: true } } },
  { name: 'price', selector: { entity: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'label', selector: { text: {} } },
    { name: 'state', selector: { text: {} } },
    { name: 'color', selector: { text: {} } },
  ] },
]);

export const templateSchema = (ids: string[], lang: 'en' | 'uk'): FormSchema[] => [
  { name: 'template', selector: select(ids, Object.fromEntries(ids.map((i) => [i, UI[lang][`tpl_${i}`] ?? i]))) },
];

export const newNodeSchema = (): FormSchema[] => [
  { type: 'grid', name: '', schema: [
    { name: 'id', selector: { text: {} } },
    { name: 'type', selector: select([...NODE_TYPES]) },
  ] },
];

const LABELS: Record<string, Record<string, string>> = {
  en: {
    title: 'Title', max_width: 'Stretch up to width', layout: 'Layout', lines: 'Line shape', hide_unavailable: 'Hide unavailable nodes',
    narrow_mode: 'On a narrow card', narrow_below: 'Narrow below',
    animation_enabled: 'Flow animation', fmt_kilo_threshold: 'Show kW from (W)', fmt_base_decimals: 'Decimals for W', fmt_kilo_decimals: 'Decimals for kW',
    fmt_keep_zeros: 'Keep trailing zeros', fmt_unit_space: 'Space before unit',
    zero_mode: 'Lines without flow', zero_transparency: 'Transparency (%)', zero_grey_color: 'Grey color (optional)',
    zero_grey_nodes: 'Grey out idle nodes',
    max_power: 'Max power for animation (W)', max_power_entity: 'Max power from entity (optional)',
    anim_min_power: 'No dots below (W)', anim_max_dots: 'Max dots per line', anim_slowest: 'Slowest run (s per 175 px)',
    anim_fastest: 'Fastest run (s per 175 px)', anim_scale: 'Speed scale',
    entity: 'Entity', label: 'Label', icon: 'Icon', kind: 'Kind', color: 'Color', unit: 'Unit',
    decimals: 'Decimals', hide_zero: 'Hide when zero', hide_if_unavailable: 'Hide when unavailable',
    breakdown_mode: 'Breakdown mode', breakdown_remainder: 'Remainder row', breakdown_side: 'Fan side',
    tap_action: 'Tap action', tap_path: 'Path, URL or service (navigate / url / perform-action)', tap_entity: 'Entity (toggle / more-info / service target)',
    double_tap_action: 'Double tap action', double_tap_path: 'Double tap path, URL or service', double_tap_entity: 'Double tap entity',
    hold_entity: 'Hold entity',
    soc_entity: 'State of charge entity (%)', soc_low: 'Low charge below (%)', when: 'Active states (comma separated)',
    above: 'Active above (number)', unit_hint: 'Unit', template: 'Topology template',
    status_entity: 'Outage entity (optional)', status_outage: 'Outage states (comma separated, raw)',
    status_ok: 'OK states (optional, comma separated)', status_label: 'Text during outage',
    hold_action: 'Hold action', hold_path: 'Hold path, URL or service',
    from: 'From', to: 'To', direction: 'Direction', invert: 'Invert sign', min_power: 'Ignore below',
    periods: 'kWh periods (adds the W / kWh switch)', energy_in: 'Energy meter (kWh)', energy_out: 'Energy meter, opposite direction (kWh)',
    current: 'Current tariff entity', currency: 'Currency label (optional)', cost: 'Cost sensor', energy: 'Energy meter (kWh, optional)', price: 'Price per kWh (optional)', state: 'State when active',
    breakdown_status: 'Show consumer statuses', 'child:status_entity': 'Status entity (optional)', status_attribute: 'Status attribute (optional)', status_map: 'Status texts (state: text)',
    color_forward: 'Line color: from → to', color_reverse: 'Line color: to → from', color_idle: 'Line color without flow',
    node_id: 'Node id', id: 'Node id', type: 'Node type', extra_template: 'Extra value from a template', derived_plus: 'Calculate: add', derived_minus: 'Calculate: subtract', entity_more: 'More entities (sum)', ring: 'Share ring around the icon', extra: 'Extra values next to the power', sources_mode: 'Sources view', soc: 'State of charge entity (%)',
  },
  uk: {
    title: 'Заголовок', max_width: 'Розтягувати до ширини', layout: 'Макет', lines: 'Форма ліній', hide_unavailable: 'Ховати недоступні вузли',
    narrow_mode: 'На вузькій картці', narrow_below: 'Вузька, коли менше',
    animation_enabled: 'Анімація потоку', fmt_kilo_threshold: 'Показувати кВт від (Вт)', fmt_base_decimals: 'Знаків для Вт', fmt_kilo_decimals: 'Знаків для кВт',
    fmt_keep_zeros: 'Лишати нулі в кінці', fmt_unit_space: 'Пробіл перед одиницею',
    zero_mode: 'Лінії без потоку', zero_transparency: 'Прозорість (%)', zero_grey_color: 'Сірий колір (необов\'язково)',
    zero_grey_nodes: 'Сірі вузли без потоку',
    max_power: 'Макс. потужність для анімації (Вт)', max_power_entity: 'Макс. потужність із сутності (необов\'язково)',
    anim_min_power: 'Без точок нижче (Вт)', anim_max_dots: 'Макс. точок на лінії', anim_slowest: 'Найповільніше (с на 175 px)',
    anim_fastest: 'Найшвидше (с на 175 px)', anim_scale: 'Шкала швидкості',
    entity: 'Сутність', label: 'Підпис', icon: 'Іконка', kind: 'Тип значення', color: 'Колір', unit: 'Одиниця',
    decimals: 'Знаків після коми', hide_zero: 'Ховати при нулі', hide_if_unavailable: 'Ховати, якщо недоступний',
    breakdown_mode: 'Режим breakdown', breakdown_remainder: 'Рядок залишку', breakdown_side: 'Сторона віяла',
    tap_action: 'Дія при натисканні', tap_path: 'Шлях, URL або служба (navigate / url / perform-action)', tap_entity: 'Сутність (toggle / more-info / ціль служби)',
    double_tap_action: 'Дія при подвійному натисканні', double_tap_path: 'Шлях, URL або служба для подвійного', double_tap_entity: 'Сутність для подвійного',
    hold_entity: 'Сутність для довгого',
    soc_entity: 'Сутність рівня заряду (%)', soc_low: 'Низький заряд нижче (%)', when: 'Стани, коли горить (через кому)',
    above: 'Горить, коли більше (число)', unit_hint: 'Одиниця', template: 'Шаблон топології',
    status_entity: 'Сутність відключення (необов\'язково)', status_outage: 'Стани відключення (через кому, сирі)',
    status_ok: 'Стани «все гаразд» (необов\'язково, через кому)', status_label: 'Текст під час відключення',
    hold_action: 'Дія при довгому натисканні', hold_path: 'Шлях, URL або служба для довгого натискання',
    from: 'Звідки', to: 'Куди', direction: 'Напрямок', invert: 'Інвертувати знак', min_power: 'Ігнорувати нижче',
    periods: 'Періоди для kWh (додає перемикач W / kWh)', energy_in: 'Лічильник енергії (kWh)', energy_out: 'Лічильник зворотного напрямку (kWh)',
    current: 'Сутність поточного тарифу', currency: 'Підпис валюти (необов\'язково)', cost: 'Лічильник вартості', energy: 'Лічильник енергії (kWh, необов\'язково)', price: 'Ціна за kWh (необов\'язково)', state: 'Стан, коли діє',
    breakdown_status: 'Показувати статуси споживачів', 'child:status_entity': 'Сутність статусу (необов\'язково)', status_attribute: 'Атрибут статусу (необов\'язково)', status_map: 'Тексти статусів (стан: текст)',
    color_forward: 'Колір лінії: звідки → куди', color_reverse: 'Колір лінії: куди → звідки', color_idle: 'Колір лінії без потоку',
    node_id: 'Ідентифікатор вузла', id: 'Ідентифікатор вузла', type: 'Тип вузла', extra_template: 'Додаткове значення з шаблону', derived_plus: 'Порахувати: додати', derived_minus: 'Порахувати: відняти', entity_more: 'Ще сутності (сума)', ring: 'Кільце частки навколо іконки', extra: 'Додаткові значення поруч із потужністю', sources_mode: 'Вигляд джерел', soc: 'Сутність рівня заряду (%)',
  },
};

export const HELPERS: Record<string, Record<string, string>> = {
  en: {
    'child:status_entity': 'Its state is shown next to the consumer name, for example "Boiler · heating".',
    status_attribute: 'Show this attribute instead of the state.',
    status_map: 'Optional. Replaces raw states, one per line, for example  heat: heating',
    color_forward: 'For example #ff9800. Empty: the theme color for this kind of flow. Colors by kind set in YAML (charge, import…) take precedence.',
    invert: 'Turn on when the sensor has the opposite sign (for example a battery that reads negative while discharging).',
    direction: 'default follows the sign of the value; auto picks the direction from the node types.',
    kind: 'measured: a sensor; calculated: derived in HA; virtual: no sensor, shown only as a hub.',
    soc_entity: 'A sensor with 0..100 %. Shows a bar under the value: green charging, orange discharging, red when low.',
    soc_low: 'Default 20. Below this level (and not charging) the bar turns red.',
    status_entity: 'For grid outage: an entity that tells whether the grid is there (binary sensor, enum, input_select).',
    status_outage: 'Raw states that mean outage, for example off. Nothing is guessed: integrations name states differently.',
    status_ok: 'Optional. If set, only these states mean the grid is fine.',
    when: 'Raw states, for example fault, warning. Empty: on, or a number above zero.',
    above: 'Instead of states: active when the number is greater than this.',
    max_power: 'Power that gives the fastest dots and the most dots. Set it near your inverter or main fuse rating.',
    max_power_entity: 'Takes the value from a sensor (W or kW), for example the rated power of your inverter. Overrides the number.',
    fmt_kilo_threshold: 'From this power (absolute) values are shown in kW. 0 means always kW. A node can force W or kW with its Unit.',
    fmt_keep_zeros: 'Shows 1.50 instead of 1.5 and 0.0 instead of 0.',
    fmt_unit_space: 'Affects text on lines and lists. Node values keep their layout.',
    zero_mode: 'dashed: dotted and faint (default); show: normal line; hide: no line; transparency: solid with transparency; grey_out: solid grey; custom: both.',
    zero_transparency: 'For transparency and custom. 100 hides the line.',
    zero_grey_color: 'For grey_out and custom: a color like #9aa1b0. Empty uses the theme idle color.',
    zero_grey_nodes: 'Node icons with no flow through them take the grey color too.',
    tap_action: 'toggle switches the entity below (or the node entity) with homeassistant.toggle. perform-action calls a service: put domain.service in the path field and an entity as target. Extra data goes in YAML (data:).',
    double_tap_action: 'With a double tap action set, a single tap waits about a quarter of a second to tell the two apart.',
    anim_min_power: 'Below this power the dots stand still.',
    anim_max_dots: 'Dots on a line grow from 1 to this number with power.',
    anim_slowest: 'Seconds a dot needs for a 175 px line at the minimum power. The speed is the same on short and long lines.',
    anim_fastest: 'Seconds for a 175 px line at the maximum power. Must not be above the slowest.',
    anim_scale: 'log tells small powers apart better; linear follows power proportionally.',
    unit: 'auto picks W or kW by size.',
    current: 'A select or sensor whose state tells which tariff is active.',
    currency: 'Shown instead of the unit of the sensors, for example € or грн.',
    cost: 'A money meter of this tariff alone, with statistics. A combined "cost today" helper that resets in steps can count twice.',
    state: 'Raw state of the current tariff entity, for example night.',
    periods: 'Leave empty for a card without the switch.',
    energy_in: 'For the kWh view. Any meter with statistics, daily or lifetime; several are added up (day + night). Grid: taken from the grid. Battery: charged.',
    energy_out: 'Only for two-way nodes. Grid: given to the grid. Battery: discharged.',
    derived_plus: 'Only for a node without its own sensor: the value is the sum of these minus the ones below. Marked with ≈.',
    entity_more: 'Added to the entity above, for example three phases. If any of them is unavailable, no value is shown.',
    narrow_below: 'Width of the card itself, not of the screen. Default 480.',
    max_width: 'full: the diagram grows to the whole card. A number: it grows up to that many pixels. Empty: natural size.',
    ring: 'Fills with the share of this consumer in the node consumption.',
    sources_mode: 'ring: shares as a ring around the icon; rows: a row with a bar per source. Without a node entity the node shows the sum of its sources.',
  },
  uk: {
    'child:status_entity': 'Її стан показується поруч із назвою споживача, наприклад «Бойлер · гріє».',
    status_attribute: 'Показувати цей атрибут замість стану.',
    status_map: 'Необов’язково. Замінює сирі стани, по одному на рядок, наприклад  heat: гріє',
    color_forward: 'Наприклад #ff9800. Порожньо: колір теми для цього виду потоку. Кольори за видом, задані в YAML (charge, import…), мають пріоритет.',
    invert: 'Увімкніть, якщо сенсор має протилежний знак (наприклад, батарея показує мінус під час розряду).',
    direction: 'default іде за знаком значення; auto обирає напрямок за типами вузлів.',
    kind: 'measured: сенсор; calculated: порахований у HA; virtual: без сенсора, лише вузол-хаб.',
    soc_entity: 'Сенсор 0..100 %. Показує смужку під значенням: заряд зелений, розряд помаранчевий, низький червоний.',
    soc_low: 'За замовчуванням 20. Нижче цього рівня (без заряду) смужка червона.',
    status_entity: 'Для відключення мережі: сутність, що каже, чи є мережа (binary sensor, enum, input_select).',
    status_outage: 'Сирі стани, що означають відключення, наприклад off. Нічого не вгадується: інтеграції називають стани по-різному.',
    status_ok: 'Необов’язково. Якщо задано, лише ці стани означають, що мережа є.',
    when: 'Сирі стани, наприклад fault, warning. Порожньо: on або число більше нуля.',
    above: 'Замість станів: горить, коли число більше за це.',
    max_power: 'Потужність, що дає найшвидші точки й найбільше точок. Вкажіть близько до потужності інвертора чи вводу.',
    max_power_entity: 'Бере значення із сенсора (Вт або кВт), наприклад номінальної потужності інвертора. Має пріоритет над числом.',
    fmt_kilo_threshold: 'Від цієї потужності (за модулем) значення показуються в кВт. 0 означає завжди кВт. Вузол може примусово W або kW через «Одиниця».',
    fmt_keep_zeros: 'Показує 1.50 замість 1.5 і 0.0 замість 0.',
    fmt_unit_space: 'Стосується тексту на лініях і в списках. Значення у вузлах мають власну верстку.',
    zero_mode: 'dashed: пунктир, приглушено (за замовчуванням); show: звичайна лінія; hide: без лінії; transparency: суцільна з прозорістю; grey_out: суцільна сіра; custom: обидва.',
    zero_transparency: 'Для transparency і custom. 100 ховає лінію.',
    zero_grey_color: 'Для grey_out і custom: колір на кшталт #9aa1b0. Порожньо: колір idle з теми.',
    zero_grey_nodes: 'Іконки вузлів без потоку теж стають сірими.',
    tap_action: 'toggle вмикає/вимикає сутність нижче (або сутність вузла) через homeassistant.toggle. perform-action викликає службу: у поле шляху вкажіть domain.service, а сутність як ціль. Додаткові дані (data:) задаються в YAML.',
    double_tap_action: 'Якщо задано дію на подвійне натискання, одинарне чекає чверть секунди, щоб їх розрізнити.',
    anim_min_power: 'Нижче цієї потужності точки стоять.',
    anim_max_dots: 'Точок на лінії росте від 1 до цього числа разом із потужністю.',
    anim_slowest: 'Скільки секунд точці треба на лінію 175 px при мінімальній потужності. Швидкість однакова на коротких і довгих лініях.',
    anim_fastest: 'Секунд на лінію 175 px при максимальній потужності. Не більше за «найповільніше».',
    anim_scale: 'log краще розрізняє малі потужності; linear пропорційна потужності.',
    unit: 'auto обирає W або kW за розміром.',
    current: 'Select або сенсор, чий стан каже, який тариф діє зараз.',
    currency: 'Показується замість одиниці сенсорів, наприклад грн.',
    cost: 'Грошовий лічильник саме цього тарифу, зі статистикою. Зведений хелпер «вартість сьогодні», що скидається частинами, може порахувати двічі.',
    state: 'Сирий стан сутності поточного тарифу, наприклад night.',
    periods: 'Порожньо: картка без перемикача.',
    energy_in: 'Для режиму kWh. Будь-який лічильник зі статистикою, добовий чи вічний; кілька сумуються (день + ніч). Мережа: взято з мережі. Батарея: заряджено.',
    energy_out: 'Лише для двонапрямкових. Мережа: віддано в мережу. Батарея: розряджено.',
    derived_plus: 'Лише для вузла без власного сенсора: значення це сума цих мінус ті, що нижче. Позначається ≈.',
    entity_more: 'Додаються до сутності вище, наприклад три фази. Якщо хоч одна недоступна, значення не показується.',
    narrow_below: 'Ширина самої картки, а не екрана. За замовчуванням 480.',
    max_width: 'full: схема збільшується на всю картку. Число: до стількох пікселів. Порожньо: звичайний розмір.',
    ring: 'Заповнюється на частку цього споживача від споживання вузла.',
    sources_mode: 'ring: частки кільцем навколо іконки; rows: рядок зі смужкою на кожне джерело. Без сутності вузла показується сума джерел.',
  },
};

export const UI: Record<string, Record<string, string>> = {
  en: {
    general: 'General', nodes: 'Nodes', connections: 'Connections', add_node: 'Add node', add_child: 'Add child',
    add_connection: 'Add connection', remove: 'Remove', children: 'Children', empty_nodes: 'No nodes yet',
    need_two: 'Add at least two nodes to create a connection',
    template: 'Topology template', add_template: 'Add template', not_saved: 'Not saved yet.', secondary: 'Extra values', badges: 'Status badges', add_item: 'Add', sources: 'Sources (several PV strings or batteries)', apply_template: 'Create nodes',
    rename: 'Rename', node_id: 'Node id', rename_hint: 'Lowercase letters, digits and _. Lines follow the new id. Without a label the node name changes too.',
    templates_hint: 'Creates empty nodes and lines only. You choose every entity yourself.',
    tpl_hybrid_inverter: 'Hybrid inverter (grid, solar, battery, loads)', tpl_solar_grid: 'Inverter with solar and grid',
    tpl_grid_home: 'Grid and home', tariffs: 'Tariffs and cost', tariff_items: 'Tariffs', tariff_savings: 'Savings', tariffs_hint: 'Cost is shown in the kWh view, so choose the kWh periods above too.', warnings: 'To finish',
    w_no_entity: 'Node "{node}" has no entity yet', w_isolated: 'Node "{node}" is not connected', w_dangling: 'A connection points to missing node "{node}"',
  },
  uk: {
    general: 'Загальні', nodes: 'Вузли', connections: 'З’єднання', add_node: 'Додати вузол', add_child: 'Додати дитину',
    add_connection: 'Додати з’єднання', remove: 'Видалити', children: 'Підспоживачі', empty_nodes: 'Вузлів ще немає',
    need_two: 'Додайте щонайменше два вузли, щоб створити з’єднання',
    template: 'Шаблон топології', add_template: 'Додати шаблон', not_saved: 'Ще не збережено.', secondary: 'Додаткові значення', badges: 'Бейджі стану', add_item: 'Додати', sources: 'Джерела (кілька PV або батарей)', apply_template: 'Створити вузли',
    rename: 'Перейменувати', node_id: 'Ідентифікатор вузла', rename_hint: 'Малі латинські літери, цифри та _. Лінії перейдуть на новий id. Якщо у вузла немає підпису, зміниться і його назва.',
    templates_hint: 'Створює лише порожні вузли й лінії. Усі сутності ви обираєте самі.',
    tpl_hybrid_inverter: 'Гібридний інвертор (мережа, сонце, батарея, навантаження)', tpl_solar_grid: 'Інвертор із сонцем і мережею',
    tpl_grid_home: 'Мережа й дім', tariffs: 'Тарифи й вартість', tariff_items: 'Тарифи', tariff_savings: 'Економія', tariffs_hint: 'Вартість видно в режимі kWh, тож виберіть і періоди для kWh вище.', warnings: 'Лишилось доробити',
    w_no_entity: 'Вузол «{node}» ще без сутності', w_isolated: 'Вузол «{node}» не з’єднано', w_dangling: 'З’єднання вказує на відсутній вузол «{node}»',
  },
};

export const langOf = (hass?: { language?: string }): 'en' | 'uk' =>
  hass?.language?.startsWith('uk') ? 'uk' : 'en';

const scoped = (name: string, scope?: string) => (scope ? `${scope}:${name}` : name);
export const helperFor = (lang: 'en' | 'uk', name: string, scope?: string): string | undefined =>
  scope ? HELPERS[lang][scoped(name, scope)] : HELPERS[lang][name];
export const labelFor = (lang: 'en' | 'uk', name: string, scope?: string): string =>
  LABELS[lang][scoped(name, scope)] ?? LABELS[lang][name] ?? name;
export const ui = (lang: 'en' | 'uk', key: string): string => UI[lang][key] ?? key;
