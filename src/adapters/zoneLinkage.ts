import type { AlertLevel, EquipmentSnapshot, EquipmentStatus } from '../types/twin';

const ALERT_LEVEL_BY_STATUS: Partial<Record<EquipmentStatus, AlertLevel>> = {
  warning: 'warning',
  fault: 'critical',
};

const SEVERITY_RANK: Record<AlertLevel, number> = { normal: 0, warning: 1, critical: 2 };

export interface ZoneLinkage {
  zoneId: string;
  level: AlertLevel;
  equipmentId: string;
  linkedCameraId: string;
}

export function deriveZoneLinkages(snapshots: readonly EquipmentSnapshot[]): Map<string, ZoneLinkage> {
  const linkages = new Map<string, ZoneLinkage>();
  for (const snapshot of snapshots) {
    const level = ALERT_LEVEL_BY_STATUS[snapshot.status];
    if (!level) continue;
    const existing = linkages.get(snapshot.zoneId);
    if (existing && SEVERITY_RANK[existing.level] >= SEVERITY_RANK[level]) continue;
    linkages.set(snapshot.zoneId, {
      zoneId: snapshot.zoneId,
      level,
      equipmentId: snapshot.equipmentId,
      linkedCameraId: snapshot.linkedCameraId,
    });
  }
  return linkages;
}
