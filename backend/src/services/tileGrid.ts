export const PITCH_WIDTH = 120;
export const PITCH_HEIGHT = 80;
export const TILE_MAX_ZOOM = 6;
export const TILE_EXTENT = 4096;
export const TILE_BUFFER = 64;

export class TileQueryError extends Error {}

export interface TileCoord {
  z: number;
  x: number;
  y: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function parseInteger(raw: unknown, name: string): number {
  const value = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
  if (!Number.isInteger(value)) {
    throw new TileQueryError(`${name} must be an integer`);
  }
  return value;
}

/**
 * 球场局部瓦片矩阵：extent 固定为 120×80 米（SRID 0），采用 XYZ 约定，
 * y=0 在球场顶部（y=80），与 OpenLayers TileGrid 默认原点（左上角）一致。
 */
export function resolveTileCoord(rawZ: unknown, rawX: unknown, rawY: unknown): TileCoord {
  const z = parseInteger(rawZ, 'z');
  const x = parseInteger(rawX, 'x');
  const y = parseInteger(rawY, 'y');

  if (z < 0 || z > TILE_MAX_ZOOM) {
    throw new TileQueryError(`z must be an integer between 0 and ${TILE_MAX_ZOOM}`);
  }
  const limit = 2 ** z;
  if (x < 0 || x >= limit || y < 0 || y >= limit) {
    throw new TileQueryError(`x and y must be integers between 0 and ${limit - 1} for z=${z}`);
  }

  const tileWidth = PITCH_WIDTH / limit;
  const tileHeight = PITCH_HEIGHT / limit;
  const minX = x * tileWidth;
  const maxX = (x + 1) * tileWidth;
  const maxY = PITCH_HEIGHT - y * tileHeight;
  const minY = PITCH_HEIGHT - (y + 1) * tileHeight;

  return { z, x, y, minX, minY, maxX, maxY };
}
