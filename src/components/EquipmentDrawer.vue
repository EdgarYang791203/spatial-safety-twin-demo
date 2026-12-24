<script setup lang="ts">
import type { EquipmentCategory, EquipmentMetric, EquipmentSnapshot, EquipmentStatus } from '../types/twin';
import EquipmentStatusBadge from './EquipmentStatusBadge.vue';

defineProps<{ snapshot: EquipmentSnapshot | null }>();

const emit = defineEmits<{
  close: [];
  inject: [status: EquipmentStatus];
  openCamera: [cameraId: string];
}>();

const INJECTION_OPTIONS: readonly { status: EquipmentStatus; label: string; buttonClass: string }[] = [
  { status: 'warning', label: '模擬過熱', buttonClass: 'border-amber-400/60 text-amber-300 hover:bg-amber-400/10' },
  { status: 'fault', label: '強制故障', buttonClass: 'border-red-400/60 text-red-300 hover:bg-red-400/10' },
  { status: 'maintenance', label: '標記檢修', buttonClass: 'border-violet-400/60 text-violet-300 hover:bg-violet-400/10' },
  { status: 'running', label: '恢復正常', buttonClass: 'border-emerald-400/60 text-emerald-300 hover:bg-emerald-400/10' },
];

const SENSOR_WARNING_LABEL = '模擬濃度偏高';

const injectionLabel = (option: { status: EquipmentStatus; label: string }, category: EquipmentCategory) =>
  option.status === 'warning' && category === 'sensor' ? SENSOR_WARNING_LABEL : option.label;

const SPARKLINE_WIDTH = 120;
const SPARKLINE_HEIGHT = 28;
const SPARKLINE_PADDING = 2;

const sparklinePoints = (history: readonly number[]) => {
  if (history.length < 2) return '';
  const min = Math.min(...history);
  const max = Math.max(...history);
  const range = max - min || 1;
  const drawableHeight = SPARKLINE_HEIGHT - SPARKLINE_PADDING * 2;
  return history
    .map((value, index) => {
      const x = (index / (history.length - 1)) * SPARKLINE_WIDTH;
      const y = SPARKLINE_PADDING + (1 - (value - min) / range) * drawableHeight;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
};

const metricValueClass = (metric: EquipmentMetric) => {
  if (metric.faultThreshold !== undefined && metric.value >= metric.faultThreshold) return 'text-red-400';
  if (metric.warnThreshold !== undefined && metric.value >= metric.warnThreshold) return 'text-amber-300';
  return 'text-slate-100';
};

const formatTime = (iso: string) => new Date(iso).toLocaleTimeString('zh-TW', { hour12: false });
</script>

<template>
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="translate-x-full opacity-0"
    leave-active-class="transition duration-150 ease-in"
    leave-to-class="translate-x-full opacity-0"
  >
    <aside
      v-if="snapshot"
      class="absolute inset-y-0 right-0 z-20 flex w-[min(22rem,92vw)] flex-col gap-4 scrollbar-slim overflow-y-auto border-l border-slate-700 bg-slate-900/95 p-4 backdrop-blur"
      aria-label="機具詳情"
    >
      <header class="flex items-start justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold text-slate-100">{{ snapshot.name }}</h2>
          <p class="font-mono text-xs text-slate-400">{{ snapshot.equipmentId }}</p>
        </div>
        <button
          type="button"
          class="rounded px-2 py-1 text-sm text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          aria-label="關閉機具詳情"
          @click="emit('close')"
        >
          ✕
        </button>
      </header>

      <div class="flex items-center justify-between">
        <EquipmentStatusBadge :status="snapshot.status" />
        <p class="text-xs text-slate-400">
          健康分數
          <span class="ml-1 text-base font-semibold text-slate-100">{{ snapshot.healthScore }}</span>
        </p>
      </div>

      <dl class="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <dt class="text-slate-500">樓層</dt>
        <dd class="text-right text-slate-200">{{ snapshot.floorId }}</dd>
        <dt class="text-slate-500">所屬區域</dt>
        <dd class="text-right font-mono text-slate-200">{{ snapshot.zoneId }}</dd>
        <dt class="text-slate-500">更新時間</dt>
        <dd class="text-right text-slate-200">{{ formatTime(snapshot.updatedAt) }}</dd>
      </dl>

      <section
        v-if="snapshot.activeAlarm"
        class="rounded border p-3 text-xs"
        :class="
          snapshot.activeAlarm.severity === 'critical'
            ? 'border-red-500/60 bg-red-950/50 text-red-200'
            : 'border-amber-400/60 bg-amber-950/40 text-amber-200'
        "
        role="alert"
      >
        <p class="font-mono font-semibold">{{ snapshot.activeAlarm.code }}</p>
        <p class="mt-1">{{ snapshot.activeAlarm.message }}</p>
        <p class="mt-1 opacity-70">發生時間 {{ formatTime(snapshot.activeAlarm.since) }}</p>
      </section>

      <section aria-label="即時指標">
        <h3 class="pb-2 text-xs font-semibold tracking-wide text-slate-400">即時指標</h3>
        <ul class="space-y-2">
          <li
            v-for="metric in snapshot.metrics"
            :key="metric.key"
            class="flex items-center justify-between gap-3 rounded border border-slate-700/70 bg-slate-800/50 px-3 py-2"
          >
            <div>
              <p class="text-xs text-slate-400">{{ metric.label }}</p>
              <p class="text-base font-semibold" :class="metricValueClass(metric)">
                {{ metric.value }}<span class="ml-1 text-xs font-normal text-slate-400">{{ metric.unit }}</span>
              </p>
            </div>
            <svg
              :viewBox="`0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}`"
              class="h-7 w-28 shrink-0"
              role="img"
              :aria-label="`${metric.label}近期趨勢`"
            >
              <polyline
                :points="sparklinePoints(metric.history)"
                fill="none"
                stroke="#5eead4"
                stroke-width="1.5"
                stroke-linejoin="round"
                stroke-linecap="round"
              />
            </svg>
          </li>
        </ul>
      </section>

      <button
        type="button"
        class="rounded border border-sky-400/60 px-3 py-2 text-sm font-medium text-sky-300 transition-colors hover:bg-sky-400/10"
        @click="emit('openCamera', snapshot.linkedCameraId)"
      >
        查看關聯攝影機 {{ snapshot.linkedCameraId }}
      </button>

      <section aria-label="手動故障注入">
        <h3 class="pb-2 text-xs font-semibold tracking-wide text-slate-400">手動故障注入（模擬）</h3>
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="option in INJECTION_OPTIONS"
            :key="option.status"
            type="button"
            class="rounded border px-3 py-2 text-sm font-medium transition-colors"
            :class="option.buttonClass"
            @click="emit('inject', option.status)"
          >
            {{ injectionLabel(option, snapshot.category) }}
          </button>
        </div>
      </section>
    </aside>
  </Transition>
</template>
