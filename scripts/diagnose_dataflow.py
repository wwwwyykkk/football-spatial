"""
数据流全面诊断脚本
检测从数据库到前端的整个数据流
"""
import requests
import json
import sys

class Colors:
    GREEN = '\033[92m'
    RED = '\033[91m'
    YELLOW = '\033[93m'
    BLUE = '\033[94m'
    RESET = '\033[0m'

def print_status(service, status, details=""):
    """打印状态"""
    symbol = f"{Colors.GREEN}✓{Colors.RESET}" if status else f"{Colors.RED}✗{Colors.RESET}"
    print(f"{symbol} {service}")
    if details:
        for line in details.split('\n'):
            print(f"    {line}")

def check_backend_service():
    """检查1: 后端服务状态"""
    print(f"\n{Colors.BLUE}═══ 检查1: 后端服务 ═══{Colors.RESET}")
    
    try:
        response = requests.get('http://localhost:3000/api/v1/health', timeout=5)
        if response.status_code == 200:
            data = response.json()
            print_status("后端API服务", True, f"状态: {data.get('status')}")
            return True, data
        else:
            print_status("后端API服务", False, f"HTTP状态: {response.status_code}")
            return False, None
    except requests.exceptions.ConnectionError:
        print_status("后端API服务", False, "无法连接到 http://localhost:3000")
        print("    提示: 后端服务可能未启动，请运行 'npm start'")
        return False, None
    except Exception as e:
        print_status("后端API服务", False, f"错误: {str(e)}")
        return False, None

def check_database_connection():
    """检查2: 数据库连接"""
    print(f"\n{Colors.BLUE}═══ 检查2: 数据库连接 ═══{Colors.RESET}")
    
    try:
        # 通过API间接检查数据库
        response = requests.get('http://localhost:3000/api/v1/matches?page=1&limit=1', timeout=5)
        
        if response.status_code == 200:
            data = response.json()
            if 'data' in data and 'error' not in data:
                print_status("数据库连接", True, "成功查询数据库")
                return True, data
            else:
                print_status("数据库连接", False, f"API返回错误: {data}")
                return False, None
        else:
            print_status("数据库连接", False, f"HTTP状态: {response.status_code}")
            return False, None
    except Exception as e:
        print_status("数据库连接", False, f"错误: {str(e)}")
        return False, None

def check_matches_data():
    """检查3: 比赛数据"""
    print(f"\n{Colors.BLUE}═══ 检查3: 比赛数据 ═══{Colors.RESET}")
    
    try:
        response = requests.get('http://localhost:3000/api/v1/matches?page=1&limit=5', timeout=5)
        
        if response.status_code == 200:
            data = response.json()
            
            if 'data' not in data:
                print_status("比赛数据", False, "响应中缺少 'data' 字段")
                print(f"    完整响应: {json.dumps(data, indent=2)[:500]}")
                return False, None
            
            matches = data['data']
            
            if not matches:
                print_status("比赛数据", False, "没有找到任何比赛")
                return False, None
            
            print_status("比赛数据", True, f"找到 {len(matches)} 场比赛")
            
            # 显示前3场比赛
            for i, match in enumerate(matches[:3], 1):
                home = match.get('home_team', {}).get('name', 'Unknown')
                away = match.get('away_team', {}).get('name', 'Unknown')
                match_id = match.get('match_id', 'N/A')
                print(f"    {i}. Match {match_id}: {home} vs {away}")
            
            return True, matches[0] if matches else None
        else:
            print_status("比赛数据", False, f"HTTP状态: {response.status_code}")
            return False, None
    except Exception as e:
        print_status("比赛数据", False, f"错误: {str(e)}")
        return False, None

