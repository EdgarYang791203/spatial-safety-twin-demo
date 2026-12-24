<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef } from 'vue';
import { collectLevels, createAlertBoard, highestAlertLevel } from './adapters/alertBoard';
import type { EventClip, TimelineState } from './adapters/eventSource';
import { trackedActorsAt } from './adapters/mockCctvTracks';
import { createMockClipSource } from './adapters/mockClipSource';
import { createMockEquipmentAdapter } from './adapters/mockEquipmentAdapter';
import { COPILOT_PRESET_QUESTIONS, createMockLlmCopilot } from './adapters/mockLlmAdapter';
import { MOCK_TIMELINES, createMockTimelinePlayer } from './adapters/mockTimelineAdapter';
import { type ZoneLinkage, deriveZoneLinkages } from './adapters/zoneLinkage';
import CctvPanel, { type CctvTimelineMarker } from './components/CctvPanel.vue';
import CopilotPanel from './components/CopilotPanel.vue';
import EquipmentDrawer from './components/EquipmentDrawer.vue';
import EquipmentList from './components/EquipmentList.vue';
import EquipmentTooltip from './components/EquipmentTooltip.vue';
import FloorSwitcher from './components/FloorSwitcher.vue';
import LinkageLog, { type LinkageLogEntry } from './components/LinkageLog.vue';
import SideDock from './components/SideDock.vue';
import { SCENARIO_LABEL } from './components/scenarioLabels';
import SimulationToolbar from './components/SimulationToolbar.vue';
import TwinViewport from './components/TwinViewport.vue';
import WarRoomHud from './components/WarRoomHud.vue';
import { SAFETY_CAMERAS, SAFETY_ZONES } from './scene/safetyPlacement';
import type { EquipmentHover, RendererBackendKind } from './scene/twinEngine';
import type {
  AgentEvent,
  AlertLevel,
  CctvReviewState,
  CopilotContext,
  EquipmentSnapshot,
  EquipmentStatus,
  FloorId,
  LlmAnswer,
  LlmDiagnosis,
  SimulationScenario,
  TimelineProfile,
  TrackingBox,
} from './types/twin';

const LOG_LIMIT = 50;
const EQUIPMENT_SOURCE = 'equipment';
const TIMELINE_SOURCE = 'timeline';
const ANSWER_LIMIT = 4;

type DockTab = 'equipment' | 'copilot';
const ALERT_LEVEL_LABEL: Record<AlertLevel, string> = {
  normal: '恢復正常',
  warning: '預警',
  critical: '告警',
};

const EVENT_LEVEL_LABEL: Record<AlertLevel, string> = {
  normal: '巡檢正常',
  warning: '預警',
  critical: '告警',
};

const equipmentAdapter = createMockEquipmentAdapter();
const timelinePlayer = createMockTimelinePlayer();
const reviewPlayer = createMockTimelinePlayer();
reviewPlayer.pause();
const clipSource = createMockClipSource();
const copilot = createMockLlmCopilot();
const copilotZones = SAFETY_ZONES.map(({ zoneId, label, aliases, floorId }) => ({
  id: zoneId,
  label,
  aliases,
  floorId,
}));
const floorByZoneId = new Map(SAFETY_ZONES.map((zone) => [zone.zoneId, zone.floorId]));
const initialCameraId = timelinePlayer.events[0]?.event.sourceCameraId ?? SAFETY_CAMERAS[0]?.cameraId ?? '';

const viewport = useTemplateRef('viewport');
const cctvPanel = useTemplateRef('cctvPanel');
const activeFloor = ref<FloorId | null>(null);
const backend = ref<RendererBackendKind | null>(null);
const loadError = ref<string | null>(null);
const snapshots = shallowRef<EquipmentSnapshot[]>([]);
const selectedEquipmentId = ref<string | null>(null);
const equipmentHover = shallowRef<EquipmentHover | null>(null);
const xrayEnabled = ref(false);
const scenario = ref<SimulationScenario>('normal');
const logEntries = ref<LinkageLogEntry[]>([]);
const timelineState = shallowRef<TimelineState>(timelinePlayer.getState());
const reviewState = shallowRef<TimelineState>(reviewPlayer.getState());
const clipEvent = shallowRef<AgentEvent | null>(null);
const clip = shallowRef<EventClip | null>(null);
const openedLogEntryId = ref<number | null>(null);
const selectedCameraId = ref(initialCameraId);
const zoneLevels = ref<Record<string, AlertLevel>>({});
const cameraLevels = ref<Record<string, AlertLevel>>({});
const dockTab = ref<DockTab>('equipment');
const dockOpen = ref(false);
const diagnoses = shallowRef<LlmDiagnosis[]>([]);
const diagnosing = ref(false);
const answers = shallowRef<LlmAnswer[]>([]);
const pendingQuestion = ref<string | null>(null);

