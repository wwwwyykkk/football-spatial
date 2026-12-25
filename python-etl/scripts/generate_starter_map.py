#!/usr/bin/env python3
"""从 lineups 生成 starter_map.json（首发判定），供后端 PassNetworkService 使用。

用法：
  python python-etl/scripts/generate_starter_map.py
  python python-etl/scripts/generate_starter_map.py --data-dir ../football_data/statsbomb
"""
import argparse
import json
import os
from pathlib import Path


def parse_args():
    parser = argparse.ArgumentParser(description="Generate starter_map.json from StatsBomb lineups")
    parser.add_argument(
        "--data-dir",
        default=os.environ.get("STATSBOMB_DATA_DIR"),
        help="StatsBomb 数据目录（默认自动查找 football_data/statsbomb）",
    )
    parser.add_argument(
        "--out",
        default=str(Path(__file__).resolve().parent.parent.parent / "starter_map.json"),
        help="输出文件路径（默认写入 workspace/starter_map.json）",
    )
    return parser.parse_args()


def resolve_data_dir(raw):
    if raw:
        data_dir = Path(raw).expanduser().resolve()
        if not (data_dir / "lineups").is_dir():
            raise SystemExit(f"数据目录不存在或不含 lineups/: {data_dir}")
        return data_dir
    script_dir = Path(__file__).resolve().parent
    repo_root = script_dir.parent.parent
    for candidate in (
        repo_root / "football_data" / "statsbomb",
        repo_root.parent / "football_data" / "statsbomb",
        Path.cwd() / "football_data" / "statsbomb",
    ):
        if (candidate / "lineups").is_dir():
            return candidate.resolve()
    raise SystemExit("未找到 StatsBomb 数据目录，请通过 --data-dir 或 STATSBOMB_DATA_DIR 指定。")


def main():
    args = parse_args()
    data_dir = resolve_data_dir(args.data_dir)
    result = {}

    for path in sorted((data_dir / "lineups").glob("*.json")):
        match_id = path.stem
        with open(path, "r", encoding="utf-8") as handle:
            teams = json.load(handle)
        players = {}
        for team in teams:
            for player in team.get("lineup", []) or []:
                positions = player.get("positions") or []
                is_starter = bool(positions and positions[0].get("from") == "00:00")
                players[str(player["player_id"])] = is_starter
        result[match_id] = players

    out_path = Path(args.out).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(result, handle, ensure_ascii=False)

    total_players = sum(len(v) for v in result.values())
    total_starters = sum(sum(1 for value in v.values() if value) for v in result.values())
    print(f"已生成 {len(result)} 场比赛、{total_players} 名球员（{total_starters} 首发）")
    print(f"输出: {out_path}")


if __name__ == "__main__":
    main()
