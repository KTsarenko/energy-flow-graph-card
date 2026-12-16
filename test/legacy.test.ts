// @vitest-environment jsdom
/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import '../src/index';
import type { EnergyGraphCard } from '../src/render/egc-card';
import { normalizeConfig } from '../src/core/normalize';

/**
 * Старі конфіги з test/legacy/<епоха>/*.json: `config` як його написав користувач,
 * `expected` як його нормалізувала картка на момент додавання файлу.
 * Порівняння за підмножиною: нові ключі з дефолтами дозволені, зміна наявних ні.
 * Новий файл: покласти `{ "config": … }`, запустити тести й перенести `expected`
 * з повідомлення про помилку (спершу прочитавши його). Наявні `expected` не правити.
 */
const fixtures = import.meta.glob<{ config: unknown; expected?: object }>('./legacy/**/*.json', { eager: true, import: 'default' });
const files = Object.keys(fixtures).sort();

describe('зворотна сумісність конфігів', () => {
  it('каталог не порожній', () => expect(files.length).toBeGreaterThanOrEqual(17));

  describe.each(files)('%s', (file) => {
    const fixture = fixtures[file];

    it('нормалізується так само', () => {
      const actual = JSON.parse(JSON.stringify(normalizeConfig(fixture.config)));
      expect(fixture.expected, `немає expected, зараз виходить:\n${JSON.stringify(actual, null, 2)}`).toBeDefined();
      expect(actual).toMatchObject(fixture.expected!);
    });

    it('картка малюється без помилки', async () => {
      const el = document.createElement('my-energy-graph-card') as EnergyGraphCard;
      el.setConfig(fixture.config);
      el.hass = { states: {} } as any;
      document.body.appendChild(el);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('.error')).toBeNull();
      expect(el.shadowRoot!.querySelectorAll('.egc-node').length).toBeGreaterThan(0);
      el.remove();
    });
  });
});
