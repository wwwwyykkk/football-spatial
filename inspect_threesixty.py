import json

# Check events format - this is the bridge
with open(r'e:\gis软件工程\足球\football_data\statsbomb\events\3857255.json', encoding='utf-8') as f:
    events = json.load(f)

print("=== Events 结构 ===")
print(f"Type: {type(events).__name__}, 总事件: {len(events)}")

# Find the event matching our first three-sixty entry
target_uuid = '85f9c989-a218-4f93-bf87-bc6936cce970'
target_event = None
for ev in events:
    if ev.get('id') == target_uuid:
        target_event = ev
        break

if target_event:
    print(f"\n=== 匹配事件: {target_uuid} ===")
    print(f"  type: {target_event.get('type', {}).get('name')}")
    print(f"  team: {target_event.get('team', {}).get('name')}")
    print(f"  player: {target_event.get('player', {}).get('name')} (id={target_event.get('player', {}).get('id')})")
    print(f"  minute: {target_event.get('minute')}:{target_event.get('second')}")
    print(f"  location: {target_event.get('location')}")
    print(f"  pass details: {json.dumps(target_event.get('pass', {}), ensure_ascii=False)[:200]}")
else:
    print(f"Event {target_uuid} NOT found in events file")
    # Check key name - maybe it's 'id' vs 'event_uuid'
    first_event = events[0]
    print(f"\nFirst event keys: {list(first_event.keys())}")
    print(f"First event id: {first_event.get('id')}")
    print(f"First event type: {first_event.get('type', {}).get('name')}")
    print(f"First event team: {first_event.get('team', {}).get('name')}")

# Check if events already contain location data
locations_in_events = sum(1 for ev in events if ev.get('location'))
print(f"\nEvents with location data: {locations_in_events} / {len(events)}")

# Count unique player IDs in events
player_ids = set()
for ev in events:
    pid = ev.get('player', {}).get('id')
    if pid:
        player_ids.add(pid)
print(f"Events 中唯一球员ID: {len(player_ids)}")
