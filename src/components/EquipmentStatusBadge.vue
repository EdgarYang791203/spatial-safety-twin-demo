<script setup lang="ts">
import { computed } from 'vue';
import { EQUIPMENT_STATUS_META } from '../types/equipmentStatus';
import type { EquipmentStatus } from '../types/twin';

const props = defineProps<{ status: EquipmentStatus }>();

const meta = computed(() => EQUIPMENT_STATUS_META[props.status]);
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium"
    :class="{ 'line-through decoration-slate-500': status === 'offline' }"
    :style="{ borderColor: meta.colorHex, color: meta.colorHex, backgroundColor: `${meta.colorHex}1f` }"
  >
    <span class="h-1.5 w-1.5 rounded-full" :style="{ backgroundColor: meta.colorHex }" />
    {{ meta.label }}
  </span>
</template>
