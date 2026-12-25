#!/usr/bin/env python3
"""把 FootballGIS 的 PostGIS 图层发布到 GeoServer 并验证 WFS / WMS 互操作。

用法（先启动 GeoServer 容器，见 docs/GEOSERVER.md）：
    python geoserver/setup_geoserver.py
    python geoserver/setup_geoserver.py --verify-only
"""
import argparse
import base64
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

WORKSPACE = "football"
DATASTORE = "football_gis"

# PostGIS 表 → GeoServer 图层标题
LAYERS = [
    ("pitch", "球场"),
    ("events", "比赛事件"),
    ("voronoi_cells", "Voronoi 单元"),
    ("pass_network_nodes", "传球网络节点"),
    ("pass_network_edges", "传球网络边"),
    ("player_positions", "球员位置"),
]

# 所有业务几何列 SRID 0（球场局部米制坐标）。GeoServer 要求图层有声明 SRS，
# 这里按米制局部坐标声明为 EPSG:3857（仅用于 GeoServer 发布与地图渲染）。
DECLARED_SRS = "EPSG:3857"


def parse_args():
    parser = argparse.ArgumentParser(description="Configure GeoServer for FootballGIS")
    parser.add_argument("--geoserver-url", default="http://localhost:8080/geoserver", help="GeoServer 根地址")
    parser.add_argument("--user", default="admin")
    parser.add_argument("--password", default="geoserver")
    parser.add_argument("--db-host", default="host.docker.internal", help="GeoServer 容器访问 PostGIS 的主机名")
    parser.add_argument("--db-port", default="5432")
    parser.add_argument("--db-name", default="football_gis")
    parser.add_argument("--db-schema", default="public")
    parser.add_argument("--db-user", default="football")
    parser.add_argument("--db-password", default="football_pwd")
    parser.add_argument("--verify-only", action="store_true", help="跳过发布配置，只做互操作验证")
    parser.add_argument("--wait", type=int, default=180, help="等待 GeoServer 就绪的最长秒数")
    return parser.parse_args()


class GeoServerClient:
    def __init__(self, base_url, user, password):
        self.base = base_url.rstrip("/")
        token = base64.b64encode(f"{user}:{password}".encode("utf-8")).decode("ascii")
        self.auth = f"Basic {token}"

    def request(self, method, path, body=None, content_type="application/json", timeout=60):
        url = self.base + path
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8") if content_type == "application/json" else body
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("Authorization", self.auth)
        if body is not None:
            req.add_header("Content-Type", content_type)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.status, resp.headers, resp.read()
        except urllib.error.HTTPError as error:
            return error.code, error.headers, error.read()

    def wait_ready(self, timeout):
        deadline = time.time() + timeout
        last_error = None
        while time.time() < deadline:
            try:
                status, _, _ = self.request("GET", "/rest/workspaces.json", timeout=10)
                if status == 200:
                    return True
                last_error = f"HTTP {status}"
            except Exception as error:  # noqa: BLE001 - 就绪探测需要吞掉连接异常
                last_error = str(error)
            time.sleep(3)
        raise SystemExit(f"GeoServer 在 {timeout}s 内未就绪（{self.base}）：{last_error}")


def ensure_workspace(client):
    status, _, _ = client.request("GET", f"/rest/workspaces/{WORKSPACE}.json")
    if status == 200:
        print(f"[skip] workspace {WORKSPACE} 已存在")
        return
    status, _, payload = client.request("POST", "/rest/workspaces", {"workspace": {"name": WORKSPACE}})
    if status not in (200, 201):
        raise SystemExit(f"创建 workspace 失败 HTTP {status}: {payload[:300]!r}")
    print(f"[ok] workspace {WORKSPACE} 已创建")


def ensure_datastore(client, args):
    status, _, _ = client.request(
        "GET", f"/rest/workspaces/{WORKSPACE}/datastores/{DATASTORE}.json"
    )
    entries = [
        {"@key": "dbtype", "$": "postgis"},
        {"@key": "host", "$": args.db_host},
        {"@key": "port", "$": args.db_port},
        {"@key": "database", "$": args.db_name},
        {"@key": "schema", "$": args.db_schema},
        {"@key": "user", "$": args.db_user},
        {"@key": "passwd", "$": args.db_password},
        {"@key": "validate connections", "$": "true"},
    ]
    body = {"dataStore": {"name": DATASTORE, "connectionParameters": {"entry": entries}}}
    if status == 200:
        method, path = "PUT", f"/rest/workspaces/{WORKSPACE}/datastores/{DATASTORE}"
        action = "更新"
    else:
        method, path = "POST", f"/rest/workspaces/{WORKSPACE}/datastores"
        action = "创建"
    status, _, payload = client.request(method, path, body)
    if status not in (200, 201):
        raise SystemExit(f"{action} PostGIS datastore 失败 HTTP {status}: {payload[:500]!r}")
    print(f"[ok] PostGIS datastore {DATASTORE} 已{action}（{args.db_host}:{args.db_port}/{args.db_name}）")


