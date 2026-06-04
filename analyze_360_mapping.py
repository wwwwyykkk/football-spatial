import json

three_sixty_path = r'e:\gis软件工程\足球\football_data\statsbomb\three-sixty\3857255.json'
lineups_path = r'e:\gis软件工程\足球\football_data\statsbomb\lineups\3857255.json'
events_path = r'e:\gis软件工程\足球\football_data\statsbomb\events\3857255.json'

with open(three_sixty_path, encoding='utf-8') as f:
    three_sixty = json.load(f)
with open(lineups_path, encoding='utf-8') as f:
    lineups = json.load(f)
with open(events_path, encoding='utf-8') as f:
    events = json.load(f)

events_by_id = {ev['id']: ev for ev in events}

def minute_to_seconds(time_str):
    if time_str is None: return float('inf')
    m, s = time_str.split(':')
    return int(m) * 60 + int(s)

def get_active_players(lineup, minute_seconds):
    active = []
    for p in lineup:
        for pos in p.get('positions', []):
            from_sec = minute_to_seconds(pos.get('from', '00:00'))
            to_sec = minute_to_seconds(pos.get('to'))
            if from_sec <= minute_seconds <= to_sec:
                active.append({
                    'player_id': p['player_id'],
                    'player_name': p['player_name'],
                    'jersey_number': p['jersey_number'],
                })
                break
    return active

team_name_to_lineup = {t['team_name']: t['lineup'] for t in lineups}

# Verify GK positions across 5 random frames
import random
random.seed(42)
sample_indices = sorted(random.sample(range(len(three_sixty)), 5))

print("=== 门将位置验证 (5 随机帧) ===")
for idx in sample_indices:
    ev_360 = three_sixty[idx]
    event = events_by_id.get(ev_360['event_uuid'])
    if not event: continue
    
    ev_team = event['team']['name']
    total_sec = event.get('minute', 0) * 60 + event.get('second', 0)
    other_team = [t['team_name'] for t in lineups if t['team_name'] != ev_team][0]
    
    ev_active = get_active_players(team_name_to_lineup[ev_team], total_sec)
    ot_active = get_active_players(team_name_to_lineup[other_team], total_sec)
    
    # Find GKs
    teammates = [p for p in ev_360['freeze_frame'] if p['teammate']]
    opponents = [p for p in ev_360['freeze_frame'] if not p['teammate']]
    
    ev_gk_idx = next((i for i, p in enumerate(ev_active) if p['jersey_number'] in [1, 12, 23]), None)
    ot_gk_idx = next((i for i, p in enumerate(ot_active) if p['jersey_number'] in [1, 12, 23, 13]), None)
    
    if ev_gk_idx is not None and ev_gk_idx < len(teammates):
        gk_name = ev_active[ev_gk_idx]['player_name']
        gk_loc = teammates[ev_gk_idx]['location']
        print(f"  Frame {idx}: {ev_team} GK=#{ev_active[ev_gk_idx]['jersey_number']} {gk_name} @ ({gk_loc[0]:.0f}, {gk_loc[1]:.0f})")
    if ot_gk_idx is not None and ot_gk_idx < len(opponents):
        gk_name = ot_active[ot_gk_idx]['player_name']
        gk_loc = opponents[ot_gk_idx]['location']
        print(f"           {other_team} GK=#{ot_active[ot_gk_idx]['jersey_number']} {gk_name} @ ({gk_loc[0]:.0f}, {gk_loc[1]:.0f})")

print()
print("=== 球员数统计 (全部 3968 帧) ===")
from collections import Counter
counts = Counter(len(ev['freeze_frame']) for ev in three_sixty)
for n in sorted(counts)[:20]:
    print(f"  {n} 球员: {counts[n]} 帧")
