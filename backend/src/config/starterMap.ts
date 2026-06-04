import fs from 'fs';
import path from 'path';

type StarterMap = Record<string, Record<string, boolean>>;

let starterMap: StarterMap | null = null;

export function loadStarterMap(): StarterMap {
  if (starterMap) return starterMap;

  const mapPath = path.resolve(__dirname, '..', '..', '..', 'starter_map.json');

  if (!fs.existsSync(mapPath)) {
    console.warn('starter_map.json not found, all players treated as starters');
    return {};
  }

  try {
    starterMap = JSON.parse(fs.readFileSync(mapPath, 'utf-8'));
    console.log(`Loaded starter map: ${Object.keys(starterMap!).length} matches`);
    return starterMap!;
  } catch (e) {
    console.error('Failed to load starter_map.json:', e);
    return {};
  }
}

export function isStarter(matchId: number, playerId: number): boolean {
  const map = loadStarterMap();
  const matchMap = map[String(matchId)];
  if (!matchMap) return true;
  return matchMap[String(playerId)] ?? true;
}
