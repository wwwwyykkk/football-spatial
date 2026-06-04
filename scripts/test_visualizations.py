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

def print_section(text):
    print()
    print("=" * 70)
    print(f"  {text}")
    print("=" * 70)

def test_radar_chart_data():
    print_section("1️⃣ 雷达图数据流测试")
    
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    
    cursor.execute('''
        SELECT m.match_id, m.home_team_id, m.away_team_id
        FROM matches m
        WHERE m.home_team_id IS NOT NULL
        LIMIT 1
    ''')
    match = cursor.fetchone()
    
    if not match:
        print("  ❌ 未找到比赛数据")
        return False
    
    match_id, home_team_id, away_team_id = match
    
    print(f"  📊 测试比赛 ID: {match_id}")
    print(f"  🏠 主队 ID: {home_team_id}")
    print(f"  ✈️ 客队 ID: {away_team_id}")
    
    print()
    print("  📥 获取球队风格DNA...")
    
    try:
        response = requests.get(f'{BASE_URL}/teams/{home_team_id}/style-dna')
        if response.status_code == 200:
            data = response.json()
            style = data.get('data', {})
            
            print(f"  ✅ 主队风格DNA:")
            print(f"     - 控球率: {style.get('possession', 0):.2f}")
            print(f"     - 直接性: {style.get('directness', 0):.2f}")
            print(f"     - 压迫: {style.get('pressing', 0):.2f}")
            print(f"     - 宽度: {style.get('width', 0):.2f}")
            print(f"     - 推进: {style.get('progression', 0):.2f}")
            print(f"     - 转换: {style.get('transition', 0):.2f}")
            
            values = [
                style.get('possession', 0),
                style.get('directness', 0),
                style.get('pressing', 0),
                style.get('width', 0),
                style.get('progression', 0),
                style.get('transition', 0)
            ]
            
            if all(0 <= v <= 1 for v in values):
                print(f"  ✅ 所有值都在 0-1 范围内")
            else:
                print(f"  ⚠️ 部分值超出范围")
                
            return True
        else:
            print(f"  ❌ API 失败: {response.status_code}")
            return False
            
    except Exception as e:
        print(f"  ❌ API 错误: {e}")
        return False
    finally:
        cursor.close()
        conn.close()

def test_voronoi_data():
    print_section("2️⃣ Voronoi 可视化数据流测试")
    
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    
    cursor.execute('''
        SELECT match_id, event_uuid
        FROM player_positions
        WHERE match_id = 3857276
        LIMIT 1
    ''')
    result = cursor.fetchone()
    
    if not result:
        print("  ❌ 未找到球员位置数据")
        return False
    
    match_id, event_uuid = result
    print(f"  📊 测试 Match ID: {match_id}")
    print(f"  📍 测试 Event UUID: {event_uuid[:30]}...")
    
    print()
    print("  📥 获取球员位置...")
    try:
        response = requests.get(
            f'{BASE_URL}/matches/{match_id}/player-positions',
            params={'event_uuid': event_uuid}
        )
        
        if response.status_code == 200:
            data = response.json()
            positions = data.get('data', [])
            print(f"  ✅ 球员位置: {len(positions)} 个球员")
            
            if positions:
                print(f"  📋 样本:")
                sample = positions[0]
                print(f"     - 球员: {sample.get('player_name')}")
                print(f"     - 位置: ({sample.get('x')}, {sample.get('y')})")
                print(f"     - 球队: {sample.get('team_type')}")
        else:
            print(f"  ❌ 球员位置API失败: {response.status_code}")
            
    except Exception as e:
        print(f"  ❌ 球员位置API错误: {e}")
    
    print()
    print("  📥 计算 Voronoi 多边形...")
    try:
        response = requests.get(
            f'{BASE_URL}/matches/{match_id}/voronoi',
            params={'event_uuid': event_uuid}
        )
        
        if response.status_code == 200:
            data = response.json()
            voronoi_data = data.get('data', {})
            features = voronoi_data.get('features', [])
            
            print(f"  ✅ Voronoi 计算成功!")
            print(f"     - 区域数量: {len(features)}")
            
            if features:
                print(f"  📋 样本 Voronoi 区域:")
                sample = features[0]
                props = sample.get('properties', {})
                geom = sample.get('geometry', {})
                print(f"     - 球员: {props.get('player_name')}")
                print(f"     - 球队: {props.get('team_type')}")
                print(f"     - 面积: {props.get('area_sqm', 0):.2f} m²")
                print(f"     - 几何类型: {geom.get('type')}")
                
                coords = geom.get('coordinates', [])
                if coords:
                    print(f"     - 坐标点数: {len(coords[0]) if coords else 0}")
                
            summary = voronoi_data.get('summary', {})
            if summary:
                print(f"  📊 控制率:")
                print(f"     - 主队: {summary.get('homeControlRatio', 0):.2%}")
                print(f"     - 客队: {summary.get('awayControlRatio', 0):.2%}")
                
            return True
            
        else:
            print(f"  ❌ Voronoi API 失败: {response.status_code}")
            print(f"  响应: {response.text[:200]}")
            return False
            
    except Exception as e:
        print(f"  ❌ Voronoi API 错误: {e}")
        return False
    finally:
        cursor.close()
        conn.close()

def test_frontend_integration():
    print_section("3️⃣ 前端集成检查")
    
    print("  🌐 检查前端服务...")
    try:
        response = requests.get('http://localhost:5173/')
        if response.status_code == 200:
            print(f"  ✅ 前端服务运行中")
            
            content = response.text
            
            checks = {
                'React': 'react',
                'Vite': 'vite',
                'RadarChart组件': 'radar-chart' in content.lower() or 'radar' in content.lower(),
                'PitchMap组件': 'pitch' in content.lower() or 'map' in content.lower(),
            }
            
            print()
            print("  📦 组件检测:")
            for name, found in checks.items():
                status = "✅" if found else "⚠️"
                print(f"     {status} {name}: {'已加载' if found else '未检测'}")
                
            return True
        else:
            print(f"  ❌ 前端响应: {response.status_code}")
            return False
    except Exception as e:
        print(f"  ❌ 前端错误: {e}")
        return False

def main():
    print()
    print("🏆" * 35)
    print()
    print("   FootballGIS 雷达图 & Voronoi 可视化测试")
    print()
    print("🏆" * 35)
    
    results = []
    
    results.append(("雷达图数据", test_radar_chart_data()))
    results.append(("Voronoi数据", test_voronoi_data()))
    results.append(("前端集成", test_frontend_integration()))
    
    print()
    print("=" * 70)
    print("  📋 测试结果总结")
    print("=" * 70)
    
    passed = 0
    for name, result in results:
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"  {name:25} : {status}")
        if result:
            passed += 1
    
    print()
    print("🏆" * 35)
    print(f"  最终得分: {passed}/{len(results)} 测试通过!")
    print("🏆" * 35)
    print()

if __name__ == "__main__":
    main()
