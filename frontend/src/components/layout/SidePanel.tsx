import { useState } from 'react';
import type { Match } from '../../types/api';

interface SidePanelProps {
  matches: Match[];
  selectedMatch: Match | null;
  onSelectMatch: (match: Match) => void;
}

export function SidePanel({ matches, selectedMatch, onSelectMatch }: SidePanelProps) {
  const [filterText, setFilterText] = useState('');
  
  const matchList = matches || [];
  const filteredMatches = matchList.filter(match => 
    match.home_team.name?.toLowerCase().includes(filterText.toLowerCase()) ||
    match.away_team.name?.toLowerCase().includes(filterText.toLowerCase()) ||
    match.competition_name.toLowerCase().includes(filterText.toLowerCase())
  );

  return (
    <aside className="side-panel">
      <div className="panel-header">
        <h2>🏆 比赛列表</h2>
        <span className="match-count">{matchList.length} 场比赛</span>
      </div>
      
      <div style={{ padding: '0 20px' }}>
        <div className="search-box">
          <span>🔍</span>
          <input
            type="text"
            placeholder="搜索球队或赛事..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
          />
        </div>
      </div>
      
      <div className="match-list">
        {filteredMatches.map(match => (
          <div
            key={match.match_id}
            className={`match-card ${selectedMatch?.match_id === match.match_id ? 'selected' : ''}`}
            onClick={() => onSelectMatch(match)}
          >
            <div className="match-teams">
              <span className="team-name home">{match.home_team.name || '主队'}</span>
              <span className="match-score">{match.home_score} - {match.away_score}</span>
              <span className="team-name away">{match.away_team.name || '客队'}</span>
            </div>
            <div className="match-info">
              <span>{match.competition_name}</span>
              <span>{match.match_date}</span>
            </div>
          </div>
        ))}
        
        {filteredMatches.length === 0 && (
          <div style={{ textAlign: 'center', padding: '40px 20px', color: '#95a5a6' }}>
            <p>未找到匹配的比赛</p>
          </div>
        )}
      </div>
    </aside>
  );
}
