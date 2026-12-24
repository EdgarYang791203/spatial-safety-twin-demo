<script setup lang="ts">
import { EQUIPMENT_STATUS_META } from '../types/equipmentStatus';
import type { EquipmentSnapshot } from '../types/twin';

defineProps<{
  snapshots: readonly EquipmentSnapshot[];
  selectedId: string | null;
}>();

const emit = defineEmits<{ select: [equipmentId: string] }>();
</script>

<template>
  <section class="scrollbar-slim min-h-0 overflow-y-auto p-2" aria-label="機具清單">
    <ul>
      <li v-for="snapshot in snapshots" :key="snapshot.equipmentId">
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors"
          :class="
            selectedId === snapshot.equipmentId
              ? 'bg-slate-700 text-slate-50'
              : 'text-slate-300 hover:bg-slate-800'
          "
          @click="emit('select', snapshot.equipmentId)"
        >
          <span
            class="h-2 w-2 shrink-0 rounded-full"
            :style="{ backgroundColor: EQUIPMENT_STATUS_META[snapshot.status].colorHex }"
          />
          <span class="w-6 shrink-0 font-mono text-slate-500">{{ snapshot.floorId }}</span>
          <span class="truncate">{{ snapshot.name }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>
