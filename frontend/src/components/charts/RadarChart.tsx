interface RadarChartProps {
  data: {
    possession: number;
    directness: number;
    pressing: number;
    width: number;
    progression: number;
    transition: number;
  };
  label?: string;
  color?: string;
}

export function RadarChart({ data, label, color = '#2ecc71' }: RadarChartProps) {
  const labels = ['控球率', '直接性', '压迫', '宽度', '推进', '转换'];
  const values = [data.possession, data.directness, data.pressing, data.width, data.progression, data.transition];
  const centerX = 80;
  const centerY = 80;
  const radius = 60;
  const angleStep = (2 * Math.PI) / labels.length;

  const gridLines = [];
  for (let level = 1; level <= 5; level++) {
    const r = (radius * level) / 5;
    const points = labels.map((_, i) => {
      const angle = i * angleStep - Math.PI / 2;
      return `${centerX + r * Math.cos(angle)},${centerY + r * Math.sin(angle)}`;
    }).join(' ');
    gridLines.push(<polygon key={level} points={points} className="grid-ring" />);
  }

  const axisLines = labels.map((_, i) => {
    const angle = i * angleStep - Math.PI / 2;
    const x = centerX + radius * Math.cos(angle);
    const y = centerY + radius * Math.sin(angle);
    return <line key={i} x1={centerX} y1={centerY} x2={x} y2={y} className="axis-line" />;
  });

  const dataPoints = values.map((value, i) => {
    const angle = i * angleStep - Math.PI / 2;
    const r = radius * value;
    return `${centerX + r * Math.cos(angle)},${centerY + r * Math.sin(angle)}`;
  }).join(' ');

  const labelPositions = labels.map((labelText, i) => {
    const angle = i * angleStep - Math.PI / 2;
    const r = radius + 15;
    const x = centerX + r * Math.cos(angle);
    const y = centerY + r * Math.sin(angle);
    return (
      <text key={i} x={x} y={y} className="axis-label" textAnchor="middle" dominantBaseline="middle">
        {labelText}
      </text>
    );
  });

  return (
    <div className="radar-chart">
      {label && <div className="chart-label">{label}</div>}
      <svg viewBox="0 0 160 160" className="radar-svg">
        {gridLines}
        {axisLines}
        {labelPositions}
        <polygon points={dataPoints} className="data-area" style={{ fill: `${color}40`, stroke: color }} />
        <circle cx={centerX} cy={centerY} r="4" className="center-point" />
      </svg>

      <style>{`
        .radar-chart {
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 4px;
          background: none;
        }
        
        .chart-label {
          font-family: var(--font-heading);
          font-size: 10px;
          color: var(--text-secondary);
          margin-bottom: 6px;
          letter-spacing: 1px;
          text-transform: uppercase;
        }
        
        .radar-svg {
          width: 130px;
          height: 130px;
        }
        
        .grid-ring {
          fill: none;
          stroke: rgba(255, 255, 255, 0.08);
          stroke-width: 1;
        }
        
        .axis-line {
          stroke: rgba(255, 255, 255, 0.1);
          stroke-width: 1;
        }
        
        .axis-label {
          font-size: 8px;
          fill: rgba(255, 255, 255, 0.5);
          font-family: var(--font-body);
        }
        
        .data-area {
          stroke-width: 2;
          transition: all 0.3s ease;
        }
        
        .center-point {
          fill: var(--text-primary);
        }
      `}</style>
    </div>
  );
}
