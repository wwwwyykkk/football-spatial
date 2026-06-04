export class Player {
  constructor(
    readonly playerId: number,
    readonly playerName: string,
    readonly teamId?: number,
    readonly position?: string,
    readonly jerseyNumber?: number,
    readonly country?: string,
    readonly metadata?: Record<string, unknown>
  ) {}
}