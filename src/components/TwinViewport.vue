<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue';
import {
  type EquipmentHover,
  type RendererBackendKind,
  type TwinEngine,
  createTwinEngine,
} from '../scene/twinEngine';
import type {
  AlertLevel,
  CctvReviewState,
  EquipmentSnapshot,
  FloorId,
  TrackedActor,
} from '../types/twin';

const emit = defineEmits<{
  activeFloorChange: [floorId: FloorId | null];
  partitionXRayChange: [enabled: boolean];
  equipmentHover: [hover: EquipmentHover | null];
  equipmentPicked: [equipmentId: string];
  cameraPicked: [cameraId: string];
  ready: [backend: RendererBackendKind];
  failed: [message: string];
}>();

const canvas = useTemplateRef<HTMLCanvasElement>('canvas');
const engine = shallowRef<TwinEngine | null>(null);
let isUnmounted = false;

onMounted(async () => {
  if (!canvas.value) return;
  try {
    const createdEngine = await createTwinEngine(canvas.value);
    if (isUnmounted) {
      createdEngine.dispose();
      return;
    }
    engine.value = createdEngine;
    createdEngine.onActiveFloorChange((floorId) => emit('activeFloorChange', floorId));
    createdEngine.onPartitionXRayChange((enabled) => emit('partitionXRayChange', enabled));
    createdEngine.onEquipmentHover((hover) => emit('equipmentHover', hover));
    createdEngine.onEquipmentPicked((equipmentId) => emit('equipmentPicked', equipmentId));
    createdEngine.onCameraPicked((cameraId) => emit('cameraPicked', cameraId));
    emit('ready', createdEngine.backend);
  } catch (error) {
    emit('failed', error instanceof Error ? error.message : String(error));
  }
});

onBeforeUnmount(() => {
  isUnmounted = true;
  engine.value?.dispose();
  engine.value = null;
});

defineExpose({
  toggleFloor: (floorId: FloorId) => engine.value?.toggleFloor(floorId),
  showOverview: () => engine.value?.showOverview(),
  setPartitionXRay: (enabled: boolean) => engine.value?.setPartitionXRay(enabled),
  setEquipmentSnapshots: (snapshots: readonly EquipmentSnapshot[]) =>
    engine.value?.setEquipmentSnapshots(snapshots),
  focusEquipment: (equipmentId: string) => engine.value?.focusEquipment(equipmentId),
  clearEquipmentSelection: () => engine.value?.clearEquipmentSelection(),
  setZoneStatus: (zoneId: string, level: AlertLevel) => engine.value?.setZoneStatus(zoneId, level),
  setCameraStatus: (cameraId: string, level: AlertLevel) => engine.value?.setCameraStatus(cameraId, level),
  selectCamera: (cameraId: string | null) => engine.value?.selectCamera(cameraId),
  focusCamera: (cameraId: string) => engine.value?.focusCamera(cameraId),
  focusZone: (zoneId: string) => engine.value?.focusZone(zoneId),
  setTrackedActors: (actors: readonly TrackedActor[]) => engine.value?.setTrackedActors(actors),
  setCctvView: (cameraId: string | null, frame: HTMLElement | null) =>
    engine.value?.setCctvView(cameraId, frame),
  setCctvReview: (review: CctvReviewState | null) => engine.value?.setCctvReview(review),
  cctvTrackingBoxes: () => engine.value?.cctvTrackingBoxes() ?? [],
});
</script>

<template>
  <canvas ref="canvas" class="block h-full w-full touch-none" />
</template>
