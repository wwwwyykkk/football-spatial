import { useRef, useState, useEffect } from 'react';

interface PlayerNode {
  playerId: number;
  playerName: string;
  teamType: 'home' | 'away';
  avgX: number;
  avgY: number;
  passCount: number;
  receiveCount: number;
  totalPasses: number;
  isStarter?: boolean;
}

interface PassLink {
  fromPlayerId: number;
  fromPlayerName: string;
  toPlayerId: number;
  toPlayerName: string;
  fromTeamType: 'home' | 'away';
  toTeamType: 'home' | 'away';
  passCount: number;
  avgX: number;
  avgY: number;
  avgEndX: number;
  avgEndY: number;
  avgDistance: number;
  successRate: number;
}

interface PassNetworkProps {
  nodes?: PlayerNode[];
  links?: PassLink[];
  teamStats?: {
    home: { totalPasses: number; successRate: number; avgDistance: number };
    away: { totalPasses: number; successRate: number; avgDistance: number };
  };
  showTeam?: 'home' | 'away' | 'both';
}

function toNum(v: number | string | undefined | null): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') { const n = parseFloat(v); return isNaN(n) ? 0 : n; }
  return 0;
}

function normalizeNode(n: any): PlayerNode {
  return {
    playerId: toNum(n.playerId),
    playerName: n.playerName ?? '',
    teamType: n.teamType,
    avgX: toNum(n.avgX),
    avgY: toNum(n.avgY),
    passCount: toNum(n.passCount),
    receiveCount: toNum(n.receiveCount),
    totalPasses: toNum(n.totalPasses),
    isStarter: n.isStarter !== false,
  };
}

function normalizeLink(l: any): PassLink {
  return {
    fromPlayerId: toNum(l.fromPlayerId),
    fromPlayerName: l.fromPlayerName ?? '',
    toPlayerId: toNum(l.toPlayerId),
    toPlayerName: l.toPlayerName ?? '',
    fromTeamType: l.fromTeamType,
    toTeamType: l.toTeamType,
    passCount: toNum(l.passCount),
    avgX: toNum(l.avgX),
    avgY: toNum(l.avgY),
    avgEndX: toNum(l.avgEndX),
    avgEndY: toNum(l.avgEndY),
    avgDistance: toNum(l.avgDistance),
    successRate: toNum(l.successRate),
  };
}