const snapshotById = computed(() => new Map(snapshots.value.map((item) => [item.equipmentId, item])));
const selectedSnapshot = computed(() =>
  selectedEquipmentId.value ? (snapshotById.value.get(selectedEquipmentId.value) ?? null) : null,
);
const hoveredSnapshot = computed(() =>
  equipmentHover.value ? (snapshotById.value.get(equipmentHover.value.equipmentId) ?? null) : null,
);

const floorLevels = computed(() => {
  const levels: Partial<Record<FloorId, AlertLevel>> = {};
  for (const [zoneId, level] of Object.entries(zoneLevels.value)) {
    const floorId = floorByZoneId.get(zoneId);
    if (floorId) levels[floorId] = highestAlertLevel([levels[floorId] ?? 'normal', level]);
  }
  return levels;
});
const cctvBoxes = shallowRef<TrackingBox[]>([]);
const clipMarkers = computed<CctvTimelineMarker[]>(() => {
  const opened = clipEvent.value;
  if (!opened) return [];
  const [startSec, endSec] = opened.clipRangeSec;
  return reviewPlayer.events
    .filter(
      ({ atSec, event }) =>
        event.sourceCameraId === opened.sourceCameraId && startSec <= atSec && atSec <= endSec,
    )
    .map(({ atSec, event }) => ({ eventId: event.id, atSec, level: event.level, summary: event.summary }));
});
const clipCameraLevel = computed(() =>
  highestAlertLevel(
    reviewState.value.activeEvents
      .filter((event) => event.sourceCameraId === clipEvent.value?.sourceCameraId)
      .map((event) => event.level),
  ),
);

const alertZoneIds = computed(() => {
  const alerting = Object.entries(zoneLevels.value).filter(([, level]) => level !== 'normal');
  const critical = alerting.filter(([, level]) => level === 'critical');
  const warning = alerting.filter(([, level]) => level === 'warning');
  return [...critical, ...warning].map(([zoneId]) => zoneId);
});
const topAlertLevel = computed(() => highestAlertLevel(Object.values(zoneLevels.value)));

const dockTabs = computed(() => [
  { id: 'equipment' as const, label: '機具即時狀態' },
  {
    id: 'copilot' as const,
    label: 'AI 副駕駛',
    badge: diagnoses.value.length,
    badgeLevel: highestAlertLevel(diagnoses.value.map((diagnosis) => diagnosis.level)),
  },
]);

const zoneBoard = createAlertBoard((zoneId, level) => {
  zoneLevels.value = { ...zoneLevels.value, [zoneId]: level };
  viewport.value?.setZoneStatus(zoneId, level);
});
const cameraBoard = createAlertBoard((cameraId, level) => {
  cameraLevels.value = { ...cameraLevels.value, [cameraId]: level };
  viewport.value?.setCameraStatus(cameraId, level);
});

let nextLogId = 1;
let activeZoneLinkages = new Map<string, ZoneLinkage>();
let unsubscribeEquipment: (() => void) | null = null;
let unsubscribeTimeline: (() => void) | null = null;
let unsubscribeTimelineEvents: (() => void) | null = null;
let unsubscribeReview: (() => void) | null = null;
let recentEvents = new Map<string, AgentEvent>();
let alarmSignature = '';
let diagnosisRequestId = 0;
let clipRequestId = 0;
let timelineProfile: TimelineProfile = 'off_peak';
let alertLockIndex = 0;
let isUnmounted = false;

const appendLog = (level: AlertLevel, text: string, eventId?: string) => {
  const time = new Date().toLocaleTimeString('zh-TW', { hour12: false });
  logEntries.value = [{ id: nextLogId++, time, level, text, eventId }, ...logEntries.value].slice(0, LOG_LIMIT);
};

