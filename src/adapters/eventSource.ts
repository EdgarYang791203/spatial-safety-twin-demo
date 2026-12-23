import type { AgentEvent } from '../types/twin';

export type AgentEventHandler = (event: AgentEvent) => void;

export type Unsubscribe = () => void;

export interface AgentEventSource {
  subscribe(handler: AgentEventHandler): Unsubscribe;
  start(): void;
  stop(): void;
}
