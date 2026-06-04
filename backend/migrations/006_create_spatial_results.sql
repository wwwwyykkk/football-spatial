CREATE TABLE spatial_analysis_results (
    id              SERIAL PRIMARY KEY,
    match_id        INTEGER NOT NULL REFERENCES matches(match_id),
    event_uuid      TEXT,
    analysis_type   TEXT NOT NULL,
    result_geom     GEOMETRY,
    team_type       TEXT,
    metric_name     TEXT,
    metric_value    FLOAT,
    params          JSONB,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_spatial_results_match ON spatial_analysis_results(match_id, analysis_type);

CREATE TABLE team_style_dna (
    id          SERIAL PRIMARY KEY,
    team_id     INTEGER REFERENCES teams(team_id),
    match_id    INTEGER REFERENCES matches(match_id),
    possession  FLOAT CHECK (possession BETWEEN 0 AND 1),
    directness  FLOAT CHECK (directness BETWEEN 0 AND 1),
    pressing    FLOAT CHECK (pressing BETWEEN 0 AND 1),
    width       FLOAT CHECK (width BETWEEN 0 AND 1),
    progression FLOAT CHECK (progression BETWEEN 0 AND 1),
    transition  FLOAT CHECK (transition BETWEEN 0 AND 1),
    archetype   TEXT,
    confidence  FLOAT,
    created_at  TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_style_dna_team ON team_style_dna(team_id);