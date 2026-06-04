export const PITCH_WIDTH = 120;
export const PITCH_HEIGHT = 80;
export const PITCH_CENTER = [PITCH_WIDTH / 2, PITCH_HEIGHT / 2];

export function normalizeX(x: number): number {
  return Math.max(0, Math.min(PITCH_WIDTH, x));
}

export function normalizeY(y: number): number {
  return Math.max(0, Math.min(PITCH_HEIGHT, y));
}

export function formatMinute(minute: number): string {
  const period = minute <= 45 ? 1 : minute <= 90 ? 2 : minute <= 95 ? 3 : 4;
  const adjustedMinute = minute <= 45 ? minute : minute <= 90 ? minute - 45 : minute <= 95 ? minute - 90 : minute - 95;
  return `${period}H ${adjustedMinute}'`;
}

export function formatControlRatio(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}