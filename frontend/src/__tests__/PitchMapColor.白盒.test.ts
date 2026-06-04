import { describe, test, expect } from 'vitest';

const HOME_COLORS = [
  '#e74c3c', '#c0392b', '#9b59b6', '#8e44ad', '#3498db',
  '#2980b9', '#1abc9c', '#16a085', '#f39c12', '#e67e22'
];

const AWAY_COLORS = [
  '#3498db', '#2980b9', '#2ecc71', '#27ae60', '#1abc9c',
  '#16a085', '#9b59b6', '#8e44ad', '#f1c40f', '#f39c12'
];

function getUniqueColor(playerId: number, teamType: 'home' | 'away'): string {
  const colors = teamType === 'home' ? HOME_COLORS : AWAY_COLORS;
  return colors[playerId % colors.length];
}

function getUniqueVoronoiColor(playerId: number, teamType: 'home' | 'away'): string {
  const baseColor = getUniqueColor(playerId, teamType);
  const hexToRgb = (hex: string) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? [
      parseInt(result[1], 16),
      parseInt(result[2], 16),
      parseInt(result[3], 16)
    ] : [0, 0, 0];
  };
  const [r, g, b] = hexToRgb(baseColor);
  return `rgba(${r},${g},${b},0.6)`;
}

describe('PitchMap 颜色逻辑白盒测试', () => {
  
  describe('getUniqueColor - 白盒测试', () => {
    
    test('UT-COLOR-001: 语句覆盖 - 主队球员获取颜色', () => {
      const color = getUniqueColor(1, 'home');
      expect(color).toBe(HOME_COLORS[1]);
    });

    test('UT-COLOR-002: 语句覆盖 - 客队球员获取颜色', () => {
      const color = getUniqueColor(1, 'away');
      expect(color).toBe(AWAY_COLORS[1]);
    });

    test('UT-COLOR-003: 条件覆盖 - 不同 playerId 测试取模运算', () => {
      expect(getUniqueColor(0, 'home')).toBe(HOME_COLORS[0]);
      expect(getUniqueColor(9, 'home')).toBe(HOME_COLORS[9]);
      expect(getUniqueColor(10, 'home')).toBe(HOME_COLORS[0]);
      expect(getUniqueColor(11, 'home')).toBe(HOME_COLORS[1]);
    });

    test('UT-COLOR-004: 语句覆盖 - Voronoi 颜色透明度计算', () => {
      const color = getUniqueVoronoiColor(1, 'home');
      expect(color).toContain('0.6');
    });

    test('UT-COLOR-005: 条件组合覆盖 - 测试所有颜色索引边界', () => {
      for (let i = 0; i < 20; i++) {
        const homeColor = getUniqueColor(i, 'home');
        const awayColor = getUniqueColor(i, 'away');
        
        expect(HOME_COLORS).toContain(homeColor);
        expect(AWAY_COLORS).toContain(awayColor);
        expect(homeColor).toBe(HOME_COLORS[i % HOME_COLORS.length]);
        expect(awayColor).toBe(AWAY_COLORS[i % AWAY_COLORS.length]);
      }
    });

    test('边界值分析 - playerId 最小值', () => {
      const color = getUniqueColor(0, 'home');
      expect(color).toBe(HOME_COLORS[0]);
    });

    test('边界值分析 - playerId 最大值', () => {
      const color = getUniqueColor(999999, 'home');
      expect(color).toBe(HOME_COLORS[999999 % HOME_COLORS.length]);
    });

    test('等价类划分 - 有效主队类型', () => {
      const color = getUniqueColor(5, 'home');
      expect(HOME_COLORS).toContain(color);
    });

    test('等价类划分 - 有效客队类型', () => {
      const color = getUniqueColor(5, 'away');
      expect(AWAY_COLORS).toContain(color);
    });

    test('getUniqueVoronoiColor - hex 转换为 rgb', () => {
      const color = getUniqueVoronoiColor(0, 'home');
      expect(color).toBe('rgba(231,76,60,0.6)');
    });

    test('getUniqueVoronoiColor - 不同球员返回不同颜色', () => {
      const color1 = getUniqueVoronoiColor(1, 'home');
      const color2 = getUniqueVoronoiColor(2, 'home');
      expect(color1).not.toBe(color2);
    });

    test('getUniqueVoronoiColor - 主队和客队颜色区分', () => {
      const homeColor = getUniqueVoronoiColor(1, 'home');
      const awayColor = getUniqueVoronoiColor(1, 'away');
      expect(homeColor).not.toBe(awayColor);
    });

    test('getUniqueVoronoiColor - 透明度固定为 0.6', () => {
      const color = getUniqueVoronoiColor(5, 'away');
      expect(color).toMatch(/,0\.6\)$/);
    });
  });

  describe('边界值分析测试', () => {
    
    test('BVA-VOR-009: 球员 ID 边界值 - playerId = 0', () => {
      const color = getUniqueColor(0, 'home');
      expect(color).toBe(HOME_COLORS[0]);
    });

    test('BVA-VOR-010: 球员 ID 边界值 - playerId = 99999', () => {
      const color = getUniqueColor(99999, 'home');
      expect(color).toBe(HOME_COLORS[99999 % HOME_COLORS.length]);
    });

    test('BVA: playerId = 10 (刚好超出数组长度)', () => {
      const color = getUniqueColor(10, 'home');
      expect(color).toBe(HOME_COLORS[0]);
    });

    test('BVA: playerId = 9 (刚好是数组最后一个索引)', () => {
      const color = getUniqueColor(9, 'home');
      expect(color).toBe(HOME_COLORS[9]);
    });

    test('BVA: 边界颜色验证', () => {
      expect(getUniqueColor(0, 'home')).toBe('#e74c3c');
      expect(getUniqueColor(9, 'home')).toBe('#e67e22');
      expect(getUniqueColor(0, 'away')).toBe('#3498db');
      expect(getUniqueColor(9, 'away')).toBe('#f39c12');
    });
  });

  describe('等价类划分测试', () => {
    
    test('EC-VOR-005: 主队类型等价类', () => {
      const color = getUniqueColor(5, 'home');
      expect(HOME_COLORS).toContain(color);
    });

    test('EC-VOR-006: 客队类型等价类', () => {
      const color = getUniqueColor(5, 'away');
      expect(AWAY_COLORS).toContain(color);
    });

    test('主队颜色池有10种独特颜色', () => {
      const uniqueColors = new Set(HOME_COLORS);
      expect(uniqueColors.size).toBe(10);
    });

    test('客队颜色池有10种独特颜色', () => {
      const uniqueColors = new Set(AWAY_COLORS);
      expect(uniqueColors.size).toBe(10);
    });

    test('主客队颜色池有部分重叠但不全相同', () => {
      const homeSet = new Set(HOME_COLORS);
      const awaySet = new Set(AWAY_COLORS);
      const intersection = [...homeSet].filter(x => awaySet.has(x));
      expect(intersection.length).toBeGreaterThan(0);
      expect(intersection.length).toBeLessThan(10);
    });
  });

  describe('集成测试 - 颜色逻辑组合', () => {

    test('完整流程: getUniqueColor → getUniqueVoronoiColor', () => {
      const voronoiColor = getUniqueVoronoiColor(5, 'home');

      // 检查 voronoiColor 是一个有效的 rgba 格式
      expect(voronoiColor).toMatch(/rgba\(\d+,\d+,\d+,0\.6\)/);
      expect(voronoiColor).toContain('0.6');
    });

    test('多个球员颜色的一致性', () => {
      const colors = [];
      for (let i = 0; i < 22; i++) {
        const teamType = i < 11 ? 'home' : 'away';
        const color = getUniqueColor(i, teamType);
        colors.push(color);
      }
      
      const uniqueColors = new Set(colors);
      expect(uniqueColors.size).toBeGreaterThanOrEqual(10);
    });

    test('相同球员ID总是返回相同颜色', () => {
      const color1 = getUniqueColor(100, 'home');
      const color2 = getUniqueColor(100, 'home');
      expect(color1).toBe(color2);
    });
  });
});
