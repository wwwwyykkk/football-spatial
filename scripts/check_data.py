import psycopg2

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'postgres',
    'password': 'postgres'
}

try:
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    
    print("=" * 60)
    print("FootballGIS Database Statistics")
    print("=" * 60)
    
    tables = ['teams', 'matches', 'players', 'events', 'player_positions']
    
    for table in tables:
        try:
            cursor.execute(f"SELECT COUNT(*) FROM {table}")
            count = cursor.fetchone()[0]
            print(f"{table:20} : {count:>10} records")
        except Exception as e:
            print(f"{table:20} : Error - {e}")
    
    print("=" * 60)
    
    cursor.execute("""
        SELECT m.match_id, m.match_date, 
               t1.team_name as home_team, m.home_score, m.away_score, t2.team_name as away_team
        FROM matches m
        JOIN teams t1 ON m.home_team_id = t1.team_id
        JOIN teams t2 ON m.away_team_id = t2.team_id
        ORDER BY m.match_date DESC
        LIMIT 10
    """)
    
    matches = cursor.fetchall()
    
    if matches:
        print("\nRecent Matches:")
        print("-" * 60)
        for match in matches:
            print(f"Match {match[0]}: {match[2]} {match[3]}-{match[4]} {match[5]} ({match[1]})")
    
    cursor.close()
    conn.close()
    
except Exception as e:
    print(f"Error: {e}")