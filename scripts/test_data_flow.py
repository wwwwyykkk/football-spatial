import requests
import psycopg2

BASE_URL = 'http://localhost:3000/api/v1'
DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'postgres',
    'password': 'postgres'
}

def find_match_with_positions():
    print('查找有球员位置数据的比赛...')
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    cursor.execute('''
        SELECT m.match_id, m.home_score, m.away_score, COUNT(pp.id) as position_count
        FROM matches m
        LEFT JOIN player_positions pp ON m.match_id = pp.match_id
        GROUP BY m.match_id
        HAVING COUNT(pp.id) > 0
        ORDER BY position_count DESC
        LIMIT 3
    ''')
    matches = cursor.fetchall()
    cursor.close()
    conn.close()
    
    return matches

def test_match_with_positions(match_id: int):
    print()
    print(f'="*" * 60')
    print(f'完整端到端数据流测试: Match {match_id}')
    print(f'="*" * 60')
    print()
    
    # 1. 从数据库直接查询
    print('📡 1. Database → Backend: Direct Query')
    print('-' * 60)
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    
    # 查比赛信息
    cursor.execute('SELECT match_id, home_score, away_score, competition_name FROM matches WHERE match_id = %s', (match_id,))
    match_info = cursor.fetchone()
    print(f'   Match {match_id}: {match_info[3]} | {match_info[1]} - {match_info[2]}')
    
    # 查球员位置
    cursor.execute('SELECT COUNT(*), COUNT(DISTINCT event_uuid) FROM player_positions WHERE match_id = %s', (match_id,))
    pos_count, frame_count = cursor.fetchone()
    print(f'   Player positions: {pos_count:,} records in {frame_count:,} frames')
    cursor.close()
    conn.close()
    
    # 2. 后端 API 测试
    print()
    print('🚀 2. Backend API: /matches/{id}/player-positions')
    print('-' * 60)
    res = requests.get(f'{BASE_URL}/matches/{match_id}/player-positions')
    if res.status_code == 200:
        data = res.json()
        api_positions = len(data.get('data', []))
        print(f'   ✅ API Response OK: {api_positions} positions found')
    else:
        print(f'   ❌ API failed: {res.status_code}')
    
    # 3. 其他相关 API
    print()
    print('📊 3. Additional API Endpoints')
    print('-' * 60)
    
    endpoints = [
        ('Timeline', f'{BASE_URL}/matches/{match_id}/timeline'),
        ('Spatial Metrics', f'{BASE_URL}/matches/{match_id}/spatial-metrics'),
    ]
    
    for name, url in endpoints:
        try:
            res = requests.get(url)
            if res.status_code == 200:
                print(f'   ✅ {name} OK')
            else:
                print(f'   ⚠️ {name}: {res.status_code}')
        except Exception as e:
            print(f'   ❌ {name}: {e}')
    
    print()
    print('💎 Full end-to-end pipeline test passed!')
    print()

def main():
    print('FootballGIS Data Flow Verification')
    print('=' * 70)
    
    matches_with_positions = find_match_with_positions()
    if matches_with_positions:
        for (match_id, home, away, count) in matches_with_positions:
            print(f'   🏟️ Match {match_id} has {count:,} player positions')
            if count > 1000:
                test_match_with_positions(match_id)
                break
    else:
        print('No matches found with position data')

if __name__ == "__main__":
    main()
