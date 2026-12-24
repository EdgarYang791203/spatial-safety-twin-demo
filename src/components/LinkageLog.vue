<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import type { AlertLevel } from '../types/twin';

export interface LinkageLogEntry {
  id: number;
  time: string;
  level: AlertLevel;
  text: string;
  eventId?: string;
}

const props = defineProps<{ entries: readonly LinkageLogEntry[]; openedEntryId: number | null }>();

const emit = defineEmits<{ replay: [entry: LinkageLogEntry] }>();

const heldEntries = shallowRef<readonly LinkageLogEntry[] | null>(null);
const list = ref<HTMLOListElement | null>(null);

const shownEntries = computed(() => heldEntries.value ?? props.entries);
const waitingCount = computed(() => {
  const newestShownId = shownEntries.value[0]?.id ?? 0;
  return props.entries.filter((entry) => entry.id > newestShownId).length;
});

const holdList = () => {
  heldEntries.value ??= props.entries;
};

const releaseList = () => {
  heldEntries.value = null;
};

const showNewest = () => {
  releaseList();
  list.value?.scrollTo({ top: 0 });
};

const LEVEL_TEXT_CLASS: Record<AlertLevel, string> = {
  normal: 'text-teal-300',
  warning: 'text-amber-300',
  critical: 'text-red-400',
};
</script>

<template>
  <aside
    v-if="entries.length > 0"
    class="pointer-events-auto w-[min(24rem,calc(100vw-2rem))] rounded-lg border border-slate-700/70 bg-slate-900/80 p-3 text-xs backdrop-blur"
    aria-label="連動事件紀錄"
  >
    <h2 class="flex items-center justify-between pb-1 font-semibold tracking-wide text-slate-400">
      <span>事件紀錄（模擬）· {{ entries.length }} 筆</span>
      <button
        v-if="waitingCount > 0"
        type="button"
        class="rounded bg-sky-400/20 px-1.5 font-medium text-sky-300 hover:bg-sky-400/30"
        @click="showNewest"
      >
        {{ waitingCount }} 筆新事件
      </button>
    </h2>
    <ol
      ref="list"
      class="scrollbar-slim max-h-44 space-y-1 overflow-y-auto pr-2"
      @pointerenter="holdList"
      @pointerleave="releaseList"
    >
      <li v-for="entry in shownEntries" :key="entry.id" class="flex gap-2">
        <time class="shrink-0 font-mono text-slate-500">{{ entry.time }}</time>
        <span class="min-w-0 flex-1" :class="LEVEL_TEXT_CLASS[entry.level]">{{ entry.text }}</span>
        <button
          v-if="entry.eventId"
          type="button"
          class="shrink-0 self-start rounded border border-sky-400/60 px-1.5 transition-colors"
          :class="
            entry.id === openedEntryId ? 'bg-sky-400 text-slate-950' : 'text-sky-300 hover:bg-sky-400/10'
          "
          @click="emit('replay', entry)"
        >
          定位回放
        </button>
      </li>
    </ol>
  </aside>
</template>
