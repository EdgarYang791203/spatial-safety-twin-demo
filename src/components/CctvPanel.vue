<script setup lang="ts">
import { computed, onMounted, useTemplateRef, watch } from 'vue';
import type { TimelineState } from '../adapters/eventSource';
import type { TrackingBox } from '../adapters/mockCctvTracks';
import type { AlertLevel } from '../types/twin';
import { drawCctvFrame } from './cctvFrame';

export interface CctvCameraOption {
  cameraId: string;
  label: string;
}

export interface CctvTimelineMarker {
  eventId: string;
  atSec: number;
  level: AlertLevel;
  summary: string;
}

const props = defineProps<{
  cameraId: string;
  cameraOptions: readonly CctvCameraOption[];
  cameraLevel: AlertLevel;
  timeline: TimelineState;
  markers: readonly CctvTimelineMarker[];
  boxes: readonly TrackingBox[];
  replayRangeSec: readonly [number, number] | null;
  mediaSrc: string | null;
}>();

const emit = defineEmits<{
  selectCamera: [cameraId: string];
  togglePlay: [];
  seek: [sec: number];
  replay: [eventId: string];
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

const formatClock = (sec: number) => {
  const whole = Math.floor(sec);
  const minutes = String(Math.floor(whole / 60)).padStart(2, '0');
  const seconds = String(whole % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
};

const clockLabel = computed(
  () => `${formatClock(props.timeline.currentSec)} / ${formatClock(props.timeline.durationSec)}`,
);

const markerLeft = (atSec: number) => `${(atSec / props.timeline.durationSec) * 100}%`;

const render = () => {
  if (!canvas.value) return;
  drawCctvFrame(canvas.value, {
    cameraId: props.cameraId,
    clockLabel: clockLabel.value,
    timeSec: props.timeline.currentSec,
    boxes: props.boxes,
    hasVideo: props.mediaSrc !== null,
  });
};

const syncVideo = () => {
  const element = video.value;
  if (!element) return;
  if (Math.abs(element.currentTime - props.timeline.currentSec) > VIDEO_RESYNC_TOLERANCE_SEC) {
    element.currentTime = props.timeline.currentSec;
  }
  if (props.timeline.playing && element.paused) void element.play().catch(() => undefined);
  if (!props.timeline.playing && !element.paused) element.pause();
};

onMounted(render);
watch(
  () => [props.cameraId, props.timeline, props.boxes, props.mediaSrc],
  () => {
    render();
    syncVideo();
  },
  { flush: 'post' },
);
</script>

<template>
  <section
    class="pointer-events-auto w-72 rounded-lg border border-slate-700/70 bg-slate-900/85 p-3 text-xs backdrop-blur sm:w-80"
    aria-label="模擬 CCTV 影像"
  >
    <header class="flex items-center justify-between gap-2 pb-2">
      <label class="flex min-w-0 items-center gap-2">
        <span class="shrink-0 font-semibold tracking-wide text-slate-400">CCTV</span>
        <select
          class="min-w-0 rounded border border-slate-600 bg-slate-800 px-1.5 py-1 font-mono text-slate-100"
          :value="cameraId"
          aria-label="選擇攝影機"
          @change="emit('selectCamera', ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="option in cameraOptions" :key="option.cameraId" :value="option.cameraId">
            {{ option.cameraId }}｜{{ option.label }}
          </option>
        </select>
      </label>
      <span class="shrink-0 rounded border px-2 py-0.5 font-medium" :class="LEVEL_BADGE_CLASS[cameraLevel]">
        {{ LEVEL_LABEL[cameraLevel] }}
      </span>
    </header>

    <div class="relative overflow-hidden rounded border-2 bg-black" :class="LEVEL_FRAME_CLASS[cameraLevel]">
      <video
        v-if="mediaSrc"
        ref="video"
        :src="mediaSrc"
        class="absolute inset-0 h-full w-full object-cover"
        muted
        playsinline
      />
      <canvas ref="canvas" :width="FRAME_WIDTH" :height="FRAME_HEIGHT" class="relative block w-full" />
      <span
        v-if="replayRangeSec"
        class="absolute bottom-2 right-2 rounded bg-sky-400 px-2 py-0.5 font-semibold text-slate-950"
      >
        切片回放 {{ replayRangeSec[0] }}s–{{ replayRangeSec[1] }}s
      </span>
    </div>

    <div class="relative mt-4">
      <button
        v-for="marker in markers"
        :key="marker.eventId"
        type="button"
        class="absolute -top-3 h-3 w-3 -translate-x-1/2 rounded-full ring-2 ring-slate-900 transition-transform hover:scale-125"
        :class="LEVEL_MARKER_CLASS[marker.level]"
        :style="{ left: markerLeft(marker.atSec) }"
        :title="marker.summary"
        :aria-label="`回放事件切片：${marker.summary}`"
        @click="emit('replay', marker.eventId)"
      />
      <input
        type="range"
        class="block w-full accent-teal-400"
        min="0"
        :max="timeline.durationSec"
        step="0.1"
        :value="timeline.currentSec"
        aria-label="CCTV 時間軸"
        @input="emit('seek', Number(($event.target as HTMLInputElement).value))"
      />
    </div>

    <footer class="mt-1 flex items-center justify-between">
      <button
        type="button"
        class="rounded bg-slate-800 px-3 py-1 font-medium text-slate-200 transition-colors hover:bg-slate-700"
        @click="emit('togglePlay')"
      >
        {{ timeline.playing ? '暫停' : '播放' }}
      </button>
      <span class="font-mono text-slate-400">{{ clockLabel }}</span>
    </footer>
  </section>
</template>
