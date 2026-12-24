<script setup lang="ts">
import type { AlertLevel } from '../types/twin';

export interface LinkageLogEntry {
  id: number;
  time: string;
  level: AlertLevel;
  text: string;
  eventId?: string;
}

defineProps<{ entries: readonly LinkageLogEntry[]; openedEventId: string | null }>();

const emit = defineEmits<{ replay: [eventId: string] }>();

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
    <h2 class="pb-1 font-semibold tracking-wide text-slate-400">事件紀錄（模擬）</h2>
    <ol class="space-y-1">
      <li v-for="entry in entries" :key="entry.id" class="flex gap-2">
        <time class="shrink-0 font-mono text-slate-500">{{ entry.time }}</time>
        <span class="min-w-0 flex-1" :class="LEVEL_TEXT_CLASS[entry.level]">{{ entry.text }}</span>
        <button
          v-if="entry.eventId"
          type="button"
          class="shrink-0 self-start rounded border border-sky-400/60 px-1.5 transition-colors"
          :class="
            entry.eventId === openedEventId ? 'bg-sky-400 text-slate-950' : 'text-sky-300 hover:bg-sky-400/10'
          "
          @click="emit('replay', entry.eventId)"
        >
          定位回放
        </button>
      </li>
    </ol>
  </aside>
</template>
