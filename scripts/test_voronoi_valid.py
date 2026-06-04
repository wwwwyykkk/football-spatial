import requests
import json

# 测试Voronoi API
match_id = 3869685
event_uuid = "f651a6c4-55e3-4e0f-a178-59414ba83d6a"

print(f"测试事件UUID: {event_uuid}")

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
                print("\nVoronoi数据详情:")
                for i, feature in enumerate(voronoi_data['data']['features']):
                    print(f"\n  球员 {i+1}:")
                    print(f"    ID: {feature['properties']['player_id']}")
                    print(f"    Name: {feature['properties']['player_name']}")
                    print(f"    Team: {feature['properties']['team_type']}")
                    print(f"    Area: {feature['properties']['area_sqm']:.2f}")
                    print(f"    Geometry 点数: {len(feature['geometry']['coordinates'][0])}")
    else:
        print(f"API错误: {voronoi_response.text}")
except Exception as e:
    print(f"请求Voronoi时出错: {e}")
