export type FloorId = '1F' | '2F' | '3F' | '4F';

export type AlertLevel = 'normal' | 'warning' | 'critical';

export type AgentEventType =
  | 'exit_blocked'
  | 'intrusion'
  | 'object_dropped'
  | 'camera_blindspot'
  | 'normal_patrol';

export interface AgentEvent {
  id: string;
  timestamp: string;
  siteId: string;
  floorId: FloorId;
  sourceCameraId: string;
  targetZoneId: string;
  eventType: AgentEventType;
  level: AlertLevel;
  confidence: number;
  summary: string;
  clipRangeSec: [number, number];
}

export interface ZoneStatus {
  zoneId: string;
  floorId: FloorId;
  level: AlertLevel;
  updatedAt: string;
}

export interface TimelineEvent {
  atSec: number;
  event: AgentEvent;
}

export interface LlmDiagnosis {
  id: string;
  relatedEventIds: string[];
  headline: string;
  rootCause: string;
  recommendation: string;
  focusFloorId?: FloorId;
  focusZoneId?: string;
}
