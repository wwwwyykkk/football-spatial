#!/usr/bin/env python3
import os
import json
import psycopg2
from psycopg2 import sql
from typing import Dict, List, Any

class StatsBombETL:
    def __init__(self, db_url: str):
        self.conn = psycopg2.connect(db_url)
        self.data_dir = os.path.join(os.path.dirname(__file__), '../../football_data/statsbomb')

    def load_json_file(self, filepath: str) -> Any:
        with open(filepath, 'r', encoding='utf-8') as f:
            return json.load(f)

    def insert_team(self, team_id: int, team_name: str, country: str = None) -> None:
        cursor = self.conn.cursor()
        try:
            cursor.execute(
                sql.SQL('INSERT INTO teams (team_id, team_name, country) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING'),
                (team_id, team_name, country)
            )
            self.conn.commit()
        finally:
            cursor.close()

    def insert_match(self, match_data: Dict) -> None:
        cursor = self.conn.cursor()
        try:
            cursor.execute(
                sql.SQL('''
                    INSERT INTO matches (
                        match_id, competition_id, competition_name, season_id, season_name,
                        match_date, kick_off, home_team_id, away_team_id, home_score, away_score,
                        stadium_name, referee_name, has_360_data, metadata
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT DO NOTHING
                '''),
                (
                    match_data['match_id'],
                    match_data['competition']['competition_id'],
                    match_data['competition']['competition_name'],
                    match_data['season']['season_id'],
                    match_data['season']['season_name'],
                    match_data['match_date'],
                    match_data.get('kick_off'),
                    match_data['home_team']['home_team_id'],
                    match_data['away_team']['away_team_id'],
                    match_data['home_score'],
                    match_data['away_score'],
                    match_data.get('stadium', {}).get('name'),
                    match_data.get('referee', {}).get('name'),
                    match_data.get('has_360_data', False),
                    json.dumps(match_data)
                )
            )
            self.conn.commit()
        finally:
            cursor.close()

    def insert_player(self, player_data: Dict) -> None:
        cursor = self.conn.cursor()
        try:
            cursor.execute(
                sql.SQL('''
                    INSERT INTO players (player_id, player_name, position, jersey_number)
                    VALUES (%s, %s, %s, %s) ON CONFLICT DO NOTHING
                '''),
                (
                    player_data['player_id'],
                    player_data['player_name'],
                    player_data.get('position', {}).get('name'),
                    player_data.get('jersey_number')
                )
            )
            self.conn.commit()
        finally:
            cursor.close()

    def insert_event(self, event_data: Dict, match_id: int) -> None:
        cursor = self.conn.cursor()
        try:
            start_x = event_data.get('location', [None, None])[0]
            start_y = event_data.get('location', [None, None])[1]
            end_x = event_data.get('pass', {}).get('end_location', [None, None])[0]
            end_y = event_data.get('pass', {}).get('end_location', [None, None])[1]
            
            cursor.execute(
                sql.SQL('''
                    INSERT INTO events (
                        event_id, match_id, event_index, period, timestamp, minute, second,
                        event_type, event_subtype, player_id, team_id,
                        start_geom, end_geom, event_params, related_event_id,
                        possession_id, has_360_frame
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        ST_SetSRID(ST_MakePoint(%s, %s), 0),
                        ST_SetSRID(ST_MakePoint(%s, %s), 0),
                        %s, %s, %s, %s
                    ) ON CONFLICT DO NOTHING
                '''),
                (
                    event_data['id'],
                    match_id,
                    event_data['index'],
                    event_data['period'],
                    event_data['timestamp'],
                    event_data['minute'],
                    event_data['second'],
                    event_data['type']['name'],
                    event_data.get('sub_type', {}).get('name'),
                    event_data.get('player', {}).get('id'),
                    event_data.get('team', {}).get('id'),
                    start_x, start_y,
                    end_x, end_y,
                    json.dumps(event_data),
                    event_data.get('related_events', [None])[0],
                    event_data.get('possession'),
                    event_data.get('shot', {}).get('statsbomb_xg') is not None
                )
            )
            self.conn.commit()
        finally:
            cursor.close()

    def insert_player_positions(self, match_id: int, event_uuid: str, frame_data: Dict) -> None:
        cursor = self.conn.cursor()
        try:
            for player in frame_data.get('freeze_frame', []):
                cursor.execute(
                    sql.SQL('''
                        INSERT INTO player_positions (
                            match_id, event_uuid, player_id, team_type, is_actor, is_keeper, geom
                        ) VALUES (%s, %s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 0))
                    '''),
                    (
                        match_id,
                        event_uuid,
                        player['player']['id'],
                        'home' if player['team']['name'] == 'Home' else 'away',
                        player.get('actor', False),
                        player.get('position', {}).get('name') == 'Goalkeeper',
                        player['location'][0],
                        player['location'][1]
                    )
                )
            self.conn.commit()
        finally:
            cursor.close()

    def load_match_data(self, match_id: int) -> None:
        events_path = os.path.join(self.data_dir, 'events', f'{match_id}.json')
        lineups_path = os.path.join(self.data_dir, 'lineups', f'{match_id}.json')
        three_sixty_path = os.path.join(self.data_dir, 'three-sixty', f'{match_id}.json')

        if os.path.exists(events_path):
            events = self.load_json_file(events_path)
            for event in events:
                self.insert_event(event, match_id)

        if os.path.exists(lineups_path):
            lineups = self.load_json_file(lineups_path)
            for lineup in lineups:
                for player in lineup.get('lineup', []):
                    self.insert_player(player)

        if os.path.exists(three_sixty_path):
            three_sixty_data = self.load_json_file(three_sixty_path)
            for frame in three_sixty_data:
                self.insert_player_positions(match_id, frame['event_uuid'], frame)

    def load_competition_data(self, comp_id: int, season_id: int) -> None:
        matches_path = os.path.join(self.data_dir, f'matches_{comp_id}_{season_id}.json')
        
        if os.path.exists(matches_path):
            matches = self.load_json_file(matches_path)
            for match in matches:
                self.insert_team(match['home_team']['home_team_id'], match['home_team']['home_team_name'])
                self.insert_team(match['away_team']['away_team_id'], match['away_team']['away_team_name'])
                self.insert_match(match)
                self.load_match_data(match['match_id'])
                print(f'Loaded match {match["match_id"]}: {match["home_team"]["home_team_name"]} vs {match["away_team"]["away_team_name"]}')

    def close(self):
        self.conn.close()

if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description='Load StatsBomb data into PostgreSQL')
    parser.add_argument('--competition-id', type=int, default=43, help='Competition ID')
    parser.add_argument('--season-id', type=int, default=106, help='Season ID')
    args = parser.parse_args()

    db_url = os.environ.get('DATABASE_URL', 'postgresql://football:football_pwd@localhost:5432/football_gis')
    etl = StatsBombETL(db_url)
    
    try:
        print(f'Loading competition {args.competition_id}, season {args.season_id}...')
        etl.load_competition_data(args.competition_id, args.season_id)
        print('ETL completed successfully!')
    finally:
        etl.close()