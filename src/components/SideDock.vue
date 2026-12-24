<script setup lang="ts" generic="TabId extends string">
import type { AlertLevel } from '../types/twin';

defineProps<{
  tabs: readonly { id: TabId; label: string; badge?: number; badgeLevel?: AlertLevel }[];
  activeTab: TabId;
  open: boolean;
}>();

const emit = defineEmits<{ selectTab: [tabId: TabId]; toggle: [] }>();

const BADGE_CLASS: Record<AlertLevel, string> = {
  normal: 'bg-teal-400 text-slate-950',
  warning: 'bg-amber-400 text-slate-950',
  critical: 'animate-pulse bg-red-500 text-white',
};
</script>

<template>
  <button
    type="button"
    class="absolute right-4 top-44 rounded-lg border border-slate-700/70 px-3 py-1.5 text-xs font-semibold backdrop-blur transition-colors lg:hidden"
    :class="open ? 'bg-slate-200 text-slate-950' : 'bg-slate-900/85 text-slate-200'"
    :aria-expanded="open"
    @click="emit('toggle')"
  >
    資訊面板
  </button>
  <aside
    class="absolute right-4 top-56 max-h-[calc(100%-20rem)] w-80 flex-col rounded-lg border border-slate-700/70 bg-slate-900/85 backdrop-blur lg:top-44 lg:flex lg:max-h-[calc(100%-18rem)] xl:top-24 xl:max-h-[calc(100%-13rem)]"
    :class="open ? 'flex' : 'hidden'"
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
