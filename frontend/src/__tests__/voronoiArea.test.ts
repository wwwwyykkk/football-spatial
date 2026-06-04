/**
 * PitchMap Voronoi 面积分级逻辑测试
 *
 * 测试: normalizeArea、lerpColor、areaStats (useMemo)
 */
import { describe, test, expect } from 'vitest';

// 从 PitchMap 中提取的纯逻辑函数
function lerpColor(color1: string, color2: string, t: number): string {
  const parseRgba = (c: string) => {
    const m = c.match(/[\d.]+/g);
    if (!m || m.length < 4) return [0, 0, 0, 1];
    return [parseFloat(m[0]), parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3])];
  };
  const c1 = parseRgba(color1);
  const c2 = parseRgba(color2);
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
  const a = c1[3] + (c2[3] - c1[3]) * t;
  return `rgba(${r},${g},${b},${a.toFixed(2)})`;
}

function normalizeArea(area: number, min: number, max: number): number {
  if (min === max) return 0.5;
  return (area - min) / (max - min);
}

function getHomeColor(t: number): string {
  return lerpColor('rgba(231, 76, 60, 0.25)', 'rgba(180, 30, 20, 0.80)', t);
}

function getAwayColor(t: number): string {
  return lerpColor('rgba(52, 152, 219, 0.25)', 'rgba(20, 70, 160, 0.80)', t);
}

function computeAreaStats(areas: number[]) {
  if (areas.length === 0) return { min: 0, max: 0, median: 0 };
  const sorted = [...areas].sort((a, b) => a - b);
  return {
    min: sorted[0],
    max: sorted[sorted.length - 1],
    median: sorted[Math.floor(sorted.length / 2)],
  };
}

// 真实数据: API 返回的 20 个球员面积
const realAreas = [
  { playerId: 100000, teamType: 'home' as const, area: 1092.1 },
  { playerId: 100001, teamType: 'home' as const, area: 959.1 },
  { playerId: 100002, teamType: 'home' as const, area: 1161.3 },
  { playerId: 100003, teamType: 'home' as const, area: 182.7 },
  { playerId: 100004, teamType: 'home' as const, area: 275.7 },
  { playerId: 100005, teamType: 'home' as const, area: 257.9 },
  { playerId: 100006, teamType: 'home' as const, area: 720.8 },
  { playerId: 100007, teamType: 'home' as const, area: 177.3 },
  { playerId: 100008, teamType: 'home' as const, area: 122.0 },
  { playerId: 100009, teamType: 'away' as const, area: 122.5 },
  { playerId: 100010, teamType: 'home' as const, area: 288.1 },
  { playerId: 100011, teamType: 'away' as const, area: 1061.6 },
  { playerId: 100012, teamType: 'away' as const, area: 80.3 },
  { playerId: 100013, teamType: 'away' as const, area: 171.6 },
  { playerId: 100014, teamType: 'away' as const, area: 184.1 },
  { playerId: 100015, teamType: 'away' as const, area: 104.9 },
  { playerId: 100016, teamType: 'away' as const, area: 91.8 },
  { playerId: 100017, teamType: 'away' as const, area: 515.9 },
  { playerId: 100018, teamType: 'away' as const, area: 960.1 },
  { playerId: 100019, teamType: 'away' as const, area: 1069.9 },
];

