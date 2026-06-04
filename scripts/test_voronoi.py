import requests
import json

# 测试Voronoi API
match_id = 3869685

# 先获取timeline来找到一个event_uuid
response = requests.get(f'http://localhost:3000/api/v1/matches/{match_id}/timeline')
if response.status_code == 200:
    data = response.json()
    events = data['data']
    if len(events) > 0:
        first_event = events[0]
        event_uuid = first_event['event_id']
        print(f"第一个事件ID: {event_uuid}")
        
        # 测试Voronoi API
        try:
            voronoi_response = requests.get(
                f'http://localhost:3000/api/v1/matches/{match_id}/voronoi',
                params={'event_uuid': event_uuid}
            )
            print(f"\nVoronoi API状态码: {voronoi_response.status_code}")
            if voronoi_response.status_code == 200:
                voronoi_data = voronoi_response.json()
                print(f"\nVoronoi数据返回成功")
                print(f"features数量: {len(voronoi_data['data']['features'])}")
                for i, feature in enumerate(voronoi_data['data']['features'][:3]):
                    print(f"\nFeature {i+1}:")
                    print(f"  Player: {feature['properties']['player_name']}")
                    print(f"  Team: {feature['properties']['team_type']}")
                    print(f"  Area: {feature['properties']['area_sqm']}")
                    print(f"  Coordinates length: {len(feature['geometry']['coordinates'])}")
            else:
                print(f"API错误: {voronoi_response.text}")
        except Exception as e:
            print(f"请求Voronoi时出错: {e}")
