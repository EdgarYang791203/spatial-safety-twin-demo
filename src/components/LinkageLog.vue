<script setup lang="ts">
import type { AlertLevel } from '../types/twin';

export interface LinkageLogEntry {
  id: number;
  time: string;
  level: AlertLevel;
  text: string;
}

defineProps<{ entries: readonly LinkageLogEntry[] }>();

const LEVEL_TEXT_CLASS: Record<AlertLevel, string> = {
  normal: 'text-teal-300',
  warning: 'text-amber-300',
  critical: 'text-red-400',
};
</script>

<template>
  <aside
    v-if="entries.length > 0"
    class="absolute bottom-4 left-4 hidden w-96 rounded-lg border border-slate-700/70 bg-slate-900/80 p-3 text-xs backdrop-blur lg:block"
    aria-label="連動事件紀錄"
  >
    <h2 class="pb-1 font-semibold tracking-wide text-slate-400">連動事件紀錄（模擬）</h2>
    <ol class="space-y-1">
      <li v-for="entry in entries" :key="entry.id" class="flex gap-2">
        <time class="shrink-0 font-mono text-slate-500">{{ entry.time }}</time>
        <span :class="LEVEL_TEXT_CLASS[entry.level]">{{ entry.text }}</span>
      </li>
    </ol>
  </aside>
</template>
