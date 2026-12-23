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
  <aside
    class="absolute right-4 top-24 hidden max-h-[calc(100%-13rem)] w-60 overflow-y-auto rounded-lg border border-slate-700/70 bg-slate-900/80 p-2 backdrop-blur lg:block"
    aria-label="機具清單"
  >
    <h2 class="px-2 pb-1 text-xs font-semibold tracking-wide text-slate-400">機具即時狀態</h2>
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
  </aside>
</template>