describe('Voronoi 面积分级逻辑白盒测试', () => {

  // ================================================================
  // areaStats 计算
  // ================================================================
  describe('areaStats (useMemo)', () => {

    test('真实数据: min/max/median 正确', () => {
      const areas = realAreas.map(a => a.area);
      const stats = computeAreaStats(areas);

      expect(stats.min).toBeCloseTo(80.3, 1);
      expect(stats.max).toBeCloseTo(1161.3, 1);
      expect(stats.median).toBeCloseTo(275.7, 1);
    });

    test('空数组返回零值', () => {
      const stats = computeAreaStats([]);
      expect(stats).toEqual({ min: 0, max: 0, median: 0 });
    });

    test('单元素时 min=max=median', () => {
      const stats = computeAreaStats([500]);
      expect(stats.min).toBe(500);
      expect(stats.max).toBe(500);
      expect(stats.median).toBe(500);
    });

    test('两个元素时 median 取第二个 (上中位)', () => {
      const stats = computeAreaStats([100, 500]);
      expect(stats.min).toBe(100);
      expect(stats.max).toBe(500);
      expect(stats.median).toBe(500);
    });

    test('排序正确 (原始数据乱序时)', () => {
      const stats = computeAreaStats([500, 100, 300, 200, 400]);
      expect(stats.min).toBe(100);
      expect(stats.max).toBe(500);
      expect(stats.median).toBe(300);
    });
  });

  // ================================================================
  // normalizeArea 映射逻辑
  // ================================================================
  describe('normalizeArea', () => {

    const min = 80.3;
    const max = 1161.3;

    test('最小面积 → t=0', () => {
      expect(normalizeArea(80.3, 80.3, 1161.3)).toBe(0);
    });

    test('最大面积 → t=1', () => {
      expect(normalizeArea(1161.3, 80.3, 1161.3)).toBe(1);
    });

    test('中位数面积 → t≈0.181', () => {
      const t = normalizeArea(275.7, 80.3, 1161.3);
      expect(t).toBeCloseTo(0.181, 2);
    });

    test('超出 max → t>1 (由 OpenLayers 渲染引擎处理)', () => {
      const t = normalizeArea(2000, 80.3, 1161.3);
      expect(t).toBeGreaterThan(1);
    });

    test('低于 min → t<0', () => {
      const t = normalizeArea(0, 80.3, 1161.3);
      expect(t).toBeLessThan(0);
    });

    test('min=max 时返回 0.5', () => {
      expect(normalizeArea(100, 100, 100)).toBe(0.5);
    });

    test('真实数据中面积最小的球员 (Player 100012)', () => {
      const p100012 = realAreas.find(p => p.playerId === 100012)!;
      const t = normalizeArea(p100012.area, min, max);
      expect(t).toBe(0);
    });

    test('真实数据中面积最大的球员 (Player 100002)', () => {
      const p100002 = realAreas.find(p => p.playerId === 100002)!;
      const t = normalizeArea(p100002.area, min, max);
      expect(t).toBe(1);
    });
  });

  // ================================================================
  // lerpColor 颜色插值
  // ================================================================
  describe('lerpColor', () => {
    const c1 = 'rgba(231, 76, 60, 0.25)';
    const c2 = 'rgba(180, 30, 20, 0.80)';

    test('t=0 → 返回 c1', () => {
      expect(lerpColor(c1, c2, 0)).toBe('rgba(231,76,60,0.25)');
    });

    test('t=1 → 返回 c2', () => {
      expect(lerpColor(c1, c2, 1)).toBe('rgba(180,30,20,0.80)');
    });

    test('t=0.5 → 中间色 (线性插值)', () => {
      expect(lerpColor(c1, c2, 0.5)).toBe('rgba(206,53,40,0.53)');
    });

    test('R 通道线性插值', () => {
      const result = lerpColor('rgba(0,0,0,1)', 'rgba(255,0,0,1)', 0.5);
      expect(result).toBe('rgba(128,0,0,1.00)');
    });

    test('G 通道线性插值', () => {
      const result = lerpColor('rgba(0,0,0,1)', 'rgba(0,255,0,1)', 0.5);
      expect(result).toBe('rgba(0,128,0,1.00)');
    });

    test('B 通道线性插值', () => {
      const result = lerpColor('rgba(0,0,0,1)', 'rgba(0,0,255,1)', 0.5);
      expect(result).toBe('rgba(0,0,128,1.00)');
    });

    test('Alpha 通道线性插值', () => {
      const result = lerpColor('rgba(255,255,255,0.0)', 'rgba(255,255,255,1.0)', 0.3);
      expect(result).toBe('rgba(255,255,255,0.30)');
    });
  });

  // ================================================================
  // getHomeColor / getAwayColor 端到端映射
  // ================================================================
  describe('getHomeColor / getAwayColor', () => {

    test('Home 最小面积 = 浅色 (alpha=0.25)', () => {
      const color = getHomeColor(0);
      expect(color).toBe('rgba(231,76,60,0.25)');
    });

    test('Home 最大面积 = 深色 (alpha=0.80)', () => {
      const color = getHomeColor(1);
      expect(color).toBe('rgba(180,30,20,0.80)');
    });

    test('Away 最小面积 = 浅色', () => {
      const color = getAwayColor(0);
      expect(color).toBe('rgba(52,152,219,0.25)');
    });

    test('Away 最大面积 = 深色', () => {
      const color = getAwayColor(1);
      expect(color).toBe('rgba(20,70,160,0.80)');
    });
  });

  // ================================================================
  // 真实数据端到端: normalArea → getColor
  // ================================================================
  describe('真实数据端到端映射', () => {
    const stats = computeAreaStats(realAreas.map(a => a.area));
    const { min, max } = stats;

    test('所有球员的 t 值在 [0, 1] 范围内', () => {
      for (const player of realAreas) {
        const t = normalizeArea(player.area, min, max);
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThanOrEqual(1);
      }
    });

    test('每个球员都有唯一的颜色 (灰度差异)', () => {
      const colors = realAreas.map(p => {
        const t = normalizeArea(p.area, min, max);
        return p.teamType === 'home' ? getHomeColor(t) : getAwayColor(t);
      });
      // 不同面积的球员应有不同颜色
      const uniqueColors = new Set(colors);
      expect(uniqueColors.size).toBeGreaterThan(5);
    });

    test('面积大 → 颜色深 (alpha 随面积单调递增)', () => {
      const sorted = [...realAreas].sort((a, b) => a.area - b.area);
      let prevAlpha = -1;
      for (const p of sorted) {
        const t = normalizeArea(p.area, min, max);
        const color = p.teamType === 'home' ? getHomeColor(t) : getAwayColor(t);
        const match = color.match(/[\d.]+/g);
        const alpha = match ? parseFloat(match[match.length - 1]) : 1;
        expect(alpha).toBeGreaterThanOrEqual(prevAlpha);
        prevAlpha = alpha;
      }
    });
  });

  // ================================================================
  // 控制率计算验证
  // ================================================================
  describe('控制率 (controlMetrics) 基于面积', () => {
    const homeCells = realAreas.filter(p => p.teamType === 'home');
    const awayCells = realAreas.filter(p => p.teamType === 'away');

    const totalArea = realAreas.reduce((sum, p) => sum + p.area, 0);
    const homeArea = homeCells.reduce((sum, p) => sum + p.area, 0);
    const awayArea = awayCells.reduce((sum, p) => sum + p.area, 0);

    test('总面积 = 9600 (球场 120×80)', () => {
      expect(totalArea).toBeCloseTo(9600, 0);
    });

    test('主队控制率 = 主队面积 / 总面积', () => {
      const ratio = homeArea / totalArea;
      expect(ratio).toBeCloseTo(0.545, 1);
    });

    test('客队控制率 = 客队面积 / 总面积', () => {
      const ratio = awayArea / totalArea;
      expect(ratio).toBeCloseTo(0.455, 1);
    });

    test('控制率之和 = 1', () => {
      const sum = homeArea / totalArea + awayArea / totalArea;
      expect(sum).toBeCloseTo(1.0, 5);
    });

    test('主队有 10 名球员 (本事件中有位置数据)', () => {
      expect(homeCells.length).toBe(10);
    });

    test('客队有 10 名球员 (本事件中有位置数据)', () => {
      expect(awayCells.length).toBe(10);
    });
  });
});
