export class Event {
  constructor(
    readonly eventId: string,
    readonly matchId: number,
    readonly eventIndex: number,
    readonly period: number,
    readonly timestamp: string,
    readonly minute: number,
    readonly second: number,
    readonly eventType: string,
    readonly eventSubtype?: string,
    readonly playerId?: number,
    readonly teamId?: number,
    readonly positionName?: string,
    readonly startX?: number,
    readonly startY?: number,
    readonly endX?: number,
    readonly endY?: number,
    readonly eventParams?: Record<string, unknown>,
    readonly relatedEventId?: string,
    readonly possessionId?: number,
    readonly has360Frame: boolean = false,
    readonly visibleArea?: number[][]
  ) {}
}