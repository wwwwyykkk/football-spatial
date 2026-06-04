export class Pitch {
  constructor(readonly length: number = 120, readonly width: number = 80) {}

  isInside(x: number, y: number): boolean {
    return x >= 0 && x <= this.length && y >= 0 && y <= this.width;
  }

  getCenter(): [number, number] {
    return [this.length / 2, this.width / 2];
  }
}