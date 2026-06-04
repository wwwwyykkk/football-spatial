import psycopg2

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'postgres',
    'password': 'postgres'
}

def debug_queries():
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        match_id = 3869685
        
        print("=" * 60)
        print(f"Debugging Pass Network for Match {match_id}")
        print("=" * 60)
        
        # Check event players vs position players
        print("\n1. Players from events (passes):")
        cursor.execute("""
            SELECT DISTINCT e.player_id, p.player_name 
            FROM events e
            LEFT JOIN players p ON e.player_id = p.player_id
            WHERE e.match_id = %s AND e.event_type = 'Pass' AND e.player_id IS NOT NULL
            LIMIT 10
        """, (match_id,))
        event_players = cursor.fetchall()
        print(f"   Found {len(event_players)} unique players from pass events")
        for row in event_players:
            print(f"     Player {row[0]}: {row[1]}")
        
        print("\n2. Players from player_positions:")
        cursor.execute("""
            SELECT DISTINCT pp.player_id, p.player_name 
            FROM player_positions pp
            LEFT JOIN players p ON pp.player_id = p.player_id
            WHERE pp.match_id = %s
            LIMIT 10
        """, (match_id,))
        position_players = cursor.fetchall()
        print(f"   Found {len(position_players)} unique players from positions")
        for row in position_players:
            print(f"     Player {row[0]}: {row[1]}")
        
        print("\n3. Event players NOT in positions:")
        cursor.execute("""
            SELECT DISTINCT e.player_id, p.player_name 
            FROM events e
            LEFT JOIN players p ON e.player_id = p.player_id
            LEFT JOIN player_positions pp ON e.player_id = pp.player_id
            WHERE e.match_id = %s 
              AND e.event_type = 'Pass' 
              AND e.player_id IS NOT NULL
              AND pp.player_id IS NULL
        """, (match_id,))
        missing_players = cursor.fetchall()
        print(f"   Found {len(missing_players)} players in events but not in positions")
        for row in missing_players:
            print(f"     Player {row[0]}: {row[1]}")
        
        print("\n4. Test actual query:")
        cursor.execute("""
          WITH pass_events AS (
            SELECT 
              e.player_id AS from_player_id,
              p1.player_name AS from_player_name,
              (e.event_params::jsonb->'pass'->'recipient'->>'id')::int AS to_player_id,
              p2.player_name AS to_player_name,
              ST_X(e.start_geom) AS start_x,
              ST_Y(e.start_geom) AS start_y,
              ST_X(e.end_geom) AS end_x,
              ST_Y(e.end_geom) AS end_y,
              ST_Distance(e.start_geom, e.end_geom) AS distance,
              CASE 
                WHEN (e.event_params::jsonb->'pass'->>'outcome') IS NULL OR 
                     (e.event_params::jsonb->'pass'->>'outcome') = 'Complete' THEN 1 
                ELSE 0 
              END AS is_success
            FROM events e
            LEFT JOIN players p1 ON e.player_id = p1.player_id
            LEFT JOIN players p2 ON (e.event_params::jsonb->'pass'->'recipient'->>'id')::int = p2.player_id
            WHERE e.match_id = %s 
              AND e.event_type = 'Pass'
              AND e.player_id IS NOT NULL
              AND (e.event_params::jsonb->'pass'->'recipient'->>'id') IS NOT NULL
          ),
          player_teams AS (
            SELECT 
              match_id,
              player_id,
              CASE 
                WHEN COUNT(*) FILTER (WHERE team_type = 'home') > COUNT(*) FILTER (WHERE team_type = 'away') 
                THEN 'home'::text 
                ELSE 'away'::text 
              END AS team_type
            FROM player_positions
            WHERE match_id = %s
            GROUP BY match_id, player_id
          )
          SELECT 
            from_player_id,
            from_player_name,
            to_player_id,
            to_player_name,
            pt1.team_type AS from_team_type,
            pt2.team_type AS to_team_type,
            COUNT(*) AS pass_count
          FROM pass_events
          LEFT JOIN player_teams pt1 ON from_player_id = pt1.player_id
          LEFT JOIN player_teams pt2 ON to_player_id = pt2.player_id
          GROUP BY from_player_id, from_player_name, to_player_id, to_player_name, 
                   pt1.team_type, pt2.team_type
          ORDER BY pass_count DESC
          LIMIT 10;
        """, (match_id, match_id))
        result = cursor.fetchall()
        print(f"   Query returned {len(result)} rows")
        for row in result:
            print(f"     {row[0]} -> {row[2]}: {row[5]} passes (types: {row[4]} -> {row[5]})")
        
        cursor.close()
        conn.close()
        
    except Exception as e:
        print(f"Error: {e}")
        import traceback
        traceback.print_exc()

if __name__ == '__main__':
    debug_queries()
