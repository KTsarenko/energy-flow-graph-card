// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '../src/index';
import { normalizeConfig } from '../src/core/normalize';
import { FAN, fanItemBox, fanPath, fanPathLength, getLayout, placeFans, type LayoutResult } from '../src/layout';

const cfg = {
  layout: 'inverter_centered',
  entities: {
    meter: { entity: 'sensor.grid' }, direct_load: { entity: 'sensor.direct' }, inverter: { entity: 'sensor.inv' },
    solar: { entity: 'sensor.pv' }, battery: { entity: 'sensor.bat' }, main_load: { entity: 'sensor.main' },
    backup_load: { entity: 'sensor.backup' },
  },
  connections: [
    { from: 'meter', to: 'direct_load' }, { from: 'meter', to: 'inverter' }, { from: 'solar', to: 'inverter' },
    { from: 'battery', to: 'inverter' }, { from: 'inverter', to: 'main_load' }, { from: 'inverter', to: 'backup_load' },
  ],
};
const base = (): LayoutResult => getLayout('inverter_centered').compute({ graph: normalizeConfig(cfg) });
const req = (nodeId: string, nodeType: string, count: number, side: any = 'auto') => ({ nodeId, nodeType, side, count });
const overlap = (a: any, b: any) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('placeFans', () => {
  it('явна сторона: хаб на краю вузла, якорі по центру вузла з кроком ROW_H / COL_W', () => {
    const L = base();
    const box = L.boxes.main_load;
    const right = placeFans(L, [req('main_load', 'main_load', 3, 'right')]);
    const f = right.fans[0];
    expect(f.side).toBe('right');
    const b = right.layout.boxes.main_load;
    expect(f.hub).toEqual({ x: b.x + b.w, y: b.y + b.h / 2 });
    expect(f.anchors).toHaveLength(3);
    expect(f.anchors.map((a) => a.x)).toEqual([f.hub.x + FAN.DIST_H, f.hub.x + FAN.DIST_H, f.hub.x + FAN.DIST_H]);
    expect(f.anchors[1].y).toBe(f.hub.y);
    expect(f.anchors[1].y - f.anchors[0].y).toBe(FAN.ROW_H);

    const bottom = placeFans(L, [req('main_load', 'main_load', 3, 'bottom')]).fans[0];
    const bb = placeFans(L, [req('main_load', 'main_load', 3, 'bottom')]).layout.boxes.main_load;
    expect(bottom.hub).toEqual({ x: bb.x + bb.w / 2, y: bb.y + bb.h });
    expect(bottom.anchors.map((a) => a.y)).toEqual([bottom.hub.y + FAN.DIST_V, bottom.hub.y + FAN.DIST_V, bottom.hub.y + FAN.DIST_V]);
    expect(bottom.anchors[1].x - bottom.anchors[0].x).toBe(FAN.COL_W);
    expect(box).toBeTruthy();
  });

  it('auto: Main/Backup праворуч, Direct Load вниз; віяла не накладаються на вузли й одне на одне', () => {
    const L = base();
    const res = placeFans(L, [
      req('direct_load', 'direct_load', 3), req('main_load', 'main_load', 4), req('backup_load', 'backup_load', 3),
    ]);
    const side = Object.fromEntries(res.fans.map((f) => [f.nodeId, f.side]));
    expect(side).toEqual({ direct_load: 'bottom', main_load: 'right', backup_load: 'right' });
    for (const f of res.fans) {
      for (const [id, b] of Object.entries(res.layout.boxes)) {
        if (id !== f.nodeId) expect(overlap(f.rect, b), `${f.nodeId} vs ${id}`).toBe(false);
      }
    }
    expect(overlap(res.fans[1].rect, res.fans[2].rect)).toBe(false);
  });

  it('полотно розширюється й зсувається: усе лишається в межах із відступом PAD', () => {
    const L = base();
    const res = placeFans(L, [req('direct_load', 'direct_load', 5, 'left')]);
    const f = res.fans[0];
    expect(f.rect.x).toBeGreaterThanOrEqual(FAN.PAD);
    const dx = res.layout.boxes.direct_load.x - L.boxes.direct_load.x;
    expect(dx).toBeGreaterThan(0);
    // усі вузли й маршрути зсунуті однаково, тож порти лишились на краях вузлів
    for (const id of Object.keys(L.boxes)) expect(res.layout.boxes[id].x - L.boxes[id].x).toBe(dx);
    const r0 = L.routes[1].points[0];
    expect(res.layout.routes[1].points[0]).toEqual({ x: r0.x + dx, y: r0.y });
    for (const b of Object.values(res.layout.boxes)) expect(b.x + b.w).toBeLessThanOrEqual(res.layout.width);
    expect(f.rect.x + f.rect.w + FAN.PAD).toBeLessThanOrEqual(res.layout.width);
    expect(f.rect.y + f.rect.h + FAN.PAD).toBeLessThanOrEqual(res.layout.height);
  });

  it('auto переходить на іншу сторону, якщо бажана зайнята; явна сторона береться як є', () => {
    const L: LayoutResult = {
      width: 400, height: 300, routes: [],
      boxes: { a: { x: 250, y: 100, w: 100, h: 50 }, wall: { x: 360, y: 100, w: 30, h: 50 } },
    };
    // праворуч «стіна»: auto іде далі за порядком (right → bottom)
    expect(placeFans(L, [req('a', 'main_load', 1)]).fans[0].side).toBe('bottom');
    expect(placeFans(L, [req('a', 'main_load', 1, 'right')]).fans[0].side).toBe('right');
  });

  it('без рядків або для невідомого вузла нічого не змінює', () => {
    const L = base();
    expect(placeFans(L, [req('main_load', 'main_load', 0)])).toEqual({ layout: L, fans: [] });
    expect(placeFans(L, [req('nope', 'custom', 3)]).fans).toEqual([]);
  });
});

