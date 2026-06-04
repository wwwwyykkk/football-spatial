import psycopg2

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'postgres',
    'password': 'postgres'
}

def test_queries():
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        print("=" * 60)
        print("Testing Pass Network Queries")
        print("=" * 60)
        
        # Test event data
        print("\n1. Testing event pass data:")
        cursor.execute("""
            SELECT COUNT(*) FROM events 
            WHERE match_id = 3869685 AND event_type = 'Pass'
        """)
        result = cursor.fetchone()
        print(f"   Pass events: {result[0]}")
        
        # Test player positions
        print("\n2. Testing player positions:")
        cursor.execute("""
            SELECT COUNT(*) FROM player_positions WHERE match_id = 3869685
        """)
        result = cursor.fetchone()
        print(f"   Player position records: {result[0]}")
        
        # Test player teams
        print("\n3. Testing player teams query:")
        cursor.execute("""
            SELECT player_id, team_type FROM player_positions 
            WHERE match_id = 3869685 
            GROUP BY player_id, team_type 
            LIMIT 5
        """)
        result = cursor.fetchall()
        print(f"   Sample player-team mappings: {len(result)} found")
        for row in result:
            print(f"     Player {row[0]}: {row[1]}")
        
        # Test pass events with recipients
        print("\n4. Testing pass events with recipients:")
        cursor.execute("""
            SELECT COUNT(*) FROM events 
            WHERE match_id = 3869685 
              AND event_type = 'Pass'
              AND event_params::jsonb->'pass'->'recipient'->>'id' IS NOT NULL
        """)
        result = cursor.fetchone()
        print(f"   Pass events with recipients: {result[0]}")
        
        # Test players table
        print("\n5. Testing players table:")
        cursor.execute("SELECT COUNT(*) FROM players")
        result = cursor.fetchone()
        print(f"   Total players: {result[0]}")
        
        cursor.execute("SELECT player_id, player_name FROM players LIMIT 5")
        result = cursor.fetchall()
        for row in result:
            print(f"     Player {row[0]}: {row[1]}")
        
        cursor.close()
        conn.close()
        
        print("\n" + "=" * 60)
        print("Query test complete!")
        print("=" * 60)
        
    except Exception as e:
        print(f"Error: {e}")
        import traceback
        traceback.print_exc()

if __name__ == '__main__':
    test_queries()
