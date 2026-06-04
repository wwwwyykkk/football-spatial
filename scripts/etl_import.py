# -*- coding: utf-8 -*-
import psycopg2
import json
import os
from typing import Dict, List, Any
from datetime import datetime

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'football',
    'password': 'football_pwd'
}

DATA_DIR = 'e:/gis软件工程/足球/football_data/statsbomb'

class StatsBombETL:
    def __init__(self):
        self.conn = psycopg2.connect(**DB_CONFIG)
        self.cursor = self.conn.cursor()
        print("✓  Connected to database")

    def load_json_file(self, filepath: str) -> Any:
        with open(filepath, 'r', encoding='utf-8') as f:
            return json.load(f)

    def insert_team(self, team_id: int, team_name: str, country: str = None) -> None:
        try:
            self.cursor.execute(
                """
                INSERT INTO teams (team_id, team_name, country)
                VALUES (%s, %s, %s)
                ON CONFLICT (team_id) DO UPDATE SET
                    team_name = EXCLUDED.team_name,
                    country = COALESCE(EXCLUDED.country, teams.country)
                """,
                (team_id, team_name, country)
            )
            self.conn.commit()
        except Exception as e:
            self.conn.rollback()
            print(f"Error inserting team {team_name}: {e}")

    def insert_match(self, match_data: Dict) -> None:
        try:
            home_team_id = match_data['home_team']['home_team_id']
            away_team_id = match_data['away_team']['away_team_id']
            home_team_name = match_data['home_team']['home_team_name']
            away_team_name = match_data['away_team']['away_team_name']
            
            self.insert_team(home_team_id, home_team_name)
            self.insert_team(away_team_id, away_team_name)
            
            self.cursor.execute(
                """
                INSERT INTO matches (
                    match_id, competition_id, competition_name, season_id, season_name,
                    match_date, kick_off, home_team_id, away_team_id, home_score, away_score,
                    stadium_name, referee_name, has_360_data, metadata
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (match_id) DO UPDATE SET
                    home_score = EXCLUDED.home_score,
                    away_score = EXCLUDED.away_score
                """,
                (
                    match_data['match_id'],
                    match_data['competition']['competition_id'],
                    match_data['competition']['competition_name'],
                    match_data['season']['season_id'],
                    match_data['season']['season_name'],
                    match_data['match_date'],
                    match_data.get('kick_off'),
                    home_team_id,
                    away_team_id,
                    match_data.get('home_score', 0),
                    match_data.get('away_score', 0),
                    match_data.get('stadium', {}).get('name') if match_data.get('stadium') else None,
                    match_data.get('referee', {}).get('name') if match_data.get('referee') else None,
                    True,
                    json.dumps(match_data)
                )
            )
            self.conn.commit()
            print(f"  ✓  Match {match_data['match_id']} inserted: {home_team_name} vs {away_team_name}")
        except Exception as e:
            self.conn.rollback()
            print(f"  ✓  Error inserting match: {e}")

    def insert_player(self, player_id: int, player_name: str, position: str = None, 
                     jersey_number: int = None, team_id: int = None) -> None:
        try:
            self.cursor.execute(
                """
                INSERT INTO players (player_id, player_name, position, jersey_number, team_id)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (player_id) DO UPDATE SET
                    player_name = EXCLUDED.player_name,
                    position = COALESCE(EXCLUDED.position, players.position),
                    jersey_number = COALESCE(EXCLUDED.jersey_number, players.jersey_number)
                """,
                (player_id, player_name, position, jersey_number, team_id)
            )
            self.conn.commit()
        except Exception as e:
            self.conn.rollback()

    def insert_event(self, event_data: Dict, match_id: int) -> None:
        try:
            player_id = event_data.get('player', {}).get('id')
            team_id = event_data.get('team', {}).get('id')
            
            if player_id:
                player_name = event_data.get('player', {}).get('name')
                self.insert_player(player_id, player_name, team_id=team_id)
            
            start_x = event_data.get('location', [None, None])[0]
            start_y = event_data.get('location', [None, None])[1]
            
            end_location = None
            if 'pass' in event_data:
                end_location = event_data['pass'].get('end_location')
            elif 'shot' in event_data:
                end_location = event_data['shot'].get('end_location')
            
            end_x = end_location[0] if end_location else None
            end_y = end_location[1] if end_location else None
            
            self.cursor.execute(
                """
                INSERT INTO events (
                    event_id, match_id, event_index, period, timestamp, minute, second,
                    event_type, event_subtype, player_id, team_id, position_name,
                    start_geom, end_geom, event_params, possession_id, has_360_frame
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    ST_SetSRID(ST_MakePoint(%s, %s), 0),
                    ST_SetSRID(ST_MakePoint(%s, %s), 0),
                    %s, %s, %s
                )
                ON CONFLICT (event_id) DO NOTHING
                """,
                (
                    event_data['id'],
                    match_id,
                    event_data['index'],
                    event_data['period'],
                    event_data['timestamp'],
                    event_data['minute'],
                    event_data['second'],
                    event_data['type']['name'],
                    event_data.get('sub_type', {}).get('name') if event_data.get('sub_type') else None,
                    player_id,
                    team_id,
                    event_data.get('position', {}).get('name') if event_data.get('position') else None,
                    start_x, start_y,
                    end_x, end_y,
                    json.dumps(event_data),
                    event_data.get('possession'),
                    event_data.get('type', {}).get('name') == 'Pass'
                )
            )
            self.conn.commit()
        except Exception as e:
            self.conn.rollback()

    def load_lineup(self, match_id: int, lineup_data: List[Dict]) -> None:
        for team_data in lineup_data:
            team_id = team_data['team_id']
            team_name = team_data['team_name']
            self.insert_team(team_id, team_name)
            
            for player in team_data.get('lineup', []):
                positions = player.get('positions', [])
                primary_position = positions[0]['position'] if positions else None
                
                self.insert_player(
                    player['player_id'],
                    player['player_name'],
                    primary_position,
                    player.get('jersey_number'),
                    team_id
                )

    def load_player_positions(self, match_id: int, three_sixty_data: List[Dict]) -> None:
        for frame in three_sixty_data:
            event_uuid = frame['event_uuid']
            
            for player_pos in frame.get('freeze_frame', []):
                location = player_pos['location']
                is_teammate = player_pos.get('teammate', False)
                is_actor = player_pos.get('actor', False)
                is_keeper = player_pos.get('keeper', False)
                
                player_name = player_pos.get('player', {}).get('name', 'Unknown')
                player_id = player_pos.get('player', {}).get('id')
                
                if player_id:
                    self.insert_player(player_id, player_name)
                    team_type = 'home' if is_teammate else 'away'
                    
                    try:
                        self.cursor.execute(
                            """
                            INSERT INTO player_positions (
                                match_id, event_uuid, player_id, team_type, is_actor, is_keeper, geom
                            ) VALUES (%s, %s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 0))
                            """,
                            (match_id, event_uuid, player_id, team_type, is_actor, is_keeper, 
                             location[0], location[1])
                        )
                        self.conn.commit()
                    except Exception as e:
                        self.conn.rollback()

    def load_match(self, match_id: int) -> None:
        events_path = os.path.join(DATA_DIR, 'events', f'{match_id}.json')
        lineups_path = os.path.join(DATA_DIR, 'lineups', f'{match_id}.json')
        three_sixty_path = os.path.join(DATA_DIR, 'three-sixty', f'{match_id}.json')
        
        print(f"\nLoading match {match_id}...")
        
        if os.path.exists(events_path):
            try:
                events = self.load_json_file(events_path)
                for event in events:
                    self.insert_event(event, match_id)
                print(f"  ✓  Loaded {len(events)} events")
            except Exception as e:
                print(f"  ✓  Error loading events: {e}")
        
        if os.path.exists(lineups_path):
            try:
                lineups = self.load_json_file(lineups_path)
                self.load_lineup(match_id, lineups)
                print(f"  ✓  Loaded lineup")
            except Exception as e:
                print(f"  ✓  Error loading lineup: {e}")
        
        if os.path.exists(three_sixty_path):
            try:
                three_sixty = self.load_json_file(three_sixty_path)
                self.load_player_positions(match_id, three_sixty)
                print(f"  ✓  Loaded {len(three_sixty)} player position frames")
            except Exception as e:
                print(f"  ✓  Error loading player positions: {e}")

    def run(self):
        try:
            matches_path = os.path.join(DATA_DIR, 'matches_43_106.json')
            if not os.path.exists(matches_path):
                print(f"✓  Matches file not found: {matches_path}")
                return
            
            print("Loading competition data...")
            matches = self.load_json_file(matches_path)
            print(f"Found {len(matches)} matches\n")
            
            for match in matches:
                self.insert_match(match)
                self.load_match(match['match_id'])
            
            print("\n" + "=" * 60)
            print("ETL completed successfully!")
            print("=" * 60)
            
        except Exception as e:
            print(f"✓  Error during ETL: {e}")
            self.conn.rollback()
        finally:
            self.cursor.close()
            self.conn.close()

if __name__ == '__main__':
    print("=" * 60)
    print("FootballGIS ETL - Loading StatsBomb Data")
    print("=" * 60)
    
    etl = StatsBombETL()
    etl.run()