export function PassNetworkChart({ 
  nodes = [], 
  links = [], 
  teamStats,
  showTeam = 'both' 
}: PassNetworkProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<number | null>(null);
  const [containerWidth, setContainerWidth] = useState(800);
  const [containerHeight, setContainerHeight] = useState(500);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
        setContainerHeight(entry.contentRect.height);
      }
    });
    observer.observe(container);
    setContainerWidth(container.clientWidth);
    setContainerHeight(container.clientHeight);
    return () => observer.disconnect();
  }, []);

  const normalizedNodes = (nodes.length > 0 ? nodes : [
    { playerId: 1, playerName: 'L. Messi', teamType: 'home' as const, avgX: 40, avgY: 40, passCount: 35, receiveCount: 28, totalPasses: 63 },
    { playerId: 2, playerName: 'N. Mbappé', teamType: 'home' as const, avgX: 75, avgY: 50, passCount: 12, receiveCount: 22, totalPasses: 34 },
    { playerId: 3, playerName: 'M. Neuer', teamType: 'home' as const, avgX: 10, avgY: 40, passCount: 18, receiveCount: 5, totalPasses: 23 },
    { playerId: 4, playerName: 'C. Ronaldo', teamType: 'away' as const, avgX: 80, avgY: 40, passCount: 25, receiveCount: 18, totalPasses: 43 },
    { playerId: 5, playerName: 'K. De Bruyne', teamType: 'away' as const, avgX: 60, avgY: 35, passCount: 40, receiveCount: 30, totalPasses: 70 },
  ]).map(normalizeNode);

  const normalizedLinks = (links.length > 0 ? links : [
    { fromPlayerId: 1, fromPlayerName: 'L. Messi', toPlayerId: 2, toPlayerName: 'N. Mbappé', fromTeamType: 'home' as const, toTeamType: 'home' as const, passCount: 20, avgX: 40, avgY: 40, avgEndX: 75, avgEndY: 50, avgDistance: 35, successRate: 85 },
    { fromPlayerId: 3, fromPlayerName: 'M. Neuer', toPlayerId: 1, toPlayerName: 'L. Messi', fromTeamType: 'home' as const, toTeamType: 'home' as const, passCount: 12, avgX: 10, avgY: 40, avgEndX: 40, avgEndY: 40, avgDistance: 30, successRate: 95 },
    { fromPlayerId: 5, fromPlayerName: 'K. De Bruyne', toPlayerId: 4, toPlayerName: 'C. Ronaldo', fromTeamType: 'away' as const, toTeamType: 'away' as const, passCount: 18, avgX: 60, avgY: 35, avgEndX: 80, avgEndY: 40, avgDistance: 20, successRate: 80 },
  ]).map(normalizeLink);

  const displayNodes = normalizedNodes;
  const displayLinks = normalizedLinks;

  const displayTeamStats = teamStats ? {
    home: { totalPasses: toNum(teamStats.home?.totalPasses), successRate: toNum(teamStats.home?.successRate), avgDistance: toNum(teamStats.home?.avgDistance) },
    away: { totalPasses: toNum(teamStats.away?.totalPasses), successRate: toNum(teamStats.away?.successRate), avgDistance: toNum(teamStats.away?.avgDistance) },
  } : {
    home: { totalPasses: 120, successRate: 78, avgDistance: 18 },
    away: { totalPasses: 95, successRate: 72, avgDistance: 22 }
  };
  
  const pitchLogicalW = 120;
  const pitchLogicalH = 80;
  const paddingRatio = 0.07;
  const padX = containerWidth * paddingRatio;
  const padY = containerHeight * paddingRatio;
  const drawW = containerWidth - padX * 2;
  const drawH = containerHeight - padY * 2;
  
  const scaleX = (x: number) => (x / pitchLogicalW) * drawW + padX;
  const scaleY = (y: number) => containerHeight - ((y / pitchLogicalH) * drawH + padY);
  
  const filteredNodes = displayNodes.filter(node => 
    showTeam === 'both' || node.teamType === showTeam
  );
  
  const filteredLinks = displayLinks.filter(link => 
    showTeam === 'both' || 
    (link.fromTeamType === showTeam && link.toTeamType === showTeam)
  );
  
  const maxPassCount = Math.max(...filteredNodes.map(n => n.totalPasses), 1);
  const maxLinkCount = Math.max(...filteredLinks.map(l => l.passCount), 1);
  
  const minNodeSize = Math.max(8, drawW * 0.018);
  const maxNodeSize = Math.max(18, drawW * 0.045);
  const getNodeSize = (totalPasses: number) => {
    return minNodeSize + (totalPasses / maxPassCount) * (maxNodeSize - minNodeSize);
  };
  
  const getLinkWidth = (count: number) => {
    return 1 + (count / maxLinkCount) * 4;
  };
  
  const getNodeColor = (teamType: 'home' | 'away') => {
    return teamType === 'home' ? '#e74c3c' : '#3498db';
  };

  const generateArc = (cx: number, cy: number, r: number, startAngle: number, endAngle: number, n: number = 16) => {
    const pts: string[] = [];
    for (let i = 0; i <= n; i++) {
      const a = startAngle + (i / n) * (endAngle - startAngle);
      pts.push(`${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`);
    }
    return pts.join(' ');
  };

  const lineColor = 'rgba(255,255,255,0.35)';
  const lineWidth = 1;
  const boldLineColor = 'rgba(255,255,255,0.5)';
  const boldLineWidth = 1.5;

  return (
    <div ref={containerRef} className="pass-network-full">
      <div className="pass-stats-overlay glass-panel">
        <div className="pass-stat-block home">
          <span className="pass-stat-dot home-dot" />
          <span className="pass-stat-team">{showTeam === 'both' || showTeam === 'home' ? '主队' : ''}</span>
          <span className="pass-stat-num">{displayTeamStats.home.totalPasses}</span>
          <span className="pass-stat-label">次传球</span>
          <span className="pass-stat-pct">{displayTeamStats.home.successRate.toFixed(0)}%</span>
        </div>
        <div className="pass-stat-divider" />
        <div className="pass-stat-block away">
          <span className="pass-stat-dot away-dot" />
          <span className="pass-stat-team">{showTeam === 'both' || showTeam === 'away' ? '客队' : ''}</span>
          <span className="pass-stat-num">{displayTeamStats.away.totalPasses}</span>
          <span className="pass-stat-label">次传球</span>
          <span className="pass-stat-pct">{displayTeamStats.away.successRate.toFixed(0)}%</span>
        </div>
      </div>

      <svg 
        ref={svgRef} 
        viewBox={`0 0 ${containerWidth} ${containerHeight}`}
        className="network-svg-full"
        preserveAspectRatio="xMidYMid meet"
      >
        <rect x="0" y="0" width={containerWidth} height={containerHeight} fill="none" />
        
        {/* ---- pitch outlines ---- */}
        <rect x={padX} y={padY} width={drawW} height={drawH} fill="rgba(27,94,32,0.25)" stroke={lineColor} strokeWidth={lineWidth} />
        
        {/* grass stripes */}
        {Array.from({ length: 12 }, (_, i) => (
          <line 
            key={`stripe-${i}`}
            x1={padX + (i * drawW) / 12} y1={padY}
            x2={padX + (i * drawW) / 12} y2={padY + drawH}
            stroke="rgba(27,94,32,0.5)" strokeWidth={drawW * 0.004}
          />
        ))}
        
        {/* halfway line */}
        <line x1={padX + drawW / 2} y1={padY} x2={padX + drawW / 2} y2={padY + drawH} stroke={lineColor} strokeWidth={lineWidth} />
        
        {/* center circle */}
        <ellipse 
          cx={padX + drawW / 2} cy={padY + drawH / 2}
          rx={(drawW * (9.15 * 2)) / pitchLogicalW / 2}
          ry={(drawH * (9.15 * 2)) / pitchLogicalH / 2}
          fill="none" stroke={lineColor} strokeWidth={lineWidth}
        />
        
        {/* center dot */}
        <circle cx={padX + drawW / 2} cy={padY + drawH / 2} r={1.5} fill={lineColor} stroke="none" />
        
        {/* left goal area */}
        <rect 
          x={padX} y={padY + drawH * 0.375}
          width={drawW * (5.5 / pitchLogicalW)} height={drawH * (20 / pitchLogicalH)}
          fill="none" stroke={lineColor} strokeWidth={lineWidth}
        />
        
        {/* right goal area */}
        <rect 
          x={padX + drawW * (1 - 5.5 / pitchLogicalW)} y={padY + drawH * 0.375}
          width={drawW * (5.5 / pitchLogicalW)} height={drawH * (20 / pitchLogicalH)}
          fill="none" stroke={lineColor} strokeWidth={lineWidth}
        />
        
        {/* left penalty area */}
        <rect 
          x={padX} y={padY + drawH * (18 / pitchLogicalH)}
          width={drawW * (16.5 / pitchLogicalW)} height={drawH * (44 / pitchLogicalH)}
          fill="none" stroke={boldLineColor} strokeWidth={boldLineWidth}
        />
        
        {/* right penalty area */}
        <rect 
          x={padX + drawW * (1 - 16.5 / pitchLogicalW)} y={padY + drawH * (18 / pitchLogicalH)}
          width={drawW * (16.5 / pitchLogicalW)} height={drawH * (44 / pitchLogicalH)}
          fill="none" stroke={boldLineColor} strokeWidth={boldLineWidth}
        />
        
        {/* left penalty arc */}
        <path 
          d={`M ${padX + drawW * (16.5 / pitchLogicalW)},${padY + drawH / 2 - (drawH * (9.15 * 2) / pitchLogicalH / 2)} A ${drawW * (9.15 / pitchLogicalW)},${drawH * (9.15 / pitchLogicalH)} 0 0,1 ${padX + drawW * (16.5 / pitchLogicalW)},${padY + drawH / 2 + (drawH * (9.15 * 2) / pitchLogicalH / 2)}`}
          fill="none" stroke={lineColor} strokeWidth={lineWidth}
        />
        
        {/* right penalty arc */}
        <path 
          d={`M ${padX + drawW * (1 - 16.5 / pitchLogicalW)},${padY + drawH / 2 - (drawH * (9.15 * 2) / pitchLogicalH / 2)} A ${drawW * (9.15 / pitchLogicalW)},${drawH * (9.15 / pitchLogicalH)} 0 0,0 ${padX + drawW * (1 - 16.5 / pitchLogicalW)},${padY + drawH / 2 + (drawH * (9.15 * 2) / pitchLogicalH / 2)}`}
          fill="none" stroke={lineColor} strokeWidth={lineWidth}
        />
        
        {/* left penalty spot */}
        <circle cx={padX + drawW * (12 / pitchLogicalW)} cy={padY + drawH / 2} r={1.5} fill={lineColor} stroke="none" />
        
        {/* right penalty spot */}
        <circle cx={padX + drawW * (1 - 12 / pitchLogicalW)} cy={padY + drawH / 2} r={1.5} fill={lineColor} stroke="none" />
        
        {/* goals */}
        <line x1={padX} y1={padY + drawH * 0.4375} x2={padX} y2={padY + drawH * 0.5625} stroke={boldLineColor} strokeWidth={3} />
        <line x1={padX + drawW} y1={padY + drawH * 0.4375} x2={padX + drawW} y2={padY + drawH * 0.5625} stroke={boldLineColor} strokeWidth={3} />
        
        {/* corner arcs */}
        {[
          [padX, padY, 0, Math.PI / 2],
          [padX + drawW, padY, Math.PI / 2, Math.PI],
          [padX + drawW, padY + drawH, Math.PI, 1.5 * Math.PI],
          [padX, padY + drawH, 1.5 * Math.PI, 2 * Math.PI],
        ].map(([cx, cy, sa, ea], i) => (
          <path key={`corner-${i}`} d={`M ${cx},${cy} L ${generateArc(Number(cx), Number(cy), 4, Number(sa), Number(ea))}`} fill="none" stroke={lineColor} strokeWidth={lineWidth} />
        ))}

        {/* ---- pass links ---- */}
        {filteredLinks.map((link, i) => {
          const fromNode = displayNodes.find(n => n.playerId === link.fromPlayerId);
          const toNode = displayNodes.find(n => n.playerId === link.toPlayerId);
          if (!fromNode || !toNode) return null;
          
          const x1 = scaleX(fromNode.avgX);
          const y1 = scaleY(fromNode.avgY);
          const x2 = scaleX(toNode.avgX);
          const y2 = scaleY(toNode.avgY);
          
          const isSelected = selectedPlayer === link.fromPlayerId || selectedPlayer === link.toPlayerId;
          const opacity = selectedPlayer ? (isSelected ? 0.9 : 0.08) : 0.45;
          
          return (
            <line
              key={`link-${i}`}
              x1={x1} y1={y1} x2={x2} y2={y2}
              stroke={getNodeColor(link.fromTeamType)}
              strokeWidth={getLinkWidth(link.passCount)}
              strokeLinecap="round"
              opacity={opacity}
              className="pass-link"
            >
              <title>
                {link.fromPlayerName} → {link.toPlayerName}: {link.passCount} 次传球 ({link.successRate.toFixed(1)}%)
              </title>
            </line>
          );
        })}
        
        {/* ---- player nodes ---- */}
        {filteredNodes.map(node => {
          const x = scaleX(node.avgX);
          const y = scaleY(node.avgY);
          const size = getNodeSize(node.totalPasses);
          const isSelected = selectedPlayer === node.playerId;
          const connected = !selectedPlayer || isSelected || 
            filteredLinks.some(l => 
              (l.fromPlayerId === selectedPlayer && l.toPlayerId === node.playerId) ||
              (l.toPlayerId === selectedPlayer && l.fromPlayerId === node.playerId)
            );
          const opacity = selectedPlayer ? (connected ? 1 : 0.2) : 1;
          
          return (
            <g 
              key={`node-${node.playerId}`}
              className="player-node"
              onClick={() => setSelectedPlayer(isSelected ? null : node.playerId)}
              style={{ cursor: 'pointer' }}
              opacity={opacity}
            >
              <circle
                cx={x} cy={y} r={size}
                fill={getNodeColor(node.teamType)}
                stroke={isSelected ? '#f39c12' : node.isStarter !== false ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.4)'}
                strokeWidth={isSelected ? 3 : 1.5}
                strokeDasharray={node.isStarter !== false ? undefined : '4,3'}
              />
              <text
                x={x} y={y + 1}
                textAnchor="middle" dominantBaseline="middle"
                fill="#fff" fontSize={Math.max(9, size * 0.7)} fontWeight="bold"
              >
                {node.passCount}
              </text>
              <text
                x={x} y={y - size - 6}
                textAnchor="middle" fill="rgba(255,255,255,0.85)"
                fontSize={Math.max(9, size * 0.55)}
                style={{ textShadow: '0 1px 3px rgba(0,0,0,0.7)' }}
              >
                {node.playerName}
              </text>
              <title>
                {node.playerName}{node.isStarter === false ? ' (替补)' : ''}&#10;传球: {node.passCount}&#10;接球: {node.receiveCount}
              </title>
            </g>
          );
        })}
      </svg>
      
      <style>{`
        .pass-network-full {
          position: relative;
          width: 100%;
          height: 100%;
          background: linear-gradient(135deg, #0d1b0f 0%, #0a0e17 100%);
          overflow: hidden;
        }
        
        .network-svg-full {
          display: block;
          width: 100%;
          height: 100%;
        }
        
        .pass-stats-overlay {
          position: absolute;
          top: 16px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 10;
          display: flex;
          align-items: center;
          gap: 0;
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
      `}</style>
    </div>
  );
}
