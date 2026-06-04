CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;

CREATE TABLE teams (
    team_id     INTEGER PRIMARY KEY,
    team_name   TEXT NOT NULL,
    country     TEXT,
    created_at  TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_teams_name ON teams(team_name);