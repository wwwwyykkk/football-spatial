import json, os

DATA_DIR = 'e:/gis软件工程/足球/football_data/statsbomb'

result = {}

for fname in os.listdir(os.path.join(DATA_DIR, 'lineups')):
    match_id = fname.replace('.json', '')
    lu_path = os.path.join(DATA_DIR, 'lineups', fname)
    with open(lu_path, encoding='utf-8') as f:
        data = json.load(f)

    team_players = {}
    for t in data:
        for p in t['lineup']:
            positions = p.get('positions', [])
            is_starter = bool(positions and positions[0].get('from') == '00:00')
            team_players[str(p['player_id'])] = is_starter

    result[match_id] = team_players

out_path = os.path.join(os.path.dirname(__file__), '..', 'starter_map.json')
with open(out_path, 'w', encoding='utf-8') as f:
    json.dump(result, f, ensure_ascii=False)

total_matches = len(result)
total_players = sum(len(v) for v in result.values())
total_starters = sum(sum(1 for is_st in v.values() if is_st) for v in result.values())
print(f'Generated: {total_matches} matches, {total_players} players ({total_starters} starters, {total_players - total_starters} substitutes)')
print(f'Saved to: {out_path}')
