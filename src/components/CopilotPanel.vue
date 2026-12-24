<script setup lang="ts">
import { ref } from 'vue';
import type { AlertLevel, LlmAnswer, LlmDiagnosis } from '../types/twin';

defineProps<{
  diagnoses: readonly LlmDiagnosis[];
  diagnosing: boolean;
  answers: readonly LlmAnswer[];
  pendingQuestion: string | null;
  presetQuestions: readonly string[];
}>();

const emit = defineEmits<{
  ask: [question: string];
  focusDiagnosis: [diagnosis: LlmDiagnosis];
  focusAnswer: [answer: LlmAnswer];
}>();

const LEVEL_CARD_CLASS: Record<AlertLevel, string> = {
  normal: 'border-teal-400/40',
  warning: 'border-amber-400/60',
  critical: 'border-red-500/70',
};
const LEVEL_TEXT_CLASS: Record<AlertLevel, string> = {
  normal: 'text-teal-300',
  warning: 'text-amber-300',
  critical: 'text-red-300',
};
const LEVEL_LABEL: Record<AlertLevel, string> = { normal: '提示', warning: '預警', critical: '告警' };

const draft = ref('');

const canLocate = (answer: LlmAnswer) =>
  Boolean(answer.focusEquipmentId ?? answer.focusZoneId ?? answer.focusCameraId);

const submitDraft = () => {
  const question = draft.value.trim();
  if (!question) return;
  emit('ask', question);
  draft.value = '';
};
</script>

<template>
  <section class="flex min-h-0 flex-col gap-3 scrollbar-slim overflow-y-auto p-3 text-xs" aria-label="AI 副駕駛">
    <p class="rounded border border-amber-400/50 bg-amber-400/10 px-2 py-1 text-amber-200">
      模擬回答：以規則產生，尚未連接即時 LLM API。
    </p>

    <div>
      <h3 class="flex items-center justify-between pb-1.5 font-semibold tracking-wide text-slate-400">
        異常歸因
        <span v-if="diagnosing" class="animate-pulse font-normal text-sky-300">分析中…</span>
      </h3>
      <p v-if="diagnoses.length === 0 && !diagnosing" class="text-slate-500">
        目前沒有需要歸因的預警或告警。
      </p>
      <ul class="space-y-2">
        <li v-for="diagnosis in diagnoses" :key="diagnosis.id">
          <button
            type="button"
            class="w-full rounded border bg-slate-800/60 p-2 text-left transition-colors hover:bg-slate-800"
            :class="LEVEL_CARD_CLASS[diagnosis.level]"
            :aria-label="`定位：${diagnosis.headline}`"
            @click="emit('focusDiagnosis', diagnosis)"
          >
            <span class="flex items-start justify-between gap-2">
              <span class="font-semibold text-slate-100">{{ diagnosis.headline }}</span>
              <span class="shrink-0 font-medium" :class="LEVEL_TEXT_CLASS[diagnosis.level]">
                {{ LEVEL_LABEL[diagnosis.level] }}
              </span>
            </span>
            <span class="mt-1 block text-slate-300">
              <span class="text-slate-500">根因　</span>{{ diagnosis.rootCause }}
            </span>
            <span class="mt-1 block text-slate-300">
              <span class="text-slate-500">建議　</span>{{ diagnosis.recommendation }}
            </span>
            <span class="mt-1.5 block text-sky-300">點擊定位 →</span>
          </button>
        </li>
      </ul>
    </div>

    <div>
      <h3 class="pb-1.5 font-semibold tracking-wide text-slate-400">自然語言查詢</h3>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="question in presetQuestions"
          :key="question"
          type="button"
          class="rounded-full border border-sky-400/50 px-2 py-1 text-left text-sky-200 transition-colors hover:bg-sky-400/10 disabled:opacity-50"
          :disabled="pendingQuestion !== null"
          @click="emit('ask', question)"
        >
          {{ question }}
        </button>
      </div>

      <ol class="mt-2 space-y-2">
        <li v-for="answer in answers" :key="answer.id" class="space-y-1">
          <p class="ml-6 rounded bg-slate-700/70 px-2 py-1 text-slate-100">{{ answer.question }}</p>
          <div class="mr-6 rounded border border-slate-700 bg-slate-800/60 px-2 py-1 text-slate-200">
            <p>{{ answer.answer }}</p>
            <button
              v-if="canLocate(answer)"
              type="button"
              class="mt-1 rounded border border-sky-400/60 px-1.5 text-sky-300 transition-colors hover:bg-sky-400/10"
              @click="emit('focusAnswer', answer)"
            >
              定位
            </button>
          </div>
        </li>
        <li v-if="pendingQuestion" class="space-y-1">
          <p class="ml-6 rounded bg-slate-700/70 px-2 py-1 text-slate-100">{{ pendingQuestion }}</p>
          <p class="mr-6 animate-pulse rounded border border-slate-700 px-2 py-1 text-sky-300">思考中…</p>
        </li>
      </ol>

      <form class="mt-2 flex gap-1.5" @submit.prevent="submitDraft">
        <input
          v-model="draft"
          type="text"
          class="min-w-0 flex-1 rounded border border-slate-600 bg-slate-800 px-2 py-1.5 text-slate-100 placeholder:text-slate-500"
          placeholder="例如：3F 會議室在哪"
          aria-label="向 AI 副駕駛提問"
          @keydown.stop
        />
        <button
          type="submit"
          class="shrink-0 rounded bg-sky-400 px-3 py-1.5 font-semibold text-slate-950 transition-colors hover:bg-sky-300 disabled:opacity-50"
          :disabled="pendingQuestion !== null"
        >
          送出
        </button>
      </form>
    </div>
  </section>
</template>
