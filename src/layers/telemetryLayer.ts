import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  Path,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three/webgpu';
import { EQUIPMENT_PLACEMENTS, type EquipmentPlacement } from '../scene/equipmentPlacement';
import { FLOOR_IDS, SLAB_THICKNESS, floorBaseY } from '../scene/floorplan010';
import { EQUIPMENT_STATUS_META } from '../types/equipmentStatus';
import type { EquipmentCategory, EquipmentSnapshot, EquipmentStatus, FloorId } from '../types/twin';

export interface TelemetryLayer {
  group: Group;
  syncSnapshots(snapshots: readonly EquipmentSnapshot[]): void;
  setFloorPresentation(floorId: FloorId, y: number, visibility: number): void;
  setSelected(equipmentId: string | null): void;
  setHovered(equipmentId: string | null): void;
  pickTargetsOnFloors(floorIds: readonly FloorId[]): Object3D[];
  anchorOf(equipmentId: string, target: Vector3): Vector3 | null;
  floorOf(equipmentId: string): FloorId | null;
  placementOf(equipmentId: string): EquipmentPlacement | null;
  update(timeSec: number): void;
}

interface EquipmentTemplate {
  bodyGeometry: BufferGeometry;
  padGeometry: BufferGeometry;
  hitGeometry: BufferGeometry;
  height: number;
}

interface EquipmentNode {
  floorId: FloorId;
  status: EquipmentStatus;
  statusColor: Color;
  group: Group;
  beaconMaterial: MeshBasicMaterial;
  pad: Mesh;
  padMaterial: MeshBasicMaterial;
  hitProxy: Mesh;
  anchorHeight: number;
}

interface FloorBucket {
  group: Group;
  bodyMaterial: MeshStandardMaterial;
  visibility: number;
  nodes: EquipmentNode[];
}

const BODY_COLOR = 0x94a3b8;
const BEACON_RADIUS = 0.13;
const BEACON_HEIGHT = 0.55;
const BEACON_GAP = 0.08;
const PAD_MARGIN = 0.4;
const PAD_BORDER = 0.16;
const PAD_LIFT = 0.03;
const HIT_PADDING = 0.3;
const WARNING_BREATH_PERIOD_SEC = 1.6;
const FAULT_BLINK_PERIOD_SEC = 0.6;
const FAULT_PAD_EXPANSION = 0.3;
const PAD_OPACITY = { idle: 0.5, hovered: 0.8, selected: 0.95 };
const SELECTED_PAD_SCALE = 1.15;
const STEADY_INTENSITY: Record<EquipmentStatus, number> = {
  running: 1,
  idle: 0.4,
  warning: 1,
  fault: 1,
  maintenance: 0.6,
  offline: 0.15,
};

const box = (width: number, height: number, depth: number, x: number, y: number, z: number) => {
  const geometry = new BoxGeometry(width, height, depth);
  geometry.translate(x, y, z);
  return geometry;
};

const cylinder = (radius: number, height: number, x: number, y: number, z: number, segments = 10) => {
  const geometry = new CylinderGeometry(radius, radius, height, segments);
  geometry.translate(x, y, z);
  return geometry;
};

const mergeAndRelease = (geometries: BufferGeometry[]) => {
  const merged = mergeGeometries(geometries);
  geometries.forEach((geometry) => geometry.dispose());
  return merged;
};