const syncZoneLinkages = (items: readonly EquipmentSnapshot[]) => {
  const nextLinkages = deriveZoneLinkages(items);
  for (const [zoneId, linkage] of nextLinkages) {
    if (activeZoneLinkages.get(zoneId)?.level === linkage.level) continue;
    appendLog(
      linkage.level,
      `${linkage.equipmentId} → ${zoneId} ${ALERT_LEVEL_LABEL[linkage.level]}，關聯 ${linkage.linkedCameraId}`,
    );
  }
  for (const zoneId of activeZoneLinkages.keys()) {
    if (nextLinkages.has(zoneId)) continue;
    appendLog('normal', `${zoneId} ${ALERT_LEVEL_LABEL.normal}`);
  }
  activeZoneLinkages = nextLinkages;
  const linkages = [...nextLinkages.values()];
  zoneBoard.replaceSource(
    EQUIPMENT_SOURCE,
    collectLevels(linkages, (linkage) => linkage.zoneId, (linkage) => linkage.level),
  );
  cameraBoard.replaceSource(
    EQUIPMENT_SOURCE,
    collectLevels(linkages, (linkage) => linkage.linkedCameraId, (linkage) => linkage.level),
  );
};

const syncCctvView = () => {
  const loaded = clip.value;
  const frame = loaded && !loaded.mediaSrc ? (cctvPanel.value?.frameElement() ?? null) : null;
  viewport.value?.setCctvView(loaded && frame ? loaded.cameraId : null, frame);
  cctvBoxes.value = viewport.value?.cctvTrackingBoxes() ?? [];
};

const selectCamera = (cameraId: string) => {
  selectedCameraId.value = cameraId;
  viewport.value?.selectCamera(cameraId);
};

const focusCamera = (cameraId: string) => {
  selectedCameraId.value = cameraId;
  viewport.value?.focusCamera(cameraId);
};

const reviewSnapshotOf = (state: TimelineState): CctvReviewState => ({
  actors: trackedActorsAt(state.currentSec, timelineProfile),
  zoneLevels: collectLevels(state.activeEvents, (event) => event.targetZoneId, (event) => event.level),
  cameraLevels: collectLevels(state.activeEvents, (event) => event.sourceCameraId, (event) => event.level),
});

const handleReviewState = (state: TimelineState) => {
  reviewState.value = state;
  if (!clip.value) return;
  viewport.value?.setCctvReview(reviewSnapshotOf(state));
  cctvBoxes.value = viewport.value?.cctvTrackingBoxes() ?? [];
};

const closeClip = () => {
  clipRequestId += 1;
  clipEvent.value = null;
  clip.value = null;
  openedLogEntryId.value = null;
  reviewPlayer.pause();
  viewport.value?.setCctvReview(null);
  syncCctvView();
};

const handleTimelineState = (state: TimelineState) => {
  timelineState.value = state;
  viewport.value?.setTrackedActors(trackedActorsAt(state.currentSec, timelineProfile));
  zoneBoard.replaceSource(
    TIMELINE_SOURCE,
    collectLevels(state.activeEvents, (event) => event.targetZoneId, (event) => event.level),
  );
  cameraBoard.replaceSource(
    TIMELINE_SOURCE,
    collectLevels(state.activeEvents, (event) => event.sourceCameraId, (event) => event.level),
  );
};

const handleTimelineEvent = (event: AgentEvent) => {
  appendLog(
    event.level,
    `${event.sourceCameraId} → ${event.targetZoneId} ${EVENT_LEVEL_LABEL[event.level]}：${event.summary}`,
    event.id,
  );
  if (event.level === 'normal') return;
  recentEvents.set(event.id, event);
  if (!clipEvent.value) selectCamera(event.sourceCameraId);
  void refreshDiagnoses();
};

const openClip = async (logEntry: LinkageLogEntry) => {
  const eventId = logEntry.eventId;
  const entry = timelinePlayer.events.find((candidate) => candidate.event.id === eventId);
  if (!eventId || !entry) return;
  openedLogEntryId.value = logEntry.id;
  const requestId = ++clipRequestId;
  reviewPlayer.pause();
  clip.value = null;
  clipEvent.value = entry.event;
  viewport.value?.setCctvReview(null);
  syncCctvView();
  selectCamera(entry.event.sourceCameraId);
  viewport.value?.focusZone(entry.event.targetZoneId);
  const loaded = await clipSource.requestClip(entry.event);
  if (isUnmounted || requestId !== clipRequestId) return;
  clip.value = loaded;
  reviewPlayer.replayClip(eventId);
  await nextTick();
  if (requestId === clipRequestId) syncCctvView();
};

const restartClip = () => {
  if (clip.value) reviewPlayer.replayClip(clip.value.eventId);
};

