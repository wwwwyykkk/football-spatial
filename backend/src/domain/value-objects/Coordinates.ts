export class Coordinates {
  constructor(readonly x: number, readonly y: number) {
    if (x < 0 || x > 120) throw new Error('X coordinate must be between 0 and 120');
    if (y < 0 || y > 80) throw new Error('Y coordinate must be between 0 and 80');
  }

  distanceTo(other: Coordinates): number {
    const dx = this.x - other.x;
    const dy = this.y - other.y;
    return Math.sqrt(dx * dx + dy * dy);
  }
}