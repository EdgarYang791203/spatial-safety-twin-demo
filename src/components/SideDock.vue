<script setup lang="ts" generic="TabId extends string">
import type { AlertLevel } from '../types/twin';

defineProps<{
  tabs: readonly { id: TabId; label: string; badge?: number; badgeLevel?: AlertLevel }[];
  activeTab: TabId;
}>();

const emit = defineEmits<{ selectTab: [tabId: TabId] }>();

const BADGE_CLASS: Record<AlertLevel, string> = {
  normal: 'bg-teal-400 text-slate-950',
  warning: 'bg-amber-400 text-slate-950',
  critical: 'animate-pulse bg-red-500 text-white',
};
</script>

<template>
  <aside
    class="absolute right-4 top-24 hidden max-h-[calc(100%-13rem)] w-80 flex-col rounded-lg border border-slate-700/70 bg-slate-900/85 backdrop-blur lg:flex"
    aria-label="資訊面板"
  >
    <div class="flex shrink-0 gap-1 border-b border-slate-700/70 p-1.5" role="tablist">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        role="tab"
        class="flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-semibold tracking-wide transition-colors"
        :class="activeTab === tab.id ? 'bg-slate-700 text-slate-50' : 'text-slate-400 hover:bg-slate-800'"
        :aria-selected="activeTab === tab.id"
        @click="emit('selectTab', tab.id)"
      >
        {{ tab.label }}
        <span
          v-if="tab.badge"
          class="min-w-4 rounded-full px-1 text-center text-[10px] leading-4"
          :class="BADGE_CLASS[tab.badgeLevel ?? 'normal']"
        >
          {{ tab.badge }}
        </span>
      </button>
    </div>
    <slot />
  </aside>
</template>