def check_match_details(match_id):
    """检查4: 比赛详细信息"""
    print(f"\n{Colors.BLUE}═══ 检查4: 比赛 {match_id} 详细信息 ═══{Colors.RESET}")
    
    try:
        response = requests.get(f'http://localhost:3000/api/v1/matches/{match_id}', timeout=5)
        
        if response.status_code == 200:
            data = response.json()
            if 'data' in data:
                match = data['data']
                print_status("比赛详情", True, 
                    f"主场: {match.get('home_team', {}).get('name', 'N/A')}\n"
                    f"客场: {match.get('away_team', {}).get('name', 'N/A')}\n"
                    f"比分: {match.get('home_score', 0)} - {match.get('away_score', 0)}"
                )
                return True, match
            else:
                print_status("比赛详情", False, "响应格式错误")
                return False, None
        else:
            print_status("比赛详情", False, f"HTTP状态: {response.status_code}")
            return False, None
    except Exception as e:
        print_status("比赛详情", False, f"错误: {str(e)}")
        return False, None

def check_timeline(match_id):
    """检查5: 比赛时间线"""
    print(f"\n{Colors.BLUE}═══ 检查5: 比赛时间线 (Timeline) ═══{Colors.RESET}")
    
    try:
        response = requests.get(f'http://localhost:3000/api/v1/matches/{match_id}/timeline', timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            
            if 'data' not in data:
                print_status("时间线数据", False, "响应中缺少 'data' 字段")
                return False, None
            
            events = data['data']
            
            if not events:
                print_status("时间线数据", False, "没有找到任何事件")
                return False, []
            
            print_status("时间线数据", True, f"找到 {len(events)} 个事件")
            
            # 统计事件类型
            event_types = {}
            for e in events:
                t = e.get('event_type', 'Unknown')
                event_types[t] = event_types.get(t, 0) + 1
            
            print("    事件类型分布:")
            for t, count in sorted(event_types.items(), key=lambda x: -x[1])[:5]:
                print(f"      - {t}: {count}")
            
            return True, events
        else:
            print_status("时间线数据", False, f"HTTP状态: {response.status_code}")
            return False, []
    except Exception as e:
        print_status("时间线数据", False, f"错误: {str(e)}")
        return False, []

def check_player_positions(match_id, events):
    """检查6: 球员位置数据"""
    print(f"\n{Colors.BLUE}═══ 检查6: 球员位置数据 (Player Positions) ═══{Colors.RESET}")
    
    if not events:
        print_status("球员位置数据", False, "没有事件数据可供测试")
        return False, []
    
    # 尝试找到有位置数据的事件
    valid_positions = []
    tested_events = 0
    
    for event in events[:20]:  # 测试前20个事件
        event_uuid = event.get('event_id')
        tested_events += 1
        
        try:
            response = requests.get(
                f'http://localhost:3000/api/v1/matches/{match_id}/player-positions',
                params={'event_uuid': event_uuid},
                timeout=5
            )
            
            if response.status_code == 200:
                data = response.json()
                positions = data.get('data', [])
                
                if positions and len(positions) > 0:
                    valid_positions = positions
                    print_status("球员位置数据", True, 
                        f"找到有效数据!\n"
                        f"    事件: {event_uuid[:30]}...\n"
                        f"    球员数量: {len(positions)}"
                    )
                    
                    # 显示前3个球员
                    print("    示例球员:")
                    for p in positions[:3]:
                        name = p.get('player_name', 'Unknown')
                        x, y = p.get('x', 0), p.get('y', 0)
                        team = p.get('team_type', 'N/A')
                        print(f"      - {name} ({team}) at ({x:.1f}, {y:.1f})")
                    
                    break
        except Exception as e:
            continue
    
    if not valid_positions:
        print_status("球员位置数据", False, 
            f"测试了 {tested_events} 个事件，都没有位置数据\n"
            "    可能原因:\n"
            "    1. player_positions 表为空\n"
            "    2. 数据导入时没有包含位置数据\n"
            "    3. 需要重新导入数据"
        )
    
    return len(valid_positions) > 0, valid_positions

def check_voronoi_api(match_id, events):
    """检查7: Voronoi API"""
    print(f"\n{Colors.BLUE}═══ 检查7: Voronoi API ═══{Colors.RESET}")
    
    if not events:
        print_status("Voronoi API", False, "没有事件数据可供测试")
        return False, None
    
    # 找到有位置数据的事件
    event_uuid = None
    for event in events[:20]:
        try:
            response = requests.get(
                f'http://localhost:3000/api/v1/matches/{match_id}/player-positions',
                params={'event_uuid': event.get('event_id')},
                timeout=5
            )
            if response.status_code == 200:
                data = response.json()
                if data.get('data') and len(data['data']) > 0:
                    event_uuid = event.get('event_id')
                    break
        except:
            continue
    
    if not event_uuid:
        print_status("Voronoi API", False, "没有找到有效的事件UUID")
        return False, None
    
    try:
        print(f"    测试事件: {event_uuid[:30]}...")
        response = requests.get(
            f'http://localhost:3000/api/v1/matches/{match_id}/voronoi',
            params={'event_uuid': event_uuid},
            timeout=15
        )
        
        if response.status_code == 200:
            data = response.json()
            
            if 'data' not in data:
                print_status("Voronoi API", False, "响应格式错误")
                print(f"    完整响应: {json.dumps(data, indent=2)[:500]}")
                return False, None
            
            voronoi_data = data['data']
            features = voronoi_data.get('features', [])
            
            if not features:
                print_status("Voronoi API", False, "返回了空的features数组")
                return False, None
            
            print_status("Voronoi API", True, 
                f"Voronoi计算成功!\n"
                f"    Features数量: {len(features)}\n"
                f"    控制率: {voronoi_data.get('summary', {})}"
            )
            
            # 显示前2个Voronoi多边形
            print("    示例多边形:")
            for i, f in enumerate(features[:2], 1):
                props = f.get('properties', {})
                geom = f.get('geometry', {})
                print(f"      {i}. {props.get('player_name', 'Unknown')} ({props.get('team_type', 'N/A')})")
                print(f"         面积: {props.get('area_sqm', 0):.2f}")
                print(f"         顶点数: {len(geom.get('coordinates', [[]])[0])}")
            
            return True, voronoi_data
        else:
            print_status("Voronoi API", False, f"HTTP状态: {response.status_code}")
            print(f"    错误信息: {response.text}")
            return False, None
    except Exception as e:
        print_status("Voronoi API", False, f"错误: {str(e)}")
        import traceback
        traceback.print_exc()
        return False, None

def check_spatial_metrics(match_id):
    """检查8: 空间指标"""
    print(f"\n{Colors.BLUE}═══ 检查8: 空间指标 (Spatial Metrics) ═══{Colors.RESET}")
    
    try:
        response = requests.get(
            f'http://localhost:3000/api/v1/matches/{match_id}/spatial-metrics',
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            if 'data' in data:
                print_status("空间指标", True, "成功获取空间指标")
                return True, data['data']
            else:
                print_status("空间指标", False, "响应格式错误")
                return False, None
        else:
            print_status("空间指标", False, f"HTTP状态: {response.status_code}")
            return False, None
    except Exception as e:
        print_status("空间指标", False, f"错误: {str(e)}")
        return False, None

def check_passing_network(match_id):
    """检查9: 传球网络"""
    print(f"\n{Colors.BLUE}═══ 检查9: 传球网络 (Passing Network) ═══{Colors.RESET}")
    
    try:
        response = requests.get(
            f'http://localhost:3000/api/v1/matches/{match_id}/passing-network',
            timeout=10
        )
        
        if response.status_code == 200:
            data = response.json()
            
            if 'data' not in data:
                print_status("传球网络", False, "响应格式错误")
                return False, None
            
            network = data['data']
            nodes = network.get('nodes', [])
            links = network.get('links', [])
            
            if not nodes:
                print_status("传球网络", False, "没有球员节点数据")
                return False, None
            
            print_status("传球网络", True,
                f"找到 {len(nodes)} 个球员节点\n"
                f"    {len(links)} 条传球链接"
            )
            
            # 显示前3个球员
            print("    示例球员:")
            for n in nodes[:3]:
                print(f"      - {n.get('playerName', 'Unknown')} ({n.get('teamType', 'N/A')})")
            
            return True, network
        else:
            print_status("传球网络", False, f"HTTP状态: {response.status_code}")
            return False, None
    except Exception as e:
        print_status("传球网络", False, f"错误: {str(e)}")
        return False, None

def main():
    print(f"""
{Colors.BLUE}╔════════════════════════════════════════════════════════════════╗
║        数据流全面诊断 - Voronoi & 传球网络                         ║
╚════════════════════════════════════════════════════════════════╝{Colors.RESET}
    """)
    
    results = {}
    
    # 检查1: 后端服务
    backend_ok, _ = check_backend_service()
    results['backend'] = backend_ok
    
    if not backend_ok:
        print(f"\n{Colors.RED}错误: 后端服务未运行，无法继续检查{Colors.RESET}")
        print("\n解决方案:")
        print("1. 打开终端")
        print("2. 进入后端目录: cd e:\\gis软件工程\\足球\\workspace\\backend")
        print("3. 启动服务: npm start")
        sys.exit(1)
    
    # 检查2: 数据库连接
    db_ok, _ = check_database_connection()
    results['database'] = db_ok
    
    # 检查3: 比赛数据
    matches_ok, first_match = check_matches_data()
    results['matches'] = matches_ok
    
    if not matches_ok:
        print(f"\n{Colors.RED}错误: 无法获取比赛数据{Colors.RESET}")
        print("\n可能原因:")
        print("1. 数据库中没有比赛数据")
        print("2. 需要运行ETL脚本导入数据")
        sys.exit(1)
    
    match_id = first_match.get('match_id')
    print(f"\n{Colors.YELLOW}使用比赛 ID: {match_id} 进行后续检查{Colors.RESET}")
    
    # 检查4: 比赛详情
    details_ok, _ = check_match_details(match_id)
    results['details'] = details_ok
    
    # 检查5: 时间线
    timeline_ok, events = check_timeline(match_id)
    results['timeline'] = timeline_ok
    
    # 检查6: 球员位置
    positions_ok, positions = check_player_positions(match_id, events)
    results['positions'] = positions_ok
    
    # 检查7: Voronoi
    voronoi_ok, voronoi_data = check_voronoi_api(match_id, events)
    results['voronoi'] = voronoi_ok
    
    # 检查8: 空间指标
    metrics_ok, _ = check_spatial_metrics(match_id)
    results['metrics'] = metrics_ok
    
    # 检查9: 传球网络
    pass_ok, _ = check_passing_network(match_id)
    results['passing'] = pass_ok
    
    # 总结
    print(f"\n{Colors.BLUE}╔════════════════════════════════════════════════════════════════╗{Colors.RESET}")
    print(f"{Colors.BLUE}║                         检查总结                                   ║{Colors.RESET}")
    print(f"{Colors.BLUE}╚════════════════════════════════════════════════════════════════╝{Colors.RESET}")
    
    passed = sum(1 for v in results.values() if v)
    total = len(results)
    
    for service, status in results.items():
        symbol = f"{Colors.GREEN}✓{Colors.RESET}" if status else f"{Colors.RED}✗{Colors.RESET}"
        print(f"{symbol} {service.upper()}")
    
    print(f"\n通过: {passed}/{total}")
    
    # 诊断结果
    if results['positions'] and results['voronoi']:
        print(f"\n{Colors.GREEN}✓ 数据流完整!{Colors.RESET}")
        print("\n如果前端仍无数据显示，请检查:")
        print("1. 前端服务是否运行 (应该在 http://localhost:5173)")
        print("2. 浏览器控制台是否有错误")
        print("3. 是否有CORS问题")
    else:
        print(f"\n{Colors.RED}✗ 数据流存在问题{Colors.RESET}")
        
        if not results['positions']:
            print("\n问题定位: 球员位置数据为空")
            print("\n解决方案:")
            print("1. 运行ETL脚本重新导入数据")
            print("   cd e:\\gis软件工程\\足球\\workspace\\scripts")
            print("   python etl_import.py")
            print("\n2. 检查football_data目录中的three-sixty数据")
            print("   确保包含player_positions.json文件")
        
        if not results['voronoi']:
            print("\n问题定位: Voronoi计算失败")
            print("\n可能原因:")
            print("1. 没有有效的球员位置数据")
            print("2. PostGIS扩展未启用")
            print("3. 需要在数据库中启用PostGIS: CREATE EXTENSION postgis;")

if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print(f"\n{Colors.YELLOW}检查被用户中断{Colors.RESET}")
    except Exception as e:
        print(f"\n{Colors.RED}检查过程中发生错误: {str(e)}{Colors.RESET}")
        import traceback
        traceback.print_exc()
