import { Event } from '../../domain/entities/Event';

export interface IEventRepository {
  getEventsByMatch(matchId: number): Promise<Event[]>;
  getEventsByType(matchId: number, eventType: string): Promise<Event[]>;
  getEventById(eventId: string): Promise<Event | null>;
  createEvent(event: Event): Promise<void>;
  bulkCreateEvents(events: Event[]): Promise<void>;
  getPlayerPositions(matchId: number, eventUuid?: string): Promise<Array<{
    playerId: number;
    playerName: string;
    x: number;
    y: number;
    teamType: 'home' | 'away';
    isKeeper: boolean;
  }>>;
}