import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  Path,
  Shape,
  ShapeGeometry,
  SphereGeometry,
} from 'three/webgpu';
import { FLOOR_IDS, type Rect, SLAB_THICKNESS, floorBaseY } from '../scene/floorplan010';
import {
  CAMERA_MOUNT_HEIGHT,
  type CameraDefinition,
  SAFETY_CAMERAS,
  SAFETY_ZONES,
  type ZoneDefinition,
} from '../scene/safetyPlacement';
import type {
  AlertLevel,
  CctvReviewState,
  FloorId,
  TrackedActor,
  TrackedActorKind,
} from '../types/twin';

export interface SafetyLayer {
  group: Group;
  setZoneLevel(zoneId: string, level: AlertLevel): void;
  setCameraLevel(cameraId: string, level: AlertLevel): void;
  setSelectedCamera(cameraId: string | null): void;
  setHoveredCamera(cameraId: string | null): void;
  setConcealedCamera(cameraId: string | null): void;
  setTrackedActors(actors: readonly TrackedActor[]): void;
  presentReview(review: CctvReviewState | null): void;
  actorBounds(actor: TrackedActor, target: Box3): Box3;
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
  group: Group;
  floorId: FloorId;
  level: AlertLevel;
  headMaterial: MeshBasicMaterial;
  coneMaterial: MeshBasicMaterial;
  hitProxy: Mesh;
}

interface ActorNode {
  actor: TrackedActor;
  mesh: Mesh;
  material: MeshStandardMaterial;
}

const ACTOR_SIZE: Record<TrackedActorKind, { width: number; height: number; depth: number }> = {
  person: { width: 0.5, height: 1.75, depth: 0.5 },
  object: { width: 0.55, height: 0.35, depth: 0.55 },
  pile: { width: 0.9, height: 1.1, depth: 1.4 },
};
const ACTOR_COLOR: Record<AlertLevel, number> = {
  normal: 0xe2e8f0,
  warning: 0xfbbf24,
  critical: 0xef4444,
};

const ZONE_LIFT = 0.015;
const ZONE_BORDER_WIDTH = 0.12;
const ZONE_RENDER_ORDER = 2;
const CONE_RENDER_ORDER = 3;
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

const actorGeometry = (kind: TrackedActorKind) => {
  const { width, height, depth } = ACTOR_SIZE[kind];
  if (kind !== 'person') {
    const crate = new BoxGeometry(width, height, depth);
    crate.translate(0, height / 2, 0);
    return crate;
  }
  const headRadius = 0.16;
  const bodyHeight = height - headRadius * 2;
  const body = new CylinderGeometry(width * 0.3, width * 0.42, bodyHeight, 10);
  body.translate(0, bodyHeight / 2, 0);
  const head = new SphereGeometry(headRadius, 10, 8);
  head.translate(0, bodyHeight + headRadius, 0);
  const parts = [body, head];
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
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
      group: cameraGroup,
      floorId: camera.floorId,
      level: 'normal',
      headMaterial,
      coneMaterial,
      hitProxy,
    });
  }

  const actorGeometries = new Map<TrackedActorKind, BufferGeometry>();
  const actorNodes = new Map<string, ActorNode>();
  let concealedCameraId: string | null = null;

  const actorGeometryFor = (kind: TrackedActorKind) => {
    let geometry = actorGeometries.get(kind);
    if (!geometry) {
      geometry = actorGeometry(kind);
      actorGeometries.set(kind, geometry);
    }
    return geometry;
  };

  const createActorNode = (actor: TrackedActor): ActorNode => {
    const material = new MeshStandardMaterial({ roughness: 0.7, transparent: true });
    const mesh = new Mesh(actorGeometryFor(actor.kind), material);
    mesh.name = actor.id;
    floorGroups.get(actor.floorId)?.add(mesh);
    return { actor, mesh, material };
  };

  const scratchColor = new Color();
  let liveActors: readonly TrackedActor[] = [];
  let review: CctvReviewState | null = null;

  const showActors = (actors: readonly TrackedActor[]) => {
    const presentIds = new Set(actors.map((actor) => actor.id));
    for (const [actorId, node] of actorNodes) node.mesh.visible = presentIds.has(actorId);
    for (const actor of actors) {
      let node = actorNodes.get(actor.id);
      if (!node) {
        node = createActorNode(actor);
        actorNodes.set(actor.id, node);
      }
      node.actor = actor;
      node.mesh.position.set(actor.x, SLAB_THICKNESS, actor.z);
      node.material.color.set(ACTOR_COLOR[actor.level]);
    }
  };

  const zoneLevelOf = (zoneId: string, node: ZoneNode) =>
    review ? (review.zoneLevels.get(zoneId) ?? 'normal') : node.level;
  const cameraLevelOf = (cameraId: string, node: CameraNode) =>
    review ? (review.cameraLevels.get(cameraId) ?? 'normal') : node.level;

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
    setConcealedCamera(cameraId) {
      if (concealedCameraId === cameraId) return;
      const previous = concealedCameraId ? cameraNodes.get(concealedCameraId) : undefined;
      if (previous) previous.group.visible = true;
      const next = cameraId ? cameraNodes.get(cameraId) : undefined;
      if (next) next.group.visible = false;
      concealedCameraId = cameraId;
    },
    setTrackedActors(actors) {
      liveActors = actors;
      if (!review) showActors(actors);
    },
    presentReview(nextReview) {
      if (review === nextReview) return;
      review = nextReview;
      showActors(nextReview ? nextReview.actors : liveActors);
    },
    actorBounds(actor, target) {
      const { width, height, depth } = ACTOR_SIZE[actor.kind];
      const floorY = floorBaseY(actor.floorId) + SLAB_THICKNESS;
      target.min.set(actor.x - width / 2, floorY, actor.z - depth / 2);
      target.max.set(actor.x + width / 2, floorY + height, actor.z + depth / 2);
      return target;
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
      for (const [zoneId, node] of zoneNodes) {
        const visibility = floorVisibility.get(node.floorId) ?? 1;
        const level = zoneLevelOf(zoneId, node);
        const intensity = pulse(level, timeSec);
        scratchColor.set(LEVEL_COLOR[level]);
        node.fillMaterial.color.copy(scratchColor);
        node.borderMaterial.color.copy(scratchColor);
        node.fillMaterial.opacity = ZONE_FILL_OPACITY[level] * intensity * visibility;
        node.borderMaterial.opacity = ZONE_BORDER_OPACITY[level] * visibility;
      }
      for (const node of actorNodes.values()) {
        node.material.opacity = floorVisibility.get(node.actor.floorId) ?? 1;
      }
      for (const [cameraId, node] of cameraNodes) {
        const visibility = floorVisibility.get(node.floorId) ?? 1;
        const isHighlighted = cameraId === selectedCameraId || cameraId === hoveredCameraId;
        const level = cameraLevelOf(cameraId, node);
        scratchColor.set(level === 'normal' ? CAMERA_IDLE_COLOR : LEVEL_COLOR[level]);
        node.coneMaterial.color.copy(scratchColor);
        node.coneMaterial.opacity = coneOpacityOf(cameraId, level, timeSec) * visibility;
        node.headMaterial.color.copy(scratchColor);
        if (level === 'normal' && !isHighlighted) node.headMaterial.color.multiplyScalar(0.75);
        node.headMaterial.opacity = visibility;
      }
    },
  };
}
