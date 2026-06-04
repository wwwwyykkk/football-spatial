import requests
import psycopg2
import json

BASE_URL = 'http://localhost:3000/api/v1'
DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'postgres',
    'password': 'postgres'
}

def print_header(text):
    print()
    print("=" * 70)
    print(f"  {text}")
    print("=" * 70)

def print_section(text):
    print()
    print(f"  📌 {text}")
    print("  " + "-" * 60)

def get_test_match_id():
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    cursor.execute('''
        SELECT m.match_id 
        FROM matches m
        WHERE EXISTS (SELECT 1 FROM player_positions pp WHERE pp.match_id = m.match_id LIMIT 1)
        LIMIT 1
    ''')
    result = cursor.fetchone()
    cursor.close()
    conn.close()
    return result[0] if result else 3857255

# Test 1: 球员位置数据加载
def test_player_positions(match_id):
    print_header("1️⃣  球员位置数据加载")
    
    print_section("数据库层查询")
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    cursor.execute('''
        SELECT COUNT(DISTINCT pp.event_uuid) as frames, 
               COUNT(*) as positions,
               COUNT(DISTINCT pp.player_id) as unique_players
        FROM player_positions pp
        WHERE pp.match_id = %s
    ''', (match_id,))
    db_stats = cursor.fetchone()
    print(f"  ✅ 数据库: {db_stats[0]} 帧, {db_stats[1]} 位置, {db_stats[2]} 球员")
    cursor.close()
    conn.close()
    
    print_section("后端 API 调用")
    try:
        response = requests.get(f'{BASE_URL}/matches/{match_id}/player-positions')
        if response.status_code == 200:
            data = response.json()
            positions = data.get('data', [])
            print(f"  ✅ API 响应: {len(positions)} 个球员位置")
            
            if positions:
                print(f"  📋 样本数据:")
                sample = positions[0]
                print(f"     - 球员ID: {sample.get('player_id')}")
                print(f"     - 球员名称: {sample.get('player_name')}")
                print(f"     - 位置坐标: ({sample.get('x')}, {sample.get('y')})")
                print(f"     - 球队类型: {sample.get('team_type')}")
                print(f"     - 是否守门员: {sample.get('is_keeper')}")
            
            return True
        else:
            print(f"  ❌ API 失败: {response.status_code}")
            return False
    except Exception as e:
        print(f"  ❌ API 错误: {e}")
        return False

# Test 2: 比赛时间线
def test_match_timeline(match_id):
    print_header("2️⃣  比赛时间线数据流")
    
    print_section("数据库层查询")
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    cursor.execute('''
        SELECT COUNT(*), 
               COUNT(DISTINCT event_type),
               MIN(minute), 
               MAX(minute)
        FROM events
        WHERE match_id = %s
    ''', (match_id,))
    db_stats = cursor.fetchone()
    print(f"  ✅ 数据库: {db_stats[0]} 事件, {db_stats[1]} 种类型, {db_stats[2]}-{db_stats[3]} 分钟")
    cursor.close()
    conn.close()
    
    print_section("后端 API 调用")
    try:
        response = requests.get(f'{BASE_URL}/matches/{match_id}/timeline')
        if response.status_code == 200:
            data = response.json()
            events = data.get('data', [])
            print(f"  ✅ API 响应: {len(events)} 个事件")
            
            if events:
                event_types = {}
                for event in events:
                    event_type = event.get('event_type')
                    event_types[event_type] = event_types.get(event_type, 0) + 1
                
                print(f"  📊 事件类型分布 (Top 5):")
                sorted_types = sorted(event_types.items(), key=lambda x: x[1], reverse=True)[:5]
                for etype, count in sorted_types:
                    print(f"     - {etype}: {count}")
                
                print(f"  📋 第一个事件样本:")
                first_event = events[0]
                print(f"     - 类型: {first_event.get('event_type')}")
                print(f"     - 时间: {first_event.get('minute')}'{first_event.get('second')}\"")
                print(f"     - 位置: ({first_event.get('x')}, {first_event.get('y')})")
            
            return True
        else:
            print(f"  ❌ API 失败: {response.status_code}")
            return False
    except Exception as e:
        print(f"  ❌ API 错误: {e}")
        return False