const applyCopilotFocus = (focus: {
  focusEquipmentId?: string;
  focusZoneId?: string;
  focusCameraId?: string;
}) => {
  if (focus.focusEquipmentId) {
    selectEquipment(focus.focusEquipmentId);
    return;
  }
  if (focus.focusCameraId) selectCamera(focus.focusCameraId);
  if (focus.focusZoneId) viewport.value?.focusZone(focus.focusZoneId);
  else if (focus.focusCameraId) viewport.value?.focusCamera(focus.focusCameraId);
};

const toggleReviewPlayback = () => {
  if (reviewState.value.playing) reviewPlayer.pause();
  else reviewPlayer.play();
};

const copilotContext = (): CopilotContext => ({
  recentEvents: [...recentEvents.values()],
  activeEventIds: timelineState.value.activeEvents.map((event) => event.id),
  equipment: snapshots.value,
  zones: copilotZones,
});

const refreshDiagnoses = async () => {
  const requestId = ++diagnosisRequestId;
  diagnosing.value = true;
  const result = await copilot.diagnose(copilotContext());
  if (isUnmounted || requestId !== diagnosisRequestId) return;
  diagnoses.value = result;
  diagnosing.value = false;
};

const askCopilot = async (question: string) => {
  if (pendingQuestion.value !== null) return;
  pendingQuestion.value = question;
  const answer = await copilot.ask(question, copilotContext());
  if (isUnmounted) return;
  answers.value = [...answers.value, answer].slice(-ANSWER_LIMIT);
  pendingQuestion.value = null;
};

const handleEquipmentUpdate = (items: EquipmentSnapshot[]) => {
  snapshots.value = items;
  viewport.value?.setEquipmentSnapshots(items);
  syncZoneLinkages(items);
  const nextAlarmSignature = items
    .filter((item) => item.activeAlarm)
    .map((item) => `${item.equipmentId}:${item.activeAlarm?.code}`)
    .join('|');
  if (nextAlarmSignature === alarmSignature) return;
  alarmSignature = nextAlarmSignature;
  void refreshDiagnoses();
};

const handleEngineReady = (readyBackend: RendererBackendKind) => {
  backend.value = readyBackend;
  viewport.value?.setEquipmentSnapshots(snapshots.value);
  zoneBoard.forEach((zoneId, level) => viewport.value?.setZoneStatus(zoneId, level));
  cameraBoard.forEach((cameraId, level) => viewport.value?.setCameraStatus(cameraId, level));
  viewport.value?.selectCamera(selectedCameraId.value);
  viewport.value?.setTrackedActors(trackedActorsAt(timelineState.value.currentSec, timelineProfile));
  syncCctvView();
};

const selectEquipment = (equipmentId: string) => {
  selectedEquipmentId.value = equipmentId;
  equipmentHover.value = null;
  viewport.value?.focusEquipment(equipmentId);
};

const closeDrawer = () => {
  selectedEquipmentId.value = null;
  viewport.value?.clearEquipmentSelection();
};

const injectStatus = (status: EquipmentStatus) => {
  if (selectedEquipmentId.value) equipmentAdapter.injectStatus(selectedEquipmentId.value, status);
};

const profileOf = (mode: SimulationScenario): TimelineProfile => (mode === 'peak' ? 'stress_test' : 'off_peak');

const restartTimeline = (profile: TimelineProfile) => {
  timelineProfile = profile;
  closeClip();
  recentEvents = new Map();
  timelinePlayer.loadTimeline(MOCK_TIMELINES[profile]);
  reviewPlayer.loadTimeline(MOCK_TIMELINES[profile]);
  reviewPlayer.pause();
  void refreshDiagnoses();
};

const selectScenario = (mode: SimulationScenario) => {
  if (mode === scenario.value) return;
  scenario.value = mode;
  equipmentAdapter.setScenario(mode);
  if (profileOf(mode) === timelineProfile) return;
  restartTimeline(profileOf(mode));
  logEntries.value = [];
  appendLog('normal', `已切換為「${SCENARIO_LABEL[mode]}」情境，事件時間軸重新開始`);
};

const resetSimulation = () => {
  scenario.value = 'normal';
  equipmentAdapter.resetSimulation();
  logEntries.value = [];
  restartTimeline('off_peak');
};

const lockOntoAlert = () => {
  const zoneIds = alertZoneIds.value;
  if (zoneIds.length === 0) return;
  alertLockIndex %= zoneIds.length;
  const zoneId = zoneIds[alertLockIndex];
  alertLockIndex += 1;
  if (zoneId) viewport.value?.focusZone(zoneId);
};

