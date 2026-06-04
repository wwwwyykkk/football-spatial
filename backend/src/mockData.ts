const MOCK_MATCHES = {
  data: [
    {
      match_id: 3869685,
      competition_name: 'La Liga',
      season_name: '2004/2005',
      match_date: '2005-05-01',
      home_team: { team_id: 1, name: 'FC Barcelona' },
      away_team: { team_id: 2, name: 'Real Madrid' },
      home_score: 3,
      away_score: 0,
      has_360_data: true,
    }
  ],
  pagination: { page: 1, limit: 20, total_items: 1 },
};

const MOCK_TIMELINE = {
  data: [
    { event_id: 'evt-001', event_type: 'Pass', event_subtype: null, minute: 5, second: 0, player_id: 1, player_name: 'L. Messi', team_type: 'home', x: 60, y: 40, end_x: 80, end_y: 30 },
    { event_id: 'evt-002', event_type: 'Pass', event_subtype: null, minute: 12, second: 0, player_id: 2, player_name: 'Iniesta', team_type: 'home', x: 50, y: 35, end_x: 70, end_y: 45 },
    { event_id: 'evt-003', event_type: 'Shot', event_subtype: null, minute: 23, second: 0, player_id: 1, player_name: 'L. Messi', team_type: 'home', x: 85, y: 42, end_x: 110, end_y: 40 },
    { event_id: 'evt-004', event_type: 'Pass', event_subtype: null, minute: 35, second: 0, player_id: 3, player_name: 'Xavi', team_type: 'home', x: 45, y: 40, end_x: 65, end_y: 25 },
    { event_id: 'evt-005', event_type: 'Pass', event_subtype: null, minute: 42, second: 0, player_id: 4, player_name: 'Ronaldinho', team_type: 'home', x: 35, y: 25, end_x: 55, end_y: 35 },
  ],
};

function generatePlayerPositions(): { data: any[] } {
  const homePlayers = [
    { player_id: 1, player_name: 'Ter Stegen', x: 5, y: 40, team_type: 'home', is_keeper: true },
    { player_id: 2, player_name: 'Alves', x: 25, y: 10, team_type: 'home', is_keeper: false },
    { player_id: 3, player_name: 'Pique', x: 20, y: 28, team_type: 'home', is_keeper: false },
    { player_id: 4, player_name: 'Puyol', x: 22, y: 52, team_type: 'home', is_keeper: false },
    { player_id: 5, player_name: 'Abidal', x: 25, y: 72, team_type: 'home', is_keeper: false },
    { player_id: 6, player_name: 'Busquets', x: 45, y: 40, team_type: 'home', is_keeper: false },
    { player_id: 7, player_name: 'Xavi', x: 55, y: 30, team_type: 'home', is_keeper: false },
    { player_id: 8, player_name: 'Iniesta', x: 50, y: 55, team_type: 'home', is_keeper: false },
    { player_id: 9, player_name: 'Messi', x: 85, y: 42, team_type: 'home', is_keeper: false },
    { player_id: 10, player_name: 'Henry', x: 70, y: 15, team_type: 'home', is_keeper: false },
    { player_id: 11, player_name: 'Eto\u0027o', x: 75, y: 65, team_type: 'home', is_keeper: false },
  ];

  const awayPlayers = [
    { player_id: 12, player_name: 'Casillas', x: 115, y: 40, team_type: 'away', is_keeper: true },
    { player_id: 13, player_name: 'Sergio Ramos', x: 95, y: 15, team_type: 'away', is_keeper: false },
    { player_id: 14, player_name: 'Pepe', x: 100, y: 30, team_type: 'away', is_keeper: false },
    { player_id: 15, player_name: 'Marcelo', x: 98, y: 55, team_type: 'away', is_keeper: false },
    { player_id: 16, player_name: 'Carvajal', x: 95, y: 68, team_type: 'away', is_keeper: false },
    { player_id: 17, player_name: 'Alonso', x: 75, y: 35, team_type: 'away', is_keeper: false },
    { player_id: 18, player_name: 'Modric', x: 72, y: 48, team_type: 'away', is_keeper: false },
    { player_id: 19, player_name: 'Di Maria', x: 60, y: 65, team_type: 'away', is_keeper: false },
    { player_id: 20, player_name: 'Bale', x: 65, y: 20, team_type: 'away', is_keeper: false },
    { player_id: 21, player_name: 'Benzema', x: 55, y: 42, team_type: 'away', is_keeper: false },
    { player_id: 22, player_name: 'Cristiano', x: 70, y: 55, team_type: 'away', is_keeper: false },
  ];

  return { data: [...homePlayers, ...awayPlayers] };
}

