<script setup lang="ts">
import { computed } from 'vue';
import type { RendererBackendKind } from '../scene/twinEngine';
import type { FloorId, SimulationScenario } from '../types/twin';
import { SCENARIO_LABEL } from './scenarioLabels';

const props = defineProps<{
  activeFloor: FloorId | null;
  backend: RendererBackendKind | null;
  scenario: SimulationScenario;
}>();

const BACKEND_LABELS: Record<RendererBackendKind, string> = {
  webgpu: 'WebGPU',
  webgl2: 'WebGL 2（降級）',
};

const backendLabel = computed(() => (props.backend ? BACKEND_LABELS[props.backend] : '初始化中…'));
const viewLabel = computed(() => (props.activeFloor ? `${props.activeFloor} 樓層特寫` : '全棟鳥瞰'));
</script>

<template>
  <header
    class="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-3 p-4"
  >
    <div class="flex flex-col gap-2">
      <span
        class="inline-flex w-fit items-center gap-2 rounded border border-amber-400/60 bg-amber-400/10 px-3 py-1 text-xs font-semibold tracking-wide text-amber-300"
      >
        <span class="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
        Simulated Stream（模擬驗證模式）
      </span>
      <div>
        <h1 class="text-lg font-semibold tracking-wide text-slate-100 md:text-xl">
          HQ Spatial Safety Twin
        </h1>
        <p class="text-xs text-slate-400">多樓層公安監控數位分身 · 提案展示</p>
      </div>
    </div>
    <dl
      class="grid grid-cols-[auto_auto] gap-x-3 gap-y-1 rounded border border-slate-700/70 bg-slate-900/70 px-3 py-2 text-xs backdrop-blur"
    >
      <dt class="text-slate-500">目前視角</dt>
      <dd class="text-right font-medium text-teal-300">{{ viewLabel }}</dd>
      <dt class="text-slate-500">模擬情境</dt>
      <dd class="text-right font-medium text-amber-300">{{ SCENARIO_LABEL[scenario] }}</dd>
      <dt class="text-slate-500">渲染後端</dt>
      <dd class="text-right font-medium text-slate-200">{{ backendLabel }}</dd>
    </dl>
  </header>
</template>
