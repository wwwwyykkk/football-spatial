import psycopg2
import json
import os
from typing import Dict, List, Any

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'football',
    'password': 'football_pwd'
}

DATA_DIR = 'e:/gis软件工程/足球/football_data/statsbomb'

def get_match_ids():
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    cursor.execute('SELECT match_id FROM matches')
    match_ids = [row[0] for row in cursor.fetchall()]
    cursor.close()
    conn.close()
    return match_ids

def get_player_names_map():
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    cursor.execute('SELECT player_id, player_name FROM players')
    player_map = {row[0]: row[1] for row in cursor.fetchall()}
    cursor.close()
    conn.close()
    return player_map

def import_player_positions(match_id: int):
    three_sixty_path = os.path.join(DATA_DIR, 'three-sixty', f'{match_id}.json')
    if not os.path.exists(three_sixty_path):
        print(f'  ⚠️  360°数据不存在: {match_id}')
        return 0
    
    with open(three_sixty_path, 'r', encoding='utf-8') as f:
        three_sixty_data = json.load(f)
    
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    
    total_positions = 0
    for frame in three_sixty_data:
        event_uuid = frame['event_uuid']
        for i, player_pos in enumerate(frame['freeze_frame']):
            location = player_pos['location']
            is_teammate = player_pos.get('teammate', False)
            is_actor = player_pos.get('actor', False)
            is_keeper = player_pos.get('keeper', False)
            
            player_id = player_pos.get('player', {}).get('id', 100000 + i)  # Fallback ID if missing
            
            try:
                cursor.execute(
                    '''
                    INSERT INTO player_positions (match_id, event_uuid, player_id, team_type, is_actor, is_keeper, geom)
                    VALUES (%s, %s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 0))
                    ''',
                    (match_id, event_uuid, player_id, 'home' if is_teammate else 'away', 
                     is_actor, is_keeper, location[0], location[1])
                )
                total_positions += 1
            except Exception as e:
                pass  # Skip duplicates
    
    conn.commit()
    cursor.close()
    conn.close()
    return total_positions

def main():
    print('=' * 70)
    print('FootballGIS - 360° Player Positions Import')
    print('=' * 70)
    
    match_ids = get_match_ids()
    print(f'找到 {len(match_ids)} 场比赛')
    print()
    
    total_imported = 0
    for match_id in match_ids:
        print(f'处理比赛 {match_id}...')
        count = import_player_positions(match_id)
        if count > 0:
            print(f'  ✅ 导入了 {count} 个球员位置')
        total_imported += count
    
    print()
    print('=' * 70)
    print(f'总计导入了 {total_imported} 个球员位置数据!')
    print('=' * 70)

if __name__ == '__main__':
    main()

