import psycopg2
import time

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'postgres',
    'password': 'postgres'
}

print('检查数据库状态...')
print()

try:
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    
    tables = ['teams', 'matches', 'players', 'events', 'player_positions']
    
    for table in tables:
        cursor.execute(f'SELECT COUNT(*) FROM {table}')
        count = cursor.fetchone()[0]
        print(f'{table:20} : {count:>10,} 条记录')
    
    if tables.index('player_positions') < len(tables) -1:
        print()
        print('查看最近导入的球员位置数据:')
        cursor.execute('''
            SELECT match_id, COUNT(*) as positions_count
            FROM player_positions 
            GROUP BY match_id
            ORDER BY match_id DESC
            LIMIT 10
        ''')
        for row in cursor.fetchall():
            print(f'  Match {row[0]}: {row[1]:>5,} 个位置')
    
    cursor.close()
    conn.close()
    print()
    print('=' * 60)
    
except Exception as e:
    print(f'数据库错误: {e}')
