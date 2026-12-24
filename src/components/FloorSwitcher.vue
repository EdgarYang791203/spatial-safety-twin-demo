<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import type { AlertLevel, FloorId } from '../types/twin';

defineProps<{
  activeFloor: FloorId | null;
  floorLevels: Readonly<Partial<Record<FloorId, AlertLevel>>>;
  alertCount: number;
  alertLevel: AlertLevel;
}>();

const ALERT_LOCK_CLASS: Record<AlertLevel, string> = {
  normal: 'cursor-not-allowed bg-slate-800 text-slate-500',
  warning: 'bg-amber-400 text-slate-950 hover:bg-amber-300',
  critical: 'bg-red-500 text-white hover:bg-red-400',
};

const ALERT_DOT_CLASS: Record<AlertLevel, string> = {
  normal: 'hidden',
  warning: 'bg-amber-400',
  critical: 'animate-pulse bg-red-500',
};

const emit = defineEmits<{
  selectFloor: [floorId: FloorId];
  selectOverview: [];
  lockAlert: [];
}>();

const FLOORS_TOP_DOWN: readonly FloorId[] = ['4F', '3F', '2F', '1F'];
const OVERVIEW_KEY = '0';
const ALERT_LOCK_KEY = 'l';
const KEY_HINT_CLASS = 'ml-1.5 hidden font-mono text-[10px] opacity-60 lg:inline';
const FLOOR_BY_KEY: Record<string, FloorId> = { '1': '1F', '2': '2F', '3': '3F', '4': '4F' };

const handleKeydown = (event: KeyboardEvent) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === OVERVIEW_KEY) {
    emit('selectOverview');
    return;
  }
  if (event.key.toLowerCase() === ALERT_LOCK_KEY) {
    emit('lockAlert');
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
    class="absolute bottom-4 left-1/2 flex w-max -translate-x-1/2 gap-2 whitespace-nowrap rounded-lg border border-slate-700/70 bg-slate-900/80 p-2 backdrop-blur lg:bottom-auto lg:left-4 lg:top-28 lg:translate-x-0 lg:flex-col"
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
      全棟鳥瞰<span :class="KEY_HINT_CLASS">0</span>
    </button>
    <button
      v-for="floorId in FLOORS_TOP_DOWN"
      :key="floorId"
      type="button"
      class="relative min-w-12 rounded px-3 py-2 text-sm font-medium transition-colors"
      :class="
        activeFloor === floorId
          ? 'bg-teal-400 text-slate-950'
          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
      "
      :aria-pressed="activeFloor === floorId"
      @click="emit('selectFloor', floorId)"
    >
      {{ floorId }}<span :class="KEY_HINT_CLASS">{{ floorId[0] }}</span>
      <span
        class="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full ring-2 ring-slate-900"
        :class="ALERT_DOT_CLASS[floorLevels[floorId] ?? 'normal']"
      />
    </button>
    <button
      type="button"
      class="rounded px-3 py-2 text-sm font-medium transition-colors"
      :class="ALERT_LOCK_CLASS[alertCount > 0 ? alertLevel : 'normal']"
      :disabled="alertCount === 0"
      @click="emit('lockAlert')"
    >
      告警鎖定<span v-if="alertCount > 0" class="ml-1 font-mono">{{ alertCount }}</span
      ><span :class="KEY_HINT_CLASS">L</span>
    </button>
  </nav>
</template>
