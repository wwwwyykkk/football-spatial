import type { SpatialMetrics } from '../../types/api';

interface SpatialMetricsProps {
  metrics: SpatialMetrics;
}

export function SpatialMetrics({ metrics }: SpatialMetricsProps) {
  return (
    <div className="spatial-metrics">
      <h3>📊 空间指标</h3>
      
      <div className="metrics-grid">
        <div className="metric-card home">
          <div className="metric-label">主队控球率</div>
          <div className="metric-value">{metrics.homeTeam.controlRatio}%</div>
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${metrics.homeTeam.controlRatio}%` }} />
          </div>
        </div>
        
        <div className="metric-card away">
          <div className="metric-label">客队控球率</div>
          <div className="metric-value">{metrics.awayTeam.controlRatio}%</div>
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${metrics.awayTeam.controlRatio}%` }} />
          </div>
        </div>
        
        <div className="metric-card">
          <div className="metric-label">主队预期进球(xG)</div>
          <div className="metric-value">{metrics.homeTeam.xg.toFixed(2)}</div>
        </div>
        
        <div className="metric-card">
          <div className="metric-label">客队预期进球(xG)</div>
          <div className="metric-value">{metrics.awayTeam.xg.toFixed(2)}</div>
        </div>
        
        <div className="metric-card">
          <div className="metric-label">主队平均传球距离</div>
          <div className="metric-value">{metrics.homeTeam.avgPassLength.toFixed(1)}米</div>
        </div>
        
        <div className="metric-card">
          <div className="metric-label">客队平均传球距离</div>
          <div className="metric-value">{metrics.awayTeam.avgPassLength.toFixed(1)}米</div>
        </div>
      </div>

      <style>{`
        .spatial-metrics {
          background: var(--bg-secondary);
          border-radius: 12px;
          padding: 16px;
        }
        
        .spatial-metrics h3 {
          font-family: var(--font-heading);
          font-size: 16px;
          letter-spacing: 0.5px;
          margin: 0 0 16px 0;
        }
        
        .metrics-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
        }
        
        .metric-card {
          background: var(--bg-tertiary);
          border-radius: 8px;
          padding: 12px;
          text-align: center;
          border-left: 3px solid var(--border-color);
        }
        
        .metric-card.home {
          border-left-color: var(--accent-home);
        }
        
        .metric-card.away {
          border-left-color: var(--accent-away);
        }
        
        .metric-label {
          font-size: 12px;
          color: var(--text-secondary);
          margin-bottom: 8px;
        }
        
        .metric-value {
          font-size: 20px;
          font-weight: 600;
          color: var(--text-primary);
        }
        
        .progress-bar {
          height: 4px;
          background: var(--bg-primary);
          border-radius: 2px;
          margin-top: 8px;
          overflow: hidden;
        }
        
        .progress-fill {
          height: 100%;
          background: var(--accent-highlight);
          transition: width 0.3s ease;
        }
        
        .home .progress-fill {
          background: var(--accent-home);
        }
        
        .away .progress-fill {
          background: var(--accent-away);
        }
      `}</style>
    </div>
  );
}
