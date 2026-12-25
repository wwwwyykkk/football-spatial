"""已废弃：FootballGIS 建库脚本（兼容入口）

schema 的唯一可信来源已经切换为：
  workspace/backend/migrations/*.sql + workspace/backend/scripts/migrate.js（npm run migrate）

本脚本仅保留为兼容入口：不包含任何建表 DDL，直接把执行委托给迁移运行器。
目标库由 workspace/backend/.env 的 DATABASE_URL 指定；全新环境请先创建数据库
（例如 `docker compose up -d postgres`），再执行：
  cd workspace/backend
  npm run migrate
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path


def main() -> int:
    backend_dir = Path(__file__).resolve().parent.parent / "backend"
    migrate_js = backend_dir / "scripts" / "migrate.js"
    if not migrate_js.exists():
        print(f"✗ 未找到迁移运行器: {migrate_js}")
        return 1

    node = shutil.which("node")
    if not node:
        print("✗ 未找到 node。请安装 Node.js 后，在 workspace/backend 下执行：")
        print("    npm run migrate")
        return 1

    print("→ setup_database.py 已废弃，转交迁移运行器：node scripts/migrate.js")
    result = subprocess.run(
        [node, str(migrate_js), *sys.argv[1:]],
        cwd=str(backend_dir),
        env=os.environ.copy(),
    )
    return result.returncode


if __name__ == "__main__":
    sys.exit(main())
