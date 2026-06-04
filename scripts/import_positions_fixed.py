import psycopg2
import json
import os
from typing import Dict, List, Any, Tuple

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'football',
    'password': 'football_pwd'
}

DATA_DIR = 'e:/gis软件工程/足球/football_data/statsbomb'

def minute_to_seconds(time_str: str) -> float:
    if time_str is None:
        return float('inf')
    m, s = time_str.split(':')
    return int(m) * 60 + int(s)

def load_lineups(match_id: int):
    path = os.path.join(DATA_DIR, 'events', f'{match_id}.json')
    with open(path, 'r', encoding='utf-8') as f:
        events_data = json.load(f)

    path = os.path.join(DATA_DIR, 'lineups', f'{match_id}.json')
    with open(path, 'r', encoding='utf-8') as f:
        lineups_data = json.load(f)

    events_by_id = {ev['id']: ev for ev in events_data}
    team_lineups = {t['team_id']: t['lineup'] for t in lineups_data}
    return events_by_id, team_lineups

def get_active_players(lineup: list, minute_seconds: float):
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

def ensure_player_exists(cursor, player_id: int, player_name: str):
    cursor.execute(
        'INSERT INTO players (player_id, player_name) VALUES (%s, %s) ON CONFLICT (player_id) DO NOTHING',
        (player_id, player_name)
    )

def import_match_positions(match_id: int):
    three_sixty_path = os.path.join(DATA_DIR, 'three-sixty', f'{match_id}.json')
    if not os.path.exists(three_sixty_path):
        print(f'  ⚠ 360°数据不存在: {match_id}')
        return 0

    with open(three_sixty_path, 'r', encoding='utf-8') as f:
        three_sixty_data = json.load(f)

    events_by_id, team_lineups = load_lineups(match_id)

    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()

    cursor.execute(
        'SELECT home_team_id, away_team_id FROM matches WHERE match_id = %s',
        (match_id,)
    )
    home_team_id, away_team_id = cursor.fetchone()

    total_positions = 0
    cache = {}

    for frame in three_sixty_data:
        event_uuid = frame['event_uuid']
        event = events_by_id.get(event_uuid)
        if not event:
            continue

        event_team_id = event['team']['id']
        total_seconds = event.get('minute', 0) * 60 + event.get('second', 0)

        is_event_home = (event_team_id == home_team_id)

        teammates = [p for p in frame['freeze_frame'] if p['teammate']]
        opponents = [p for p in frame['freeze_frame'] if not p['teammate']]

        if is_event_home:
            teammate_team_id = home_team_id
            teammate_team_type = 'home'
            opponent_team_id = away_team_id
            opponent_team_type = 'away'
        else:
            teammate_team_id = away_team_id
            teammate_team_type = 'away'
            opponent_team_id = home_team_id
            opponent_team_type = 'home'

        cache_key = (match_id, teammate_team_id, opponent_team_id, total_seconds)
        if cache_key not in cache:
            t_active = get_active_players(team_lineups[teammate_team_id], total_seconds)
            o_active = get_active_players(team_lineups[opponent_team_id], total_seconds)
            cache[cache_key] = (t_active, o_active)
            for p in t_active + o_active:
                ensure_player_exists(cursor, p['player_id'], p['player_name'])
        else:
            t_active, o_active = cache[cache_key]

        for i, player in enumerate(teammates):
            if i >= len(t_active):
                break
            real_id = t_active[i]['player_id']
            try:
                cursor.execute(
                    '''INSERT INTO player_positions
                       (match_id, event_uuid, player_id, team_type, is_actor, is_keeper, geom)
                       VALUES (%s, %s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 4326))''',
                    (match_id, event_uuid, real_id, teammate_team_type,
                     player.get('actor', False), player.get('keeper', False),
                     player['location'][0], player['location'][1])
                )
                total_positions += 1
            except Exception:
                pass

        for i, player in enumerate(opponents):
            if i >= len(o_active):
                break
            real_id = o_active[i]['player_id']
            try:
                cursor.execute(
                    '''INSERT INTO player_positions
                       (match_id, event_uuid, player_id, team_type, is_actor, is_keeper, geom)
                       VALUES (%s, %s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 4326))''',
                    (match_id, event_uuid, real_id, opponent_team_type,
                     player.get('actor', False), player.get('keeper', False),
                     player['location'][0], player['location'][1])
                )
                total_positions += 1
            except Exception:
                pass

    conn.commit()
    cursor.close()
    conn.close()
    return total_positions

def main():
    print('=' * 70)
    print('FootballGIS - 修复版: 球员位置导入 (真实ID + lineups映射)')
    print('=' * 70)
    print()

    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    cursor.execute('SELECT match_id FROM matches')
    match_ids = [row[0] for row in cursor.fetchall()]
    cursor.close()
    conn.close()

    print(f'找到 {len(match_ids)} 场比赛')

    for match_id in match_ids:
        print(f'处理比赛 {match_id}...')
        count = import_match_positions(match_id)
        if count > 0:
            print(f'  ✅ 导入了 {count} 个球员位置')

    print()
    print('=' * 70)
    print('导入完成!')
    print('=' * 70)

if __name__ == '__main__':
    main()
