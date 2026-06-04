import json, os

DATA_DIR = 'e:/gis软件工程/足球/football_data/statsbomb'
lu_path = os.path.join(DATA_DIR, 'lineups', '3857255.json')

with open(lu_path, encoding='utf-8') as f:
    data = json.load(f)

for t in data:
    team_name = t.get('team_name', 'Unknown')
    print(f'Team: {team_name} (id={t["team_id"]})')
    print(f'  Starters:')
    for p in t['lineup']:
        positions = p.get('positions', [])
        if positions and positions[0].get('from') == '00:00':
            print(f'    {p["player_name"]} (#{p["jersey_number"]}) - {p.get("position",{})}')
    print(f'  Substitutes:')
    for p in t['lineup']:
        positions = p.get('positions', [])
        if not positions or positions[0].get('from') != '00:00':
            from_time = positions[0].get('from', 'N/A') if positions else 'empty'
            print(f'    {p["player_name"]} (#{p["jersey_number"]}) - from {from_time}')
    print()
