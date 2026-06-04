import { describe, test, expect } from 'vitest';
import {
  normalizeX, normalizeY,
  formatMinute, formatControlRatio,
} from '../utils/pitchUtils';

describe('pitchUtils — 纯函数单元测试', () => {

  describe('normalizeX', () => {
    test('正常值不修改', () => {
      expect(normalizeX(60)).toBe(60);
    });

    test('负值裁剪为 0 (下边界)', () => {
      expect(normalizeX(-1)).toBe(0);
      expect(normalizeX(-100)).toBe(0);
    });

    test('超出裁剪为 PITCH_WIDTH (上边界)', () => {
      expect(normalizeX(121)).toBe(120);
      expect(normalizeX(200)).toBe(120);
    });

    test('边界值 0', () => {
      expect(normalizeX(0)).toBe(0);
    });

    test('边界值 PITCH_WIDTH', () => {
      expect(normalizeX(120)).toBe(120);
    });
  });

  describe('normalizeY', () => {
    test('正常值不修改', () => {
      expect(normalizeY(40)).toBe(40);
    });

    test('负值裁剪为 0', () => {
      expect(normalizeY(-1)).toBe(0);
    });

    test('超出裁剪为 PITCH_HEIGHT', () => {
      expect(normalizeY(81)).toBe(80);
      expect(normalizeY(200)).toBe(80);
    });

    test('边界值 0 和 PITCH_HEIGHT', () => {
      expect(normalizeY(0)).toBe(0);
      expect(normalizeY(80)).toBe(80);
    });
  });

  describe('formatMinute', () => {
    test('上半场 (0-45)', () => {
      expect(formatMinute(0)).toBe("1H 0'");
      expect(formatMinute(1)).toBe("1H 1'");
      expect(formatMinute(45)).toBe("1H 45'");
    });

    test('下半场 (46-90)', () => {
      expect(formatMinute(46)).toBe("2H 1'");
      expect(formatMinute(90)).toBe("2H 45'");
    });

    test('加时赛上半场 (91-95)', () => {
      expect(formatMinute(91)).toBe("3H 1'");
      expect(formatMinute(95)).toBe("3H 5'");
    });

    test('加时赛下半场 (96+)', () => {
      expect(formatMinute(96)).toBe("4H 1'");
      expect(formatMinute(105)).toBe("4H 10'");
    });
  });

  describe('formatControlRatio', () => {
    test('50% 控制率', () => {
      expect(formatControlRatio(0.5)).toBe('50.0%');
    });

    test('100% 控制率', () => {
      expect(formatControlRatio(1)).toBe('100.0%');
    });

    test('0% 控制率', () => {
      expect(formatControlRatio(0)).toBe('0.0%');
    });

    test('小数比率', () => {
      expect(formatControlRatio(0.5432)).toBe('54.3%');
    });

    test('极小比率', () => {
      expect(formatControlRatio(0.001)).toBe('0.1%');
    });
  });
});
