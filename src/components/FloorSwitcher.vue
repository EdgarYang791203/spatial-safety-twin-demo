<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import type { FloorId } from '../types/twin';

defineProps<{ activeFloor: FloorId | null }>();

const emit = defineEmits<{
  selectFloor: [floorId: FloorId];
  selectOverview: [];
}>();

const FLOORS_TOP_DOWN: readonly FloorId[] = ['4F', '3F', '2F', '1F'];
const OVERVIEW_KEY = '0';
const FLOOR_BY_KEY: Record<string, FloorId> = { '1': '1F', '2': '2F', '3': '3F', '4': '4F' };

const handleKeydown = (event: KeyboardEvent) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === OVERVIEW_KEY) {
    emit('selectOverview');
    return;
  }
  const floorId = FLOOR_BY_KEY[event.key];
  if (floorId) emit('selectFloor', floorId);
};

onMounted(() => window.addEventListener('keydown', handleKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', handleKeydown));
</script>

<template>
  <nav
    class="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2 rounded-lg border border-slate-700/70 bg-slate-900/80 p-2 backdrop-blur lg:bottom-auto lg:left-4 lg:top-1/2 lg:-translate-y-1/2 lg:translate-x-0 lg:flex-col"
    aria-label="視角切換"
  >
    <button
      type="button"
      class="rounded px-3 py-2 text-sm font-medium transition-colors"
      :class="
        activeFloor === null
          ? 'bg-teal-400 text-slate-950'
          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
      "
      :aria-pressed="activeFloor === null"
      @click="emit('selectOverview')"
    >
      全棟鳥瞰
    </button>
    <button
      v-for="floorId in FLOORS_TOP_DOWN"
      :key="floorId"
      type="button"
      class="min-w-12 rounded px-3 py-2 text-sm font-medium transition-colors"
      :class="
        activeFloor === floorId
          ? 'bg-teal-400 text-slate-950'
          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
      "
      :aria-pressed="activeFloor === floorId"
      @click="emit('selectFloor', floorId)"
    >
      {{ floorId }}
    </button>
  </nav>
</template>
