import type {
  EquipmentAdapter,
  EquipmentAlarm,
  EquipmentSnapshot,
  EquipmentStatus,
  SimulationScenario,
} from '../types/twin';
import {
  EQUIPMENT_INVENTORY,
  type EquipmentDefinition,
  FAULT_DRILL_EQUIPMENT_ID,
  METRIC_PROFILES,
  type MetricProfile,
} from './equipmentInventory';

const HEARTBEAT_INTERVAL_MS = 1500;
const HISTORY_LIMIT = 20;
const APPROACH_RATE = 0.35;
const ALARM_OVERSHOOT_RATIO = 0.04;
const QUIET_DRIFT_RATIO = 0.25;
const DRILL_WARNING_AT_MS = 5000;
const DRILL_FAULT_AT_MS = 12000;
const DRILL_REASON = '異常演練劇本';
const MANUAL_REASON = '手動注入';

const ALLOWED_TRANSITIONS: Record<EquipmentStatus, readonly EquipmentStatus[]> = {
  running: ['warning', 'idle', 'offline'],
  warning: ['fault', 'running'],
  fault: ['maintenance'],
  maintenance: ['running'],
  idle: ['running', 'offline'],
  offline: ['idle', 'running'],
};

const BASE_HEALTH_BY_STATUS: Record<EquipmentStatus, number> = {
  running: 98,
  idle: 90,
  warning: 64,
  fault: 18,
  maintenance: 55,
  offline: 0,
};
const RUNNING_HEALTH_LOAD_PENALTY = 12;

interface MetricState {
  profile: MetricProfile;
  value: number;
  history: number[];
}

interface EquipmentState {
  definition: EquipmentDefinition;
  status: EquipmentStatus;
  metrics: MetricState[];
  alarm?: EquipmentAlarm;
  updatedAt: string;
}

type UpdateHandler = (items: EquipmentSnapshot[]) => void;

const roundTo = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const nowIso = () => new Date().toISOString();

const metricTarget = (profile: MetricProfile, status: EquipmentStatus, scenario: SimulationScenario) => {
  const runningLevel = scenario === 'peak' ? profile.peak : profile.base;
  if (status === 'running') return runningLevel;
  if (status === 'warning') {
    return profile.warnThreshold === undefined
      ? runningLevel
      : profile.warnThreshold * (1 + ALARM_OVERSHOOT_RATIO);
  }
  if (status === 'fault') {
    return profile.faultThreshold === undefined
      ? runningLevel
      : profile.faultThreshold * (1 + ALARM_OVERSHOOT_RATIO);
  }
  return profile.standby;
};

const driftAmplitude = (profile: MetricProfile, status: EquipmentStatus) =>
  status === 'running' || status === 'warning' || status === 'fault'
    ? profile.drift
    : profile.drift * QUIET_DRIFT_RATIO;

const pushHistory = (metric: MetricState) => {
  metric.history.push(metric.value);
  if (metric.history.length > HISTORY_LIMIT) metric.history.shift();
};

const createMetricState = (profile: MetricProfile, status: EquipmentStatus): MetricState => {
  const value = roundTo(metricTarget(profile, status, 'normal'), profile.decimals);
  return { profile, value, history: [value] };
};

const createEquipmentState = (definition: EquipmentDefinition): EquipmentState => ({
  definition,
  status: definition.baselineStatus,
  metrics: METRIC_PROFILES[definition.category].map((profile) =>
    createMetricState(profile, definition.baselineStatus),
  ),
  updatedAt: nowIso(),
});

const alarmDrivingMetric = (state: EquipmentState) =>
  state.metrics.find((metric) => metric.profile.alarmCodes !== undefined);

const buildAlarm = (state: EquipmentState, reason: string): EquipmentAlarm | undefined => {
  const metric = alarmDrivingMetric(state);
  const codes = metric?.profile.alarmCodes;
  if (!metric || !codes) return undefined;
  const { label, unit, warnThreshold, faultThreshold } = metric.profile;
  if (state.status === 'warning') {
    return {
      code: codes.warning,
      message: `${label}達 ${metric.value}${unit}，超過預警門檻 ${warnThreshold}${unit}（${reason}）`,
      severity: 'warning',
      since: nowIso(),
    };
  }
  if (state.status === 'fault') {
    return {
      code: codes.fault,
      message: `${label}超過故障門檻 ${faultThreshold}${unit}，已觸發保護停機（${reason}）`,
      severity: 'critical',
      since: nowIso(),
    };
  }
  return undefined;
};

const healthScoreOf = (state: EquipmentState) => {
  const baseScore = BASE_HEALTH_BY_STATUS[state.status];
  if (state.status !== 'running') return baseScore;
  const metric = alarmDrivingMetric(state);
  const threshold = metric?.profile.warnThreshold;
  if (!metric || !threshold) return baseScore;
  const stressRatio = Math.min(Math.max(metric.value / threshold, 0), 1);
  return Math.round(baseScore - RUNNING_HEALTH_LOAD_PENALTY * stressRatio);
};