function generateVoronoiData(positions: any[]): { data: any } {
  const totalPlayers = positions.length;
  const pitchWidth = 120;
  const pitchHeight = 80;

  const features = positions.map((pos, idx) => {
    const cx = pos.x;
    const cy = pos.y;

    const left = idx > 0 ? (positions[idx - 1].x + cx) / 2 : 0;
    const right = idx < totalPlayers - 1 ? (cx + positions[idx + 1].x) / 2 : pitchWidth;
    const top = Math.max(0, cy - pitchHeight / totalPlayers);
    const bottom = Math.min(pitchHeight, cy + pitchHeight / totalPlayers);

    const coords = [[
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
      [left, top],
    ]];

    const area = (right - left) * (bottom - top);

    return {
      properties: {
        player_id: pos.player_id,
        player_name: pos.player_name,
        team_type: pos.team_type,
        area_sqm: Math.max(0, area),
      },
      geometry: {
        type: 'Polygon',
        coordinates: coords,
      },
    };
  });

  const homeArea = features
    .filter(f => f.properties.team_type === 'home')
    .reduce((sum, f) => sum + f.properties.area_sqm, 0);
  const awayArea = features
    .filter(f => f.properties.team_type === 'away')
    .reduce((sum, f) => sum + f.properties.area_sqm, 0);
  const totalArea = homeArea + awayArea;

  return {
    data: {
      features,
      summary: {
        homeControlRatio: totalArea > 0 ? homeArea / totalArea : 0.5,
        awayControlRatio: totalArea > 0 ? awayArea / totalArea : 0.5,
      },
    },
  };
}

function generateSpatialMetrics(): { data: any } {
  return {
    data: {
      matchId: 3869685,
      homeTeam: { controlRatio: 55, avgPassLength: 18.5, xg: 2.35 },
      awayTeam: { controlRatio: 45, avgPassLength: 14.2, xg: 1.15 },
      timeline: [
        { minute: 0, homeControl: 50, awayControl: 50 },
        { minute: 15, homeControl: 58, awayControl: 42 },
        { minute: 30, homeControl: 60, awayControl: 40 },
        { minute: 45, homeControl: 52, awayControl: 48 },
        { minute: 60, homeControl: 55, awayControl: 45 },
        { minute: 75, homeControl: 53, awayControl: 47 },
        { minute: 90, homeControl: 55, awayControl: 45 },
      ],
    },
  };
}

function generateTeamStyleDNA(): { data: any } {
  return {
    data: {
      possession: 65,
      directness: 40,
      pressing: 75,
      width: 60,
      progression: 70,
      transition: 55,
    },
  };
}

function generatePassNetwork(): { data: any } {
  return {
    data: {
      nodes: [
        { playerId: 6, playerName: 'Busquets', teamType: 'home', avgX: 45, avgY: 40, passCount: 50, receiveCount: 40, totalPasses: 90 },
        { playerId: 7, playerName: 'Xavi', teamType: 'home', avgX: 55, avgY: 30, passCount: 60, receiveCount: 45, totalPasses: 105 },
        { playerId: 8, playerName: 'Iniesta', teamType: 'home', avgX: 50, avgY: 55, passCount: 45, receiveCount: 35, totalPasses: 80 },
        { playerId: 9, playerName: 'Messi', teamType: 'home', avgX: 85, avgY: 42, passCount: 30, receiveCount: 25, totalPasses: 55 },
      ],
      links: [
        { fromPlayerId: 6, toPlayerId: 7, passCount: 20, avgDistance: 12 },
        { fromPlayerId: 6, toPlayerId: 8, passCount: 15, avgDistance: 15 },
        { fromPlayerId: 7, toPlayerId: 9, passCount: 18, avgDistance: 25 },
        { fromPlayerId: 8, toPlayerId: 9, passCount: 12, avgDistance: 20 },
      ],
      teamStats: {
        home: { totalPasses: 330, successRate: 0.85, avgDistance: 18 },
        away: { totalPasses: 250, successRate: 0.78, avgDistance: 15 },
      },
    },
  };
}

export const MOCK_DATA = {
  matches: MOCK_MATCHES,
  timeline: MOCK_TIMELINE,
  getPlayerPositions: generatePlayerPositions,
  getVoronoiData: generateVoronoiData,
  getSpatialMetrics: generateSpatialMetrics,
  getTeamStyleDNA: generateTeamStyleDNA,
  getPassNetwork: generatePassNetwork,
};
