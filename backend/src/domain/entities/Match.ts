export class Match {
  constructor(
    readonly matchId: number,
    readonly competitionId: number,
    readonly competitionName: string,
    readonly seasonId: number,
    readonly seasonName: string,
    readonly matchDate: Date,
    readonly kickOff?: string,
    readonly homeTeamId: number = 0,
    readonly awayTeamId: number = 0,
    readonly homeScore: number = 0,
    readonly awayScore: number = 0,
    readonly stadiumName?: string,
    readonly refereeName?: string,
    readonly pitchLength: number = 120.0,
    readonly pitchWidth: number = 80.0,
    readonly has360Data: boolean = false,
    readonly metadata?: Record<string, unknown>
  ) {}
}