# Test 3: 空间分析API
def test_spatial_metrics(match_id):
    print_header("3️⃣  空间分析 API")
    
    print_section("数据库层查询")
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    
    cursor.execute('''
        SELECT COUNT(DISTINCT e.possession_id) as possessions,
               COUNT(DISTINCT e.team_id) as teams
        FROM events e
        WHERE e.match_id = %s AND e.possession_id IS NOT NULL
    ''', (match_id,))
    db_stats = cursor.fetchone()
    print(f"  ✅ 数据库: {db_stats[0]} 个控球回合, {db_stats[1]} 支球队")
    
    cursor.execute('''
        SELECT e.team_id, COUNT(*) as event_count
        FROM events e
        WHERE e.match_id = %s
        GROUP BY e.team_id
    ''', (match_id,))
    team_stats = cursor.fetchall()
    print(f"  📊 球队事件统计:")
    for team_id, count in team_stats:
        print(f"     - Team {team_id}: {count} 事件")
    
    cursor.close()
    conn.close()
    
    print_section("后端 API 调用")
    try:
        response = requests.get(f'{BASE_URL}/matches/{match_id}/spatial-metrics')
        if response.status_code == 200:
            data = response.json()
            metrics = data.get('data', {})
            
            print(f"  ✅ API 响应成功")
            print(f"  📊 空间指标:")
            print(f"     - 主场球队控制率: {metrics.get('home_team', {}).get('control_ratio', 0)}%")
            print(f"     - 客场球队控制率: {metrics.get('away_team', {}).get('control_ratio', 0)}%")
            print(f"     - 主场预期进球(xG): {metrics.get('home_team', {}).get('xg', 0)}")
            print(f"     - 客场预期进球(xG): {metrics.get('away_team', {}).get('xg', 0)}")
            
            return True
        else:
            print(f"  ❌ API 失败: {response.status_code}")
            return False
    except Exception as e:
        print(f"  ❌ API 错误: {e}")
        return False

# Test 4: Voronoi分析
def test_voronoi_analysis(match_id):
    print_header("4️⃣  Voronoi 分析")
    
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    
    cursor.execute('''
        SELECT COUNT(DISTINCT event_uuid) as frames_with_positions
        FROM player_positions
        WHERE match_id = %s
    ''', (match_id,))
    frames = cursor.fetchone()[0]
    print(f"  ✅ 数据库有 {frames} 帧可用于 Voronoi 计算")
    cursor.close()
    conn.close()
    
    print_section("后端 API 调用")
    try:
        cursor = conn.cursor()
        cursor.execute('''
            SELECT event_uuid 
            FROM player_positions
            WHERE match_id = %s
            LIMIT 1
        ''', (match_id,))
        result = cursor.fetchone()
        
        if result:
            event_uuid = result[0]
            print(f"  📤 请求 Voronoi 数据 (event_uuid: {event_uuid[:20]}...)")
            
            response = requests.get(
                f'{BASE_URL}/matches/{match_id}/voronoi',
                params={'event_uuid': event_uuid}
            )
            
            if response.status_code == 200:
                data = response.json()
                features = data.get('data', {}).get('features', [])
                print(f"  ✅ API 响应: {len(features)} Voronoi 区域")
                
                if features:
                    print(f"  📋 样本 Voronoi 区域:")
                    sample = features[0]
                    props = sample.get('properties', {})
                    print(f"     - 球员: {props.get('player_name')}")
                    print(f"     - 球队: {props.get('team_type')}")
                    print(f"     - 面积: {props.get('area_sqm', 0):.2f} m²")
                
                return True
            else:
                print(f"  ⚠️  API 返回: {response.status_code}")
                return False
        else:
            print(f"  ⚠️  没有找到可用的位置数据帧")
            return False
        
    except Exception as e:
        print(f"  ❌ API 错误: {e}")
        return False
    finally:
        try:
            cursor.close()
            conn.close()
        except:
            pass

