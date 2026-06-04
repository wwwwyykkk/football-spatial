import psycopg2

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'postgres',
    'password': 'postgres'
}

def check_database():
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        print("=" * 60)
        print("Checking database tables...")
        print("=" * 60)
        
        # Check tables
        tables = ['teams', 'matches', 'players', 'events', 'player_positions']
        for table in tables:
            cursor.execute(f"SELECT COUNT(*) FROM {table}")
            count = cursor.fetchone()[0]
            print(f"✓ {table}: {count} records")
        
        print("\n" + "=" * 60)
        print("Checking matches with data...")
        print("=" * 60)
        
        # Check matches with events and player positions
        cursor.execute("""
            SELECT m.match_id, m.home_team_id, m.away_team_id,
                   COUNT(DISTINCT e.event_id) as event_count,
                   COUNT(DISTINCT pp.event_uuid) as frame_count
            FROM matches m
            LEFT JOIN events e ON m.match_id = e.match_id
            LEFT JOIN player_positions pp ON m.match_id = pp.match_id
            GROUP BY m.match_id
            ORDER BY m.match_id
        """)
        
        matches = cursor.fetchall()
        for match in matches:
            match_id, home_id, away_id, event_count, frame_count = match
            print(f"Match {match_id}: {event_count} events, {frame_count} position frames")
        
        cursor.close()
        conn.close()
        
        print("\n" + "=" * 60)
        print("Database check complete!")
        print("=" * 60)
        
    except Exception as e:
        print(f"Error connecting to database: {e}")

if __name__ == '__main__':
    check_database()
