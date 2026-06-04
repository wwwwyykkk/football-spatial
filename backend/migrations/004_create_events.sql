CREATE TABLE events (
    event_id        TEXT PRIMARY KEY,
    match_id        INTEGER NOT NULL REFERENCES matches(match_id),
    event_index     INTEGER NOT NULL,
    period          INTEGER CHECK (period BETWEEN 1 AND 5),
    timestamp       TIME NOT NULL,
    minute          INTEGER NOT NULL,
    second          INTEGER NOT NULL,
    event_type      TEXT NOT NULL,
    event_subtype   TEXT,
    player_id       INTEGER REFERENCES players(player_id),
    team_id         INTEGER REFERENCES teams(team_id),
    position_name   TEXT,
    start_geom      GEOMETRY(POINT, 0),
    end_geom        GEOMETRY(POINT, 0),
    event_params    JSONB,
    related_event_id TEXT,
    possession_id   INTEGER,
    has_360_frame   BOOLEAN DEFAULT FALSE,
    visible_area    GEOMETRY(POLYGON, 0),
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_events_match ON events(match_id);
CREATE INDEX idx_events_type ON events(match_id, event_type);
CREATE INDEX idx_events_start_geom ON events USING GiST(start_geom);
CREATE INDEX idx_events_end_geom ON events USING GiST(end_geom);
CREATE INDEX idx_events_player ON events(player_id);
CREATE INDEX idx_events_time ON events(match_id, minute, second);