<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef } from 'vue';
import { collectLevels, createAlertBoard, highestAlertLevel } from './adapters/alertBoard';
import type { TimelineState } from './adapters/eventSource';
import { CCTV_MEDIA_SOURCES, trackingBoxesAt } from './adapters/mockCctvTracks';
import { createMockEquipmentAdapter } from './adapters/mockEquipmentAdapter';
import { createMockTimelinePlayer } from './adapters/mockTimelineAdapter';
import { type ZoneLinkage, deriveZoneLinkages } from './adapters/zoneLinkage';
import CctvPanel, { type CctvTimelineMarker } from './components/CctvPanel.vue';
import EquipmentDrawer from './components/EquipmentDrawer.vue';
import EquipmentList from './components/EquipmentList.vue';
import EquipmentTooltip from './components/EquipmentTooltip.vue';
import FloorSwitcher from './components/FloorSwitcher.vue';
import LinkageLog, { type LinkageLogEntry } from './components/LinkageLog.vue';
import SimulationToolbar from './components/SimulationToolbar.vue';
import TwinViewport from './components/TwinViewport.vue';
import WarRoomHud from './components/WarRoomHud.vue';
import { SAFETY_CAMERAS, SAFETY_ZONES } from './scene/safetyPlacement';
import type { EquipmentHover, RendererBackendKind } from './scene/twinEngine';
import type {
  AgentEvent,
  AlertLevel,
  EquipmentSnapshot,
  EquipmentStatus,
  FloorId,
  SimulationScenario,
} from './types/twin';

const LOG_LIMIT = 6;
const EQUIPMENT_SOURCE = 'equipment';
const TIMELINE_SOURCE = 'timeline';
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
const floorByZoneId = new Map(SAFETY_ZONES.map((zone) => [zone.zoneId, zone.floorId]));
const cameraOptions = SAFETY_CAMERAS.map(({ cameraId, label }) => ({ cameraId, label }));
const timelineMarkers: CctvTimelineMarker[] = timelinePlayer.events.map(({ atSec, event }) => ({
  eventId: event.id,
  atSec,
  level: event.level,
  summary: event.summary,
}));
const initialCameraId = timelinePlayer.events[0]?.event.sourceCameraId ?? cameraOptions[0]?.cameraId ?? '';

const viewport = useTemplateRef('viewport');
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
const selectedCameraId = ref(initialCameraId);
const zoneLevels = ref<Record<string, AlertLevel>>({});
const cameraLevels = ref<Record<string, AlertLevel>>({});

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
const cctvBoxes = computed(() => trackingBoxesAt(selectedCameraId.value, timelineState.value.currentSec));
const replayRangeSec = computed(() => {
  const replayed = timelinePlayer.events.find(
    (entry) => entry.event.id === timelineState.value.replayEventId,
  );
  return replayed ? replayed.event.clipRangeSec : null;
});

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

const selectCamera = (cameraId: string) => {
  selectedCameraId.value = cameraId;
  viewport.value?.selectCamera(cameraId);
};

const focusCamera = (cameraId: string) => {
  selectedCameraId.value = cameraId;
  viewport.value?.focusCamera(cameraId);
};

const handleTimelineState = (state: TimelineState) => {
  timelineState.value = state;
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
  if (event.level !== 'normal') selectCamera(event.sourceCameraId);
};

const replayEvent = (eventId: string) => {
  const entry = timelinePlayer.events.find((candidate) => candidate.event.id === eventId);
  if (!entry) return;
  timelinePlayer.replayClip(eventId);
  selectCamera(entry.event.sourceCameraId);
  viewport.value?.focusZone(entry.event.targetZoneId);
};

const toggleTimelinePlayback = () => {
  if (timelineState.value.playing) timelinePlayer.pause();
  else timelinePlayer.play();
};

const handleEquipmentUpdate = (items: EquipmentSnapshot[]) => {
  snapshots.value = items;
  viewport.value?.setEquipmentSnapshots(items);
  syncZoneLinkages(items);
};

const handleEngineReady = (readyBackend: RendererBackendKind) => {
  backend.value = readyBackend;
  viewport.value?.setEquipmentSnapshots(snapshots.value);
  zoneBoard.forEach((zoneId, level) => viewport.value?.setZoneStatus(zoneId, level));
  cameraBoard.forEach((cameraId, level) => viewport.value?.setCameraStatus(cameraId, level));
  viewport.value?.selectCamera(selectedCameraId.value);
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

const selectScenario = (mode: SimulationScenario) => {
  scenario.value = mode;
  equipmentAdapter.setScenario(mode);
};

const resetSimulation = () => {
  scenario.value = 'normal';
  equipmentAdapter.resetSimulation();
  timelinePlayer.restart();
};

const requestLinkedCamera = (cameraId: string) => {
  focusCamera(cameraId);
  appendLog('normal', `已切換至關聯攝影機 ${cameraId} 畫面`);
};

onMounted(() => {
  unsubscribeEquipment = equipmentAdapter.subscribe(handleEquipmentUpdate);
  unsubscribeTimelineEvents = timelinePlayer.onEventTriggered(handleTimelineEvent);
  unsubscribeTimeline = timelinePlayer.subscribe(handleTimelineState);
});

onBeforeUnmount(() => {
  unsubscribeEquipment?.();
  unsubscribeEquipment = null;
  unsubscribeTimeline?.();
  unsubscribeTimeline = null;
  unsubscribeTimelineEvents?.();
  unsubscribeTimelineEvents = null;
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
    <WarRoomHud :active-floor="activeFloor" :backend="backend" />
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
      @select-floor="viewport?.toggleFloor($event)"
      @select-overview="viewport?.showOverview()"
    />
    <EquipmentList :snapshots="snapshots" :selected-id="selectedEquipmentId" @select="selectEquipment" />
    <div class="pointer-events-none absolute bottom-20 left-4 flex items-end gap-3 lg:bottom-4">
      <CctvPanel
        :camera-id="selectedCameraId"
        :camera-options="cameraOptions"
        :camera-level="cameraLevels[selectedCameraId] ?? 'normal'"
        :timeline="timelineState"
        :markers="timelineMarkers"
        :boxes="cctvBoxes"
        :replay-range-sec="replayRangeSec"
        :media-src="CCTV_MEDIA_SOURCES[selectedCameraId] ?? null"
        @select-camera="focusCamera"
        @toggle-play="toggleTimelinePlayback"
        @seek="timelinePlayer.seek($event)"
        @replay="replayEvent"
      />
      <LinkageLog :entries="logEntries" @replay="replayEvent" />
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