const toSnapshot = (state: EquipmentState): EquipmentSnapshot => ({
  equipmentId: state.definition.equipmentId,
  name: state.definition.name,
  category: state.definition.category,
  floorId: state.definition.floorId,
  zoneId: state.definition.zoneId,
  linkedCameraId: state.definition.linkedCameraId,
  status: state.status,
  healthScore: healthScoreOf(state),
  metrics: state.metrics.map(({ profile, value, history }) => ({
    key: profile.key,
    label: profile.label,
    value,
    unit: profile.unit,
    warnThreshold: profile.warnThreshold,
    faultThreshold: profile.faultThreshold,
    history: [...history],
  })),
  updatedAt: state.updatedAt,
  activeAlarm: state.alarm ? { ...state.alarm } : undefined,
});

export function createMockEquipmentAdapter(
  inventory: readonly EquipmentDefinition[] = EQUIPMENT_INVENTORY,
): EquipmentAdapter {
  let states = inventory.map(createEquipmentState);
  let scenario: SimulationScenario = 'normal';
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let drillTimers: ReturnType<typeof setTimeout>[] = [];
  const handlers = new Set<UpdateHandler>();

  const getSnapshots = () => states.map(toSnapshot);

  const emit = () => {
    if (handlers.size === 0) return;
    const snapshots = getSnapshots();
    handlers.forEach((handler) => handler(snapshots));
  };

  const applyStatus = (state: EquipmentState, status: EquipmentStatus, reason: string) => {
    state.status = status;
    const drivingMetric = alarmDrivingMetric(state);
    if (drivingMetric) {
      drivingMetric.value = roundTo(
        metricTarget(drivingMetric.profile, status, scenario),
        drivingMetric.profile.decimals,
      );
      pushHistory(drivingMetric);
    }
    state.alarm = buildAlarm(state, reason);
    state.updatedAt = nowIso();
  };

  const transition = (equipmentId: string, status: EquipmentStatus, reason: string) => {
    const state = states.find((entry) => entry.definition.equipmentId === equipmentId);
    if (!state || !ALLOWED_TRANSITIONS[state.status].includes(status)) return;
    applyStatus(state, status, reason);
    emit();
  };

  const advanceHeartbeat = () => {
    for (const state of states) {
      if (state.status === 'offline') continue;
      for (const metric of state.metrics) {
        const target = metricTarget(metric.profile, state.status, scenario);
        const drift = (Math.random() * 2 - 1) * driftAmplitude(metric.profile, state.status);
        const nextValue = metric.value + (target - metric.value) * APPROACH_RATE + drift;
        metric.value = roundTo(Math.max(nextValue, 0), metric.profile.decimals);
        pushHistory(metric);
      }
      state.updatedAt = nowIso();
    }
    emit();
  };

  const clearDrillTimers = () => {
    drillTimers.forEach(clearTimeout);
    drillTimers = [];
  };

  const startHeartbeat = () => {
    if (heartbeatTimer === null) heartbeatTimer = setInterval(advanceHeartbeat, HEARTBEAT_INTERVAL_MS);
  };

  const stopAllTimers = () => {
    if (heartbeatTimer !== null) clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    clearDrillTimers();
  };

  const restoreBaseline = () => {
    states = inventory.map(createEquipmentState);
  };

  const scheduleFaultDrill = () => {
    drillTimers = [
      setTimeout(() => transition(FAULT_DRILL_EQUIPMENT_ID, 'warning', DRILL_REASON), DRILL_WARNING_AT_MS),
      setTimeout(() => transition(FAULT_DRILL_EQUIPMENT_ID, 'fault', DRILL_REASON), DRILL_FAULT_AT_MS),
    ];
  };

  return {
    getSnapshots,
    subscribe(onUpdate) {
      handlers.add(onUpdate);
      startHeartbeat();
      onUpdate(getSnapshots());
      return () => {
        handlers.delete(onUpdate);
        if (handlers.size === 0) stopAllTimers();
      };
    },
    injectStatus(equipmentId, status, reason = MANUAL_REASON) {
      const state = states.find((entry) => entry.definition.equipmentId === equipmentId);
      if (!state) return;
      applyStatus(state, status, reason);
      emit();
    },
    setScenario(mode) {
      clearDrillTimers();
      scenario = mode;
      if (mode === 'fault_drill') {
        restoreBaseline();
        if (handlers.size > 0) scheduleFaultDrill();
      }
      emit();
    },
    resetSimulation() {
      clearDrillTimers();
      scenario = 'normal';
      restoreBaseline();
      emit();
    },
  };
}