def ensure_feature_type(client, table, title):
    item_path = f"/rest/workspaces/{WORKSPACE}/datastores/{DATASTORE}/featuretypes/{table}"
    status, _, _ = client.request("GET", f"{item_path}.json")
    body = {
        "featureType": {
            "name": table,
            "nativeName": table,
            "title": title,
            "srs": DECLARED_SRS,
            "projectionPolicy": "FORCE_DECLARED",
            "enabled": True,
        }
    }
    if status == 200:
        status, _, payload = client.request("PUT", item_path, body)
        action = "更新"
    else:
        status, _, payload = client.request(
            "POST", f"/rest/workspaces/{WORKSPACE}/datastores/{DATASTORE}/featuretypes", body
        )
        action = "发布"
    if status not in (200, 201):
        raise SystemExit(f"{action}图层 {table} 失败 HTTP {status}: {payload[:500]!r}")
    print(f"[ok] 图层 {WORKSPACE}:{table}（{title}）已{action}")


def verify(client, args):
    results = []

    def check(name, ok, detail):
        results.append(ok)
        print(f"[{'PASS' if ok else 'FAIL'}] {name}: {detail}")

    # 1) WFS 2.0 GetCapabilities
    status, _, payload = client.request(
        "GET",
        "/wfs?service=WFS&version=2.0.0&request=GetCapabilities",
        timeout=60,
    )
    text = payload.decode("utf-8", errors="replace")
    caps_ok = status == 200 and "football:events" in text and "football:voronoi_cells" in text
    check("WFS GetCapabilities", caps_ok, f"HTTP {status}, {len(payload)} bytes")

    # 2) WFS GetFeature + CQL 属性过滤 + GeoJSON + count
    query = urllib.parse.urlencode(
        {
            "service": "WFS",
            "version": "2.0.0",
            "request": "GetFeature",
            "typeNames": "football:events",
            "outputFormat": "application/json",
            "count": "3",
            "CQL_FILTER": "match_id=3869685",
        }
    )
    status, headers, payload = client.request("GET", f"/wfs?{query}", timeout=120)
    features = []
    matched = None
    try:
        body = json.loads(payload.decode("utf-8"))
        features = body.get("features", [])
        matched = body.get("totalFeatures", body.get("numberMatched"))
    except Exception:  # noqa: BLE001 - 非 JSON 时走失败断言
        pass
    wfs_ok = status == 200 and len(features) == 3 and (matched is None or int(matched) >= 3)
    sample = features[0].get("geometry", {}).get("type") if features else None
    check(
        "WFS GetFeature(football:events, CQL match_id=3869685)",
        wfs_ok,
        f"HTTP {status}, features={len(features)}, matched={matched}, geometry={sample}",
    )

    # 3) WMS 1.1.1 GetMap：返回 PNG 且非空
    wms_query = urllib.parse.urlencode(
        {
            "service": "WMS",
            "version": "1.1.1",
            "request": "GetMap",
            "layers": "football:voronoi_cells",
            "bbox": "0,0,120,80",
            "width": "480",
            "height": "320",
            "srs": DECLARED_SRS,
            "format": "image/png",
            "transparent": "true",
            "CQL_FILTER": "match_id=3869685",
        }
    )
    status, headers, payload = client.request("GET", f"/wms?{wms_query}", timeout=120)
    content_type = headers.get("Content-Type", "") if headers else ""
    wms_ok = status == 200 and content_type.startswith("image/png") and len(payload) > 1000
    check(
        "WMS GetMap(football:voronoi_cells)",
        wms_ok,
        f"HTTP {status}, type={content_type}, bytes={len(payload)}",
    )

    # 4) WMS GetMap 球场底图
    pitch_query = urllib.parse.urlencode(
        {
            "service": "WMS",
            "version": "1.1.1",
            "request": "GetMap",
            "layers": "football:pitch",
            "bbox": "0,0,120,80",
            "width": "480",
            "height": "320",
            "srs": DECLARED_SRS,
            "format": "image/png",
        }
    )
    status, headers, payload = client.request("GET", f"/wms?{pitch_query}", timeout=60)
    content_type = headers.get("Content-Type", "") if headers else ""
    pitch_ok = status == 200 and content_type.startswith("image/png") and len(payload) > 500
    check("WMS GetMap(football:pitch)", pitch_ok, f"HTTP {status}, type={content_type}, bytes={len(payload)}")

    # 5) OGC API - Features（GeoServer 需安装 ogcapi-features 模块，未安装时仅记录 SKIP）
    status, _, payload = client.request("GET", "/ogc/features/v1/collections?f=json", timeout=30)
    if status == 200:
        try:
            collections = json.loads(payload.decode("utf-8")).get("collections", [])
            names = [item.get("id") for item in collections]
            has_events = any(isinstance(name, str) and "events" in name for name in names)
            check("GeoServer OGC API - Features", has_events, f"HTTP 200, collections={len(collections)}")
        except Exception:  # noqa: BLE001
            check("GeoServer OGC API - Features", False, f"HTTP 200 但解析失败")
    else:
        print(f"[SKIP] GeoServer OGC API - Features: HTTP {status}（该镜像未启用 ogcapi-features 模块）")

    if not all(results):
        raise SystemExit(1)


def main():
    args = parse_args()
    client = GeoServerClient(args.geoserver_url, args.user, args.password)
    client.wait_ready(args.wait)
    print(f"[ok] GeoServer 就绪: {client.base}")

    if not args.verify_only:
        ensure_workspace(client)
        ensure_datastore(client, args)
        for table, title in LAYERS:
            ensure_feature_type(client, table, title)

    verify(client, args)
    print("GeoServer 互操作验证通过")


if __name__ == "__main__":
    sys.exit(main())
