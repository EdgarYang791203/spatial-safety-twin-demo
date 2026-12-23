import type { EquipmentStatus } from './twin';

export interface EquipmentStatusMeta {
  label: string;
  colorHex: string;
}

export const EQUIPMENT_STATUS_META: Record<EquipmentStatus, EquipmentStatusMeta> = {
  running: { label: '運轉中', colorHex: '#22C55E' },
  idle: { label: '待機', colorHex: '#64748B' },
  warning: { label: '預警', colorHex: '#F59E0B' },
  fault: { label: '故障', colorHex: '#EF4444' },
  maintenance: { label: '檢修中', colorHex: '#8B5CF6' },
  offline: { label: '離線', colorHex: '#475569' },
};
