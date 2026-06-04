CREATE TABLE player_positions (
    id          SERIAL PRIMARY KEY,
    match_id    INTEGER NOT NULL REFERENCES matches(match_id),
    event_uuid  TEXT NOT NULL REFERENCES events(event_id),
    frame_idx   INTEGER NOT NULL,
    player_id   INTEGER REFERENCES players(player_id),
    team_type   TEXT CHECK (team_type IN ('home', 'away')),
    is_actor    BOOLEAN DEFAULT FALSE,
    is_keeper   BOOLEAN DEFAULT FALSE,
    geom        GEOMETRY(POINT, 0),
    created_at  TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_positions_match_event ON player_positions(match_id, event_uuid);
CREATE INDEX idx_positions_geom ON player_positions USING GiST(geom);
CREATE INDEX idx_positions_team ON player_positions(match_id, event_uuid, team_type);