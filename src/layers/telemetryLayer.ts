import { Group } from 'three/webgpu';

export function createTelemetryInteractionGroup(): Group {
  const group = new Group();
  group.name = 'TelemetryInteractionGroup';
  return group;
}
