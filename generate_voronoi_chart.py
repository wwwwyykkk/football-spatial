import json, sys

with open(r'e:\gis软件工程\足球\workspace\voronoi_raw.json', 'r', encoding='utf-8') as f:
    voronoi = json.load(f)

with open(r'e:\gis软件工程\足球\workspace\positions_raw.json', 'r', encoding='utf-8') as f:
    positions = json.load(f)

features = voronoi['data']['features']
players = positions['data']

player_map = {}
for p in players:
    player_map[p['player_id']] = p

# Build color palette per player
import hashlib
def player_color(pid, team):
    h = hashlib.md5(str(pid).encode()).hexdigest()
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    # Adjust based on team
    if team == 'home':
        r = min(255, r + 30)
        b = max(0, b - 40)
    else:
        b = min(255, int(0.6 * r) + 40)
        r = int(0.7 * r)
    return f'#{r:02x}{g:02x}{b:02x}'

# Map coordinates from pitch (0-120, 0-80) to SVG (width, height)
# SVG will be oriented with home left, away right
# We'll invert Y since SVG Y goes down
pitch_w, pitch_h = 120, 80
margin = 60
svg_w, svg_h = 1200, 720
plot_w = svg_w - 2 * margin
plot_h = svg_h - 2 * margin

def px(x):
    return margin + (x / pitch_w) * plot_w

def py(y):
    return margin + plot_h - (y / pitch_h) * plot_h

# Build SVG strings
cells_svg = []
for feat in features:
    props = feat['properties']
    coords = feat['geometry']['coordinates'][0]
    pid = props['player_id']
    team = props['team_type']
    color = player_color(pid, team)
    area = props['area_sqm']
    name = props['player_name']

    pts = ' '.join(f'{px(coord[0])},{py(coord[1])}' for coord in coords)
    opacity = 0.55 if team == 'home' else 0.55
    stroke = '#ffffff' if team == 'home' else '#ffffff'

    cells_svg.append(f'''      <!-- {name} ({team}) area={area:.0f}m² -->
      <polygon points="{pts}" fill="{color}" fill-opacity="{opacity}" stroke="{stroke}" stroke-width="1.5" stroke-opacity="0.6"/>''')

# Player markers
markers_svg = []
for feat in features:
    props = feat['properties']
    pid = props['player_id']
    player = player_map.get(pid)
    if player:
        x, y = px(player['x']), py(player['y'])
        team = player['team_type']
        name = props['player_name'].replace('Player ', '#')
        color = player_color(pid, team)
        markers_svg.append(f'      <circle cx="{x}" cy="{y}" r="7" fill="{color}" stroke="#fff" stroke-width="2"/>')
        markers_svg.append(f'      <text x="{x}" y="{y-12}" text-anchor="middle" fill="#fff" font-size="9" font-weight="bold" style="text-shadow: 0 1px 2px #000;">{name}</text>')

# Stats
home_area = sum(f['properties']['area_sqm'] for f in features if f['properties']['team_type'] == 'home')
away_area = sum(f['properties']['area_sqm'] for f in features if f['properties']['team_type'] == 'away')
total_area = home_area + away_area

