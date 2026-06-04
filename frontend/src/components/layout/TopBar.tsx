export function TopBar() {
  return (
    <header className="top-bar">
      <div className="logo">
        <span className="logo-icon">⚽</span>
        <span>足球空间分析系统</span>
      </div>
      <div className="top-bar-actions">
        <span style={{ fontSize: '12px', color: '#95a5a6' }}>
          FIFA World Cup 2022 数据
        </span>
      </div>
    </header>
  );
}
