import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/core/normalize';
import { getLayout, type Route } from '../src/layout';
import { labelPoint, linePath } from '../src/render/path';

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
const routes = (): Route[] => getLayout('inverter_centered').compute({ graph: normalizeConfig(cfg) }).routes;
const nums = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe('linePath', () => {
  it('порти однакові в усіх режимах: початок і кінець збігаються з router', () => {
    for (const r of routes()) {
      const s = r.points[0];
      const e = r.points[r.points.length - 1];
      for (const mode of ['orthogonal', 'smooth', 'straight'] as const) {
        const n = nums(linePath(r, mode));
        expect([n[0], n[1]]).toEqual([s.x, s.y]);
        expect([n[n.length - 2], n[n.length - 1]]).toEqual([e.x, e.y]);
      }
    }
  });

  it('smooth: кубічна крива, дотичні перпендикулярні до сторін вузлів', () => {
    const bent = routes().find((r) => r.points.length > 2)!;
    expect(bent).toBeTruthy();
    const d = linePath(bent, 'smooth');
    expect(d).toContain('C');
    const [sx, sy, c1x, c1y, c2x, c2y, ex, ey] = nums(d);
    // з правої сторони вузла лінія виходить горизонтально, у ліву входить горизонтально
    expect(bent.fromSide).toBe('right');
    expect(c1y).toBe(sy);
    expect(c2y).toBe(ey);
    expect(c1x).toBeGreaterThan(sx);
    expect(c2x).toBeLessThan(ex);
  });

  it('smooth на вирівняній лінії лишається прямою (контрольні точки на тій самій осі)', () => {
    const straight = routes().find((r) => r.connectionId === 'meter->inverter')!;
    expect(straight.points).toHaveLength(2);
    const [, sy, , c1y, , c2y, , ey] = nums(linePath(straight, 'smooth'));
    expect([c1y, c2y, ey]).toEqual([sy, sy, sy]);
  });

  it('orthogonal дає ту саму ламану, що й раніше', () => {
    const r = routes().find((r) => r.points.length > 2)!;
    expect(linePath(r, 'orthogonal')).toBe(r.points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' '));
  });
});

describe('labelPoint', () => {
  it('smooth: середина кривої лежить між портами; коротка лінія без підпису', () => {
    const bent = routes().find((r) => r.points.length > 2)!;
    const m = labelPoint(bent, 'smooth')!;
    const s = bent.points[0];
    const e = bent.points[bent.points.length - 1];
    expect(m.x).toBeGreaterThan(Math.min(s.x, e.x));
    expect(m.x).toBeLessThan(Math.max(s.x, e.x));
    expect(m.y).toBeGreaterThan(Math.min(s.y, e.y) - 1);
    expect(m.y).toBeLessThan(Math.max(s.y, e.y) + 1);

    const tiny: Route = { connectionId: 't', fromSide: 'right', toSide: 'left', points: [{ x: 0, y: 0 }, { x: 20, y: 0 }] };
    expect(labelPoint(tiny, 'smooth')).toBeNull();
    expect(labelPoint(tiny, 'orthogonal')).toBeNull();
  });
});
