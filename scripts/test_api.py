import requests
import json
from typing import Dict, Any

BASE_URL = 'http://localhost:3000/api/v1'

def test_health():
    print("=" * 70)
    print("📊 FootballGIS API Test Suite")
    print("=" * 70)
    print()
    
    print("1️⃣  Testing /health endpoint...")
    try:
        res = requests.get(f'{BASE_URL}/health')
        if res.status_code == 200:
            print("   ✅ Health check passed!")
            print(f"   Response: {res.json()}")
            return True
        else:
            print(f"   ❌ Health check failed with status: {res.status_code}")
            return False
    except Exception as e:
        print(f"   ❌ Error: {e}")
        return False

def test_matches_list():
    print()
    print("2️⃣  Testing GET /matches endpoint...")
    try:
        res = requests.get(f'{BASE_URL}/matches?page=1&limit=3')
        if res.status_code == 200:
            data = res.json()
            print(f"   ✅ Matches endpoint works!")
            print(f"   Total matches in DB: {len(data.get('data', []))}")
            if data.get('data'):
                print()
                print("   Recent matches:")
                for i, match in enumerate(data['data'][:3]):
                    print(f"   {i+1}. {match.get('home_team', {}).get('name')} vs {match.get('away_team', {}).get('name')}")
            return data
        else:
            print(f"   ❌ Failed with status: {res.status_code}")
            return None
    except Exception as e:
        print(f"   ❌ Error: {e}")
        return None

def test_match_detail(match_id: int):
    print()
    print(f"3️⃣  Testing GET /matches/{match_id}...")
    try:
        res = requests.get(f'{BASE_URL}/matches/{match_id}')
        if res.status_code == 200:
            print("   ✅ Match detail endpoint works!")
            data = res.json()
            print(f"   Match: {data.get('data', {}).get('home_team', {}).get('name')} vs {data.get('data', {}).get('away_team', {}).get('name')}")
            return True
        else:
            print(f"   ❌ Failed with status: {res.status_code}")
            return False
    except Exception as e:
        print(f"   ❌ Error: {e}")
        return False

def test_spatial_metrics(match_id: int):
    print()
    print(f"4️⃣  Testing GET /matches/{match_id}/spatial-metrics...")
    try:
        res = requests.get(f'{BASE_URL}/matches/{match_id}/spatial-metrics')
        if res.status_code == 200:
            print("   ✅ Spatial metrics endpoint works!")
            data = res.json()
            home = data.get('data', {}).get('home_team', {})
            away = data.get('data', {}).get('away_team', {})
            print(f"   Home control: {home.get('control_ratio', 0)}%, Away control: {away.get('control_ratio', 0)}%")
            return True
        else:
            print(f"   ❌ Failed with status: {res.status_code}")
            return False
    except Exception as e:
        print(f"   ❌ Error: {e}")
        return False

def test_timeline(match_id: int):
    print()
    print(f"5️⃣  Testing GET /matches/{match_id}/timeline...")
    try:
        res = requests.get(f'{BASE_URL}/matches/{match_id}/timeline')
        if res.status_code == 200:
            data = res.json()
            events = data.get('data', [])
            print(f"   ✅ Timeline endpoint works!")
            print(f"   Found {len(events)} events in the match")
            return True
        else:
            print(f"   ❌ Failed with status: {res.status_code}")
            return False
    except Exception as e:
        print(f"   ❌ Error: {e}")
        return False

def test_player_positions(match_id: int):
    print()
    print(f"6️⃣  Testing GET /matches/{match_id}/player-positions...")
    try:
        res = requests.get(f'{BASE_URL}/matches/{match_id}/player-positions')
        if res.status_code == 200:
            data = res.json()
            positions = data.get('data', [])
            print(f"   ✅ Player positions endpoint works!")
            print(f"   Found {len(positions)} position records")
            return True
        else:
            print(f"   ❌ Failed with status: {res.status_code}")
            return False
    except Exception as e:
        print(f"   ❌ Error: {e}")
        return False

def test_team_style(team_id: int):
    print()
    print(f"7️⃣  Testing GET /teams/{team_id}/style-dna...")
    try:
        res = requests.get(f'{BASE_URL}/teams/{team_id}/style-dna')
        if res.status_code == 200:
            print("   ✅ Team style DNA endpoint works!")
            return True
        else:
            print(f"   ❌ Failed with status: {res.status_code}")
            return False
    except Exception as e:
        print(f"   ❌ Error: {e}")
        return False

def run_full_suite():
    test_results = []
    
    health_ok = test_health()
    test_results.append(("Health Check", health_ok))
    
    matches_data = test_matches_list()
    test_results.append(("Matches List", matches_data is not None))
    
    if matches_data and matches_data.get('data'):
        first_match = matches_data['data'][0]
        match_id = first_match.get('match_id')
        home_team_id = first_match.get('home_team', {}).get('team_id')
        
        test_results.append(("Match Detail", test_match_detail(match_id)))
        test_results.append(("Spatial Metrics", test_spatial_metrics(match_id)))
        test_results.append(("Match Timeline", test_timeline(match_id)))
        test_results.append(("Player Positions", test_player_positions(match_id)))
        
        if home_team_id:
            test_results.append(("Team Style", test_team_style(home_team_id)))
    
    print()
    print("=" * 70)
    print("📋 Test Results Summary")
    print("=" * 70)
    passed = 0
    for name, result in test_results:
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"{name:25} : {status}")
        if result:
            passed +=1
    print()
    print(f"🏆 {passed}/{len(test_results)} tests passed!")
    print("=" * 70)

if __name__ == "__main__":
    run_full_suite()
