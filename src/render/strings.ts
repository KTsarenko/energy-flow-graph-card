/** Тексти самої картки (редактор має свої в editor/schema.ts). */
const STRINGS: Record<'en' | 'uk', Record<string, string>> = {
  en: { other: 'Other', no_grid: 'No grid', offline: 'Offline', charge: 'charging', discharge: 'discharging',
    period_today: 'Today', period_24h: '24 h', period_week: 'Week', period_month: 'Month', since: 'since', energy_error: 'Could not load energy statistics',
    cost: 'Cost', savings: 'Savings', prices: 'Prices', now: 'now' },
  uk: { other: 'Інше', no_grid: 'Мережа відсутня', offline: 'Не в мережі', charge: 'заряд', discharge: 'розряд',
    period_today: 'Сьогодні', period_24h: '24 год', period_week: 'Тиждень', period_month: 'Місяць', since: 'з', energy_error: 'Не вдалося отримати статистику енергії',
    cost: 'Вартість', savings: 'Економія', prices: 'Ціни', now: 'зараз' },
};

export const cardLang = (hass?: { [key: string]: any }): 'en' | 'uk' =>
  String(hass?.language ?? '').startsWith('uk') ? 'uk' : 'en';

export const cardText = (lang: 'en' | 'uk', key: string): string => STRINGS[lang][key] ?? key;
