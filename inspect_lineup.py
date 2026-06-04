import json

with open(r'e:\gis软件工程\足球\football_data\statsbomb\lineups\3857255.json', encoding='utf-8') as f:
    data = json.load(f)

print("Type:", type(data).__name__, "| Teams:", len(data))
print()
for team in data:
    print(f"  Team: {team['team_name']} (id={team['team_id']})")
    print(f"  Players in squad: {len(team['lineup'])}")
    print()
    for p in team['lineup'][:3]:
        print(f"    #{p['jersey_number']} {p['player_name']} (id={p['player_id']})")
        for pos in p['positions']:
            print(f"      -> {pos['position']} | {pos['start_reason']} | {pos['from']} to {pos.get('to', 'end')}")
        for card in p.get('cards', []):
            print(f"      !! {card['card_type']} at {card['time']} - {card['reason']}")
        print()
    print(f"    ... and {len(team['lineup']) - 3} more players")
    print()

# Key fields
p0 = data[0]['lineup'][1]
print("=== Key fields per player ===")
print(json.dumps(list(p0.keys()), ensure_ascii=False))
print()
print("=== Positions array structure ===")
print(json.dumps(p0['positions'], ensure_ascii=False, indent=2))
