import type { AgentEvent, TimelineEvent } from '../types/twin';

export type AgentEventHandler = (event: AgentEvent) => void;

export type Unsubscribe = () => void;

export interface TimelineState {
  currentSec: number;
  durationSec: number;
  playing: boolean;
  activeEvents: readonly AgentEvent[];
  replayEventId: string | null;
}

export interface TimelinePlayer {
  readonly events: readonly TimelineEvent[];
  readonly durationSec: number;
  getState(): TimelineState;
  subscribe(handler: (state: TimelineState) => void): Unsubscribe;
  onEventTriggered(handler: AgentEventHandler): Unsubscribe;
  play(): void;
  pause(): void;
  seek(sec: number): void;
  replayClip(eventId: string): void;
  restart(): void;
}
