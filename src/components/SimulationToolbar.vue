<script setup lang="ts">
import type { SimulationScenario } from '../types/twin';

defineProps<{
  xrayEnabled: boolean;
  scenario: SimulationScenario;
}>();

const emit = defineEmits<{
  toggleXray: [];
  selectScenario: [scenario: SimulationScenario];
  reset: [];
}>();

const SCENARIO_OPTIONS: readonly { id: SimulationScenario; label: string }[] = [
  { id: 'normal', label: '正常運轉' },
  { id: 'peak', label: '高負載' },
  { id: 'fault_drill', label: '異常演練' },
];
</script>

<template>
  <section
    class="absolute left-1/2 top-28 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-lg border border-slate-700/70 bg-slate-900/80 p-2 text-sm backdrop-blur xl:top-4"
    aria-label="Simulated Stream 工具列"
  >
    <button
      type="button"
      class="rounded px-3 py-1.5 font-medium transition-colors"
      :class="xrayEnabled ? 'bg-sky-400 text-slate-950' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'"
      :aria-pressed="xrayEnabled"
      @click="emit('toggleXray')"
    >
      隔間透視（X-Ray）
    </button>
    <span class="hidden h-6 w-px bg-slate-700 sm:block" />
    <button
      v-for="option in SCENARIO_OPTIONS"
      :key="option.id"
      type="button"
      class="rounded px-3 py-1.5 font-medium transition-colors"
      :class="
        scenario === option.id
          ? 'bg-teal-400 text-slate-950'
          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
      "
      :aria-pressed="scenario === option.id"
      @click="emit('selectScenario', option.id)"
    >
      {{ option.label }}
    </button>
    <button
      type="button"
      class="rounded border border-slate-600 px-3 py-1.5 font-medium text-slate-300 transition-colors hover:bg-slate-800"
      @click="emit('reset')"
    >
      重設
    </button>
  </section>
</template>