const padFrameGeometry = (width: number, depth: number) => {
  const outerHalfWidth = width / 2 + PAD_MARGIN;
  const outerHalfDepth = depth / 2 + PAD_MARGIN;
  const rectanglePoints = (halfWidth: number, halfDepth: number) =>
    [
      [-halfWidth, -halfDepth],
      [halfWidth, -halfDepth],
      [halfWidth, halfDepth],
      [-halfWidth, halfDepth],
    ] as const;
  const trace = <T extends Path>(path: T, points: readonly (readonly [number, number])[]) => {
    points.forEach(([x, y], index) => (index === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
    path.closePath();
    return path;
  };
  const shape = trace(new Shape(), rectanglePoints(outerHalfWidth, outerHalfDepth));
  shape.holes.push(
    trace(new Path(), rectanglePoints(outerHalfWidth - PAD_BORDER, outerHalfDepth - PAD_BORDER)),
  );
  const geometry = new ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
};

const createTemplate = (
  width: number,
  height: number,
  depth: number,
  bodyParts: BufferGeometry[],
): EquipmentTemplate => {
  const hitHeight = height + BEACON_GAP + BEACON_HEIGHT;
  return {
    bodyGeometry: mergeAndRelease(bodyParts),
    padGeometry: padFrameGeometry(width, depth),
    hitGeometry: box(width + HIT_PADDING, hitHeight, depth + HIT_PADDING, 0, hitHeight / 2, 0),
    height,
  };
};

const TEMPLATE_BUILDERS: Record<EquipmentCategory, () => EquipmentTemplate> = {
  ups: () =>
    createTemplate(0.9, 1.95, 1.0, [box(0.9, 1.85, 1.0, 0, 0.925, 0), box(0.7, 0.1, 0.8, 0, 1.9, 0)]),
  panel: () =>
    createTemplate(1.4, 1.9, 0.45, [box(1.4, 0.15, 0.45, 0, 0.075, 0), box(1.3, 1.75, 0.38, 0, 1.025, 0)]),
  hvac: () =>
    createTemplate(2.4, 1.75, 1.6, [
      box(2.4, 1.5, 1.6, 0, 0.75, 0),
      cylinder(0.45, 0.25, -0.6, 1.625, 0),
      cylinder(0.45, 0.25, 0.6, 1.625, 0),
    ]),
  conveyor: () =>
    createTemplate(7, 1.0, 1.1, [
      box(7, 0.14, 0.9, 0, 0.82, 0),
      box(7, 0.22, 0.08, 0, 0.9, 0.5),
      box(7, 0.22, 0.08, 0, 0.9, -0.5),
      ...[-3.2, -1.1, 1.1, 3.2].map((x) => box(0.14, 0.75, 0.9, x, 0.375, 0)),
    ]),
  sensor: () =>
    createTemplate(0.5, 1.85, 0.5, [
      cylinder(0.22, 0.08, 0, 0.04, 0),
      cylinder(0.05, 1.5, 0, 0.83, 0, 8),
      box(0.34, 0.28, 0.34, 0, 1.71, 0),
    ]),
};

const beaconIntensity = (status: EquipmentStatus, timeSec: number) => {
  if (status === 'warning') {
    const phase = Math.sin((timeSec / WARNING_BREATH_PERIOD_SEC) * Math.PI * 2);
    return 0.45 + 0.55 * (0.5 + 0.5 * phase);
  }
  if (status === 'fault') {
    return timeSec % FAULT_BLINK_PERIOD_SEC < FAULT_BLINK_PERIOD_SEC / 2 ? 1 : 0.2;
  }
  return STEADY_INTENSITY[status];
};

const faultPadScale = (status: EquipmentStatus, timeSec: number) =>
  status === 'fault'
    ? 1 + FAULT_PAD_EXPANSION * ((timeSec % FAULT_BLINK_PERIOD_SEC) / FAULT_BLINK_PERIOD_SEC)
    : 1;

export function createTelemetryLayer(): TelemetryLayer {
  const group = new Group();
  group.name = 'TelemetryInteractionGroup';

  const templates = new Map<EquipmentCategory, EquipmentTemplate>();
  const templateFor = (category: EquipmentCategory) => {
    let template = templates.get(category);
    if (!template) {
      template = TEMPLATE_BUILDERS[category]();
      templates.set(category, template);
    }
    return template;
  };

  const beaconGeometry = new CylinderGeometry(BEACON_RADIUS, BEACON_RADIUS, BEACON_HEIGHT, 10);
  const hitMaterial = new MeshBasicMaterial();

  const floors = new Map<FloorId, FloorBucket>();
  for (const floorId of FLOOR_IDS) {
    const floorGroup = new Group();
    floorGroup.name = `EQP_${floorId}_Anchor`;
    floorGroup.position.y = floorBaseY(floorId);
    group.add(floorGroup);
    floors.set(floorId, {
      group: floorGroup,
      bodyMaterial: new MeshStandardMaterial({
        color: BODY_COLOR,
        roughness: 0.6,
        metalness: 0.3,
        transparent: true,
      }),
      visibility: 1,
      nodes: [],
    });
  }

  const nodes = new Map<string, EquipmentNode>();
  let selectedId: string | null = null;
  let hoveredId: string | null = null;

  const createNode = (snapshot: EquipmentSnapshot): EquipmentNode | null => {
    const placement = EQUIPMENT_PLACEMENTS[snapshot.equipmentId];
    const floor = floors.get(snapshot.floorId);
    if (!placement || !floor) return null;
    const template = templateFor(snapshot.category);

    const nodeGroup = new Group();
    nodeGroup.name = snapshot.equipmentId;
    nodeGroup.position.set(placement.x, SLAB_THICKNESS, placement.z);
    nodeGroup.rotation.y = placement.rotationY;

    const body = new Mesh(template.bodyGeometry, floor.bodyMaterial);
    const beaconMaterial = new MeshBasicMaterial({ transparent: true });
    const beacon = new Mesh(beaconGeometry, beaconMaterial);
    beacon.position.y = template.height + BEACON_GAP + BEACON_HEIGHT / 2;

    const padMaterial = new MeshBasicMaterial({ transparent: true, depthWrite: false });
    const pad = new Mesh(template.padGeometry, padMaterial);
    pad.position.y = PAD_LIFT;

    const hitProxy = new Mesh(template.hitGeometry, hitMaterial);
    hitProxy.visible = false;
    hitProxy.userData.equipmentId = snapshot.equipmentId;

    nodeGroup.add(body, beacon, pad, hitProxy);
    floor.group.add(nodeGroup);

    const node: EquipmentNode = {
      floorId: snapshot.floorId,
      status: snapshot.status,
      statusColor: new Color(EQUIPMENT_STATUS_META[snapshot.status].colorHex),
      group: nodeGroup,
      beaconMaterial,
      pad,
      padMaterial,
      hitProxy,
      anchorHeight: template.height + BEACON_GAP + BEACON_HEIGHT,
    };
    floor.nodes.push(node);
    return node;
  };

  const padOpacityOf = (equipmentId: string) => {
    if (equipmentId === selectedId) return PAD_OPACITY.selected;
    if (equipmentId === hoveredId) return PAD_OPACITY.hovered;
    return PAD_OPACITY.idle;
  };

  return {
    group,
    syncSnapshots(snapshots) {
      for (const snapshot of snapshots) {
        let node = nodes.get(snapshot.equipmentId);
        if (!node) {
          const created = createNode(snapshot);
          if (!created) continue;
          nodes.set(snapshot.equipmentId, created);
          node = created;
        }
        if (node.status !== snapshot.status) {
          node.status = snapshot.status;
          node.statusColor.set(EQUIPMENT_STATUS_META[snapshot.status].colorHex);
        }
      }
    },
    setFloorPresentation(floorId, y, visibility) {
      const floor = floors.get(floorId);
      if (!floor) return;
      floor.group.position.y = y;
      floor.group.visible = visibility > 0.01;
      floor.visibility = visibility;
      floor.bodyMaterial.opacity = visibility;
    },
    setSelected(equipmentId) {
      selectedId = equipmentId;
    },
    setHovered(equipmentId) {
      hoveredId = equipmentId;
    },
    pickTargetsOnFloors(floorIds) {
      return floorIds.flatMap((floorId) => floors.get(floorId)?.nodes.map((node) => node.hitProxy) ?? []);
    },
    anchorOf(equipmentId, target) {
      const node = nodes.get(equipmentId);
      if (!node) return null;
      node.group.getWorldPosition(target);
      target.y += node.anchorHeight;
      return target;
    },
    floorOf(equipmentId) {
      return nodes.get(equipmentId)?.floorId ?? null;
    },
    placementOf(equipmentId) {
      return EQUIPMENT_PLACEMENTS[equipmentId] ?? null;
    },
    update(timeSec) {
      for (const [equipmentId, node] of nodes) {
        const visibility = floors.get(node.floorId)?.visibility ?? 1;
        const intensity = beaconIntensity(node.status, timeSec);
        node.beaconMaterial.color.copy(node.statusColor).multiplyScalar(intensity);
        node.beaconMaterial.opacity = visibility;
        node.padMaterial.color.copy(node.statusColor);
        node.padMaterial.opacity = padOpacityOf(equipmentId) * visibility;
        const selectionScale = equipmentId === selectedId ? SELECTED_PAD_SCALE : 1;
        node.pad.scale.setScalar(faultPadScale(node.status, timeSec) * selectionScale);
      }
    },
  };
}
