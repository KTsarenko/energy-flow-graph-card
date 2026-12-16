import { describe, expect, it } from 'vitest';
import { autoNodeWidth, NODE_W_AUTO_MAX } from '../src/render/node-width';
import { cardStyles } from '../src/render/styles';

const measure = (t: string) => t.length * 6;
const row = (label: string, icon?: string) => ({ label, text: '1', unit: 'V', ...(icon ? { icon } : {}) });

describe('autoNodeWidth', () => {
  it('без додаткових значень ширина не змінюється', () => {
    expect(autoNodeWidth([], 136, measure)).toBe(136);
  });
  it('короткий рядок влазить у звичайну ширину', () => {
    expect(autoNodeWidth([row('Струм')], 136, measure)).toBe(136);
  });
  it('росте під найдовший рядок, кроком 8 px', () => {
    // "xxxxxxxxxxxxxxxxxxxx: 1 V" = 25 символів * 6 + 22 + 2 = 174 → 176
    expect(autoNodeWidth([row('Струм'), row('x'.repeat(20))], 136, measure)).toBe(176);
  });
  it('враховує іконку', () => {
    expect(autoNodeWidth([row('x'.repeat(20), 'mdi:flash')], 136, measure)).toBe(192);
  });
  it('не росте далі верхньої межі', () => {
    expect(autoNodeWidth([row('x'.repeat(100))], 136, measure)).toBe(NODE_W_AUTO_MAX);
  });
  it('коли виміряти нічим, лишається звичайна ширина', () => {
    expect(autoNodeWidth([row('x'.repeat(20))], 136, () => undefined)).toBe(136);
  });
});

describe('блок тарифів', () => {
  it('на широкій картці обмежений по ширині, шрифт іде за масштабом схеми', () => {
    expect(cardStyles.cssText).toContain('max-width: max(50%, 680px)');
    expect(cardStyles.cssText).toContain('calc(.72rem * var(--egc-ui-scale, 1))');
  });
});

describe('віяло', () => {
  it('зліва і справа значення стоїть між іконкою та назвою', () => {
    expect(cardStyles.cssText).toContain('.egc-fan-item:not([data-rich]):is([data-side="left"], [data-side="right"]) .fi-name { order: 1; }');
  });
});
