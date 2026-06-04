import requests
import sys

BASE_URL = "http://localhost:3000/api/v1"

def test_pass_network():
    print("=" * 60)
    print("测试传球网络API")
    print("=" * 60)
    
    try:
        # 1. 获取比赛列表
        print("\n[1/4] 获取比赛列表...")
        matches_res = requests.get(f"{BASE_URL}/matches?page=1&limit=10")
        matches_res.raise_for_status()
        matches = matches_res.json().get('data', [])
        
        if not matches:
            print("✗ 无比赛数据")
            return False
        
        match_id = matches[0]['match_id']
        print(f"✓ 找到比赛: {match_id} ({matches[0]['home_team']['name']} vs {matches[0]['away_team']['name']})")
        
        # 2. 测试传球网络API
        print(f"\n[2/4] 测试传球网络分析 (matchId={match_id})...")
        try:
            pass_network_res = requests.get(f"{BASE_URL}/matches/{match_id}/passing-network")
            pass_network_res.raise_for_status()
            pass_network_data = pass_network_res.json()
            
            if not pass_network_data.get('data'):
                print("✗ 无传球网络数据")
                return False
                
            data = pass_network_data['data']
            nodes = data.get('nodes', [])
            links = data.get('links', [])
            team_stats = data.get('teamStats', {})
            
            print(f"✓ 找到 {len(nodes)} 名球员节点")
            print(f"✓ 找到 {len(links)} 条传球连接")
            
            if team_stats.get('home'):
                home = team_stats['home']
                print(f"  - 主队: {home['totalPasses']} 次传球, {home['successRate']:.1f}% 成功率, {home['avgDistance']:.1f}m 平均距离")
            
            if team_stats.get('away'):
                away = team_stats['away']
                print(f"  - 客队: {away['totalPasses']} 次传球, {away['successRate']:.1f}% 成功率, {away['avgDistance']:.1f}m 平均距离")
            
            if len(nodes) > 0:
                print("\n  球员示例:")
                for i, node in enumerate(nodes[:3]):
                    print(f"    {i+1}. {node.get('playerName', 'Unknown')} ({node.get('teamType', 'unknown')}) - {node.get('passCount', 0)}传 / {node.get('receiveCount', 0)}接")
            
        except requests.exceptions.HTTPError as e:
            print(f"✗ 传球网络API请求失败: {e}")
            print(f"  响应: {pass_network_res.text}")
            return False
            
        # 3. 验证数据完整性
        print("\n[3/4] 验证数据完整性...")
        
        # 检查节点是否有必要字段
        required_node_fields = ['playerId', 'playerName', 'teamType', 'avgX', 'avgY', 'passCount', 'receiveCount']
        for node in nodes:
            missing_fields = [f for f in required_node_fields if f not in node]
            if missing_fields:
                print(f"✗ 节点 {node.get('playerId', 'unknown')} 缺少字段: {missing_fields}")
                return False
                
        # 检查连接是否有必要字段
        required_link_fields = ['fromPlayerId', 'fromPlayerName', 'toPlayerId', 'toPlayerName', 'passCount']
        for link in links:
            missing_fields = [f for f in required_link_fields if f not in link]
            if missing_fields:
                print(f"✗ 连接 {link.get('fromPlayerId', 'unknown')}->{link.get('toPlayerId', 'unknown')} 缺少字段: {missing_fields}")
                return False
                
        print("✓ 数据完整性验证通过")
        
        # 4. 检查统计是否合理
        print("\n[4/4] 检查统计合理性...")
        
        if team_stats.get('home', {}).get('totalPasses', 0) < 0 or team_stats.get('away', {}).get('totalPasses', 0) < 0:
            print("✗ 传球次数统计不合理")
            return False
            
        if team_stats.get('home', {}).get('successRate', 0) > 100 or team_stats.get('away', {}).get('successRate', 0) > 100:
            print("✗ 成功率统计不合理")
            return False
            
        print("✓ 统计数据合理")
        
        print("\n" + "=" * 60)
        print("🏆 传球网络API测试全部通过!")
        print("=" * 60)
        return True
        
    except Exception as e:
        print(f"\n✗ 测试失败: {e}")
        import traceback
        traceback.print_exc()
        return False


if __name__ == "__main__":
    success = test_pass_network()
    sys.exit(0 if success else 1)
