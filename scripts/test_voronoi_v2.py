import requests
import json

# 测试Voronoi API
match_id = 3869685

# 先获取timeline
response = requests.get(f'http://localhost:3000/api/v1/matches/{match_id}/timeline')
if response.status_code == 200:
    data = response.json()
    events = data['data']
    if len(events) > 0:
        # 先获取几个不同的事件
        test_events = [
            events[0],   # 第一个
            events[50],  # 中间的
            events[-1]   # 最后一个
        ]
        
        for test_event in test_events:
            event_uuid = test_event['event_id']
            minute = test_event['minute']
            print(f"\n测试事件: {event_uuid} (Minute: {minute})")
            
            # 测试Voronoi API
            try:
                voronoi_response = requests.get(
                    f'http://localhost:3000/api/v1/matches/{match_id}/voronoi',
                    params={'event_uuid': event_uuid}
                )
                print(f"Voronoi API状态码: {voronoi_response.status_code}")
                if voronoi_response.status_code == 200:
                    voronoi_data = voronoi_response.json()
                    if 'data' in voronoi_data and 'features' in voronoi_data['data']:
                        print(f"features数量: {len(voronoi_data['data']['features'])}")
                        if len(voronoi_data['data']['features']) > 0:
                            for i, feature in enumerate(voronoi_data['data']['features'][:2]):
                                print(f"\n  Feature {i+1}:")
                                print(f"    Player: {feature['properties']['player_name']}")
                                print(f"    Team: {feature['properties']['team_type']}")
                                print(f"    Area: {feature['properties']['area_sqm']}")
                    break  # 找到第一个有数据的就停止
                else:
                    print(f"API错误: {voronoi_response.text}")
            except Exception as e:
                print(f"请求Voronoi时出错: {e}")
