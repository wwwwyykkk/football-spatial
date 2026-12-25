#!/usr/bin/env python3
"""StatsBomb Open Data ETL：将公开 JSON 数据导入 PostgreSQL/PostGIS 规范表。

数据目录结构（默认依次查找 STATSBOMB_DATA_DIR、workspace/football_data/statsbomb、项目父目录 football_data/statsbomb）：
  statsbomb/
    matches_43_106.json
    events/<match_id>.json
    lineups/<match_id>.json
    three-sixty/<match_id>.json

用法：
  python python-etl/scripts/etl_statsbomb.py --match-id 3869685
  python python-etl/scripts/etl_statsbomb.py --competition-id 43 --season-id 106 --data-dir ../football_data/statsbomb

说明：
  - 一场比赛在一个事务内完成：清理该场缓存 -> upsert 球队/比赛/球员 -> 写入事件与 360 位置。
  - StatsBomb 360 冻结帧本身不含球员 ID，这里按「事件所在时刻的出场阵容 + actor/keeper 标志」映射球员，
    球队归属准确；同一队内非 actor/keeper 球员的对应关系是按阵容顺序的启发式映射（README 已注明）。
  - events.has_360_frame 与 events.visible_area 由 three-sixty 文件推导，不再用其他字段冒充。
"""
import argparse
import json
import os
import sys
import time
from pathlib import Path

import psycopg2
from psycopg2.extras import execute_values

DEFAULT_DATABASE_URL = "postgresql://football:football_pwd@localhost:5432/football_gis"


def parse_args():
    parser = argparse.ArgumentParser(description="Import StatsBomb open data into FootballGIS PostgreSQL")
    parser.add_argument(
        "--database-url",
        default=os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL),
        help="PostgreSQL 连接串（默认取 DATABASE_URL，或本地 docker-compose 默认账号）",
    )
    parser.add_argument(
        "--data-dir",
        default=os.environ.get("STATSBOMB_DATA_DIR"),
        help="StatsBomb 数据目录（默认自动查找 football_data/statsbomb）",
    )
    parser.add_argument("--competition-id", type=int, default=43)
    parser.add_argument("--season-id", type=int, default=106)
    parser.add_argument(
        "--match-id",
        default="",
        help="只导入指定比赛，多个用逗号分隔；不传则导入 matches_<comp>_<season>.json 中的全部比赛",
    )
    return parser.parse_args()


def resolve_data_dir(raw):
    if raw:
        data_dir = Path(raw).expanduser().resolve()
        if not (data_dir / "events").is_dir():
            raise SystemExit(f"数据目录不存在或不含 events/: {data_dir}")
        return data_dir

    script_dir = Path(__file__).resolve().parent
    repo_root = script_dir.parent.parent
    candidates = [
        repo_root / "football_data" / "statsbomb",
        repo_root.parent / "football_data" / "statsbomb",
        Path.cwd() / "football_data" / "statsbomb",
    ]
    for candidate in candidates:
        if (candidate / "events").is_dir():
            return candidate.resolve()
    joined = "\n  ".join(str(c) for c in candidates)
    raise SystemExit(
        "未找到 StatsBomb 数据目录，请通过 --data-dir 或 STATSBOMB_DATA_DIR 指定。已尝试：\n  " + joined
    )


def load_json(path):
    with open(path, "r", encoding="utf-8") as handle:
        return json.load(handle)


def to_seconds(value, default):
    if not value:
        return default
    try:
        minutes, seconds = str(value).split(":")
        return int(minutes) * 60 + float(seconds)
    except (ValueError, AttributeError):
        return default


def position_name_of(value):
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        return value.get("name")
    return None


def visible_area_wkt(coords):
    if not coords or len(coords) < 6 or len(coords) % 2 != 0:
        return None
    points = [(float(coords[i]), float(coords[i + 1])) for i in range(0, len(coords), 2)]
    if points[0] != points[-1]:
        points.append(points[0])
    if len(points) < 4:
        return None
    body = ", ".join(f"{x:.6f} {y:.6f}" for x, y in points)
    return f"POLYGON(({body}))"


def active_players(lineup, event_seconds):
    active = []
    for player in lineup:
        for position in player.get("positions", []) or []:
            start = to_seconds(position.get("from"), 0.0)
            end = to_seconds(position.get("to"), float("inf"))
            if start <= event_seconds <= end:
                position_name = position_name_of(position.get("position"))
                active.append(
                    {
                        "player_id": player["player_id"],
                        "player_name": player.get("player_name"),
                        "is_keeper": position_name == "Goalkeeper",
                    }
                )
                break
    return active


