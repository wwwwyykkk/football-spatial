CREATE TABLE matches (
    match_id        INTEGER PRIMARY KEY,
    competition_id  INTEGER NOT NULL,
    competition_name TEXT NOT NULL,
    season_id       INTEGER NOT NULL,
    season_name     TEXT NOT NULL,
    match_date      DATE NOT NULL,
    kick_off        TIME,
    home_team_id    INTEGER NOT NULL REFERENCES teams(team_id),
    away_team_id    INTEGER NOT NULL REFERENCES teams(team_id),
    home_score      INTEGER DEFAULT 0,
    away_score      INTEGER DEFAULT 0,
    stadium_name    TEXT,
    referee_name    TEXT,
    pitch_length    FLOAT DEFAULT 120.0,
    pitch_width     FLOAT DEFAULT 80.0,
    has_360_data    BOOLEAN DEFAULT FALSE,
    metadata        JSONB,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_matches_competition ON matches(competition_id, season_id);
CREATE INDEX idx_matches_date ON matches(match_date);