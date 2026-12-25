# 已废弃：FootballGIS 建库脚本（兼容入口）
# schema 的唯一可信来源是 workspace/backend/migrations/*.sql + workspace/backend/scripts/migrate.js
# 本脚本不包含建表 DDL，直接转交迁移运行器（等同于 npm run migrate）。

$ErrorActionPreference = "Stop"
$backendDir = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "..\backend"
$migrateJs = Join-Path $backendDir "scripts\migrate.js"

if (-not (Test-Path $migrateJs)) {
  Write-Host "✗ 未找到迁移运行器: $migrateJs"
  exit 1
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host "✗ 未找到 node。请安装 Node.js 后，在 workspace/backend 下执行："
  Write-Host "    npm run migrate"
  exit 1
}

Write-Host "→ setup_database.ps1 已废弃，转交迁移运行器：node scripts/migrate.js"
Push-Location $backendDir
try {
  node scripts/migrate.js @args
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}
exit $code
