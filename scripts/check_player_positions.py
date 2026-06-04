import psycopg2

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'postgres',
    'password': 'postgres'
}

def check_player_positions():
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        match_id = 3869685
        event_uuid = "0584ee21-e3dd-4d9f-95a0-5b5e84be25c3"
        
        print(f"检查Match {match_id}的player_positions...")
        
        # 检查player_positions表的记录数
        cursor.execute(
            "SELECT COUNT(*) FROM player_positions WHERE match_id = %s", 
            (match_id,)
        )
        total_pp = cursor.fetchone()[0]
        print(f"总player_positions记录: {total_pp}")
        
        # 检查是否有特定event_uuid的记录
        cursor.execute(
            "SELECT COUNT(*) FROM player_positions WHERE match_id = %s AND event_uuid = %s", 
            (match_id, event_uuid)
        )
        count = cursor.fetchone()[0]
        print(f"event_uuid {event_uuid}的记录: {count}")
        
        # 查看几个不同的event_uuid样本
        cursor.execute(
            "SELECT DISTINCT event_uuid FROM player_positions WHERE match_id = %s LIMIT 5", 
            (match_id,)
        )
        event_uuids = cursor.fetchall()
        print("\n示例event_uuid:")
        for uuid in event_uuids:
            cursor.execute(
                "SELECT COUNT(*) FROM player_positions WHERE match_id = %s AND event_uuid = %s", 
                (match_id, uuid[0])
            )
            cnt = cursor.fetchone()[0]
            print(f"  {uuid[0]}: {cnt}个记录")
        
        # 找一个有足够数据的event_uuid
        if len(event_uuids) > 0:
            test_uuid = event_uuids[0][0]
            print(f"\n测试event_uuid: {test_uuid}")
            cursor.execute(
                "SELECT player_id, team_type, x, y FROM player_positions WHERE match_id = %s AND event_uuid = %s", 
                (match_id, test_uuid)
            )
            players = cursor.fetchall()
            print(f"找到 {len(players)} 个球员位置:")
            for p in players:
                print(f"  Player {p[0]} ({p[1]}) at ({p[2]}, {p[3]})")
        
        cursor.close()
        conn.close()
        
    except Exception as e:
        print(f"Error: {e}")
        import traceback
        traceback.print_exc()

if __name__ == '__main__':
    check_player_positions()