describe('fanPath / fanItemBox', () => {
  it('крива йде від хаба до якоря з дотичними вздовж осі виходу', () => {
    const res = placeFans(base(), [req('main_load', 'main_load', 3, 'right')]);
    const f = res.fans[0];
    const nums = fanPath(f, 0, 'smooth').match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect([nums[0], nums[1]]).toEqual([f.hub.x, f.hub.y]);
    expect([nums[6], nums[7]]).toEqual([f.anchors[0].x, f.anchors[0].y]);
    expect(nums[3]).toBe(f.hub.y); // перша контрольна точка на тій самій горизонталі
    expect(nums[5]).toBe(f.anchors[0].y);
  });

  it.each(['left', 'right'] as const)('%s: straight пряма, orthogonal зі зламом посередині по X', (side) => {
    const f = placeFans(base(), [req('main_load', 'main_load', 3, side)]).fans[0];
    const [h, a] = [f.hub, f.anchors[0]];
    const x = (h.x + a.x) / 2;
    expect(fanPath(f, 0, 'straight')).toBe(`M${h.x} ${h.y} L${a.x} ${a.y}`);
    expect(fanPath(f, 0, 'orthogonal')).toBe(`M${h.x} ${h.y} L${x} ${h.y} L${x} ${a.y} L${a.x} ${a.y}`);
    // середній якір на одній осі з хабом: зламу немає
    expect(fanPath(f, 1, 'orthogonal')).toBe(`M${h.x} ${h.y} L${f.anchors[1].x} ${h.y}`);
  });

  it.each(['top', 'bottom'] as const)('%s: straight пряма, orthogonal зі зламом посередині по Y', (side) => {
    const f = placeFans(base(), [req('main_load', 'main_load', 3, side)]).fans[0];
    const [h, a] = [f.hub, f.anchors[0]];
    const y = (h.y + a.y) / 2;
    expect(fanPath(f, 0, 'straight')).toBe(`M${h.x} ${h.y} L${a.x} ${a.y}`);
    expect(fanPath(f, 0, 'orthogonal')).toBe(`M${h.x} ${h.y} L${h.x} ${y} L${a.x} ${y} L${a.x} ${a.y}`);
    expect(fanPath(f, 1, 'orthogonal')).toBe(`M${h.x} ${h.y} L${h.x} ${f.anchors[1].y}`);
  });

  it('довжина для анімації залежить від форми лінії', () => {
    const f = { nodeId: 'n', side: 'right' as const, hub: { x: 0, y: 0 }, anchors: [{ x: 30, y: 40 }], rect: { x: 0, y: 0, w: 30, h: 40 } };
    expect(fanPathLength(f, 0, 'straight')).toBe(50);
    expect(fanPathLength(f, 0, 'orthogonal')).toBe(70);
    expect(fanPathLength(f, 0, 'smooth')).toBeCloseTo(57.5);
  });

  it('рамки елементів: праворуч іконка зліва, ліворуч іконка справа, top/bottom центровано', () => {
    const a = { x: 100, y: 100 };
    const r = fanItemBox('right', a);
    expect(r.x).toBe(a.x - FAN.ICON / 2);
    const l = fanItemBox('left', a);
    expect(l.x + l.w).toBe(a.x + FAN.ICON / 2);
    const bt = fanItemBox('bottom', a);
    expect(bt.x + bt.w / 2).toBe(a.x);
    const tp = fanItemBox('top', a);
    expect(tp.y + tp.h).toBe(a.y + FAN.ICON / 2);
  });
});

