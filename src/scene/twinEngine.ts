import {
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  type Material,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
} from 'three/webgpu';
import { type FloorHandle, applyPartitionXRay } from '../layers/architectureLayer';
import { createSafetyLayer } from '../layers/safetyLayer';
import { createTelemetryLayer } from '../layers/telemetryLayer';
import type { AlertLevel, EquipmentSnapshot, FloorId } from '../types/twin';
import { type BuildingModelSource, loadBuildingModel } from './buildingModel';
import {
  OVERVIEW_VIEW,
  areaCloseupView,
  createCameraRig,
  equipmentCloseupView,
  floorCloseupView,
} from './cameraRig';
import { createEmitter } from './emitter';
import { FLOOR_IDS } from './floorplan010';
import { type RendererBackendKind, createRenderer } from './renderer';

export type { RendererBackendKind } from './renderer';

export interface EquipmentHover {
  equipmentId: string;
  x: number;
  y: number;
}

export interface TwinEngine {
  readonly backend: RendererBackendKind;
  focusFloor(floorId: FloorId): void;
  toggleFloor(floorId: FloorId): void;
  showOverview(): void;
  setZoneStatus(zoneId: string, level: AlertLevel): void;
  setCameraStatus(cameraId: string, level: AlertLevel): void;
  selectCamera(cameraId: string | null): void;
  focusCamera(cameraId: string): void;
  focusZone(zoneId: string): void;
  setPartitionXRay(enabled: boolean): void;
  setEquipmentSnapshots(snapshots: readonly EquipmentSnapshot[]): void;
  focusEquipment(equipmentId: string): void;
  clearEquipmentSelection(): void;
  onActiveFloorChange(listener: (floorId: FloorId | null) => void): () => void;
  onPartitionXRayChange(listener: (enabled: boolean) => void): () => void;
  onEquipmentHover(listener: (hover: EquipmentHover | null) => void): () => void;
  onEquipmentPicked(listener: (equipmentId: string) => void): () => void;
  onCameraPicked(listener: (cameraId: string) => void): () => void;
  dispose(): void;
}

interface InteractiveHit {
  equipmentId?: string;
  cameraId?: string;
}

interface FloorCutawayState {
  floor: FloorHandle;
  visibility: number;
  targetVisibility: number;
  lift: number;
  targetLift: number;
}

const BACKGROUND_COLOR = 0x070b12;
const CAMERA_FOV = 40;
const FRAMING_REFERENCE_ASPECT = 1.6;
const CAMERA_NEAR = 0.5;
const CAMERA_FAR = 600;
const GRID_SIZE = 200;
const GRID_DIVISIONS = 100;
const GRID_Y = -0.02;
const CUTAWAY_LIFT = 2.5;
const CUTAWAY_DAMPING = 6;
const HIDDEN_VISIBILITY_THRESHOLD = 0.01;
const CLICK_MOVE_TOLERANCE_PX = 5;
const HOVER_REPORT_TOLERANCE_PX = 1;
const MAX_FRAME_DELTA_SEC = 0.1;

const degToRad = (degrees: number) => (degrees * Math.PI) / 180;
const radToDeg = (radians: number) => (radians * 180) / Math.PI;

const verticalFovKeepingHorizontalFraming = (aspect: number) => {
  if (aspect >= FRAMING_REFERENCE_ASPECT) return CAMERA_FOV;
  const referenceHalfWidth = Math.tan(degToRad(CAMERA_FOV) / 2) * FRAMING_REFERENCE_ASPECT;
  return radToDeg(2 * Math.atan(referenceHalfWidth / aspect));
};

