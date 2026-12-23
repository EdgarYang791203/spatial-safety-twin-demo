<script setup lang="ts">
import { ref, useTemplateRef } from 'vue';
import FloorSwitcher from './components/FloorSwitcher.vue';
import TwinViewport from './components/TwinViewport.vue';
import WarRoomHud from './components/WarRoomHud.vue';
import type { RendererBackendKind } from './scene/twinEngine';
import type { FloorId } from './types/twin';

const viewport = useTemplateRef('viewport');
const activeFloor = ref<FloorId | null>(null);
const backend = ref<RendererBackendKind | null>(null);
const loadError = ref<string | null>(null);
</script>

<template>
  <main class="relative h-dvh w-full overflow-hidden bg-[#070b12] font-sans text-slate-100">
    <TwinViewport
      ref="viewport"
      @active-floor-change="activeFloor = $event"
      @ready="backend = $event"
      @failed="loadError = $event"
    />
    <WarRoomHud :active-floor="activeFloor" :backend="backend" />
    <FloorSwitcher
      :active-floor="activeFloor"
      @select-floor="viewport?.toggleFloor($event)"
      @select-overview="viewport?.showOverview()"
    />
    <p
      v-if="loadError"
      class="absolute inset-x-4 top-1/2 mx-auto max-w-md -translate-y-1/2 rounded border border-red-500/60 bg-red-950/80 p-4 text-sm text-red-200"
      role="alert"
    >
      3D 場景初始化失敗：{{ loadError }}
    </p>
  </main>
</template>
