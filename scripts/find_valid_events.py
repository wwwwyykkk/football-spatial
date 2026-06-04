import psycopg2

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'postgres',
    'password': 'postgres'
}

def find_valid_event_uuids():
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        match_id = 3869685
        
        # 先找出所有有player_positions的event_uuid
        cursor.execute(
            """
            SELECT DISTINCT pp.event_uuid
            FROM player_positions pp
            WHERE pp.match_id = %s
            """, 
            (match_id,)
        )
        position_event_uuids = {row[0] for row in cursor.fetchall()}
        print(f"有位置数据的event_uuid数量: {len(position_event_uuids)}")
        
        # 获取timeline中的事件
        cursor.execute(
            """
            SELECT event_id, minute, player_id, event_type
            FROM events
            WHERE match_id = %s
            ORDER BY minute, second
            """, 
            (match_id,)
        )
        all_timeline_events = cursor.fetchall()
        print(f"timeline中事件总数: {len(all_timeline_events)}")
        
        # 找到同时有player_positions的事件
        valid_events = []
        for event in all_timeline_events:
            event_id = event[0]
            if event_id in position_event_uuids:
                valid_events.append(event)
                if len(valid_events) >= 5:
                    break
        
        print(f"\n找到的前5个有效事件:")
        for v in valid_events:
            print(f"  {v[0]} (Minute: {v[1]}, Player: {v[2]}, Type: {v[3]})")
        
        if valid_events:
            first_valid = valid_events[0]
            print(f"\n测试第一个有效事件: {first_valid[0]}")
            
            # 查询该事件对应的player_positions
            cursor.execute(
                """
                SELECT pp.player_id, pp.team_type, p.player_name, ST_X(pp.geom) as x, ST_Y(pp.geom) as y
                FROM player_positions pp
                LEFT JOIN players p ON pp.player_id = p.player_id
                WHERE pp.match_id = %s AND pp.event_uuid = %s
                """, 
                (match_id, first_valid[0])
            )
            players = cursor.fetchall()
            print(f"球员位置数据:")
            for p in players:
                print(f"  {p[0]}: {p[2] or 'Unknown'} ({p[1]}) at ({p[3]:.1f}, {p[4]:.1f})")
        
        cursor.close()
        conn.close()
        
    except Exception as e:
        print(f"Error: {e}")
        import traceback
        traceback.print_exc()

if __name__ == '__main__':
    find_valid_event_uuids()
