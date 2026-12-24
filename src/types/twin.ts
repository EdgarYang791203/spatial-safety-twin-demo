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
  level: AlertLevel;
  focusFloorId?: FloorId;
  focusZoneId?: string;
  focusCameraId?: string;
  focusEquipmentId?: string;
}

export interface LlmAnswer {
  id: string;
  question: string;
  answer: string;
  focusZoneId?: string;
  focusCameraId?: string;
  focusEquipmentId?: string;
}

export interface CopilotPlace {
  id: string;
  label: string;
  aliases: readonly string[];
  floorId: FloorId;
}

export interface CopilotContext {
  recentEvents: readonly AgentEvent[];
  activeEventIds: readonly string[];
  equipment: readonly EquipmentSnapshot[];
  zones: readonly CopilotPlace[];
}

export interface LlmCopilot {
  diagnose(context: CopilotContext): Promise<LlmDiagnosis[]>;
  ask(question: string, context: CopilotContext): Promise<LlmAnswer>;
}

export type TrackedActorKind = 'person' | 'object' | 'pile';

export interface TrackedActor {
  id: string;
  label: string;
  kind: TrackedActorKind;
  floorId: FloorId;
  x: number;
  z: number;
  level: AlertLevel;
}

export interface CctvReviewState {
  actors: readonly TrackedActor[];
  zoneLevels: ReadonlyMap<string, AlertLevel>;
  cameraLevels: ReadonlyMap<string, AlertLevel>;
}

export interface TrackingBox {
  label: string;
  level: AlertLevel;
  x: number;
  y: number;
  width: number;
  height: number;
}

export type EquipmentStatus = 'running' | 'idle' | 'warning' | 'fault' | 'maintenance' | 'offline';

export type EquipmentCategory = 'panel' | 'hvac' | 'conveyor' | 'ups' | 'sensor';

export type SimulationScenario = 'normal' | 'peak' | 'fault_drill';

export type TimelineProfile = 'off_peak' | 'stress_test';

export interface EquipmentMetric {
  key: string;
  label: string;
  value: number;
  unit: string;
  warnThreshold?: number;
  faultThreshold?: number;
  history: number[];
}

export interface EquipmentAlarm {
  code: string;
  message: string;
  severity: 'warning' | 'critical';
  since: string;
}

export interface EquipmentSnapshot {
  equipmentId: string;
  name: string;
  category: EquipmentCategory;
  floorId: FloorId;
  zoneId: string;
  linkedCameraId: string;
  status: EquipmentStatus;
  healthScore: number;
  metrics: EquipmentMetric[];
  updatedAt: string;
  activeAlarm?: EquipmentAlarm;
}

export interface EquipmentAdapter {
  getSnapshots(): EquipmentSnapshot[];
  subscribe(onUpdate: (items: EquipmentSnapshot[]) => void): () => void;
  injectStatus(equipmentId: string, status: EquipmentStatus, reason?: string): void;
  setScenario(mode: SimulationScenario): void;
  resetSimulation(): void;
}