def assign_side(entries, active, exact_player_id=None):
    """把一队的冻结帧条目映射到该时刻在场的真实球员。

    优先精确匹配 actor（事件球员）和 keeper（阵容中的门将），其余按阵容顺序配对。
    """
    remaining_entries = list(entries)
    remaining_players = list(active)
    assignments = []

    actor_entry = next((entry for entry in remaining_entries if entry.get("actor")), None)
    if actor_entry is not None and exact_player_id is not None:
        actor = next((p for p in remaining_players if p["player_id"] == exact_player_id), None)
        if actor is not None:
            remaining_players.remove(actor)
        else:
            actor = {"player_id": exact_player_id, "player_name": None, "is_keeper": False}
        remaining_entries.remove(actor_entry)
        assignments.append((actor_entry, actor))

    keeper_entry = next((entry for entry in remaining_entries if entry.get("keeper")), None)
    if keeper_entry is not None:
        keeper = next((p for p in remaining_players if p.get("is_keeper")), None)
        if keeper is not None:
            remaining_players.remove(keeper)
            remaining_entries.remove(keeper_entry)
            assignments.append((keeper_entry, keeper))

    for entry, player in zip(remaining_entries, remaining_players):
        assignments.append((entry, player))
    return assignments


def collect_team_rows(match, lineups):
    teams = {}

    def add_team(team_id, name, country=None):
        if team_id is None:
            return
        previous = teams.get(team_id, {})
        teams[team_id] = {
            "team_id": team_id,
            "team_name": name or previous.get("team_name") or f"Team {team_id}",
            "country": country or previous.get("country"),
        }

    home = match["home_team"]
    away = match["away_team"]
    add_team(home.get("home_team_id"), home.get("home_team_name"), (home.get("country") or {}).get("name"))
    add_team(away.get("away_team_id"), away.get("away_team_name"), (away.get("country") or {}).get("name"))
    for team_data in lineups:
        add_team(team_data.get("team_id"), team_data.get("team_name"))
    return list(teams.values())


def collect_player_rows(lineups, events, match):
    players = {}

    def add_player(player_id, name, team_id=None, position=None, jersey=None, country=None, metadata=None):
        if player_id is None:
            return
        current = players.get(player_id, {})
        players[player_id] = {
            "player_id": player_id,
            "player_name": name or current.get("player_name") or f"Player {player_id}",
            "team_id": current.get("team_id") or team_id,
            "position": current.get("position") or position,
            "jersey_number": current.get("jersey_number") if current.get("jersey_number") is not None else jersey,
            "country": current.get("country") or country,
            "metadata": current.get("metadata") or metadata,
        }

    for team_data in lineups:
        team_id = team_data.get("team_id")
        for player in team_data.get("lineup", []) or []:
            positions = player.get("positions") or []
            primary_position = position_name_of(positions[0].get("position")) if positions else None
            country = (player.get("country") or {}).get("name") if isinstance(player.get("country"), dict) else player.get("country")
            add_player(
                player.get("player_id"),
                player.get("player_name"),
                team_id=team_id,
                position=primary_position,
                jersey=player.get("jersey_number"),
                country=country,
            )

    team_ids = {
        match["home_team"].get("home_team_id"),
        match["away_team"].get("away_team_id"),
    }
    for event in events:
        player = event.get("player") or {}
        team = event.get("team") or {}
        if player.get("id") is not None:
            add_player(
                player.get("id"),
                player.get("name"),
                team_id=team.get("id") if team.get("id") in team_ids else None,
                position=position_name_of(event.get("position")),
            )
    return list(players.values())


def build_event_rows(match_id, events, frames_by_event):
    rows = []
    for event in events:
        event_id = str(event["id"])
        location = event.get("location") or [None, None]
        end_location = None
        for key in ("pass", "shot", "carry"):
            payload = event.get(key)
            if isinstance(payload, dict) and payload.get("end_location"):
                end_location = payload.get("end_location")
                break
        if end_location is None:
            end_location = [None, None]

        frame_entry = frames_by_event.get(event_id)
        visible_wkt = None
        if frame_entry is not None:
            visible_wkt = visible_area_wkt(frame_entry[1].get("visible_area"))

        related = event.get("related_events") or []
        rows.append(
            (
                event_id,
                match_id,
                event.get("index"),
                event.get("period"),
                event.get("timestamp"),
                event.get("minute"),
                event.get("second"),
                (event.get("type") or {}).get("name"),
                (event.get("sub_type") or {}).get("name") if isinstance(event.get("sub_type"), dict) else None,
                (event.get("player") or {}).get("id"),
                (event.get("team") or {}).get("id"),
                position_name_of(event.get("position")),
                location[0] if len(location) > 0 else None,
                location[1] if len(location) > 1 else None,
                end_location[0] if len(end_location) > 0 else None,
                end_location[1] if len(end_location) > 1 else None,
                json.dumps(event, ensure_ascii=False),
                related[0] if related else None,
                event.get("possession"),
                frame_entry is not None,
                visible_wkt,
            )
        )
    return rows


