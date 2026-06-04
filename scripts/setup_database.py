import psycopg2
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT

DB_USER = "postgres"
DB_PASSWORD = "postgres"
DB_HOST = "localhost"
DB_PORT = "5432"
DB_NAME = "football_gis"

def create_database():
    try:
        conn = psycopg2.connect(
            user=DB_USER,
            password=DB_PASSWORD,
            host=DB_HOST,
            port=DB_PORT,
            database="postgres"
        )
        conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
        cursor = conn.cursor()
        
        cursor.execute(f"SELECT 1 FROM pg_database WHERE datname = '{DB_NAME}'")
        exists = cursor.fetchone()
        
        if not exists:
            cursor.execute(f"CREATE DATABASE {DB_NAME}")
            print(f"✓ Database '{DB_NAME}' created successfully")
        else:
            print(f"✓ Database '{DB_NAME}' already exists")
        
        cursor.close()
        conn.close()
        return True
    except Exception as e:
        print(f"✗ Error creating database: {e}")
        return False

def create_tables():
    try:
        conn = psycopg2.connect(
            user=DB_USER,
            password=DB_PASSWORD,
            host=DB_HOST,
            port=DB_PORT,
            database=DB_NAME
        )
        cursor = conn.cursor()
        
        cursor.execute("CREATE EXTENSION IF NOT EXISTS postgis")
        print("✓ PostGIS extension enabled")
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS teams (
                team_id SERIAL PRIMARY KEY,
                team_name VARCHAR(255) NOT NULL,
                country VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        print("✓ Teams table created")
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS matches (
                match_id INTEGER PRIMARY KEY,
                competition_id INTEGER,
                competition_name VARCHAR(255),
                season_id INTEGER,
                season_name VARCHAR(255),
                match_date DATE NOT NULL,
                kick_off TIME,
                home_team_id INTEGER NOT NULL,
                away_team_id INTEGER NOT NULL,
                home_score INTEGER DEFAULT 0,
                away_score INTEGER DEFAULT 0,
                stadium_name VARCHAR(255),
                referee_name VARCHAR(255),
                has_360_data BOOLEAN DEFAULT FALSE,
                metadata JSONB,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        print("✓ Matches table created")
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS players (
                player_id SERIAL PRIMARY KEY,
                player_name VARCHAR(255) NOT NULL,
                position VARCHAR(100),
                jersey_number INTEGER,
                team_id INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        print("✓ Players table created")
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS events (
                event_id VARCHAR(100) PRIMARY KEY,
                match_id INTEGER NOT NULL,
                event_index INTEGER,
                period INTEGER,
                timestamp VARCHAR(20),
                minute INTEGER,
                second INTEGER,
                event_type VARCHAR(50) NOT NULL,
                event_subtype VARCHAR(100),
                player_id INTEGER,
                team_id INTEGER,
                position_name VARCHAR(50),
                start_geom GEOMETRY(POINT, 0),
                end_geom GEOMETRY(POINT, 0),
                event_params JSONB,
                related_event_id VARCHAR(100),
                possession_id INTEGER,
                has_360_frame BOOLEAN DEFAULT FALSE,
                visible_area JSONB,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        print("✓ Events table created")
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS player_positions (
                id SERIAL PRIMARY KEY,
                match_id INTEGER NOT NULL,
                event_uuid VARCHAR(100) NOT NULL,
                player_id INTEGER NOT NULL,
                team_type VARCHAR(10) CHECK (team_type IN ('home', 'away')),
                is_actor BOOLEAN DEFAULT FALSE,
                is_keeper BOOLEAN DEFAULT FALSE,
                geom GEOMETRY(POINT, 0),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        print("✓ Player positions table created")
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS spatial_results (
                id SERIAL PRIMARY KEY,
                match_id INTEGER NOT NULL,
                event_uuid VARCHAR(100) NOT NULL,
                result_type VARCHAR(50) NOT NULL,
                result_data JSONB NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        print("✓ Spatial results table created")
        
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_events_match_id ON events(match_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_events_type ON events(event_type)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_events_team ON events(team_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_player_positions_match ON player_positions(match_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_player_positions_event ON player_positions(event_uuid)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_spatial_results_match ON spatial_results(match_id)")
        print("✓ Indexes created")
        
        conn.commit()
        cursor.close()
        conn.close()
        return True
    except Exception as e:
        print(f"✗ Error creating tables: {e}")
        return False

if __name__ == "__main__":
    print("Setting up FootballGIS Database...")
    print("=" * 50)
    
    if create_database():
        create_tables()
        print("=" * 50)
        print("✓ Database setup completed successfully!")
    else:
        print("✗ Database setup failed")
        exit(1)