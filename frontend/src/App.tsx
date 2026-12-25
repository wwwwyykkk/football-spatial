import { useState, useEffect, useRef, useCallback } from 'react';
import { AppShell } from './components/layout/AppShell';
import { PitchMap } from './components/map/PitchMap';
import { TimelineSlider } from './components/panels/TimelineSlider';
import { RadarChart } from './components/charts/RadarChart';
import { 
  fetchMatches, 
  fetchSpatialMetrics, 
  fetchPlayerPositions, 
  fetchTeamStyleDNA,
  fetchMatchTimeline,
  fetchVoronoi,
  fetchPassingNetwork,
  fetchCollectionItems,
  type PlayerPosition,
  type MatchEvent,
  type GeoJsonFeature
} from './services/api';
import type { Match, SpatialMetrics as SpatialMetricsType, TeamStyleDNA } from './types/api';
import { normalizeX, normalizeY } from './utils/pitchUtils';

async function findValidEventUuid(matchId: number, events: MatchEvent[]): Promise<string | null> {
  const candidates = events.filter(e => e.event_type === 'Pass' || e.event_type === 'Shot').slice(0, 5);
  if (candidates.length === 0) return events[0]?.event_id || null;
  try {
    for (const event of candidates) {
      try {
        const result = await fetchPlayerPositions(matchId, event.event_id);
        if (result.data && result.data.length > 0) {
          return event.event_id;
        }
      } catch {
        continue;
      }
    }
  } catch {
    // fallback
  }
  return candidates[0]?.event_id || events[0]?.event_id || null;
}

