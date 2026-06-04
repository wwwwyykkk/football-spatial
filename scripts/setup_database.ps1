$dbName = "football_gis"
$dbUser = "postgres"
$dbPassword = "postgres"

$createDbScript = @"
-- Drop existing database if it exists
-- DROP DATABASE IF EXISTS $dbName;

-- Create database
CREATE DATABASE $dbName;
"@

$commands = @"
-- Connect to default postgres database first
\c postgres

-- Create football_gis database if not exists
SELECT 'CREATE DATABASE $dbName'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '$dbName')\gexec

-- Connect to football_gis database
\c $dbName

-- Enable PostGIS extension
CREATE EXTENSION IF NOT EXISTS postgis;

-- Create teams table
CREATE TABLE IF NOT EXISTS teams (
    team_id SERIAL PRIMARY KEY,
    team_name VARCHAR(255) NOT NULL,
    country VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create matches table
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
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (home_team_id) REFERENCES teams(team_id),
    FOREIGN KEY (away_team_id) REFERENCES teams(team_id)
);

-- Create players table
CREATE TABLE IF NOT EXISTS players (
    player_id SERIAL PRIMARY KEY,
    player_name VARCHAR(255) NOT NULL,
    position VARCHAR(100),
    jersey_number INTEGER,
    team_id INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create events table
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
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (match_id) REFERENCES matches(match_id),
    FOREIGN KEY (player_id) REFERENCES players(player_id)
);

-- Create player_positions table
CREATE TABLE IF NOT EXISTS player_positions (
    id SERIAL PRIMARY KEY,
    match_id INTEGER NOT NULL,
    event_uuid VARCHAR(100) NOT NULL,
    player_id INTEGER NOT NULL,
    team_type VARCHAR(10) CHECK (team_type IN ('home', 'away')),
    is_actor BOOLEAN DEFAULT FALSE,
    is_keeper BOOLEAN DEFAULT FALSE,
    geom GEOMETRY(POINT, 0),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (match_id) REFERENCES matches(match_id),
    FOREIGN KEY (player_id) REFERENCES players(player_id)
);

-- Create spatial results table
CREATE TABLE IF NOT EXISTS spatial_results (
    id SERIAL PRIMARY KEY,
    match_id INTEGER NOT NULL,
    event_uuid VARCHAR(100) NOT NULL,
    result_type VARCHAR(50) NOT NULL,
    result_data JSONB NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (match_id) REFERENCES matches(match_id)
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_events_match_id ON events(match_id);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(event_type);
CREATE INDEX IF NOT EXISTS idx_events_team ON events(team_id);
CREATE INDEX IF NOT EXISTS idx_player_positions_match ON player_positions(match_id);
CREATE INDEX IF NOT EXISTS idx_player_positions_event ON player_positions(event_uuid);
CREATE INDEX IF NOT EXISTS idx_spatial_results_match ON spatial_results(match_id);

-- Grant permissions
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO postgres;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO postgres;
"@

$commands | psql -U $dbUser -d postgres 2>&1 | Out-Null

Write-Host "Database and tables created successfully!" -ForegroundColor Green