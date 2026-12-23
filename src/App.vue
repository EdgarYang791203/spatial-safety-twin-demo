<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef } from 'vue';
import { createMockEquipmentAdapter } from './adapters/mockEquipmentAdapter';
import { type ZoneLinkage, deriveZoneLinkages } from './adapters/zoneLinkage';
import EquipmentDrawer from './components/EquipmentDrawer.vue';
import EquipmentList from './components/EquipmentList.vue';
import EquipmentTooltip from './components/EquipmentTooltip.vue';
import FloorSwitcher from './components/FloorSwitcher.vue';
import LinkageLog, { type LinkageLogEntry } from './components/LinkageLog.vue';
import SimulationToolbar from './components/SimulationToolbar.vue';
import TwinViewport from './components/TwinViewport.vue';
import WarRoomHud from './components/WarRoomHud.vue';
import type { EquipmentHover, RendererBackendKind } from './scene/twinEngine';
import type {
  AlertLevel,
  EquipmentSnapshot,
  EquipmentStatus,
  FloorId,
  SimulationScenario,
} from './types/twin';

const LOG_LIMIT = 5;
const ALERT_LEVEL_LABEL: Record<AlertLevel, string> = {
  normal: '恢復正常',
  warning: '預警',
  critical: '告警',
};

const equipmentAdapter = createMockEquipmentAdapter();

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

const snapshotById = computed(() => new Map(snapshots.value.map((item) => [item.equipmentId, item])));
const selectedSnapshot = computed(() =>
  selectedEquipmentId.value ? (snapshotById.value.get(selectedEquipmentId.value) ?? null) : null,
);
const hoveredSnapshot = computed(() =>
  equipmentHover.value ? (snapshotById.value.get(equipmentHover.value.equipmentId) ?? null) : null,
);

let nextLogId = 1;
let activeZoneLinkages = new Map<string, ZoneLinkage>();
let unsubscribeEquipment: (() => void) | null = null;

const appendLog = (level: AlertLevel, text: string) => {
  const time = new Date().toLocaleTimeString('zh-TW', { hour12: false });
  logEntries.value = [{ id: nextLogId++, time, level, text }, ...logEntries.value].slice(0, LOG_LIMIT);
};

const syncZoneLinkages = (items: readonly EquipmentSnapshot[]) => {
  const nextLinkages = deriveZoneLinkages(items);
  for (const [zoneId, linkage] of nextLinkages) {
    if (activeZoneLinkages.get(zoneId)?.level === linkage.level) continue;
    viewport.value?.setZoneStatus(zoneId, linkage.level);
    appendLog(
      linkage.level,
      `${linkage.equipmentId} → ${zoneId} ${ALERT_LEVEL_LABEL[linkage.level]}，關聯 ${linkage.linkedCameraId}`,
    );
  }
  for (const zoneId of activeZoneLinkages.keys()) {
    if (nextLinkages.has(zoneId)) continue;
    viewport.value?.setZoneStatus(zoneId, 'normal');
    appendLog('normal', `${zoneId} ${ALERT_LEVEL_LABEL.normal}`);
  }
  activeZoneLinkages = nextLinkages;
};

const handleEquipmentUpdate = (items: EquipmentSnapshot[]) => {
  snapshots.value = items;
  viewport.value?.setEquipmentSnapshots(items);
  syncZoneLinkages(items);
};

const handleEngineReady = (readyBackend: RendererBackendKind) => {
  backend.value = readyBackend;
  viewport.value?.setEquipmentSnapshots(snapshots.value);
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
};

const requestLinkedCamera = (cameraId: string) => {
  appendLog('normal', `已請求切換至 ${cameraId} 畫面（監控圖層就緒後自動串接）`);
};

onMounted(() => {
  unsubscribeEquipment = equipmentAdapter.subscribe(handleEquipmentUpdate);
});

onBeforeUnmount(() => {
  unsubscribeEquipment?.();
  unsubscribeEquipment = null;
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
      @select-floor="viewport?.toggleFloor($event)"
      @select-overview="viewport?.showOverview()"
    />
    <EquipmentList :snapshots="snapshots" :selected-id="selectedEquipmentId" @select="selectEquipment" />
    <LinkageLog :entries="logEntries" />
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
