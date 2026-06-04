CREATE TABLE players (
    player_id       INTEGER PRIMARY KEY,
    player_name     TEXT NOT NULL,
    team_id         INTEGER REFERENCES teams(team_id),
    position        TEXT,
    jersey_number   INTEGER,
    country         TEXT,
    metadata        JSONB,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_players_team ON players(team_id);