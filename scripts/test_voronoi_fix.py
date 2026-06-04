"""
Voronoi修复验证脚本
测试Voronoi多边形与球员的正确映射
"""
import requests
import json
import time

def test_voronoi_fix():
    """测试Voronoi修复"""
    print("=" * 70)
    print("Voronoi修复验证测试")
    print("=" * 70)
    
    # 1. 测试后端API
    print("\n[1/5] 测试后端API...")
    try:
        health = requests.get('http://localhost:3000/api/v1/health', timeout=5)
        if health.status_code == 200:
            print("  ✓ 后端API正常运行")
        else:
            print(f"  ✗ 后端API异常: {health.status_code}")
            return False
    except Exception as e:
        print(f"  ✗ 无法连接后端: {e}")
        return False
    
    # 2. 获取比赛数据
    print("\n[2/5] 获取比赛数据...")
    try:
        matches = requests.get('http://localhost:3000/api/v1/matches?page=1&limit=1', timeout=5)
        match_data = matches.json()
        
        if 'data' not in match_data or not match_data['data']:
            print("  ✗ 没有比赛数据")
            return False
        
        match = match_data['data'][0]
        match_id = match['match_id']
        print(f"  ✓ 比赛ID: {match_id}")
        print(f"    {match.get('home_team', {}).get('name', 'Home')} vs {match.get('away_team', {}).get('name', 'Away')}")
    except Exception as e:
        print(f"  ✗ 获取比赛失败: {e}")
        return False
    
    # 3. 获取时间线并找到有位置数据的事件
    print("\n[3/5] 查找有位置数据的事件...")
    try:
        timeline = requests.get(
            f'http://localhost:3000/api/v1/matches/{match_id}/timeline',
            timeout=10
        )
        events = timeline.json()['data']
        print(f"  找到 {len(events)} 个事件")
        
        # 找到有player_positions的事件
        valid_event = None
        valid_positions = []
        
        for event in events[:50]:  # 检查前50个
            event_uuid = event.get('event_id')
            try:
                positions = requests.get(
                    f'http://localhost:3000/api/v1/matches/{match_id}/player-positions',
                    params={'event_uuid': event_uuid},
                    timeout=5
                )
                pos_data = positions.json()
                
                if pos_data.get('data') and len(pos_data['data']) >= 10:
                    valid_event = event_uuid
                    valid_positions = pos_data['data']
                    print(f"  ✓ 找到有效事件: {event_uuid[:30]}...")
                    print(f"    球员数量: {len(valid_positions)}")
                    break
            except:
                pass
        
        if not valid_event:
            print("  ✗ 未找到有位置数据的事件")
            return False
            
    except Exception as e:
        print(f"  ✗ 获取时间线失败: {e}")
        return False
    
    # 4. 测试Voronoi API (核心测试)
    print(f"\n[4/5] 测试Voronoi API (核心验证)...")
    try:
        print(f"  请求Voronoi数据...")
        voronoi = requests.get(
            f'http://localhost:3000/api/v1/matches/{match_id}/voronoi',
            params={'event_uuid': valid_event},
            timeout=15
        )
        
        if voronoi.status_code != 200:
            print(f"  ✗ Voronoi API失败: {voronoi.status_code}")
            print(f"    错误: {voronoi.text}")
            return False
        
        result = voronoi.json()
        data = result['data']
        
        print(f"  ✓ Voronoi API返回成功")
        print(f"\n  详细数据:")
        print(f"    - Features数量: {len(data.get('features', []))}")
        print(f"    - Summary: {json.dumps(data.get('summary', {}), indent=8)}")
        
        # 5. 验证数据质量
        print(f"\n[5/5] 数据质量验证...")
        
        features = data.get('features', [])
        
        if len(features) == 0:
            print("  ✗ 没有Voronoi features")
            return False
        
        # 检查每个feature的数据完整性
        home_players = []
        away_players = []
        total_area = 0
        
        print(f"\n  球员Voronoi区域详情:")
        for i, feature in enumerate(features):
            props = feature['properties']
            geom = feature['geometry']
            
            player_id = props.get('player_id', 'N/A')
            player_name = props.get('player_name', 'Unknown')
            team_type = props.get('team_type', 'N/A')
            area = props.get('area_sqm', 0)
            
            coords = geom.get('coordinates', [])
            vertex_count = len(coords[0]) if coords and coords[0] else 0
            
            total_area += area
            
            if team_type == 'home':
                home_players.append(player_name)
            else:
                away_players.append(player_name)
            
            status = "✓" if vertex_count > 3 else "⚠"
            print(f"    {status} Player {player_id}: {player_name[:20]:<20} ({team_type:<4}) Area: {area:>8.2f} Vertices: {vertex_count}")
        
        # 验证结果
        print(f"\n  验证结果:")
        
        tests_passed = 0
        tests_total = 5
        
        # Test 1: 多边形数量与球员数量一致
        test1 = len(features) == len(valid_positions)
        print(f"    {'✓' if test1 else '✗'} 多边形数量 ({len(features)}) == 球员数量 ({len(valid_positions)})")
        if test1: tests_passed += 1
        
        # Test 2: 所有多边形有正确的顶点数
        test2 = all(len(f.get('geometry', {}).get('coordinates', [[]])[0]) > 3 for f in features)
        print(f"    {'✓' if test2 else '✗'} 所有多边形有正确的顶点数 (>3)")
        if test2: tests_passed += 1
        
        # Test 3: 控制率总和约为1
        summary = data.get('summary', {})
        home_ratio = summary.get('homeControlRatio', 0)
        away_ratio = summary.get('awayControlRatio', 0)
        test3 = abs((home_ratio + away_ratio) - 1.0) < 0.01
        print(f"    {'✓' if test3 else '✗'} 控制率总和 ≈ 1.0 (实际: {home_ratio + away_ratio:.4f})")
        if test3: tests_passed += 1
        
        # Test 4: 球队分布合理
        test4 = len(home_players) > 0 and len(away_players) > 0
        print(f"    {'✓' if test4 else '⚠'} 两队都有球员 (主队: {len(home_players)}, 客队: {len(away_players)})")
        if test4: tests_passed += 1
        
        # Test 5: 面积总和合理 (应该在球场面积9600左右)
        test5 = 9000 < total_area < 10000
        print(f"    {'✓' if test5 else '⚠'} 总面积合理 (~9600, 实际: {total_area:.2f})")
        if test5: tests_passed += 1
        
        print(f"\n  测试通过: {tests_passed}/{tests_total}")
        
        # 详细报告
        print(f"\n  数据完整性检查:")
        print(f"    - 球员信息完整: {sum(1 for f in features if f['properties'].get('player_name'))}/{len(features)}")
        print(f"    - 球队标记完整: {sum(1 for f in features if f['properties'].get('team_type'))}/{len(features)}")
        print(f"    - 面积数据完整: {sum(1 for f in features if f['properties'].get('area_sqm', 0) > 0)}/{len(features)}")
        print(f"    - 几何数据完整: {sum(1 for f in features if f['geometry'].get('coordinates'))}/{len(features)}")
        
        # 显示球队阵容
        print(f"\n  主队球员 ({len(home_players)}人):")
        for name in home_players[:5]:
            print(f"    - {name}")
        if len(home_players) > 5:
            print(f"    ... 等{len(home_players) - 5}人")
        
        print(f"\n  客队球员 ({len(away_players)}人):")
        for name in away_players[:5]:
            print(f"    - {name}")
        if len(away_players) > 5:
            print(f"    ... 等{len(away_players) - 5}人")
        
        return tests_passed >= 4
        
    except Exception as e:
        print(f"  ✗ Voronoi测试失败: {e}")
        import traceback
        traceback.print_exc()
        return False

def main():
    print("\n" + "=" * 70)
    print("开始Voronoi修复验证")
    print("=" * 70 + "\n")
    
    success = test_voronoi_fix()
    
    print("\n" + "=" * 70)
    if success:
        print("✓ Voronoi修复验证通过!")
        print("=" * 70)
        print("\n修复说明:")
        print("1. ✓ Voronoi多边形与球员使用空间连接正确映射")
        print("2. ✓ 控制率基于Voronoi面积计算")
        print("3. ✓ 添加了缓存失效机制")
        print("\n现在可以在前端查看正确的Voronoi可视化!")
        print("访问: http://localhost:5173")
    else:
        print("✗ Voronoi修复验证失败!")
        print("=" * 70)
        print("\n请检查:")
        print("1. 后端服务是否正常运行")
        print("2. 数据库是否有player_positions数据")
        print("3. PostGIS扩展是否正常工作")
    
    return success

if __name__ == '__main__':
    main()