def build_position_rows(match_id, match, events, frames, lineups):
    home_team_id = match["home_team"]["home_team_id"]
    away_team_id = match["away_team"]["away_team_id"]
    events_by_id = {str(event["id"]): event for event in events}
    team_lineups = {team["team_id"]: team.get("lineup", []) or [] for team in lineups}

    active_cache = {}

    def get_active(team_id, seconds):
        key = (team_id, seconds)
        if key not in active_cache:
            active_cache[key] = active_players(team_lineups.get(team_id, []), seconds)
        return active_cache[key]

    rows = []
    skipped_frames = 0
    for frame_idx, frame in enumerate(frames):
        event_uuid = str(frame.get("event_uuid"))
        event = events_by_id.get(event_uuid)
        if event is None:
            skipped_frames += 1
            continue
        event_team_id = (event.get("team") or {}).get("id")
        if event_team_id == home_team_id:
            tm_team_id, tm_type = home_team_id, "home"
            op_team_id, op_type = away_team_id, "away"
        elif event_team_id == away_team_id:
            tm_team_id, tm_type = away_team_id, "away"
            op_team_id, op_type = home_team_id, "home"
        else:
            skipped_frames += 1
            continue

        seconds = (event.get("minute") or 0) * 60 + (event.get("second") or 0)
        freeze_frame = frame.get("freeze_frame") or []
        teammate_entries = [entry for entry in freeze_frame if entry.get("teammate")]
        opponent_entries = [entry for entry in freeze_frame if not entry.get("teammate")]

        actor_id = (event.get("player") or {}).get("id")
        teammate_assignments = assign_side(teammate_entries, get_active(tm_team_id, seconds), actor_id)
        opponent_assignments = assign_side(opponent_entries, get_active(op_team_id, seconds))

        for team_type, assignments in ((tm_type, teammate_assignments), (op_type, opponent_assignments)):
            for entry, player in assignments:
                location = entry.get("location") or [None, None]
                if len(location) < 2 or location[0] is None or location[1] is None:
                    continue
                rows.append(
                    (
                        match_id,
                        event_uuid,
                        frame_idx,
                        player["player_id"],
                        team_type,
                        bool(entry.get("actor")),
                        bool(entry.get("keeper")),
                        float(location[0]),
                        float(location[1]),
                    )
                )
    return rows, skipped_frames


