export interface PlayerPosition {
  playerId: number;
  teamType: 'home' | 'away';
  isActor: boolean;
  isKeeper: boolean;
  x: number;
  y: number;
}

export class TrackingFrame {
  constructor(
    readonly matchId: number,
    readonly eventUuid: string,
    readonly frameIdx: number,
    readonly positions: PlayerPosition[]
  ) {}
}