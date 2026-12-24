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

export interface EventClip {
  eventId: string;
  cameraId: string;
  rangeSec: readonly [number, number];
  mediaSrc: string | null;
}

export interface ClipSource {
  requestClip(event: AgentEvent): Promise<EventClip>;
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
  loadTimeline(timeline: readonly TimelineEvent[]): void;
}