export async function createTwinEngine(
  canvas: HTMLCanvasElement,
  modelSource: BuildingModelSource = { kind: 'procedural' },
): Promise<TwinEngine> {
  const { renderer, backend } = await createRenderer(canvas);
  const building = await loadBuildingModel(modelSource);

  const scene = new Scene();
  scene.background = new Color(BACKGROUND_COLOR);

  const safety = createSafetyLayer();
  const telemetry = createTelemetryLayer();
  scene.add(building.root, safety.group, telemetry.group);

  const grid = new GridHelper(GRID_SIZE, GRID_DIVISIONS, 0x1e3a52, 0x122030);
  grid.position.y = GRID_Y;
  const keyLight = new DirectionalLight(0xffffff, 1.8);
  keyLight.position.set(30, 60, 25);
  scene.add(grid, new HemisphereLight(0xdbeafe, 0x0b1220, 1.2), keyLight);

  const camera = new PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR);
  const cameraRig = createCameraRig(camera, canvas);
  cameraRig.jumpTo(OVERVIEW_VIEW);

  const cutawayStates: FloorCutawayState[] = FLOOR_IDS.map((floorId) => {
    const floor = building.floors.get(floorId);
    if (!floor) throw new Error(`Building model is missing floor ${floorId}`);
    return { floor, visibility: 1, targetVisibility: 1, lift: 0, targetLift: 0 };
  });

  const activeFloorChanged = createEmitter<FloorId | null>();
  const partitionXRayChanged = createEmitter<boolean>();
  const equipmentHovered = createEmitter<EquipmentHover | null>();
  const equipmentPicked = createEmitter<string>();
  const cameraPicked = createEmitter<string>();
  let activeFloor: FloorId | null = null;
  let partitionXRayEnabled = false;

  const setActiveFloor = (floorId: FloorId | null) => {
    if (activeFloor === floorId) return;
    activeFloor = floorId;
    activeFloorChanged.emit(floorId);
  };

  const applyCutawayTargets = (focused: FloorId | null) => {
    const focusedIndex = focused ? FLOOR_IDS.indexOf(focused) : FLOOR_IDS.length - 1;
    cutawayStates.forEach((state, index) => {
      const isAboveFocus = index > focusedIndex;
      state.targetVisibility = isAboveFocus ? 0 : 1;
      state.targetLift = isAboveFocus ? CUTAWAY_LIFT : 0;
    });
  };

  const focusFloor = (floorId: FloorId) => {
    const state = cutawayStates[FLOOR_IDS.indexOf(floorId)];
    if (!state) return;
    applyCutawayTargets(floorId);
    cameraRig.flyTo(floorCloseupView(state.floor.baseY));
    setActiveFloor(floorId);
  };

  const showOverview = () => {
    applyCutawayTargets(null);
    cameraRig.flyTo(OVERVIEW_VIEW);
    setActiveFloor(null);
  };

  const toggleFloor = (floorId: FloorId) => {
    if (activeFloor === floorId) showOverview();
    else focusFloor(floorId);
  };

  const setPartitionXRay = (enabled: boolean) => {
    if (partitionXRayEnabled === enabled) return;
    partitionXRayEnabled = enabled;
    applyPartitionXRay(building, enabled);
    partitionXRayChanged.emit(enabled);
  };

  const focusEquipment = (equipmentId: string) => {
    const floorId = telemetry.floorOf(equipmentId);
    const placement = telemetry.placementOf(equipmentId);
    const state = floorId ? cutawayStates[FLOOR_IDS.indexOf(floorId)] : undefined;
    if (!floorId || !placement || !state) return;
    applyCutawayTargets(floorId);
    cameraRig.flyTo(equipmentCloseupView(placement.x, state.floor.baseY, placement.z));
    setActiveFloor(floorId);
    telemetry.setSelected(equipmentId);
    if (placement.insidePartition) setPartitionXRay(true);
  };

  const focusArea = (floorId: FloorId, x: number, z: number) => {
    const state = cutawayStates[FLOOR_IDS.indexOf(floorId)];
    if (!state) return;
    applyCutawayTargets(floorId);
    cameraRig.flyTo(areaCloseupView(x, state.floor.baseY, z));
    setActiveFloor(floorId);
  };

  const focusCamera = (cameraId: string) => {
    const definition = safety.cameraOf(cameraId);
    if (!definition) return;
    safety.setSelectedCamera(cameraId);
    focusArea(
      definition.floorId,
      (definition.x + definition.aimX) / 2,
      (definition.z + definition.aimZ) / 2,
    );
  };

  const focusZone = (zoneId: string) => {
    const zone = safety.zoneOf(zoneId);
    if (!zone) return;
    focusArea(
      zone.floorId,
      (zone.outline.minX + zone.outline.maxX) / 2,
      (zone.outline.minZ + zone.outline.maxZ) / 2,
    );
    if (zone.insidePartition) setPartitionXRay(true);
  };

  const updateCutaway = (deltaSec: number) => {
    const blend = 1 - Math.exp(-deltaSec * CUTAWAY_DAMPING);
    for (const state of cutawayStates) {
      state.visibility += (state.targetVisibility - state.visibility) * blend;
      state.lift += (state.targetLift - state.lift) * blend;
      const floorY = state.floor.baseY + state.lift;
      state.floor.group.position.y = floorY;
      state.floor.group.visible = state.visibility > HIDDEN_VISIBILITY_THRESHOLD;
      for (const { material, baseOpacity } of state.floor.fadeMaterials) {
        material.opacity = baseOpacity * state.visibility;
      }
      telemetry.setFloorPresentation(state.floor.id, floorY, state.visibility);
      safety.setFloorPresentation(state.floor.id, floorY, state.visibility);
    }
  };

  const raycaster = new Raycaster();
  const pointerNdc = new Vector2();
  const anchorScratch = new Vector3();

  const shownFloorStates = () => cutawayStates.filter((state) => state.targetVisibility === 1);

  const aimRaycaster = (clientX: number, clientY: number) => {
    const bounds = canvas.getBoundingClientRect();
    pointerNdc.set(
      ((clientX - bounds.left) / bounds.width) * 2 - 1,
      -((clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointerNdc, camera);
  };

  const pickInteractive = (clientX: number, clientY: number): InteractiveHit => {
    aimRaycaster(clientX, clientY);
    const shownStates = shownFloorStates();
    const shownFloorIds = shownStates.map((state) => state.floor.id);
    const targets = [
      ...telemetry.pickTargetsOnFloors(shownFloorIds),
      ...safety.cameraPickTargetsOnFloors(shownFloorIds),
      ...shownStates.map((state) => state.floor.slab),
    ];
    const [hit] = raycaster.intersectObjects(targets, false);
    return (hit?.object.userData ?? {}) as InteractiveHit;
  };

  const findFloorId = (object: Object3D | null): FloorId | null => {
    for (let current = object; current; current = current.parent) {
      const floorId = current.userData.floorId as FloorId | undefined;
      if (floorId) return floorId;
    }
    return null;
  };

  const pickFloor = (clientX: number, clientY: number): FloorId | null => {
    aimRaycaster(clientX, clientY);
    const floorTargets = shownFloorStates().flatMap((state) => state.floor.floorPickTargets);
    const [hit] = raycaster.intersectObjects(floorTargets, false);
    return hit ? findFloorId(hit.object) : null;
  };

  let hoveredEquipmentId: string | null = null;
  let hoveredCameraId: string | null = null;
  let lastReportedHover: EquipmentHover | null = null;
  let pendingHoverPointer: { x: number; y: number } | null = null;

  const setHoveredEquipment = (equipmentId: string | null) => {
    if (hoveredEquipmentId === equipmentId) return;
    hoveredEquipmentId = equipmentId;
    telemetry.setHovered(equipmentId);
    if (!equipmentId) {
      lastReportedHover = null;
      equipmentHovered.emit(null);
    }
  };

  const setHoveredCamera = (cameraId: string | null) => {
    if (hoveredCameraId === cameraId) return;
    hoveredCameraId = cameraId;
    safety.setHoveredCamera(cameraId);
  };

  const applyHover = (hit: InteractiveHit) => {
    setHoveredEquipment(hit.equipmentId ?? null);
    setHoveredCamera(hit.cameraId ?? null);
    canvas.style.cursor = hit.equipmentId || hit.cameraId ? 'pointer' : '';
  };

  const reportHoverPosition = () => {
    if (!hoveredEquipmentId) return;
    const anchor = telemetry.anchorOf(hoveredEquipmentId, anchorScratch);
    if (!anchor) return;
    anchor.project(camera);
    const x = ((anchor.x + 1) / 2) * canvas.clientWidth;
    const y = ((1 - anchor.y) / 2) * canvas.clientHeight;
    const hasMoved =
      !lastReportedHover ||
      lastReportedHover.equipmentId !== hoveredEquipmentId ||
      Math.abs(lastReportedHover.x - x) > HOVER_REPORT_TOLERANCE_PX ||
      Math.abs(lastReportedHover.y - y) > HOVER_REPORT_TOLERANCE_PX;
    if (!hasMoved) return;
    lastReportedHover = { equipmentId: hoveredEquipmentId, x, y };
    equipmentHovered.emit(lastReportedHover);
  };

  const updateHover = () => {
    if (pendingHoverPointer) {
      applyHover(pickInteractive(pendingHoverPointer.x, pendingHoverPointer.y));
      pendingHoverPointer = null;
    }
    reportHoverPosition();
  };

  let pointerDownAt: { x: number; y: number } | null = null;

  const handlePointerDown = (event: PointerEvent) => {
    pointerDownAt = { x: event.clientX, y: event.clientY };
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (event.buttons !== 0) {
      applyHover({});
      return;
    }
    pendingHoverPointer = { x: event.clientX, y: event.clientY };
  };

  const handlePointerLeave = () => {
    pendingHoverPointer = null;
    applyHover({});
  };

  const handlePointerUp = (event: PointerEvent) => {
    if (!pointerDownAt) return;
    const moved = Math.hypot(event.clientX - pointerDownAt.x, event.clientY - pointerDownAt.y);
    pointerDownAt = null;
    if (moved > CLICK_MOVE_TOLERANCE_PX) return;
    const hit = pickInteractive(event.clientX, event.clientY);
    if (hit.equipmentId) {
      equipmentPicked.emit(hit.equipmentId);
      return;
    }
    if (hit.cameraId) {
      cameraPicked.emit(hit.cameraId);
      return;
    }
    const floorId = pickFloor(event.clientX, event.clientY);
    if (floorId) toggleFloor(floorId);
  };

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerleave', handlePointerLeave);
  canvas.addEventListener('pointerup', handlePointerUp);

  const resize = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = verticalFovKeepingHorizontalFraming(camera.aspect);
    camera.updateProjectionMatrix();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  let previousFrameMs = performance.now();
  void renderer.setAnimationLoop(() => {
    const nowMs = performance.now();
    const deltaSec = Math.min((nowMs - previousFrameMs) / 1000, MAX_FRAME_DELTA_SEC);
    previousFrameMs = nowMs;
    updateCutaway(deltaSec);
    cameraRig.update(nowMs);
    camera.updateMatrixWorld();
    telemetry.update(nowMs / 1000);
    safety.update(nowMs / 1000);
    updateHover();
    renderer.render(scene, camera);
  });

  const disposeSceneResources = () => {
    scene.traverse((object) => {
      const { geometry, material } = object as Object3D & {
        geometry?: { dispose(): void };
        material?: Material | Material[];
      };
      geometry?.dispose();
      if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
      else material?.dispose();
    });
  };

  return {
    backend,
    focusFloor,
    toggleFloor,
    showOverview,
    setZoneStatus(zoneId, level) {
      safety.setZoneLevel(zoneId, level);
    },
    setCameraStatus(cameraId, level) {
      safety.setCameraLevel(cameraId, level);
    },
    selectCamera(cameraId) {
      safety.setSelectedCamera(cameraId);
    },
    focusCamera,
    focusZone,
    setPartitionXRay,
    setEquipmentSnapshots(snapshots) {
      telemetry.syncSnapshots(snapshots);
    },
    focusEquipment,
    clearEquipmentSelection() {
      telemetry.setSelected(null);
    },
    onActiveFloorChange: activeFloorChanged.on,
    onPartitionXRayChange: partitionXRayChanged.on,
    onEquipmentHover: equipmentHovered.on,
    onEquipmentPicked: equipmentPicked.on,
    onCameraPicked: cameraPicked.on,
    dispose() {
      void renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.style.cursor = '';
      activeFloorChanged.clear();
      partitionXRayChanged.clear();
      equipmentHovered.clear();
      equipmentPicked.clear();
      cameraPicked.clear();
      cameraRig.dispose();
      disposeSceneResources();
      void renderer.dispose();
    },
  };
}
