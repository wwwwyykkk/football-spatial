"""
Voronoi图数据流分析脚本
测试Voronoi API的数据流、计算逻辑和返回结果
"""
import psycopg2
import json
import requests

DB_CONFIG = {
    'host': 'localhost',
    'port': 5432,
    'database': 'football_gis',
    'user': 'postgres',
    'password': 'postgres'
}

def test_database_structure():
    """测试数据库表结构"""
    print("=" * 60)
    print("1. 测试数据库表结构")
    print("=" * 60)
    
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        # 检查player_positions表结构
        cursor.execute("""
            SELECT column_name, data_type 
            FROM information_schema.columns 
            WHERE table_name = 'player_positions'
            ORDER BY ordinal_position
        """)
        columns = cursor.fetchall()
        print("\nplayer_positions表结构:")
        for col in columns:
            print(f"  - {col[0]}: {col[1]}")
        
        # 检查spatial_results表结构
        cursor.execute("""
            SELECT column_name, data_type 
            FROM information_schema.columns 
            WHERE table_name = 'spatial_results'
            ORDER BY ordinal_position
        """)
        columns = cursor.fetchall()
        print("\nspatial_results表结构:")
        for col in columns:
            print(f"  - {col[0]}: {col[1]}")
            
        cursor.close()
        conn.close()
        return True
    except Exception as e:
        print(f"错误: {e}")
        return False

def test_player_positions_data():
    """测试player_positions数据"""
    print("\n" + "=" * 60)
    print("2. 测试player_positions数据")
    print("=" * 60)
    
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        match_id = 3869685
        
        # 查找有数据的事件
        cursor.execute("""
            SELECT event_uuid, COUNT(*) as player_count
            FROM player_positions
            WHERE match_id = %s
            GROUP BY event_uuid
            ORDER BY player_count DESC
            LIMIT 3
        """, (match_id,))
        events = cursor.fetchall()
        
        if not events:
            print("  警告: 没有找到player_positions数据!")
            cursor.close()
            conn.close()
            return None
            
        print(f"\n找到{len(events)}个有数据的事件:")
        for event in events:
            print(f"  - {event[0][:20]}...: {event[1]}个球员")
        
        # 选择数据最多的那个事件
        best_event = events[0]
        print(f"\n选择数据最多的事件: {best_event[0]}")
        
        # 查询该事件的详细数据
        cursor.execute("""
            SELECT 
                pp.player_id,
                p.player_name,
                pp.team_type,
                ST_X(pp.geom) as x,
                ST_Y(pp.geom) as y,
                pp.is_keeper
            FROM player_positions pp
            LEFT JOIN players p ON pp.player_id = p.player_id
            WHERE pp.match_id = %s AND pp.event_uuid = %s
            ORDER BY pp.player_id
        """, (match_id, best_event[0]))
        
        players = cursor.fetchall()
        print(f"\n球员位置数据 ({len(players)}个球员):")
        for player in players:
            print(f"  Player {player[0]}: {player[1]} ({player[2]}) at ({player[3]:.1f}, {player[4]:.1f})")
        
        cursor.close()
        conn.close()
        return best_event[0]
    except Exception as e:
        print(f"错误: {e}")
        import traceback
        traceback.print_exc()
        return None

def test_postgis_voronoi():
    """测试PostGIS的Voronoi计算"""
    print("\n" + "=" * 60)
    print("3. 测试PostGIS Voronoi计算")
    print("=" * 60)
    
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        match_id = 3869685
        event_uuid = test_player_positions_data()
        
        if not event_uuid:
            print("  无法测试Voronoi: 没有数据")
            cursor.close()
            conn.close()
            return
        
        # 执行Voronoi计算
        print(f"\n执行Voronoi计算...")
        cursor.execute("""
            WITH points_geom AS (
                SELECT ST_Collect(geom) as geom
                FROM player_positions
                WHERE match_id = %s AND event_uuid = %s
            ),
            voronoi_polys AS (
                SELECT (ST_Dump(ST_VoronoiPolygons(geom))).geom as geom
                FROM points_geom
            )
            SELECT 
                ST_AsGeoJSON(
                    ST_Intersection(geom, ST_MakeEnvelope(0, 0, 120, 80))
                ) as geom
            FROM voronoi_polys
        """, (match_id, event_uuid))
        
        voronoi_result = cursor.fetchall()
        print(f"  计算得到 {len(voronoi_result)} 个Voronoi多边形")
        
        # 计算每个多边形的面积
        for i, row in enumerate(voronoi_result[:3]):  # 只显示前3个
            geom = row[0]
            if geom:
                cursor.execute("SELECT ST_Area(ST_GeomFromGeoJSON(%s))", (geom,))
                area = cursor.fetchone()[0]
                print(f"  多边形 {i+1}: 面积 = {area:.2f} 平方单位")
        
        cursor.close()
        conn.close()
        return True
    except Exception as e:
        print(f"PostGIS Voronoi计算错误: {e}")
        import traceback
        traceback.print_exc()
        return False

