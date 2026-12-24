import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Path,
  Shape,
  ShapeGeometry,
} from 'three/webgpu';
import { FLOOR_IDS, type Rect, SLAB_THICKNESS, floorBaseY } from '../scene/floorplan010';
import {
  type CameraDefinition,
  SAFETY_CAMERAS,
  SAFETY_ZONES,
  type ZoneDefinition,
} from '../scene/safetyPlacement';
import type { AlertLevel, FloorId } from '../types/twin';

export interface SafetyLayer {
  group: Group;
  setZoneLevel(zoneId: string, level: AlertLevel): void;
  setCameraLevel(cameraId: string, level: AlertLevel): void;
  setSelectedCamera(cameraId: string | null): void;
  setHoveredCamera(cameraId: string | null): void;
  setFloorPresentation(floorId: FloorId, y: number, visibility: number): void;
  cameraPickTargetsOnFloors(floorIds: readonly FloorId[]): Object3D[];
  cameraOf(cameraId: string): CameraDefinition | null;
  zoneOf(zoneId: string): ZoneDefinition | null;
  update(timeSec: number): void;
}

interface ZoneNode {
  floorId: FloorId;
  level: AlertLevel;
  fillMaterial: MeshBasicMaterial;
  borderMaterial: MeshBasicMaterial;
}

interface CameraNode {
  floorId: FloorId;
  level: AlertLevel;
  headMaterial: MeshBasicMaterial;
  coneMaterial: MeshBasicMaterial;
  hitProxy: Mesh;
}

const ZONE_LIFT = 0.015;
const ZONE_BORDER_WIDTH = 0.12;
const ZONE_RENDER_ORDER = 2;
const CONE_RENDER_ORDER = 3;
const CAMERA_MOUNT_HEIGHT = 3;
const CONE_FLOOR_CLEARANCE = 0.04;
const CONE_ARC_SEGMENTS = 16;
const CAMERA_HIT_SIZE = 1.1;
const WARNING_BREATH_PERIOD_SEC = 1.6;
const CRITICAL_BLINK_PERIOD_SEC = 0.6;
const HIDDEN_VISIBILITY_THRESHOLD = 0.01;

const LEVEL_COLOR: Record<AlertLevel, number> = {
  normal: 0x2dd4bf,
  warning: 0xfbbf24,
  critical: 0xef4444,
};
const CAMERA_IDLE_COLOR = 0x38bdf8;
const ZONE_FILL_OPACITY: Record<AlertLevel, number> = { normal: 0.05, warning: 0.26, critical: 0.48 };
const ZONE_BORDER_OPACITY: Record<AlertLevel, number> = { normal: 0.35, warning: 0.9, critical: 1 };
const CONE_OPACITY = { idle: 0.05, hovered: 0.16, selected: 0.22, warning: 0.2, critical: 0.3 };

const degToRad = (degrees: number) => (degrees * Math.PI) / 180;

const pulse = (level: AlertLevel, timeSec: number) => {
  if (level === 'warning') {
    const phase = Math.sin((timeSec / WARNING_BREATH_PERIOD_SEC) * Math.PI * 2);
    return 0.6 + 0.4 * (0.5 + 0.5 * phase);
  }
  if (level === 'critical') {
    return timeSec % CRITICAL_BLINK_PERIOD_SEC < CRITICAL_BLINK_PERIOD_SEC / 2 ? 1 : 0.4;
  }
  return 1;
};

const traceRect = <T extends Path>(path: T, rect: Rect): T => {
  path.moveTo(rect.minX, -rect.minZ);
  path.lineTo(rect.maxX, -rect.minZ);
  path.lineTo(rect.maxX, -rect.maxZ);
  path.lineTo(rect.minX, -rect.maxZ);
  path.closePath();
  return path;
};

const inset = (rect: Rect, margin: number): Rect => ({
  minX: rect.minX + margin,
  maxX: rect.maxX - margin,
  minZ: rect.minZ + margin,
  maxZ: rect.maxZ - margin,
});

const flatGeometry = (outline: Rect, hole?: Rect) => {
  const shape = traceRect(new Shape(), outline);
  if (hole) shape.holes.push(traceRect(new Path(), hole));
  const geometry = new ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
};

