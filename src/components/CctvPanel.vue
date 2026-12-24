<script setup lang="ts">
import { computed, onMounted, useTemplateRef, watch } from 'vue';
import type { TimelineState } from '../adapters/eventSource';
import type { AgentEvent, AlertLevel, TrackingBox } from '../types/twin';
import { drawCctvFrame } from './cctvFrame';

export interface CctvTimelineMarker {
  eventId: string;
  atSec: number;
  level: AlertLevel;
  summary: string;
}

const props = defineProps<{
  event: AgentEvent;
  loading: boolean;
  cameraLevel: AlertLevel;
  timeline: TimelineState;
  markers: readonly CctvTimelineMarker[];
  boxes: readonly TrackingBox[];
  mediaSrc: string | null;
}>();

const emit = defineEmits<{
  togglePlay: [];
  seek: [sec: number];
  restart: [];
  close: [];
}>();

const FRAME_WIDTH = 480;
const FRAME_HEIGHT = 270;
const VIDEO_RESYNC_TOLERANCE_SEC = 0.5;

const LEVEL_LABEL: Record<AlertLevel, string> = { normal: '正常', warning: '預警', critical: '告警' };
const LEVEL_BADGE_CLASS: Record<AlertLevel, string> = {
  normal: 'border-teal-400/60 text-teal-300',
  warning: 'border-amber-400/60 text-amber-300',
  critical: 'animate-pulse border-red-400/70 text-red-300',
};
const LEVEL_FRAME_CLASS: Record<AlertLevel, string> = {
  normal: 'border-slate-700',
  warning: 'border-amber-400/80',
  critical: 'border-red-500',
};
const LEVEL_MARKER_CLASS: Record<AlertLevel, string> = {
  normal: 'bg-teal-300',
  warning: 'bg-amber-300',
  critical: 'bg-red-400',
};

const canvas = useTemplateRef<HTMLCanvasElement>('canvas');
const video = useTemplateRef<HTMLVideoElement>('video');
const frame = useTemplateRef<HTMLDivElement>('frame');

defineExpose({ frameElement: () => frame.value });

const formatClock = (sec: number) => {
  const whole = Math.floor(sec);
  const minutes = String(Math.floor(whole / 60)).padStart(2, '0');
  const seconds = String(whole % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
};

const clipStartSec = computed(() => props.event.clipRangeSec[0]);
const clipEndSec = computed(() => props.event.clipRangeSec[1]);
const clipLengthSec = computed(() => clipEndSec.value - clipStartSec.value);
const elapsedSec = computed(() =>
  Math.min(Math.max(props.timeline.currentSec - clipStartSec.value, 0), clipLengthSec.value),
);
const clockLabel = computed(() => `${formatClock(elapsedSec.value)} / ${formatClock(clipLengthSec.value)}`);

const markerLeft = (atSec: number) => `${((atSec - clipStartSec.value) / clipLengthSec.value) * 100}%`;

const render = () => {
  if (!canvas.value) return;
  drawCctvFrame(canvas.value, {
    cameraId: props.event.sourceCameraId,
    clockLabel: clockLabel.value,
    timeSec: props.timeline.currentSec,
    boxes: props.loading ? [] : props.boxes,
  });
};

const syncVideo = () => {
  const element = video.value;
  if (!element) return;
  if (Math.abs(element.currentTime - elapsedSec.value) > VIDEO_RESYNC_TOLERANCE_SEC) {
    element.currentTime = elapsedSec.value;
  }
  if (props.timeline.playing && element.paused) void element.play().catch(() => undefined);
  if (!props.timeline.playing && !element.paused) element.pause();
};

onMounted(render);
watch(
  () => [props.event, props.loading, props.timeline, props.boxes, props.mediaSrc],
  () => {
    render();
    syncVideo();
  },
  { flush: 'post' },
);
</script>

<template>
  <section
    class="pointer-events-auto w-72 overflow-hidden rounded-lg border border-slate-700/70 text-xs sm:w-80"
    aria-label="事件切片回放"
  >
    <header class="bg-slate-900/90 p-3 pb-2 backdrop-blur">
      <div class="flex items-center justify-between gap-2">
        <span class="flex min-w-0 items-center gap-2">
          <span class="shrink-0 font-semibold tracking-wide text-slate-400">事件切片</span>
          <span class="truncate font-mono text-slate-100">{{ event.sourceCameraId }}</span>
        </span>
        <span class="flex shrink-0 items-center gap-2">
          <span class="rounded border px-2 py-0.5 font-medium" :class="LEVEL_BADGE_CLASS[cameraLevel]">
            {{ LEVEL_LABEL[cameraLevel] }}
          </span>
          <button
            type="button"
            class="rounded px-1.5 py-0.5 text-slate-400 transition-colors hover:bg-slate-700 hover:text-slate-100"
            aria-label="關閉事件切片"
            @click="emit('close')"
          >
            ✕
          </button>
        </span>
      </div>
      <p class="mt-1 line-clamp-2 text-slate-300">{{ event.summary }}</p>
    </header>

    <div ref="frame" class="relative overflow-hidden border-2" :class="LEVEL_FRAME_CLASS[cameraLevel]">
      <video
        v-if="mediaSrc"
        ref="video"
        :src="mediaSrc"
        class="absolute inset-0 h-full w-full object-cover"
        muted
        playsinline
      />
      <canvas ref="canvas" :width="FRAME_WIDTH" :height="FRAME_HEIGHT" class="relative block w-full" />
      <p
        v-if="loading"
        class="absolute inset-0 flex items-center justify-center bg-slate-950 font-medium text-sky-300"
        role="status"
      >
        <span class="animate-pulse">調閱切片中…</span>
      </p>
    </div>

    <div class="bg-slate-900/90 p-3 pt-1 backdrop-blur">
      <div class="relative mt-4">
        <span
          v-for="marker in markers"
          :key="marker.eventId"
          class="pointer-events-none absolute -top-3 h-3 w-3 -translate-x-1/2 rounded-full ring-2 ring-slate-900"
          :class="LEVEL_MARKER_CLASS[marker.level]"
          :style="{ left: markerLeft(marker.atSec) }"
          :title="marker.summary"
        />
        <input
          type="range"
          class="block w-full accent-sky-400"
          :min="clipStartSec"
          :max="clipEndSec"
          step="0.1"
          :value="timeline.currentSec"
          :disabled="loading"
          aria-label="事件切片時間軸"
          @input="emit('seek', Number(($event.target as HTMLInputElement).value))"
        />
      </div>

      <footer class="mt-1 flex items-center justify-between">
        <span class="flex gap-1.5">
          <button
            type="button"
            class="rounded bg-slate-800 px-3 py-1 font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50"
            :disabled="loading"
            @click="emit('togglePlay')"
          >
            {{ timeline.playing ? '暫停' : '播放' }}
          </button>
          <button
            type="button"
            class="rounded bg-slate-800 px-3 py-1 font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50"
            :disabled="loading"
            @click="emit('restart')"
          >
            重播
          </button>
        </span>
        <span class="font-mono text-slate-400">{{ clockLabel }}</span>
      </footer>
    </div>
  </section>
</template>
