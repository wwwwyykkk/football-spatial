import psycopg2, json, os, sys, time

DB_CONFIG = {'host': 'localhost', 'port': 5432, 'database': 'football_gis', 'user': 'football', 'password': 'football_pwd'}
DATA_DIR = 'e:/gis软件工程/足球/football_data/statsbomb'

def log(msg):
    print(msg, flush=True)

def minute_to_seconds(time_str):
    if time_str is None: return float('inf')
    m, s = time_str.split(':')
    return int(m)*60 + int(s)

def get_active_players(lineup, minute_seconds):
    active = []
    for p in lineup:
        for pos in p.get('positions', []):
            from_sec = minute_to_seconds(pos.get('from', '00:00'))
            to_sec = minute_to_seconds(pos.get('to'))
            if from_sec <= minute_seconds <= to_sec:
                active.append({'player_id': p['player_id'], 'player_name': p['player_name'], 'jersey_number': p['jersey_number']})
                break
    return active

def ensure_player_exists(cur, player_id, player_name):
    cur.execute('INSERT INTO players (player_id, player_name) VALUES (%s, %s) ON CONFLICT (player_id) DO NOTHING', (player_id, player_name))

def import_match(match_id):
    ts_path = os.path.join(DATA_DIR, 'three-sixty', f'{match_id}.json')
    ev_path = os.path.join(DATA_DIR, 'events', f'{match_id}.json')
    lu_path = os.path.join(DATA_DIR, 'lineups', f'{match_id}.json')
    if not all(os.path.exists(p) for p in [ts_path, ev_path, lu_path]):
        log(f'  SKIP: missing data files')
        return 0, 0

    with open(ts_path, encoding='utf-8') as f: ts = json.load(f)
    with open(ev_path, encoding='utf-8') as f: evs = json.load(f)
    with open(lu_path, encoding='utf-8') as f: lus = json.load(f)

    events_by_id = {str(ev['id']): ev for ev in evs}
    team_lineups = {t['team_id']: t['lineup'] for t in lus}

    conn = psycopg2.connect(**DB_CONFIG)
    cur = conn.cursor()
    cur.execute('SELECT home_team_id, away_team_id FROM matches WHERE match_id = %s', (match_id,))
    row = cur.fetchone()
    if not row:
        cur.close(); conn.close()
        log(f'  SKIP: not in DB')
        return 0, 0
    home_id, away_id = row

    cur.execute('DELETE FROM player_positions WHERE match_id = %s', (match_id,))

    cache, batch, total, skipped = {}, [], 0, 0
    t0 = time.time()

    for fi, frame in enumerate(ts):
        event_uuid = str(frame['event_uuid'])
        event = events_by_id.get(event_uuid)
        if not event: 
            skipped += 1
            continue

        ev_team_id = event['team']['id']
        total_sec = event.get('minute',0)*60 + event.get('second',0)
        is_home = (ev_team_id == home_id)

        tm = [p for p in frame['freeze_frame'] if p['teammate']]
        op = [p for p in frame['freeze_frame'] if not p['teammate']]

        if is_home:
            tm_team_id, tm_type = home_id, 'home'
            op_team_id, op_type = away_id, 'away'
        else:
            tm_team_id, tm_type = away_id, 'away'
            op_team_id, op_type = home_id, 'home'

        ck = (match_id, tm_team_id, total_sec)
        if ck not in cache:
            t_act = get_active_players(team_lineups[tm_team_id], total_sec)
            o_act = get_active_players(team_lineups[op_team_id], total_sec)
            cache[ck] = (t_act, o_act)
            for p in t_act + o_act:
                ensure_player_exists(cur, p['player_id'], p['player_name'])
        else:
            t_act, o_act = cache[ck]

        for i, p in enumerate(tm):
            if i >= len(t_act): break
            batch.append((match_id, event_uuid, t_act[i]['player_id'], tm_type, p.get('actor',False), p.get('keeper',False), p['location'][0], p['location'][1]))
            total += 1
        for i, p in enumerate(op):
            if i >= len(o_act): break
            batch.append((match_id, event_uuid, o_act[i]['player_id'], op_type, p.get('actor',False), p.get('keeper',False), p['location'][0], p['location'][1]))
            total += 1

        if len(batch) >= 500:
            cur.executemany('INSERT INTO player_positions (match_id, event_uuid, player_id, team_type, is_actor, is_keeper, geom) VALUES (%s,%s,%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326))', batch)
            batch = []

        if fi > 0 and fi % 1000 == 0:
            log(f'    frame {fi}/{len(ts)}...')

    if batch:
        cur.executemany('INSERT INTO player_positions (match_id, event_uuid, player_id, team_type, is_actor, is_keeper, geom) VALUES (%s,%s,%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326))', batch)

    conn.commit()
    cur.close(); conn.close()
    elapsed = time.time() - t0
    log(f'  DONE: {total} positions, {len(ts)} frames, {elapsed:.1f}s ({total/elapsed:.0f} pos/s)')
    return total, len(ts)

def main():
    log('=' * 60)
    log('Import remaining matches with real player IDs')
    log('=' * 60)

    conn = psycopg2.connect(**DB_CONFIG)
    cur = conn.cursor()
    cur.execute('SELECT match_id FROM matches ORDER BY match_id')
    all_matches = [r[0] for r in cur.fetchall()]
    cur.execute('SELECT DISTINCT match_id FROM player_positions')
    imported = set(r[0] for r in cur.fetchall())
    cur.close(); conn.close()

    remaining = [m for m in all_matches if m not in imported]
    log(f'Total: {len(all_matches)}, Already done: {len(imported)}, Remaining: {len(remaining)}')
    log('')

    grand_total = 0
    t0 = time.time()
    for i, mid in enumerate(remaining):
        log(f'[{i+1}/{len(remaining)}] Match {mid}...')
        pos, frames = import_match(mid)
        grand_total += pos

    elapsed = time.time() - t0
    log('')
    log(f'ALL DONE: {grand_total} positions in {elapsed:.0f}s')

if __name__ == '__main__':
    main()
