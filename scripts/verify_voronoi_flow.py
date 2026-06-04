"""
Voronoi数据流快速验证脚本
"""
import requests
import json

def test_voronoi_flow():
    """测试Voronoi完整数据流"""
    print("=" * 60)
    print("Voronoi数据流验证")
    print("=" * 60)
    
    # 1. 测试健康检查
    print("\n[1/4] 测试后端API...")
    try:
        health = requests.get('http://localhost:3000/api/v1/health', timeout=5)
        print(f"  状态码: {health.status_code}")
        print(f"  响应: {health.json()}")
    except Exception as e:
        print(f"  ❌ 后端API无法访问: {e}")
        return False
    
    # 2. 测试获取比赛列表
    print("\n[2/4] 获取比赛列表...")
    try:
        matches = requests.get('http://localhost:3000/api/v1/matches?page=1&limit=1', timeout=5)
        data = matches.json()
        if data['data']:
            match = data['data'][0]
            match_id = match['match_id']
            print(f"  选择比赛ID: {match_id}")
            print(f"  比赛: {match['home_team']['name']} vs {match['away_team']['name']}")
        else:
            print("  ❌ 没有比赛数据")
            return False
    except Exception as e:
        print(f"  ❌ 获取比赛失败: {e}")
        return False
    
    # 3. 测试获取时间线
    print("\n[3/4] 获取比赛时间线...")
    try:
        timeline = requests.get(f'http://localhost:3000/api/v1/matches/{match_id}/timeline', timeout=5)
        events = timeline.json()['data']
        print(f"  获取到 {len(events)} 个事件")
        
        # 找到有player_positions的事件
        print("  查找有位置数据的事件...")
        valid_event = None
        for event in events[:100]:  # 只检查前100个
            event_uuid = event['event_id']
            try:
                positions = requests.get(
                    f'http://localhost:3000/api/v1/matches/{match_id}/player-positions',
                    params={'event_uuid': event_uuid},
                    timeout=5
                )
                pos_data = positions.json()
                if pos_data.get('data') and len(pos_data['data']) > 10:
                    valid_event = event_uuid
                    print(f"  ✓ 找到有效事件: {event_uuid[:30]}... ({len(pos_data['data'])}个球员)")
                    break
            except:
                pass
        
        if not valid_event:
            print("  ❌ 未找到有位置数据的事件")
            return False
            
    except Exception as e:
        print(f"  ❌ 获取时间线失败: {e}")
        return False
    
    # 4. 测试Voronoi API
    print(f"\n[4/4] 测试Voronoi API...")
    try:
        voronoi = requests.get(
            f'http://localhost:3000/api/v1/matches/{match_id}/voronoi',
            params={'event_uuid': valid_event},
            timeout=10
        )
        
        if voronoi.status_code == 200:
            result = voronoi.json()
            data = result['data']
            
            print(f"  ✓ Voronoi计算成功!")
            print(f"  - Features数量: {len(data.get('features', []))}")
            print(f"  - Summary: {data.get('summary', {})}")
            
            # 检查第一个feature
            features = data.get('features', [])
            if features:
                first = features[0]
                props = first['properties']
                print(f"\n  第一个Voronoi多边形:")
                print(f"    球员ID: {props.get('player_id')}")
                print(f"    球员名称: {props.get('player_name')}")
                print(f"    球队: {props.get('team_type')}")
                print(f"    面积: {props.get('area_sqm', 0):.2f}")
                
                # 验证几何数据
                geom = first['geometry']
                print(f"    几何类型: {geom.get('type')}")
                coords = geom.get('coordinates', [])
                if coords and coords[0]:
                    print(f"    顶点数: {len(coords[0])}")
                    
            return True
        else:
            print(f"  ❌ Voronoi API失败: {voronoi.status_code}")
            print(f"  错误: {voronoi.text}")
            return False
            
    except Exception as e:
        print(f"  ❌ 测试失败: {e}")
        import traceback
        traceback.print_exc()
        return False

def analyze_data_quality():
    """分析数据质量"""
    print("\n" + "=" * 60)
    print("数据质量分析")
    print("=" * 60)
    
    # 采样几个比赛
    try:
        matches = requests.get('http://localhost:3000/api/v1/matches?page=1&limit=5', timeout=5)
        match_list = matches.json()['data']
        
        for match in match_list:
            match_id = match['match_id']
            print(f"\n比赛 {match_id}:")
            
            # 检查时间线
            try:
                timeline = requests.get(
                    f'http://localhost:3000/api/v1/matches/{match_id}/timeline',
                    timeout=5
                )
                events = timeline.json()['data']
                print(f"  事件数: {len(events)}")
                
                # 统计事件类型
                event_types = {}
                for e in events:
                    t = e.get('event_type', 'Unknown')
                    event_types[t] = event_types.get(t, 0) + 1
                
                print(f"  事件类型分布:")
                for t, count in sorted(event_types.items(), key=lambda x: -x[1])[:5]:
                    print(f"    {t}: {count}")
                    
            except Exception as ex:
                print(f"  ❌ 获取时间线失败: {ex}")
                
    except Exception as e:
        print(f"分析失败: {e}")

if __name__ == '__main__':
    success = test_voronoi_flow()
    
    if success:
        analyze_data_quality()
        
        print("\n" + "=" * 60)
        print("✓ Voronoi数据流验证通过!")
        print("=" * 60)
        
        print("\n建议:")
        print("1. 打开浏览器访问 http://localhost:5173")
        print("2. 选择比赛查看Voronoi可视化")
        print("3. 检查控制台是否有错误")
        print("4. 查看详细分析文档: workspace/docs/VORONOI_ANALYSIS.md")
    else:
        print("\n" + "=" * 60)
        print("❌ Voronoi数据流验证失败!")
        print("=" * 60)
        
        print("\n可能的问题:")
        print("1. 数据库连接问题")
        print("2. player_positions数据未正确导入")
        print("3. PostGIS扩展未启用")
        print("4. API路由配置错误")
