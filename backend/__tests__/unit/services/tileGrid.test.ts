import { resolveTileCoord, TILE_MAX_ZOOM, TileQueryError } from '../../../src/services/tileGrid';

describe('tileGrid — 球场局部瓦片矩阵', () => {
  test('z=0 唯一瓦片覆盖完整 120×80 球场', () => {
    expect(resolveTileCoord(0, 0, 0)).toEqual({
      z: 0,
      x: 0,
      y: 0,
      minX: 0,
      minY: 0,
      maxX: 120,
      maxY: 80,
    });
  });

  test('z=1 使用 XYZ 约定：y=0 在球场顶部（y=80）', () => {
    expect(resolveTileCoord(1, 0, 0)).toEqual({
      z: 1,
      x: 0,
      y: 0,
      minX: 0,
      minY: 40,
      maxX: 60,
      maxY: 80,
    });
    expect(resolveTileCoord(1, 1, 1)).toEqual({
      z: 1,
      x: 1,
      y: 1,
      minX: 60,
      minY: 0,
      maxX: 120,
      maxY: 40,
    });
  });

  test('字符串坐标可解析，非法坐标抛出 TileQueryError', () => {
    expect(resolveTileCoord('2', '0', '3')).toMatchObject({ z: 2, x: 0, y: 3, maxX: 30, maxY: 20 });

    expect(() => resolveTileCoord(-1, 0, 0)).toThrow(TileQueryError);
    expect(() => resolveTileCoord(TILE_MAX_ZOOM + 1, 0, 0)).toThrow(TileQueryError);
    expect(() => resolveTileCoord(0, 1, 0)).toThrow(TileQueryError);
    expect(() => resolveTileCoord(1, 0, 2)).toThrow(TileQueryError);
    expect(() => resolveTileCoord('a', '0', '0')).toThrow(TileQueryError);
    expect(() => resolveTileCoord(1.5, 0, 0)).toThrow(TileQueryError);
  });
});
