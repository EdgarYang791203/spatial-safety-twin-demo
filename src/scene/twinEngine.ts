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
} from 'three/webgpu';
import type { FloorHandle } from '../layers/architectureLayer';
import { createSafetyMonitoringGroup } from '../layers/safetyLayer';
import { createTelemetryInteractionGroup } from '../layers/telemetryLayer';
import type { AlertLevel, FloorId } from '../types/twin';
import { type BuildingModelSource, loadBuildingModel } from './buildingModel';
import { OVERVIEW_VIEW, createCameraRig, floorCloseupView } from './cameraRig';
import { FLOOR_IDS } from './floorplan010';
import { type RendererBackendKind, createRenderer } from './renderer';

export type { RendererBackendKind } from './renderer';

export type ActiveFloorListener = (floorId: FloorId | null) => void;

export interface TwinEngine {
  readonly backend: RendererBackendKind;
  focusFloor(floorId: FloorId): void;
  toggleFloor(floorId: FloorId): void;
  showOverview(): void;
  setZoneStatus(zoneId: string, level: AlertLevel): void;
  onActiveFloorChange(listener: ActiveFloorListener): () => void;
  dispose(): void;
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
const CLICK_MOVE_TOLERANCE_PX = 6;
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

  const safetyGroup = createSafetyMonitoringGroup();
  const telemetryGroup = createTelemetryInteractionGroup();
  scene.add(building.root, safetyGroup, telemetryGroup);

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

  const zoneLevels = new Map<string, AlertLevel>();
  const activeFloorListeners = new Set<ActiveFloorListener>();
  let activeFloor: FloorId | null = null;

  const setActiveFloor = (floorId: FloorId | null) => {
    if (activeFloor === floorId) return;
    activeFloor = floorId;
    activeFloorListeners.forEach((listener) => listener(floorId));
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

  const updateCutaway = (deltaSec: number) => {
    const blend = 1 - Math.exp(-deltaSec * CUTAWAY_DAMPING);
    for (const state of cutawayStates) {
      state.visibility += (state.targetVisibility - state.visibility) * blend;
      state.lift += (state.targetLift - state.lift) * blend;
      state.floor.group.position.y = state.floor.baseY + state.lift;
      state.floor.group.visible = state.visibility > HIDDEN_VISIBILITY_THRESHOLD;
      for (const { material, baseOpacity } of state.floor.fadeMaterials) {
        material.opacity = baseOpacity * state.visibility;
      }
    }
  };

  const raycaster = new Raycaster();
  const pointerNdc = new Vector2();
  let pointerDownAt: { x: number; y: number } | null = null;

  const findFloorId = (object: Object3D | null): FloorId | null => {
    for (let current = object; current; current = current.parent) {
      const floorId = current.userData.floorId as FloorId | undefined;
      if (floorId) return floorId;
    }
    return null;
  };

  const pickFloor = (clientX: number, clientY: number): FloorId | null => {
    const bounds = canvas.getBoundingClientRect();
    pointerNdc.set(
      ((clientX - bounds.left) / bounds.width) * 2 - 1,
      -((clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointerNdc, camera);
    const pickableFloors = cutawayStates
      .filter((state) => state.targetVisibility === 1)
      .map((state) => state.floor.group);
    const [hit] = raycaster.intersectObjects(pickableFloors, true);
    return hit ? findFloorId(hit.object) : null;
  };

  const handlePointerDown = (event: PointerEvent) => {
    pointerDownAt = { x: event.clientX, y: event.clientY };
  };

  const handlePointerUp = (event: PointerEvent) => {
    if (!pointerDownAt) return;
    const moved = Math.hypot(event.clientX - pointerDownAt.x, event.clientY - pointerDownAt.y);
    pointerDownAt = null;
    if (moved > CLICK_MOVE_TOLERANCE_PX) return;
    const floorId = pickFloor(event.clientX, event.clientY);
    if (floorId) toggleFloor(floorId);
  };

  canvas.addEventListener('pointerdown', handlePointerDown);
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
      zoneLevels.set(zoneId, level);
    },
    onActiveFloorChange(listener) {
      activeFloorListeners.add(listener);
      return () => activeFloorListeners.delete(listener);
    },
    dispose() {
      void renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointerup', handlePointerUp);
      activeFloorListeners.clear();
      zoneLevels.clear();
      cameraRig.dispose();
      disposeSceneResources();
      void renderer.dispose();
    },
  };
}
