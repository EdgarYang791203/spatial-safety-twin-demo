import { Group } from 'three/webgpu';

export function createSafetyMonitoringGroup(): Group {
  const group = new Group();
  group.name = 'SafetyMonitoringGroup';
  return group;
}