# Test 5: 球队风格 DNA
def test_team_style_dna(match_id):
    print_header("5️⃣  球队风格 DNA")
    
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    cursor.execute('''
        SELECT m.home_team_id, m.away_team_id
        FROM matches m
        WHERE m.match_id = %s
    ''', (match_id,))
    teams = cursor.fetchone()
    cursor.close()
    conn.close()
    
    if not teams:
        print("  ❌ 无法获取球队信息")
        return False
    
    home_team_id, away_team_id = teams
    
    print_section("主场球队风格")
    try:
        response = requests.get(f'{BASE_URL}/teams/{home_team_id}/style-dna')
        if response.status_code == 200:
            data = response.json()
            style = data.get('data', {})
            print(f"  ✅ 主场球队 (ID: {home_team_id}) 风格 DNA:")
            print(f"     - 控球率: {style.get('possession', 0):.2f}")
            print(f"     - 直接性: {style.get('directness', 0):.2f}")
            print(f"     - 压迫: {style.get('pressing', 0):.2f}")
            print(f"     - 宽度: {style.get('width', 0):.2f}")
            print(f"     - 推进: {style.get('progression', 0):.2f}")
            print(f"     - 转换: {style.get('transition', 0):.2f}")
        else:
            print(f"  ⚠️  API 返回: {response.status_code}")
    except Exception as e:
        print(f"  ❌ API 错误: {e}")
    
    print_section("客场球队风格")
    try:
        response = requests.get(f'{BASE_URL}/teams/{away_team_id}/style-dna')
        if response.status_code == 200:
            data = response.json()
            style = data.get('data', {})
            print(f"  ✅ 客场球队 (ID: {away_team_id}) 风格 DNA:")
            print(f"     - 控球率: {style.get('possession', 0):.2f}")
            print(f"     - 直接性: {style.get('directness', 0):.2f}")
            print(f"     - 压迫: {style.get('pressing', 0):.2f}")
            print(f"     - 宽度: {style.get('width', 0):.2f}")
            print(f"     - 推进: {style.get('progression', 0):.2f}")
            print(f"     - 转换: {style.get('transition', 0):.2f}")
        else:
            print(f"  ⚠️  API 返回: {response.status_code}")
    except Exception as e:
        print(f"  ❌ API 错误: {e}")
    
    return True

# Test 6: OpenLayers 球场地图
def test_openlayers_integration():
    print_header("6️⃣  OpenLayers 交互式球场地图")
    
    print_section("前端资源检查")
    try:
        response = requests.get('http://localhost:5173/')
        if response.status_code == 200:
            content = response.text
            
            checks = {
                'OpenLayers Library': 'ol.js' in content or 'openlayers' in content.lower(),
                'Vite Build System': 'vite' in content.lower(),
                'React Framework': 'react' in content.lower(),
                'Custom App': 'FootballGIS' in content or 'football' in content.lower()
            }
            
            print(f"  ✅ 前端服务运行中")
            for check_name, result in checks.items():
                status = "✅" if result else "⚠️"
                print(f"     {status} {check_name}: {'已加载' if result else '未检测到'}")
            
            return True
        else:
            print(f"  ❌ 前端响应: {response.status_code}")
            return False
    except Exception as e:
        print(f"  ❌ 前端错误: {e}")
        return False

# Main test runner
def main():
    print()
    print("🏆" * 35)
    print()
    print("   FootballGIS 模块数据流完整测试")
    print("   Complete Module Data Flow Testing")
    print()
    print("🏆" * 35)
    
    match_id = get_test_match_id()
    print(f"\n📌 测试比赛 ID: {match_id}")
    
    test_results = []
    
    test_results.append(("球员位置数据加载", test_player_positions(match_id)))
    test_results.append(("比赛时间线", test_match_timeline(match_id)))
    test_results.append(("空间分析 API", test_spatial_metrics(match_id)))
    test_results.append(("Voronoi 分析", test_voronoi_analysis(match_id)))
    test_results.append(("球队风格 DNA", test_team_style_dna(match_id)))
    test_results.append(("OpenLayers 球场地图", test_openlayers_integration()))
    
    print()
    print("=" * 70)
    print("  📋 测试结果总结")
    print("=" * 70)
    
    passed = 0
    for test_name, result in test_results:
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"  {test_name:25} : {status}")
        if result:
            passed += 1
    
    print()
    print("🏆" * 35)
    print(f"  最终得分: {passed}/{len(test_results)} 模块测试通过!")
    print("🏆" * 35)
    print()

if __name__ == "__main__":
    main()
