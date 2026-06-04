export class VoronoiCell {
  constructor(
    readonly playerId: number,
    readonly playerName: string,
    readonly teamType: 'home' | 'away',
    readonly area: number,
    readonly geometry: number[][][]
  ) {}
}