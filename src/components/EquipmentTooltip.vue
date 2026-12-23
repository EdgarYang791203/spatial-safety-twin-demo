<script setup lang="ts">
import type { EquipmentSnapshot } from '../types/twin';
import EquipmentStatusBadge from './EquipmentStatusBadge.vue';

defineProps<{
  x: number;
  y: number;
  snapshot: EquipmentSnapshot;
}>();
</script>

<template>
  <div
    class="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded border border-slate-600 bg-slate-900/95 px-3 py-2 text-xs shadow-lg"
    :style="{ left: `${x}px`, top: `${y - 10}px` }"
    role="tooltip"
  >
    <p class="font-semibold text-slate-100">{{ snapshot.name }}</p>
    <p class="mb-1 font-mono text-[11px] text-slate-400">{{ snapshot.equipmentId }}</p>
    <EquipmentStatusBadge :status="snapshot.status" />
  </div>
</template>
