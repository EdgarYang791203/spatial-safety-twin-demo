import {
  BackSide,
  Box3,
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';
import { type FloorHandle, applyPartitionXRay } from '../layers/architectureLayer';
import { createSafetyLayer } from '../layers/safetyLayer';
import { createTelemetryLayer } from '../layers/telemetryLayer';
import type {
  AlertLevel,
  CctvReviewState,
  EquipmentSnapshot,
  FloorId,
  TrackedActor,
  TrackingBox,
} from '../types/twin';
import { type BuildingModelSource, loadBuildingModel } from './buildingModel';
import {
  OVERVIEW_VIEW,
  areaCloseupView,
  createCameraRig,
  equipmentCloseupView,
  floorCloseupView,
} from './cameraRig';
import { createEmitter } from './emitter';
import { FLOOR_IDS, SLAB_THICKNESS } from './floorplan010';
import { type RendererBackendKind, createRenderer } from './renderer';
import { CAMERA_MOUNT_HEIGHT, type CameraDefinition } from './safetyPlacement';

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
  setTrackedActors(actors: readonly TrackedActor[]): void;
  setCctvView(cameraId: string | null, frame: HTMLElement | null): void;
  setCctvReview(review: CctvReviewState | null): void;
  cctvTrackingBoxes(): TrackingBox[];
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
const CCTV_BACKDROP_LAYER = 1;
const CCTV_BACKDROP_COLOR = 0x0b1220;
const CCTV_BACKDROP_RADIUS = 250;
const CCTV_NEAR = 0.1;
const CCTV_FAR = 300;
const CCTV_DEFAULT_ASPECT = 16 / 9;
const CCTV_AIM_RANGE_RATIO = 0.45;
const CCTV_AIM_HEIGHT = 0.6;
const BOX_CORNER_COUNT = 8;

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

  const presentFloor = (state: FloorCutawayState, floorY: number, visibility: number) => {
    state.floor.group.position.y = floorY;
    state.floor.group.visible = visibility > HIDDEN_VISIBILITY_THRESHOLD;
    for (const { material, baseOpacity } of state.floor.fadeMaterials) {
      material.opacity = baseOpacity * visibility;
    }
    telemetry.setFloorPresentation(state.floor.id, floorY, visibility);
    safety.setFloorPresentation(state.floor.id, floorY, visibility);
  };

  const updateCutaway = (deltaSec: number) => {
    const blend = 1 - Math.exp(-deltaSec * CUTAWAY_DAMPING);
    for (const state of cutawayStates) {
      state.visibility += (state.targetVisibility - state.visibility) * blend;
      state.lift += (state.targetLift - state.lift) * blend;
      presentFloor(state, state.floor.baseY + state.lift, state.visibility);
    }
  };

  const cctvCamera = new PerspectiveCamera(CAMERA_FOV, CCTV_DEFAULT_ASPECT, CCTV_NEAR, CCTV_FAR);
  cctvCamera.layers.enable(CCTV_BACKDROP_LAYER);
  const cctvBackdrop = new Mesh(
    new SphereGeometry(CCTV_BACKDROP_RADIUS, 16, 12),
    new MeshBasicMaterial({ color: CCTV_BACKDROP_COLOR, side: BackSide, depthWrite: false }),
  );
  cctvBackdrop.layers.set(CCTV_BACKDROP_LAYER);
  cctvBackdrop.renderOrder = -1;
  scene.add(cctvBackdrop);

  let cctvView: { definition: CameraDefinition; frame: HTMLElement } | null = null;
  let cctvReview: CctvReviewState | null = null;
  let liveActors: readonly TrackedActor[] = [];
  const cornerScratch = new Vector3();
  const boundsScratch = new Box3();

  const aimCctvCamera = (definition: CameraDefinition, aspect: number) => {
    const floorY = (cutawayStates[FLOOR_IDS.indexOf(definition.floorId)]?.floor.baseY ?? 0) + SLAB_THICKNESS;
    const aimDistance = Math.hypot(definition.aimX - definition.x, definition.aimZ - definition.z) || 1;
    const reach = (definition.range * CCTV_AIM_RANGE_RATIO) / aimDistance;
    const halfHorizontalFov = degToRad(definition.horizontalFovDeg) / 2;
    cctvCamera.aspect = aspect;
    cctvCamera.fov = radToDeg(2 * Math.atan(Math.tan(halfHorizontalFov) / aspect));
    cctvCamera.position.set(definition.x, floorY + CAMERA_MOUNT_HEIGHT, definition.z);
    cctvCamera.lookAt(
      definition.x + (definition.aimX - definition.x) * reach,
      floorY + CCTV_AIM_HEIGHT,
      definition.z + (definition.aimZ - definition.z) * reach,
    );
    cctvCamera.updateProjectionMatrix();
    cctvCamera.updateMatrixWorld();
  };

  const cctvFrameRect = () => {
    if (!cctvView) return null;
    const canvasBounds = canvas.getBoundingClientRect();
    const frameBounds = cctvView.frame.getBoundingClientRect();
    if (frameBounds.width < 1 || frameBounds.height < 1) return null;
    return {
      x: frameBounds.left - canvasBounds.left,
      y: frameBounds.top - canvasBounds.top,
      width: frameBounds.width,
      height: frameBounds.height,
    };
  };

  const renderCctvView = (timeSec: number) => {
    const rect = cctvFrameRect();
    if (!cctvView || !rect) return;
    const { definition } = cctvView;
    aimCctvCamera(definition, rect.width / rect.height);
    for (const state of cutawayStates) {
      const isCameraFloor = state.floor.id === definition.floorId;
      presentFloor(state, isCameraFloor ? state.floor.baseY : state.floor.group.position.y, isCameraFloor ? 1 : 0);
    }
    safety.presentReview(cctvReview);
    telemetry.update(timeSec);
    safety.update(timeSec);
    safety.setConcealedCamera(definition.cameraId);

    renderer.setViewport(rect.x, rect.y, rect.width, rect.height);
    renderer.setScissor(rect.x, rect.y, rect.width, rect.height);
    renderer.setScissorTest(true);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(scene, cctvCamera);
    renderer.autoClear = true;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight);
    safety.setConcealedCamera(null);
    safety.presentReview(null);
  };

  const projectedBox = (actor: TrackedActor, bounds: { min: Vector3; max: Vector3 }): TrackingBox | null => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let corner = 0; corner < BOX_CORNER_COUNT; corner += 1) {
      cornerScratch.set(
        corner & 1 ? bounds.max.x : bounds.min.x,
        corner & 2 ? bounds.max.y : bounds.min.y,
        corner & 4 ? bounds.max.z : bounds.min.z,
      );
      cornerScratch.applyMatrix4(cctvCamera.matrixWorldInverse);
      if (cornerScratch.z > -CCTV_NEAR) return null;
      cornerScratch.applyMatrix4(cctvCamera.projectionMatrix);
      minX = Math.min(minX, cornerScratch.x);
      maxX = Math.max(maxX, cornerScratch.x);
      minY = Math.min(minY, cornerScratch.y);
      maxY = Math.max(maxY, cornerScratch.y);
    }
    if (maxX < -1 || minX > 1 || maxY < -1 || minY > 1) return null;
    const left = Math.max(minX, -1);
    const right = Math.min(maxX, 1);
    const bottom = Math.max(minY, -1);
    const top = Math.min(maxY, 1);
    return {
      label: actor.label,
      level: actor.level,
      x: (left + 1) / 2,
      y: (1 - top) / 2,
      width: (right - left) / 2,
      height: (top - bottom) / 2,
    };
  };

  const cctvTrackingBoxes = (): TrackingBox[] => {
    const rect = cctvFrameRect();
    if (!cctvView || !rect) return [];
    const { definition } = cctvView;
    aimCctvCamera(definition, rect.width / rect.height);
    const boxes: TrackingBox[] = [];
    for (const actor of cctvReview ? cctvReview.actors : liveActors) {
      if (actor.floorId !== definition.floorId) continue;
      const box = projectedBox(actor, safety.actorBounds(actor, boundsScratch));
      if (box) boxes.push(box);
    }
    return boxes;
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
    renderCctvView(nowMs / 1000);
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
    setTrackedActors(actors) {
      liveActors = actors;
      safety.setTrackedActors(actors);
    },
    setCctvReview(review) {
      cctvReview = review;
    },
    setCctvView(cameraId, frame) {
      const definition = cameraId ? safety.cameraOf(cameraId) : null;
      cctvView = definition && frame ? { definition, frame } : null;
    },
    cctvTrackingBoxes,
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
      cctvView = null;
      cameraRig.dispose();
      disposeSceneResources();
      void renderer.dispose();
    },
  };
}
