export class Team {
  constructor(
    readonly teamId: number,
    readonly teamName: string,
    readonly country?: string,
    readonly createdAt?: Date
  ) {}
}