html = f'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>Voronoi 泰森多边形 — Japan vs Spain (Frame #0)</title>
<style>
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  body {{
    background: #0a0e17;
    color: #ecf0f1;
    font-family: 'Segoe UI', 'Noto Sans SC', sans-serif;
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 100vh;
  }}
  .chart-container {{
    background: #111827;
    border-radius: 20px;
    padding: 32px 40px 20px;
    box-shadow: 0 20px 60px rgba(0,0,0,0.5);
  }}
  .chart-title {{
    text-align: center;
    margin-bottom: 8px;
  }}
  .chart-title h1 {{
    font-size: 24px;
    font-weight: 700;
    letter-spacing: 2px;
    color: #fff;
    text-transform: uppercase;
  }}
  .chart-title .subtitle {{
    font-size: 13px;
    color: #7f8c8d;
    margin-top: 4px;
    letter-spacing: 1px;
  }}
  .legend {{
    display: flex;
    justify-content: center;
    gap: 32px;
    margin-bottom: 12px;
  }}
  .legend-item {{
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: #95a5a6;
  }}
  .legend-dot {{
    width: 12px;
    height: 12px;
    border-radius: 50%;
  }}
  .legend-dot.home {{ background: #e74c3c; border: 2px solid rgba(255,255,255,0.4); }}
  .legend-dot.away {{ background: #3498db; border: 2px solid rgba(255,255,255,0.4); }}
  .stats-bar {{
    display: flex;
    justify-content: center;
    gap: 48px;
    margin-top: 10px;
    padding-top: 12px;
    border-top: 1px solid rgba(255,255,255,0.08);
  }}
  .stat {{
    text-align: center;
  }}
  .stat-value {{
    font-size: 28px;
    font-weight: 800;
    letter-spacing: 1px;
  }}
  .stat-value.home {{ color: #e74c3c; }}
  .stat-value.away {{ color: #3498db; }}
  .stat-label {{
    font-size: 11px;
    color: #7f8c8d;
    text-transform: uppercase;
    letter-spacing: 1px;
  }}
  .note {{
    text-align: center;
    font-size: 10px;
    color: #555;
    margin-top: 12px;
    letter-spacing: 1px;
  }}
</style>
</head>
<body>
<div class="chart-container">
  <div class="chart-title">
    <h1>⚽ Voronoi 泰森多边形</h1>
    <div class="subtitle">Japan vs Spain · Match #3857255 · Event: 85f9c989 · Minute 0 (Pass) · 19 Players</div>
  </div>

  <div class="legend">
    <div class="legend-item"><span class="legend-dot home"></span> Japan (Home) — {home_area/total_area*100:.0f}% 控制区域</div>
    <div class="legend-item"><span class="legend-dot away"></span> Spain (Away) — {away_area/total_area*100:.0f}% 控制区域</div>
  </div>

  <svg viewBox="0 0 {svg_w} {svg_h}" width="{svg_w}" height="{svg_h}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1a3a1a"/>
        <stop offset="100%" stop-color="#0d1b0f"/>
      </linearGradient>
      <filter id="glow">
        <feDropShadow dx="0" dy="0" stdDeviation="2" flood-color="#fff" flood-opacity="0.15"/>
      </filter>
    </defs>

    <!-- Pitch Background -->
    <rect x="{margin}" y="{margin}" width="{plot_w}" height="{plot_h}" fill="url(#grass)" stroke="rgba(255,255,255,0.4)" stroke-width="2" rx="4"/>

    <!-- Grass Stripes -->
    {"".join(f'<line x1="{margin + i*plot_w/12}" y1="{margin}" x2="{margin + i*plot_w/12}" y2="{margin + plot_h}" stroke="rgba(27,94,32,0.5)" stroke-width="{plot_w*0.004}" />' for i in range(13))}

    <!-- Halfway Line -->
    <line x1="{px(60)}" y1="{margin}" x2="{px(60)}" y2="{margin + plot_h}" stroke="rgba(255,255,255,0.4)" stroke-width="2"/>

    <!-- Center Circle -->
    <ellipse cx="{px(60)}" cy="{py(40)}" rx="{9.15/pitch_w*plot_w}" ry="{9.15/pitch_h*plot_h}" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"/>

    <!-- Center Dot -->
    <circle cx="{px(60)}" cy="{py(40)}" r="3" fill="rgba(255,255,255,0.5)"/>

    <!-- Left Goal Area (5.5m x 20m) -->
    <rect x="{margin}" y="{py(18+20)}" width="{5.5/pitch_w*plot_w}" height="{20/pitch_h*plot_h}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.5"/>

    <!-- Right Goal Area -->
    <rect x="{px(120-5.5)}" y="{py(18+20)}" width="{5.5/pitch_w*plot_w}" height="{20/pitch_h*plot_h}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.5"/>

    <!-- Left Penalty Area (16.5m x 44m) -->
    <rect x="{margin}" y="{py(18+44)}" width="{16.5/pitch_w*plot_w}" height="{44/pitch_h*plot_h}" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>

    <!-- Right Penalty Area -->
    <rect x="{px(120-16.5)}" y="{py(18+44)}" width="{16.5/pitch_w*plot_w}" height="{44/pitch_h*plot_h}" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>

    <!-- Penalty Spots -->
    <circle cx="{px(12)}" cy="{py(40)}" r="3" fill="rgba(255,255,255,0.5)"/>
    <circle cx="{px(108)}" cy="{py(40)}" r="3" fill="rgba(255,255,255,0.5)"/>

    <!-- Penalty Arcs -->
    <path d="M {px(16.5)} {py(40-9.15)} A {9.15/pitch_w*plot_w} {9.15/pitch_h*plot_h} 0 0 1 {px(16.5)} {py(40+9.15)}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>
    <path d="M {px(120-16.5)} {py(40-9.15)} A {9.15/pitch_w*plot_w} {9.15/pitch_h*plot_h} 0 0 0 {px(120-16.5)} {py(40+9.15)}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>

    <!-- Corner Arcs -->
    {"".join([f'<path d="M {x} {y} A {r} {r} 0 0 1 {x+r} {y if y2 > y else y-r}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>' for x, y, y2, r in [(px(0), py(0), py(1), 6), (px(120), py(0), py(1), 6), (px(120), py(80), py(79), 6), (px(0), py(80), py(79), 6)]])}

    <!-- Goals -->
    <line x1="{margin}" y1="{py(35)}" x2="{margin}" y2="{py(45)}" stroke="rgba(255,255,255,0.6)" stroke-width="4"/>
    <line x1="{px(120)}" y1="{py(35)}" x2="{px(120)}" y2="{py(45)}" stroke="rgba(255,255,255,0.6)" stroke-width="4"/>

    <!-- === VORONOI CELLS === -->
{chr(10).join(cells_svg)}

    <!-- === PLAYER MARKERS === -->
{chr(10).join(markers_svg)}

    <!-- Half Field Labels -->
    <text x="{px(15)}" y="{py(40)}" text-anchor="middle" dominant-baseline="middle" fill="rgba(255,255,255,0.08)" font-size="60" font-weight="900">1</text>
    <text x="{px(105)}" y="{py(40)}" text-anchor="middle" dominant-baseline="middle" fill="rgba(255,255,255,0.08)" font-size="60" font-weight="900">2</text>

  </svg>

  <div class="stats-bar">
    <div class="stat">
      <div class="stat-value home">{home_area/total_area*100:.1f}%</div>
      <div class="stat-label">Japan 控制区域</div>
    </div>
    <div class="stat">
      <div class="stat-value" style="color:#fff">{total_area:.0f}</div>
      <div class="stat-label">总面积 m²</div>
    </div>
    <div class="stat">
      <div class="stat-value away">{away_area/total_area*100:.1f}%</div>
      <div class="stat-label">Spain 控制区域</div>
    </div>
  </div>

  <div class="note">
    Voronoi Diagram · 19 Cells · PostGIS ST_VoronoiPolygons · 2026-06-04
  </div>
</div>
</body>
</html>'''

with open(r'e:\gis软件工程\足球\workspace\voronoi_chart.html', 'w', encoding='utf-8') as f:
    f.write(html)

print(f'Generated: voronoi_chart.html')
print(f'Polygons: {len(features)}')
print(f'Home control: {home_area/total_area*100:.1f}%')
print(f'Away control: {away_area/total_area*100:.1f}%')
print(f'Total area: {total_area:.0f} m²')