describe('ширина за текстом', () => {
  it.each(['left', 'right'] as const)('%s: рамка звужується до виміряного тексту, але не ширша за максимум', async (side) => {
    const { placeFans: place, fanItemBox: box } = await import('../src/layout/fan');
    const layout = { width: 600, height: 300, boxes: { n: { x: 250, y: 100, w: 136, h: 70 } }, routes: [] };
    const req = { nodeId: 'n', nodeType: 'meter', side, count: 2, rich: true };
    const full = place(layout, [req]).fans[0].rect.w;
    const tight = place(layout, [{ ...req, textW: 80 }]).fans[0].rect.w;
    expect(full - tight).toBe(232 - (34 + 8 + 80));
    expect(box(side, { x: 0, y: 0 }, true, 999).w).toBe(232);
    expect(box(side, { x: 0, y: 0 }, false, 120).w).toBe(26 + 8 + 120);
  });
});

describe('резерв ширини під текст віяла', () => {
  // jsdom не міряє текст: 7 px на символ
  const measure = (items: { label: string; value: string }[], show: string[] = ['value']) => {
    const card: any = document.createElement('my-energy-graph-card');
    card._textWidth = (t: string) => t.length * 7;
    card._itemValue = (it: { value: string }) => it.value;
    return card._fanTextWidth({ breakdown: { show } }, items);
  };
  const up8 = (w: number) => Math.ceil((w + 6) / 8) * 8;

  it('значення займає виміряну ширину, а не фіксовані 64 px', () => {
    expect(measure([{ label: 'Boiler', value: '0 W' }])).toBe(up8(6 * 7 + 8 + 5 * 7));
    expect(measure([{ label: 'Boiler', value: '12.34 kW' }])).toBe(up8(6 * 7 + 8 + 8 * 7 + 1));
  });

  it('короткі значення резервують однаково, щоб полотно не смикалось', () => {
    expect(measure([{ label: 'Boiler', value: '0 W' }])).toBe(measure([{ label: 'Boiler', value: '156 W' }]));
  });

  it('без значень резервується лише назва', () => {
    expect(measure([{ label: 'Boiler', value: '156 W' }], [])).toBe(up8(6 * 7));
  });
});