function App() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [spatialMetrics, setSpatialMetrics] = useState<SpatialMetricsType | null>(null);
  const [currentMinute, setCurrentMinute] = useState(0);
  const [showVoronoi, setShowVoronoi] = useState(false);
  const [showEventTiles, setShowEventTiles] = useState(false);
  
  const [playerPositions, setPlayerPositions] = useState<any[]>([]);
  const [voronoiCells, setVoronoiCells] = useState<any[]>([]);
  const [homeTeamStyle, setHomeTeamStyle] = useState<TeamStyleDNA | null>(null);
  const [awayTeamStyle, setAwayTeamStyle] = useState<TeamStyleDNA | null>(null);
  const [matchEvents, setMatchEvents] = useState<MatchEvent[]>([]);
  const [passNetwork, setPassNetwork] = useState<any>(null);
  const [showPassNetwork, setShowPassNetwork] = useState(false);
  const [passNetworkTeam, setPassNetworkTeam] = useState<'home' | 'away' | 'both'>('both');
  const [passNetworkNodes, setPassNetworkNodes] = useState<GeoJsonFeature[]>([]);
  const [passNetworkEdges, setPassNetworkEdges] = useState<GeoJsonFeature[]>([]);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overlayOpacity, setOverlayOpacity] = useState(0.75);
  const positionRequestSeq = useRef(0);

  useEffect(() => {
    async function loadMatches() {
      try {
        setLoading(true);
        setError(null);
        const result = await fetchMatches(1, 20);
        setMatches(result.data || []);
        if (result.data && result.data.length > 0) {
          setSelectedMatch(result.data[0]);
        }
      } catch (err) {
        console.error('Failed to load matches:', err);
        setError('Failed to load matches from server');
        setMatches([]);
      } finally {
        setLoading(false);
      }
    }
    loadMatches();
  }, []);

  useEffect(() => {
    async function loadMatchDetails() {
      if (!selectedMatch) return;
      
      try {
        setLoading(true);
        setError(null);
        
        const [metricsResult, timelineResult, passNetworkResult] = await Promise.all([
          fetchSpatialMetrics(selectedMatch.match_id),
          fetchMatchTimeline(selectedMatch.match_id),
          fetchPassingNetwork(selectedMatch.match_id)
        ]);
        
        const events = timelineResult.data || [];
        setSpatialMetrics(metricsResult.data || null);
        setMatchEvents(events);
        setPassNetwork(passNetworkResult.data || null);
        
        if (selectedMatch.home_team && selectedMatch.away_team) {
          try {
            const [homeStyleResult, awayStyleResult] = await Promise.all([
              fetchTeamStyleDNA(selectedMatch.home_team.team_id),
              fetchTeamStyleDNA(selectedMatch.away_team.team_id)
            ]);
            setHomeTeamStyle(homeStyleResult.data || null);
            setAwayTeamStyle(awayStyleResult.data || null);
          } catch (styleErr) {
            console.warn('Failed to load team styles:', styleErr);
          }
        }
        
      } catch (err) {
        console.error('Failed to load match details:', err);
        setError('Failed to load match details');
      } finally {
        setLoading(false);
      }
    }
    loadMatchDetails();
  }, [selectedMatch]);

  // 传球网络改为从 OGC API - Features 要素图层读取（pass_network_nodes / pass_network_edges）
  useEffect(() => {
    if (!showPassNetwork || !selectedMatch) return;
    let cancelled = false;
    const matchId = selectedMatch.match_id;

    async function loadPassNetworkFeatures() {
      try {
        const [nodesResult, edgesResult] = await Promise.all([
          fetchCollectionItems('pass_network_nodes', { match_id: matchId, limit: 1000 }),
          fetchCollectionItems('pass_network_edges', { match_id: matchId, limit: 1000 }),
        ]);
        if (cancelled) return;
        setPassNetworkNodes(nodesResult.features || []);
        setPassNetworkEdges(edgesResult.features || []);
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to load pass network features:', err);
        setPassNetworkNodes([]);
        setPassNetworkEdges([]);
      }
    }

    loadPassNetworkFeatures();
    return () => {
      cancelled = true;
    };
  }, [showPassNetwork, selectedMatch]);

  const loadPlayerPositions = useCallback(async (matchId: number, eventUuid: string) => {
    const seq = ++positionRequestSeq.current;
    try {
      const positionsResult = await fetchPlayerPositions(matchId, eventUuid);
      let positions: PlayerPosition[] = positionsResult.data || [];
      let effectiveEventUuid = eventUuid;
      
      if (positions.length === 0 && matchEvents.length > 0) {
        const validUuid = await findValidEventUuid(matchId, matchEvents);
        if (validUuid && validUuid !== eventUuid) {
          const retryResult = await fetchPlayerPositions(matchId, validUuid);
          positions = retryResult.data || [];
          effectiveEventUuid = validUuid;
          const validEvent = matchEvents.find(e => e.event_id === validUuid);
          if (validEvent && currentMinute !== validEvent.minute) {
            setCurrentMinute(validEvent.minute);
          }
        }
      }
      
      if (seq !== positionRequestSeq.current) return;
      
      const transformedPositions = positions.map(pos => ({
        playerId: pos.player_id,
        playerName: pos.player_name,
        x: normalizeX(pos.x),
        y: normalizeY(pos.y),
        teamType: pos.team_type,
        isKeeper: pos.is_keeper,
        isStarter: pos.is_starter !== false,
      }));
      
      setPlayerPositions(transformedPositions);
      
      if (showVoronoi && transformedPositions.length > 0) {
        try {
          const voronoiResult = await fetchVoronoi(matchId, effectiveEventUuid);
          if (seq !== positionRequestSeq.current) return;
          const features = voronoiResult.data?.features || [];
          const voronoiCellsData = features.map((f: any) => ({
            playerId: f.properties.player_id,
            playerName: f.properties.player_name,
            teamType: f.properties.team_type,
            area: f.properties.area_sqm,
            coordinates: f.geometry.coordinates
          }));
          setVoronoiCells(voronoiCellsData);
        } catch (err) {
          if (seq !== positionRequestSeq.current) return;
          console.error('Failed to load Voronoi:', err);
          setVoronoiCells([]);
        }
      } else if (showVoronoi) {
        setVoronoiCells([]);
      }
    } catch (err) {
      if (seq !== positionRequestSeq.current) return;
      console.error('Failed to load player positions:', err);
      setPlayerPositions([]);
    }
  }, [currentMinute, matchEvents, showVoronoi]);

  useEffect(() => {
    if (!showVoronoi) {
      setVoronoiCells([]);
    }
    if (!selectedMatch || matchEvents.length === 0 || currentMinute < 0) return;

    const eventAtMinute = matchEvents.find(
      event => event.minute === currentMinute ||
              (event.minute <= currentMinute && currentMinute < event.minute + 1)
    ) || (showVoronoi ? matchEvents[0] : undefined);

    if (eventAtMinute) {
      loadPlayerPositions(selectedMatch.match_id, eventAtMinute.event_id);
    }
  }, [currentMinute, matchEvents, selectedMatch, showVoronoi, loadPlayerPositions]);

  const handleSelectMatch = (match: Match) => {
    setSelectedMatch(match);
    setCurrentMinute(0);
    setPlayerPositions([]);
    setVoronoiCells([]);
    setShowEventTiles(false);
    setHomeTeamStyle(null);
    setAwayTeamStyle(null);
    setMatchEvents([]);
    setPassNetwork(null);
    setShowPassNetwork(false);
    setPassNetworkNodes([]);
    setPassNetworkEdges([]);
  };

  return (
    <AppShell 
      matches={matches} 
      selectedMatch={selectedMatch} 
      onSelectMatch={handleSelectMatch}
    >
      {loading && (
        <div className="loading-overlay">
          <div className="loading-spinner">⚽</div>
          <p>正在加载比赛数据...</p>
        </div>
      )}
      
      {error && (
        <div className="error-banner">
          <span>⚠ {error}</span>
          <button onClick={() => setError(null)}>关闭</button>
        </div>
      )}
      
      {selectedMatch && !loading && (
        <div className="pitch-layout">
          <div className="pitch-background">
            <PitchMap 
              players={playerPositions}
              voronoiCells={voronoiCells}
              showVoronoi={showVoronoi}
              showPassNetwork={showPassNetwork}
              showEventTiles={showEventTiles}
              tileMatchId={selectedMatch.match_id}
              passNetworkNodes={passNetworkNodes}
              passNetworkEdges={passNetworkEdges}
              passNetworkTeam={passNetworkTeam}
            />
          </div>

          {showPassNetwork && passNetwork && (
            <div className="pass-stats-overlay glass-panel">
              <div className="pass-stat-block home">
                <span className="pass-stat-dot home-dot" />
                <span className="pass-stat-team">{passNetworkTeam === 'both' || passNetworkTeam === 'home' ? '主队' : ''}</span>
                <span className="pass-stat-num">{Number(passNetwork.teamStats?.home?.totalPasses) || 0}</span>
                <span className="pass-stat-label">次传球</span>
                <span className="pass-stat-pct">{(Number(passNetwork.teamStats?.home?.successRate) || 0).toFixed(0)}%</span>
              </div>
              <div className="pass-stat-divider" />
              <div className="pass-stat-block away">
                <span className="pass-stat-dot away-dot" />
                <span className="pass-stat-team">{passNetworkTeam === 'both' || passNetworkTeam === 'away' ? '客队' : ''}</span>
                <span className="pass-stat-num">{Number(passNetwork.teamStats?.away?.totalPasses) || 0}</span>
                <span className="pass-stat-label">次传球</span>
                <span className="pass-stat-pct">{(Number(passNetwork.teamStats?.away?.successRate) || 0).toFixed(0)}%</span>
              </div>
            </div>
          )}

          {!showPassNetwork && (
            <div className="overlay-header animate-in" style={{ animationDelay: '0.1s' }}>
              <div className="match-title-bar glass-panel">
                <div className="competition-tag">{selectedMatch.competition_name}</div>
                <div className="score-display">
                  <span className="team-name home">{selectedMatch.home_team.name || '主队'}</span>
                  <span className="score-number">{selectedMatch.home_score} - {selectedMatch.away_score}</span>
                  <span className="team-name away">{selectedMatch.away_team.name || '客队'}</span>
                </div>
                <div className="match-meta">
                  <span className="match-date">{selectedMatch.match_date}</span>
                  <div className="control-group">
                    <button 
                      className={`glass-btn ${showVoronoi ? 'active' : ''}`}
                      onClick={() => setShowVoronoi(!showVoronoi)}
                    >
                      {showVoronoi ? '隐藏Voronoi' : 'Voronoi'}
                    </button>
                    <button 
                      className={`glass-btn ${showPassNetwork ? 'active' : ''}`}
                      onClick={() => setShowPassNetwork(!showPassNetwork)}
                    >
                      {showPassNetwork ? '隐藏传网' : '传球网络'}
                    </button>
                    <button 
                      className={`glass-btn ${showEventTiles ? 'active' : ''}`}
                      onClick={() => setShowEventTiles(!showEventTiles)}
                    >
                      {showEventTiles ? '隐藏事件瓦片' : '事件瓦片'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!showPassNetwork && spatialMetrics && (
            <div className="overlay-top-right animate-in" style={{ animationDelay: '0.2s' }}>
              <div className="glass-panel-light spatial-overlay">
                <div className="metrics-row">
                  <div className="metric-thumb home">
                    <span className="metric-thumb-icon">⚫</span>
                    <div>
                      <div className="metric-thumb-label">{selectedMatch.home_team.name?.slice(0, 4) || '主队'}</div>
                      <div
                        className="metric-thumb-value"
                        title={`Voronoi 面积口径空间控制率（采样 ${spatialMetrics.controlSampleFrames ?? 0} 帧）；事件占比对照：${spatialMetrics.homeTeam.eventShare ?? '—'}%`}
                      >
                        {spatialMetrics.controlSource === 'unavailable'
                          ? '— 空间控制'
                          : `${spatialMetrics.homeTeam.controlRatio}% 空间控制`}
                      </div>
                      <div className="metric-thumb-sub">xG {spatialMetrics.homeTeam.xg.toFixed(2)}</div>
                    </div>
                  </div>
                  <div className="metric-divider" />
                  <div className="metric-thumb away">
                    <span className="metric-thumb-icon">⚪</span>
                    <div>
                      <div className="metric-thumb-label">{selectedMatch.away_team.name?.slice(0, 4) || '客队'}</div>
                      <div
                        className="metric-thumb-value"
                        title={`Voronoi 面积口径空间控制率（采样 ${spatialMetrics.controlSampleFrames ?? 0} 帧）；事件占比对照：${spatialMetrics.awayTeam.eventShare ?? '—'}%`}
                      >
                        {spatialMetrics.controlSource === 'unavailable'
                          ? '— 空间控制'
                          : `${spatialMetrics.awayTeam.controlRatio}% 空间控制`}
                      </div>
                      <div className="metric-thumb-sub">xG {spatialMetrics.awayTeam.xg.toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!showPassNetwork && homeTeamStyle && (
            <div className="overlay-bottom-left animate-in" style={{ animationDelay: '0.25s' }}>
              <div className="radar-glass">
                <RadarChart 
                  data={{
                    possession: homeTeamStyle.possession,
                    directness: homeTeamStyle.directness,
                    pressing: homeTeamStyle.pressing,
                    width: homeTeamStyle.width,
                    progression: homeTeamStyle.progression,
                    transition: homeTeamStyle.transition,
                  }}
                  label={selectedMatch.home_team.name?.slice(0, 6) || '主队风格'}
                  color="#e74c3c"
                />
              </div>
            </div>
          )}

          {!showPassNetwork && awayTeamStyle && (
            <div className="overlay-bottom-right animate-in" style={{ animationDelay: '0.3s' }}>
              <div className="radar-glass">
                <RadarChart 
                  data={{
                    possession: awayTeamStyle.possession,
                    directness: awayTeamStyle.directness,
                    pressing: awayTeamStyle.pressing,
                    width: awayTeamStyle.width,
                    progression: awayTeamStyle.progression,
                    transition: awayTeamStyle.transition,
                  }}
                  label={selectedMatch.away_team.name?.slice(0, 6) || '客队风格'}
                  color="#3498db"
                />
              </div>
            </div>
          )}

          <div className="overlay-bottom-center animate-in" style={{ animationDelay: '0.35s' }}>
            <div className="glass-panel timeline-overlay">
              <TimelineSlider 
                currentMinute={currentMinute}
                onMinuteChange={setCurrentMinute}
                duration={90}
                availableMinutes={matchEvents.map(e => e.minute)}
              />
            </div>
          </div>

          {showPassNetwork && passNetwork && (
            <div className="overlay-top-right animate-in" style={{ animationDelay: '0.15s' }}>
              <div className="glass-panel pass-ctrl">
                <div className="pass-ctrl-header">
                  <span className="pass-ctrl-title">⛓ 传球网络</span>
                  <button 
                    className="glass-btn active"
                    onClick={() => setShowPassNetwork(false)}
                  >
                    ✕ 关闭
                  </button>
                </div>
                <div className="team-toggle-inline">
                  <button 
                    className={`inline-btn ${passNetworkTeam === 'home' ? 'active' : ''}`}
                    onClick={() => setPassNetworkTeam('home')}
                  >
                    主队
                  </button>
                  <button 
                    className={`inline-btn ${passNetworkTeam === 'away' ? 'active' : ''}`}
                    onClick={() => setPassNetworkTeam('away')}
                  >
                    客队
                  </button>
                  <button 
                    className={`inline-btn ${passNetworkTeam === 'both' ? 'active' : ''}`}
                    onClick={() => setPassNetworkTeam('both')}
                  >
                    双方
                  </button>
                </div>
              </div>
            </div>
          )}

          {!showPassNetwork && (
            <div className="overlay-transparency-control">
              <button 
                className="tranp-toggle"
                onClick={() => setOverlayOpacity(overlayOpacity > 0.5 ? 0.35 : 0.75)}
                title="切换面板透明度"
              >
                {overlayOpacity > 0.5 ? '◉' : '◌'}
              </button>
            </div>
          )}
        </div>
      )}
      
      {!selectedMatch && !loading && (
        <div className="empty-state">
          <div className="empty-icon">⚽</div>
          <h2>选择比赛开始分析</h2>
          <p>从左侧列表选择比赛</p>
        </div>
      )}

      <style>{`
        .pitch-layout {
          position: relative;
          width: 100%;
          height: 100%;
          min-height: 0;
        }
        
        .pitch-background {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          height: 100%;
        }
        
        .loading-overlay {
          position: absolute;
          inset: 0;
          background: rgba(0, 0, 0, 0.75);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          backdrop-filter: blur(8px);
        }
        
        .loading-spinner {
          font-size: 48px;
          animation: spin 2s linear infinite;
        }
        
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        
        .loading-overlay p {
          margin-top: 16px;
          color: var(--text-primary);
          font-size: 16px;
        }
        
        .error-banner {
          position: absolute;
          top: 16px;
          left: 50%;
          transform: translateX(-50%);
          background: rgba(231, 76, 60, 0.2);
          border: 1px solid rgba(231, 76, 60, 0.5);
          border-radius: 8px;
          padding: 10px 20px;
          display: flex;
          gap: 16px;
          align-items: center;
          z-index: 500;
          backdrop-filter: blur(16px);
        }
        
        .error-banner span {
          color: #e74c3c;
          font-size: 13px;
        }
        
        .error-banner button {
          background: rgba(231, 76, 60, 0.5);
          color: white;
          border: none;
          padding: 4px 12px;
          border-radius: 4px;
          cursor: pointer;
          font-size: 12px;
        }
        
        .overlay-header,
        .overlay-top-right,
        .overlay-top-left,
        .overlay-bottom-left,
        .overlay-bottom-right,
        .overlay-bottom-center {
          position: absolute;
          z-index: 50;
          pointer-events: auto;
        }
        
        .overlay-header {
          top: 20px;
          left: 50%;
          transform: translateX(-50%);
          max-width: 90%;
        }
        
        .overlay-top-left {
          top: 20px;
          left: 20px;
        }
        
        .overlay-top-right {
          top: 20px;
          right: 20px;
        }
        
        .overlay-bottom-left {
          bottom: 100px;
          left: 20px;
        }
        
        .overlay-bottom-right {
          bottom: 100px;
          right: 20px;
        }
        
        .overlay-bottom-center {
          bottom: 28px;
          left: 50%;
          transform: translateX(-50%);
          width: 560px;
          max-width: 90%;
        }
        
        .overlay-transparency-control {
          position: absolute;
          bottom: 28px;
          right: 20px;
          z-index: 60;
        }
        
        .tranp-toggle {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          background: var(--glass-bg);
          backdrop-filter: blur(12px);
          border: 1px solid var(--glass-border);
          color: var(--text-secondary);
          font-size: 14px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s;
        }
        
        .tranp-toggle:hover {
          color: var(--primary-color);
          border-color: var(--primary-color);
        }
        
        .match-title-bar {
          padding: 14px 32px;
          text-align: center;
          display: flex;
          flex-direction: column;
          gap: 8px;
          align-items: center;
        }
        
        .competition-tag {
          font-family: var(--font-heading);
          font-size: 10px;
          color: var(--primary-color);
          text-transform: uppercase;
          letter-spacing: 3px;
          opacity: 0.8;
        }
        
        .score-display {
          display: flex;
          align-items: center;
          gap: 20px;
        }
        
        .score-display .team-name {
          font-size: 16px;
          font-weight: 500;
          font-family: var(--font-body);
        }
        
        .score-display .team-name.home {
          color: var(--accent-home);
          text-align: right;
          width: 120px;
        }
        
        .score-display .team-name.away {
          color: var(--accent-away);
          text-align: left;
          width: 120px;
        }
        
        .score-number {
          font-family: var(--font-heading);
          font-size: 32px;
          font-weight: 800;
          color: var(--text-primary);
          letter-spacing: 2px;
          min-width: 100px;
          text-align: center;
        }
        
        .match-meta {
          display: flex;
          align-items: center;
          gap: 16px;
          font-size: 11px;
          color: var(--text-secondary);
        }
        
        .control-group {
          display: flex;
          gap: 6px;
        }
        
        .glass-btn {
          padding: 5px 14px;
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 6px;
          color: var(--text-secondary);
          font-size: 11px;
          cursor: pointer;
          transition: all 0.2s;
          font-family: var(--font-body);
        }
        
        .glass-btn:hover {
          border-color: rgba(255, 255, 255, 0.3);
          color: var(--text-primary);
        }
        
        .glass-btn.active {
          background: rgba(46, 204, 113, 0.2);
          border-color: rgba(46, 204, 113, 0.4);
          color: var(--primary-color);
        }
        
        .spatial-overlay {
          padding: 14px 18px;
        }
        
        .metrics-row {
          display: flex;
          align-items: center;
          gap: 14px;
        }
        
        .metric-thumb {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        
        .metric-thumb-icon {
          font-size: 18px;
          opacity: 0.7;
        }
        
        .metric-thumb.home .metric-thumb-icon,
        .metric-thumb.away .metric-thumb-icon {
          font-size: 18px;
        }
        
        .metric-thumb-label {
          font-family: var(--font-heading);
          font-size: 10px;
          color: var(--text-muted);
          letter-spacing: 1px;
          text-transform: uppercase;
        }
        
        .metric-thumb-value {
          font-size: 15px;
          font-weight: 700;
          color: var(--text-primary);
        }
        
        .metric-thumb-sub {
          font-size: 11px;
          color: var(--text-secondary);
        }
        
        .metric-divider {
          width: 1px;
          height: 36px;
          background: var(--glass-border);
        }
        
        .radar-glass {
          background: var(--glass-bg);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border: 1px solid var(--glass-border);
          border-radius: 14px;
          box-shadow: var(--glass-shadow);
          padding: 12px;
        }
        
        .timeline-overlay {
          padding: 10px 20px;
        }
        
        .pass-ctrl {
          padding: 12px 16px;
        }
        
        .pass-stats-overlay {
          position: absolute;
          top: 16px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 10;
          display: flex;
          align-items: center;
          padding: 8px 20px;
        }
        
        .pass-stat-block {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 0 12px;
        }
        
        .pass-stat-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
        }
        
        .pass-stat-dot.home-dot {
          background: #e74c3c;
        }
        
        .pass-stat-dot.away-dot {
          background: #3498db;
        }
        
        .pass-stat-team {
          font-family: var(--font-heading);
          font-size: 10px;
          color: var(--text-muted);
          letter-spacing: 1px;
          text-transform: uppercase;
          min-width: 28px;
        }
        
        .pass-stat-num {
          font-family: var(--font-heading);
          font-size: 20px;
          font-weight: 700;
          color: var(--text-primary);
        }
        
        .pass-stat-label {
          font-size: 10px;
          color: var(--text-secondary);
        }
        
        .pass-stat-pct {
          font-size: 12px;
          font-weight: 600;
          color: var(--primary-color);
          opacity: 0.8;
          margin-left: 4px;
        }
        
        .pass-stat-divider {
          width: 1px;
          height: 28px;
          background: var(--glass-border);
        }
        
        .pass-ctrl-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 10px;
          padding-bottom: 8px;
          border-bottom: 1px solid var(--glass-border);
        }
        
        .pass-ctrl-title {
          font-family: var(--font-heading);
          font-size: 12px;
          color: var(--text-primary);
          letter-spacing: 1px;
        }
        
        .team-toggle-inline {
          display: flex;
          gap: 6px;
        }
        
        .inline-btn {
          padding: 5px 12px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 6px;
          color: var(--text-secondary);
          font-size: 11px;
          cursor: pointer;
          transition: all 0.2s;
          font-family: var(--font-body);
        }
        
        .inline-btn:hover {
          border-color: rgba(255, 255, 255, 0.25);
        }
        
        .inline-btn.active {
          background: rgba(46, 204, 113, 0.15);
          border-color: rgba(46, 204, 113, 0.35);
          color: var(--primary-color);
        }
        
        .empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          height: 100%;
          opacity: 0.6;
        }
        
        .empty-icon {
          font-size: 64px;
          margin-bottom: 16px;
        }
        
        .empty-state h2 {
          font-family: var(--font-heading);
          font-size: 22px;
          letter-spacing: 1px;
          margin: 0 0 8px 0;
        }
        
        .empty-state p {
          color: var(--text-secondary);
          margin: 0;
          font-size: 14px;
        }
      `}</style>
    </AppShell>
  );
}

export default App;
