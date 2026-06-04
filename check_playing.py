import json
path = r'e:\gis软件工程\足球\football_data\statsbomb\lineups\3857255.json'
with open(path, encoding='utf-8') as f:
    data = json.load(f)
for team in data:
    playing = [p for p in team['lineup'] if len(p.get('positions', [])) > 0]
    reserve = [p for p in team['lineup'] if len(p.get('positions', [])) == 0]
    print(f'{team["team_name"]} ({team["team_id"]}):')
    print(f'  Playing: {len(playing)}, Reserve: {len(reserve)}')
    for p in playing[:3]:
        print(f'    #{p["jersey_number"]} {p["player_name"]} id={p["player_id"]} -> {p["positions"][0]["position"]}')
    for p in reserve[:3]:
        print(f'    #{p["jersey_number"]} {p["player_name"]} id={p["player_id"]} -> (reserve)')
