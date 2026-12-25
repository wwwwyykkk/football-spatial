import { PlayerPosition } from '../../domain/value-objects/TrackingFrame';
import { VoronoiCell } from '../../domain/value-objects/VoronoiCell';

export interface ControlBucket {
  minute: number;
  homeRatio: number;
  awayRatio: number;
}

export interface MatchControlMetrics {
  /** Voronoi 面积口径控域率（0..1），按整场采样帧面积求和 */
  homeRatio: number;
  awayRatio: number;
  /** 参与统计的采样帧数；0 表示该场没有可用的 360 帧 */
  sampleFrames: number;
  /** 每 10 分钟一个桶的控域率（0..1），无帧的桶取 0.5/0.5 */
  buckets: ControlBucket[];
}

export interface ISpatialRepository {
  getPlayerPositions(matchId: number, eventUuid: string): Promise<PlayerPosition[]>;
  getVoronoiForEvent(matchId: number, eventUuid: string): Promise<VoronoiCell[]>;
  savePlayerPositions(positions: PlayerPosition[], matchId: number, eventUuid: string): Promise<void>;
  saveVoronoiResult(matchId: number, eventUuid: string, cells: VoronoiCell[]): Promise<void>;
  calculateVoronoi(matchId: number, eventUuid: string): Promise<VoronoiCell[]>;
  getControlMetrics(matchId: number, eventUuid: string): Promise<{
    homeControlRatio: number;
    awayControlRatio: number;
  }>;
  getMatchControlMetrics(matchId: number): Promise<MatchControlMetrics>;
}