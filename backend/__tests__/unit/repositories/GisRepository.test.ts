import { assertSafeIdentifier, GisRepository } from '../../../src/repositories/GisRepository';

describe('GisRepository 安全与标识符校验', () => {
  test('合法标识符通过校验', () => {
    expect(assertSafeIdentifier('player_positions')).toBe('player_positions');
    expect(assertSafeIdentifier('start_geom')).toBe('start_geom');
  });

  test('非法标识符（含空格/分号/引号）被拒绝', () => {
    expect(() => assertSafeIdentifier('events; DROP TABLE matches')).toThrow('Invalid SQL identifier');
    expect(() => assertSafeIdentifier('"geom"')).toThrow('Invalid SQL identifier');
    expect(() => assertSafeIdentifier('')).toThrow('Invalid SQL identifier');
  });

  test('空标识符（图层未配置 match_field 时）会被拒绝，避免拼接空列名', async () => {
    const repo = new GisRepository();
    const layer = {
      layerId: 'pitch',
      displayName: '球场',
      description: null,
      geometryType: 'POLYGON',
      srid: 0,
      sourceTable: 'pitch',
      geometryColumn: 'geom',
      idField: 'pitch_id',
      matchField: null,
      frameField: null,
      timeField: null,
      isDerived: false,
    };

    await expect(
      repo.findFeatures(layer, { matchId: 1, limit: 10, offset: 0 })
    ).rejects.toThrow('Invalid SQL identifier');
  });
});
