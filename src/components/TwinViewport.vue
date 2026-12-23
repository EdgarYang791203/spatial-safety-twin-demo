<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue';
import { type RendererBackendKind, type TwinEngine, createTwinEngine } from '../scene/twinEngine';
import type { FloorId } from '../types/twin';

const emit = defineEmits<{
  activeFloorChange: [floorId: FloorId | null];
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
});
</script>

<template>
  <canvas ref="canvas" class="block h-full w-full touch-none" />
</template>
