import json, psycopg2

DB_CONFIG = {
    'host': 'localhost', 'port': 5432,
    'database': 'football_gis', 'user': 'football', 'password': 'football_pwd'
}

DATA_DIR = 'e:/gis软件工程/足球/football_data/statsbomb'

match_id = 3857255

with open(f'{DATA_DIR}/three-sixty/{match_id}.json', encoding='utf-8') as f:
    ts = json.load(f)
with open(f'{DATA_DIR}/lineups/{match_id}.json', encoding='utf-8') as f:
    lineups = json.load(f)
with open(f'{DATA_DIR}/events/{match_id}.json', encoding='utf-8') as f:
    events = json.load(f)

events_by_id = {ev['id']: ev for ev in events}
team_ids = {t['team_id']: t['lineup'] for t in lineups}

conn = psycopg2.connect(**DB_CONFIG)
cur = conn.cursor()
cur.execute('SELECT home_team_id, away_team_id FROM matches WHERE match_id=%s', (match_id,))
home_id, away_id = cur.fetchone()

def get_active(lineup, sec):
    active = []
    for p in lineup:
        for pos in p.get('positions', []):
            m, s = pos.get('from', '00:00').split(':')
            frm = int(m)*60 + int(s)
            to_str = pos.get('to')
            to = float('inf') if to_str is None else (lambda m,s: int(m)*60+int(s))(*to_str.split(':'))
            if frm <= sec <= to:
                active.append(p['player_id'])
                break
    return active

# Test first 10 frames
import time
start = time.time()
total = 0
count = 0

for frame_idx, frame in enumerate(ts):
    ev = events_by_id.get(frame['event_uuid'])
    if not ev: continue
    
    ev_team_id = ev['team']['id']
    ev_sec = ev.get('minute',0)*60 + ev.get('second',0)
    is_home = (ev_team_id == home_id)
    tm = [p for p in frame['freeze_frame'] if p['teammate']]
    op = [p for p in frame['freeze_frame'] if not p['teammate']]
    
    tm_id = ev_team_id
    op_id = home_id if ev_team_id == away_id else away_id
    tm_type = 'home' if is_home else 'away'
    op_type = 'away' if is_home else 'home'
    
    t_act = get_active(team_ids[tm_id], ev_sec)
    o_act = get_active(team_ids[op_id], ev_sec)
    
    for i, p in enumerate(tm):
        if i >= len(t_act): break
        cur.execute(
            'INSERT INTO player_positions (match_id,event_uuid,player_id,team_type,is_actor,is_keeper,geom) VALUES (%s,%s,%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326))',
            (match_id, frame['event_uuid'], t_act[i], tm_type, p.get('actor'), p.get('keeper'), p['location'][0], p['location'][1]))
        total += 1
    for i, p in enumerate(op):
        if i >= len(o_act): break
        cur.execute(
            'INSERT INTO player_positions (match_id,event_uuid,player_id,team_type,is_actor,is_keeper,geom) VALUES (%s,%s,%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326))',
            (match_id, frame['event_uuid'], o_act[i], op_type, p.get('actor'), p.get('keeper'), p['location'][0], p['location'][1]))
        total += 1
    
    count += 1
    if count % 500 == 0:
        elapsed = time.time() - start
        print(f'  {count}/{len(ts)} frames, {total} positions, {elapsed:.1f}s')

conn.commit()
cur.close()
conn.close()
elapsed = time.time() - start
print(f'\nDone: {total} positions in {elapsed:.1f}s ({total/elapsed:.0f} pos/s)')