def test_voronoi_api():
    """测试Voronoi API"""
    print("\n" + "=" * 60)
    print("4. 测试Voronoi API")
    print("=" * 60)
    
    try:
        # 先获取一个有效的事件UUID
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT DISTINCT event_uuid 
            FROM player_positions 
            WHERE match_id = 3869685 
            LIMIT 1
        """)
        result = cursor.fetchone()
        cursor.close()
        conn.close()
        
        if not result:
            print("  警告: 没有找到player_positions数据")
            return False
        
        event_uuid = result[0]
        print(f"\n测试API: match_id=3869685, event_uuid={event_uuid[:20]}...")
        
        # 调用API
        response = requests.get(
            f'http://localhost:3000/api/v1/matches/3869685/voronoi',
            params={'event_uuid': event_uuid}
        )
        
        print(f"  HTTP状态码: {response.status_code}")
        
        if response.status_code == 200:
            data = response.json()
            print(f"  API响应成功!")
            print(f"  数据结构:")
            print(f"    - event_uuid: {data['data'].get('event_uuid', 'N/A')}")
            print(f"    - type: {data['data'].get('type', 'N/A')}")
            print(f"    - features数量: {len(data['data'].get('features', []))}")
            print(f"    - summary: {data['data'].get('summary', {})}")
            
            # 检查第一个feature
            features = data['data'].get('features', [])
            if features:
                first = features[0]
                print(f"\n  第一个feature示例:")
                print(f"    - player_id: {first['properties'].get('player_id')}")
                print(f"    - player_name: {first['properties'].get('player_name')}")
                print(f"    - team_type: {first['properties'].get('team_type')}")
                print(f"    - area_sqm: {first['properties'].get('area_sqm')}")
                print(f"    - geometry类型: {first['geometry'].get('type')}")
                print(f"    - geometry坐标数: {len(first['geometry'].get('coordinates', [[]])[0])}")
            
            return True
        else:
            print(f"  API错误: {response.text}")
            return False
            
    except Exception as e:
        print(f"API测试错误: {e}")
        import traceback
        traceback.print_exc()
        return False

def analyze_data_flow_issues():
    """分析数据流问题"""
    print("\n" + "=" * 60)
    print("5. 数据流问题分析")
    print("=" * 60)
    
    issues = []
    
    # 问题1: player_positions数据覆盖问题
    print("\n问题1: 数据覆盖")
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        cursor.execute("""
            SELECT COUNT(DISTINCT event_uuid) as event_count,
                   COUNT(DISTINCT player_id) as player_count
            FROM player_positions
            WHERE match_id = 3869685
        """)
        result = cursor.fetchone()
        
        print(f"  - 事件数: {result[0]}")
        print(f"  - 球员数: {result[1]}")
        
        if result[0] > 1:
            print(f"  ⚠️ 警告: 多个事件的数据可能互相覆盖!")
            issues.append("多个player_positions事件可能共享相同球员ID")
        
        cursor.close()
        conn.close()
    except Exception as e:
        issues.append(f"数据库查询错误: {e}")
    
    # 问题2: Voronoi多边形顺序问题
    print("\n问题2: Voronoi多边形与球员的对应关系")
    print("  ⚠️ 警告: ST_VoronoiPolygons返回的多边形顺序可能与输入点顺序不匹配!")
    print("  当前实现假设顺序一致，可能导致球员名称/ID与多边形不匹配")
    issues.append("Voronoi多边形与球员数据的顺序映射问题")
    
    # 问题3: 坐标系问题
    print("\n问题3: 坐标系转换")
    print("  - 球场坐标系: 120x80 (StatsBomb)")
    print("  - PostGIS: ST_MakePoint(x, y)")
    print("  - 注意: y坐标可能需要反转(0在底部)")
    issues.append("坐标系可能需要验证")
    
    # 问题4: 数据缓存
    print("\n问题4: 缓存机制")
    print("  - Voronoi计算后保存到spatial_results表")
    print("  - 后续请求直接从缓存读取")
    print("  - 问题: 如果原始数据更新，缓存不会自动失效")
    issues.append("缓存可能导致数据不一致")
    
    return issues

if __name__ == '__main__':
    print("\n" + "=" * 60)
    print("Voronoi图数据流分析")
    print("=" * 60)
    
    # 1. 测试数据库结构
    test_database_structure()
    
    # 2. 测试player_positions数据
    event_uuid = test_player_positions_data()
    
    # 3. 测试PostGIS Voronoi计算
    test_postgis_voronoi()
    
    # 4. 测试API
    test_voronoi_api()
    
    # 5. 分析数据流问题
    issues = analyze_data_flow_issues()
    
    print("\n" + "=" * 60)
    print("总结")
    print("=" * 60)
    print(f"\n发现 {len(issues)} 个潜在问题:")
    for i, issue in enumerate(issues, 1):
        print(f"  {i}. {issue}")
    
    print("\n建议:")
    print("  1. 验证Voronoi多边形与球员的正确映射")
    print("  2. 检查坐标系是否正确")
    print("  3. 考虑添加数据一致性检查")
    print("  4. 清理并重新导入数据以确保一致性")