const requestLinkedCamera = (cameraId: string) => {
  focusCamera(cameraId);
  appendLog('normal', `已定位關聯攝影機 ${cameraId}`);
};

onMounted(() => {
  unsubscribeEquipment = equipmentAdapter.subscribe(handleEquipmentUpdate);
  unsubscribeTimelineEvents = timelinePlayer.onEventTriggered(handleTimelineEvent);
  unsubscribeTimeline = timelinePlayer.subscribe(handleTimelineState);
  unsubscribeReview = reviewPlayer.subscribe(handleReviewState);
});

onBeforeUnmount(() => {
  isUnmounted = true;
  unsubscribeEquipment?.();
  unsubscribeEquipment = null;
  unsubscribeTimeline?.();
  unsubscribeTimeline = null;
  unsubscribeTimelineEvents?.();
  unsubscribeTimelineEvents = null;
  unsubscribeReview?.();
  unsubscribeReview = null;
});
</script>

<template>
  <main class="relative h-dvh w-full overflow-hidden bg-[#070b12] font-sans text-slate-100">
    <TwinViewport
      ref="viewport"
      @active-floor-change="activeFloor = $event"
      @partition-x-ray-change="xrayEnabled = $event"
      @equipment-hover="equipmentHover = $event"
      @equipment-picked="selectEquipment"
      @camera-picked="selectCamera"
      @ready="handleEngineReady"
      @failed="loadError = $event"
    />
    <EquipmentTooltip
      v-if="equipmentHover && hoveredSnapshot"
      :x="equipmentHover.x"
      :y="equipmentHover.y"
      :snapshot="hoveredSnapshot"
    />
    <WarRoomHud :active-floor="activeFloor" :backend="backend" :scenario="scenario" />
    <SimulationToolbar
      :xray-enabled="xrayEnabled"
      :scenario="scenario"
      @toggle-xray="viewport?.setPartitionXRay(!xrayEnabled)"
      @select-scenario="selectScenario"
      @reset="resetSimulation"
    />
    <FloorSwitcher
      :active-floor="activeFloor"
      :floor-levels="floorLevels"
      :alert-count="alertZoneIds.length"
      :alert-level="topAlertLevel"
      @lock-alert="lockOntoAlert"
      @select-floor="viewport?.toggleFloor($event)"
      @select-overview="viewport?.showOverview()"
    />
    <SideDock
      :tabs="dockTabs"
      :active-tab="dockTab"
      :open="dockOpen"
      @select-tab="dockTab = $event"
      @toggle="dockOpen = !dockOpen"
    >
      <EquipmentList
        v-show="dockTab === 'equipment'"
        :snapshots="snapshots"
        :selected-id="selectedEquipmentId"
        @select="selectEquipment"
      />
      <CopilotPanel
        v-show="dockTab === 'copilot'"
        :diagnoses="diagnoses"
        :diagnosing="diagnosing"
        :answers="answers"
        :pending-question="pendingQuestion"
        :preset-questions="COPILOT_PRESET_QUESTIONS"
        @ask="askCopilot"
        @focus-diagnosis="applyCopilotFocus"
        @focus-answer="applyCopilotFocus"
      />
    </SideDock>
    <div
      class="pointer-events-none absolute bottom-20 left-4 flex flex-col items-start gap-3 lg:bottom-4 lg:flex-row lg:items-end"
    >
      <CctvPanel
        v-if="clipEvent"
        ref="cctvPanel"
        :event="clipEvent"
        :loading="clip === null"
        :camera-level="clipCameraLevel"
        :timeline="reviewState"
        :markers="clipMarkers"
        :boxes="cctvBoxes"
        :media-src="clip?.mediaSrc ?? null"
        @toggle-play="toggleReviewPlayback"
        @seek="reviewPlayer.seek($event)"
        @restart="restartClip"
        @close="closeClip"
      />
      <LinkageLog :entries="logEntries" :opened-entry-id="openedLogEntryId" @replay="openClip" />
    </div>
    <EquipmentDrawer
      :snapshot="selectedSnapshot"
      @close="closeDrawer"
      @inject="injectStatus"
      @open-camera="requestLinkedCamera"
    />
    <p
      v-if="loadError"
      class="absolute inset-x-4 top-1/2 mx-auto max-w-md -translate-y-1/2 rounded border border-red-500/60 bg-red-950/80 p-4 text-sm text-red-200"
      role="alert"
    >
      3D 場景初始化失敗：{{ loadError }}
    </p>
  </main>
</template>