const zoneBorderGeometry = (zone: ZoneDefinition) => {
  const frames = [flatGeometry(zone.outline, inset(zone.outline, ZONE_BORDER_WIDTH))];
  if (zone.hole) frames.push(flatGeometry(inset(zone.hole, -ZONE_BORDER_WIDTH), zone.hole));
  const merged = mergeGeometries(frames);
  frames.forEach((frame) => frame.dispose());
  return merged;
};

const viewConeGeometry = (camera: CameraDefinition) => {
  const drop = -(CAMERA_MOUNT_HEIGHT - CONE_FLOOR_CLEARANCE);
  const halfFov = degToRad(camera.horizontalFovDeg) / 2;
  const arc = Array.from({ length: CONE_ARC_SEGMENTS + 1 }, (_, index) => {
    const angle = -halfFov + (index / CONE_ARC_SEGMENTS) * halfFov * 2;
    return [Math.sin(angle) * camera.range, drop, Math.cos(angle) * camera.range] as const;
  });
  const apex = [0, 0, 0] as const;
  const footprintOrigin = [0, drop, 0] as const;
  const positions: number[] = [];
  for (let index = 0; index < CONE_ARC_SEGMENTS; index += 1) {
    const from = arc[index];
    const to = arc[index + 1];
    if (!from || !to) continue;
    positions.push(...apex, ...from, ...to, ...footprintOrigin, ...to, ...from);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return geometry;
};

const cameraHeadGeometry = () => {
  const body = new BoxGeometry(0.32, 0.26, 0.6);
  const lens = new CylinderGeometry(0.11, 0.14, 0.22, 10);
  lens.rotateX(Math.PI / 2);
  lens.translate(0, 0, 0.4);
  const bracket = new BoxGeometry(0.08, 0.45, 0.08);
  bracket.translate(0, 0.35, -0.15);
  const parts = [body, lens, bracket];
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  merged.rotateX(degToRad(18));
  return merged;
};

export function createSafetyLayer(): SafetyLayer {
  const group = new Group();
  group.name = 'SafetyMonitoringGroup';

  const floorGroups = new Map<FloorId, Group>();
  const floorVisibility = new Map<FloorId, number>();
  for (const floorId of FLOOR_IDS) {
    const floorGroup = new Group();
    floorGroup.name = `SAFETY_${floorId}_Anchor`;
    floorGroup.position.y = floorBaseY(floorId);
    group.add(floorGroup);
    floorGroups.set(floorId, floorGroup);
    floorVisibility.set(floorId, 1);
  }

  const zoneDefinitions = new Map(SAFETY_ZONES.map((zone) => [zone.zoneId, zone]));
  const cameraDefinitions = new Map(SAFETY_CAMERAS.map((camera) => [camera.cameraId, camera]));
  const zoneNodes = new Map<string, ZoneNode>();
  const cameraNodes = new Map<string, CameraNode>();
  let selectedCameraId: string | null = null;
  let hoveredCameraId: string | null = null;

  for (const zone of SAFETY_ZONES) {
    const fillMaterial = new MeshBasicMaterial({ transparent: true, depthWrite: false });
    const borderMaterial = new MeshBasicMaterial({ transparent: true, depthWrite: false });
    const fill = new Mesh(flatGeometry(zone.outline, zone.hole), fillMaterial);
    const border = new Mesh(zoneBorderGeometry(zone), borderMaterial);
    fill.renderOrder = ZONE_RENDER_ORDER;
    border.renderOrder = ZONE_RENDER_ORDER;
    const zoneGroup = new Group();
    zoneGroup.name = zone.zoneId;
    zoneGroup.position.y = SLAB_THICKNESS + ZONE_LIFT;
    zoneGroup.add(fill, border);
    floorGroups.get(zone.floorId)?.add(zoneGroup);
    zoneNodes.set(zone.zoneId, { floorId: zone.floorId, level: 'normal', fillMaterial, borderMaterial });
  }

  const headGeometry = cameraHeadGeometry();
  const hitGeometry = new BoxGeometry(CAMERA_HIT_SIZE, CAMERA_HIT_SIZE, CAMERA_HIT_SIZE);
  const hitMaterial = new MeshBasicMaterial();

  for (const camera of SAFETY_CAMERAS) {
    const headMaterial = new MeshBasicMaterial({ transparent: true });
    const coneMaterial = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    const head = new Mesh(headGeometry, headMaterial);
    const cone = new Mesh(viewConeGeometry(camera), coneMaterial);
    cone.name = `${camera.cameraId}_Fov`;
    cone.renderOrder = CONE_RENDER_ORDER;
    const hitProxy = new Mesh(hitGeometry, hitMaterial);
    hitProxy.visible = false;
    hitProxy.userData.cameraId = camera.cameraId;

    const cameraGroup = new Group();
    cameraGroup.name = camera.cameraId;
    cameraGroup.position.set(camera.x, SLAB_THICKNESS + CAMERA_MOUNT_HEIGHT, camera.z);
    cameraGroup.rotation.y = Math.atan2(camera.aimX - camera.x, camera.aimZ - camera.z);
    cameraGroup.add(head, cone, hitProxy);
    floorGroups.get(camera.floorId)?.add(cameraGroup);
    cameraNodes.set(camera.cameraId, {
      floorId: camera.floorId,
      level: 'normal',
      headMaterial,
      coneMaterial,
      hitProxy,
    });
  }

  const scratchColor = new Color();

  const coneOpacityOf = (cameraId: string, level: AlertLevel, timeSec: number) => {
    if (level !== 'normal') return CONE_OPACITY[level] * pulse(level, timeSec);
    if (cameraId === selectedCameraId) return CONE_OPACITY.selected;
    if (cameraId === hoveredCameraId) return CONE_OPACITY.hovered;
    return CONE_OPACITY.idle;
  };

  return {
    group,
    setZoneLevel(zoneId, level) {
      const node = zoneNodes.get(zoneId);
      if (node) node.level = level;
    },
    setCameraLevel(cameraId, level) {
      const node = cameraNodes.get(cameraId);
      if (node) node.level = level;
    },
    setSelectedCamera(cameraId) {
      selectedCameraId = cameraId;
    },
    setHoveredCamera(cameraId) {
      hoveredCameraId = cameraId;
    },
    setFloorPresentation(floorId, y, visibility) {
      const floorGroup = floorGroups.get(floorId);
      if (!floorGroup) return;
      floorGroup.position.y = y;
      floorGroup.visible = visibility > HIDDEN_VISIBILITY_THRESHOLD;
      floorVisibility.set(floorId, visibility);
    },
    cameraPickTargetsOnFloors(floorIds) {
      const targets: Object3D[] = [];
      for (const node of cameraNodes.values()) {
        if (floorIds.includes(node.floorId)) targets.push(node.hitProxy);
      }
      return targets;
    },
    cameraOf(cameraId) {
      return cameraDefinitions.get(cameraId) ?? null;
    },
    zoneOf(zoneId) {
      return zoneDefinitions.get(zoneId) ?? null;
    },
    update(timeSec) {
      for (const node of zoneNodes.values()) {
        const visibility = floorVisibility.get(node.floorId) ?? 1;
        const intensity = pulse(node.level, timeSec);
        scratchColor.set(LEVEL_COLOR[node.level]);
        node.fillMaterial.color.copy(scratchColor);
        node.borderMaterial.color.copy(scratchColor);
        node.fillMaterial.opacity = ZONE_FILL_OPACITY[node.level] * intensity * visibility;
        node.borderMaterial.opacity = ZONE_BORDER_OPACITY[node.level] * visibility;
      }
      for (const [cameraId, node] of cameraNodes) {
        const visibility = floorVisibility.get(node.floorId) ?? 1;
        const isHighlighted = cameraId === selectedCameraId || cameraId === hoveredCameraId;
        scratchColor.set(node.level === 'normal' ? CAMERA_IDLE_COLOR : LEVEL_COLOR[node.level]);
        node.coneMaterial.color.copy(scratchColor);
        node.coneMaterial.opacity = coneOpacityOf(cameraId, node.level, timeSec) * visibility;
        node.headMaterial.color.copy(scratchColor);
        if (node.level === 'normal' && !isHighlighted) node.headMaterial.color.multiplyScalar(0.75);
        node.headMaterial.opacity = visibility;
      }
    },
  };
}