def import_match(conn, data_dir, match):
    match_id = match["match_id"]
    events_path = data_dir / "events" / f"{match_id}.json"
    lineups_path = data_dir / "lineups" / f"{match_id}.json"
    three_sixty_path = data_dir / "three-sixty" / f"{match_id}.json"

    if not events_path.exists():
        print(f"[skip] match {match_id}: 缺少 events/{match_id}.json")
        return None

    events = load_json(events_path)
    lineups = load_json(lineups_path) if lineups_path.exists() else []
    frames = load_json(three_sixty_path) if three_sixty_path.exists() else []
    frames_by_event = {str(frame["event_uuid"]): (idx, frame) for idx, frame in enumerate(frames)}

    team_rows = collect_team_rows(match, lineups)
    player_rows = collect_player_rows(lineups, events, match)
    event_rows = build_event_rows(match_id, events, frames_by_event)
    position_rows, skipped_frames = build_position_rows(match_id, match, events, frames, lineups)

    started = time.time()
    with conn.cursor() as cur:
        # 幂等重导：先清掉该场的派生缓存与事件/位置
        for table in (
            "voronoi_cells",
            "pass_network_nodes",
            "pass_network_edges",
            "spatial_analysis_results",
            "player_positions",
            "events",
        ):
            cur.execute(f"DELETE FROM {table} WHERE match_id = %s", (match_id,))

        execute_values(
            cur,
            """
            INSERT INTO teams (team_id, team_name, country)
            VALUES %s
            ON CONFLICT (team_id) DO UPDATE SET
              team_name = EXCLUDED.team_name,
              country = COALESCE(EXCLUDED.country, teams.country)
            """,
            [(t["team_id"], t["team_name"], t["country"]) for t in team_rows],
        )

        home = match["home_team"]
        away = match["away_team"]
        cur.execute(
            """
            INSERT INTO matches (
              match_id, competition_id, competition_name, season_id, season_name,
              match_date, kick_off, home_team_id, away_team_id, home_score, away_score,
              stadium_name, referee_name, has_360_data, metadata
            ) VALUES (
              %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb
            )
            ON CONFLICT (match_id) DO UPDATE SET
              competition_id = EXCLUDED.competition_id,
              competition_name = EXCLUDED.competition_name,
              season_id = EXCLUDED.season_id,
              season_name = EXCLUDED.season_name,
              match_date = EXCLUDED.match_date,
              kick_off = EXCLUDED.kick_off,
              home_team_id = EXCLUDED.home_team_id,
              away_team_id = EXCLUDED.away_team_id,
              home_score = EXCLUDED.home_score,
              away_score = EXCLUDED.away_score,
              stadium_name = EXCLUDED.stadium_name,
              referee_name = EXCLUDED.referee_name,
              has_360_data = EXCLUDED.has_360_data,
              metadata = EXCLUDED.metadata
            """,
            (
                match_id,
                match["competition"]["competition_id"],
                match["competition"]["competition_name"],
                match["season"]["season_id"],
                match["season"]["season_name"],
                match["match_date"],
                match.get("kick_off"),
                home["home_team_id"],
                away["away_team_id"],
                match.get("home_score", 0),
                match.get("away_score", 0),
                (match.get("stadium") or {}).get("name"),
                (match.get("referee") or {}).get("name"),
                bool(frames),
                json.dumps(match, ensure_ascii=False),
            ),
        )

        if player_rows:
            execute_values(
                cur,
                """
                INSERT INTO players (player_id, player_name, team_id, position, jersey_number, country, metadata)
                VALUES %s
                ON CONFLICT (player_id) DO UPDATE SET
                  player_name = EXCLUDED.player_name,
                  team_id = COALESCE(EXCLUDED.team_id, players.team_id),
                  position = COALESCE(EXCLUDED.position, players.position),
                  jersey_number = COALESCE(EXCLUDED.jersey_number, players.jersey_number),
                  country = COALESCE(EXCLUDED.country, players.country),
                  metadata = COALESCE(EXCLUDED.metadata, players.metadata)
                """,
                [
                    (
                        p["player_id"],
                        p["player_name"],
                        p["team_id"],
                        p["position"],
                        p["jersey_number"],
                        p["country"],
                        json.dumps(p["metadata"]) if p["metadata"] else None,
                    )
                    for p in player_rows
                ],
            )

        if event_rows:
            execute_values(
                cur,
                """
                INSERT INTO events (
                  event_id, match_id, event_index, period, timestamp, minute, second,
                  event_type, event_subtype, player_id, team_id, position_name,
                  start_geom, end_geom, event_params, related_event_id, possession_id,
                  has_360_frame, visible_area
                ) VALUES %s
                """,
                event_rows,
                template=(
                    "(%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, "
                    "ST_SetSRID(ST_MakePoint(%s, %s), 0), "
                    "ST_SetSRID(ST_MakePoint(%s, %s), 0), "
                    "%s::jsonb, %s, %s, %s, ST_SetSRID(ST_GeomFromText(%s), 0))"
                ),
                page_size=1000,
            )

        if position_rows:
            execute_values(
                cur,
                """
                INSERT INTO player_positions (
                  match_id, event_uuid, frame_idx, player_id, team_type,
                  is_actor, is_keeper, geom
                ) VALUES %s
                """,
                position_rows,
                template="(%s, %s, %s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 0))",
                page_size=2000,
            )

    conn.commit()
    elapsed = time.time() - started
    return {
        "match_id": match_id,
        "events": len(event_rows),
        "frames": len(frames),
        "positions": len(position_rows),
        "skipped_frames": skipped_frames,
        "has_360_data": bool(frames),
        "elapsed": elapsed,
    }


def main():
    args = parse_args()
    data_dir = resolve_data_dir(args.data_dir)
    matches_file = data_dir / f"matches_{args.competition_id}_{args.season_id}.json"
    if not matches_file.exists():
        raise SystemExit(f"未找到比赛清单: {matches_file}")

    matches = load_json(matches_file)
    if args.match_id:
        wanted = {int(part.strip()) for part in args.match_id.split(",") if part.strip()}
        matches = [m for m in matches if int(m["match_id"]) in wanted]
        if not matches:
            raise SystemExit(f"比赛清单中没有指定的 match_id: {sorted(wanted)}")

    print(f"数据目录: {data_dir}")
    print(f"数据库: {args.database_url.split('@')[-1]}")
    print(f"待导入比赛: {len(matches)} 场")

    conn = psycopg2.connect(args.database_url)
    try:
        total_events = 0
        total_positions = 0
        for match in matches:
            stats = import_match(conn, data_dir, match)
            if stats is None:
                continue
            total_events += stats["events"]
            total_positions += stats["positions"]
            print(
                f"[ok] match {stats['match_id']}: events={stats['events']} "
                f"frames={stats['frames']} positions={stats['positions']} "
                f"skipped_frames={stats['skipped_frames']} has_360={stats['has_360_data']} "
                f"({stats['elapsed']:.1f}s)"
            )
        print(f"完成：{len(matches)} 场，events={total_events}，positions={total_positions}")
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    try:
        main()
    except psycopg2.Error as error:
        print(f"数据库错误: {error}", file=sys.stderr)
        sys.exit(1)
