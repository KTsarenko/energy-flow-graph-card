/** Зрозумілі пояснення для помилок, до яких легко дійти кліками в редакторі. Решта показується як є. */
const KNOWN: { match: RegExp; en: string; uk: string }[] = [
  {
    match: /either measured or derived|clear its entity first/,
    en: 'This node has both its own entity and "Calculate" fields. Keep one: clear the entity or clear the "Calculate" fields.',
    uk: 'У вузла вказано і власну сутність, і «Порахувати». Лишіть щось одне: очистіть сутність або поля «Порахувати».',
  },
  {
    match: /cannot be combined with "sources"|cannot be combined with sources/,
    en: 'A calculated node cannot have sources. Remove the sources or clear the "Calculate" fields.',
    uk: 'Порахований вузол не може мати джерел. Видаліть джерела або очистіть поля «Порахувати».',
  },
  {
    match: /toggle needs "entity"/,
    en: 'The toggle action does not know what to switch: the node has no single entity. Pick the entity in the action, or choose another action.',
    uk: 'Дія toggle не знає, що перемикати: у вузла немає однієї своєї сутності. Вкажіть сутність у дії або виберіть іншу дію.',
  },
  {
    match: /list at least one energy meter/,
    en: 'Pick the main "Energy meter (kWh)" too: the opposite direction cannot be set alone.',
    uk: 'Виберіть і основний «Лічильник енергії (kWh)»: зворотний напрямок не може бути сам.',
  },
  {
    match: /choose the cost sensor of this tariff/,
    en: 'Choose the "Cost sensor" for every tariff.',
    uk: 'Виберіть «Лічильник вартості» для кожного тарифу.',
  },
  {
    match: /tariffs\.items: list at least one/,
    en: 'Add at least one tariff with its cost sensor.',
    uk: 'Додайте хоча б один тариф із лічильником вартості.',
  },
  {
    match: /must look like "domain\.service"/,
    en: 'Enter the action to perform as domain.service, for example switch.turn_on.',
    uk: 'Вкажіть службу у вигляді domain.service, наприклад switch.turn_on.',
  },
  {
    match: /at least one entity to add|plus: list at least one/,
    en: 'Pick at least one entity in "Calculate: add".',
    uk: 'Виберіть хоча б одну сутність у полі «Порахувати: додати».',
  },
];

export function problemText(lang: string, message: string): string {
  const hits = KNOWN.filter((k) => k.match.test(message)).map((k) => (lang === 'uk' ? k.uk : k.en));
  return hits.length ? hits.join('\n') : message;
}
