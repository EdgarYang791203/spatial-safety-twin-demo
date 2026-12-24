import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { type PerspectiveCamera, Vector3 } from 'three/webgpu';

export interface CameraView {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

export const OVERVIEW_VIEW: CameraView = {
  position: [40, 36, 50],
  target: [0, 6, 0],
};

export const floorCloseupView = (baseY: number): CameraView => ({
  position: [12, baseY + 37, 35],
  target: [0, baseY, 1],
});

const FLIGHT_DURATION_MS = 1100;
const MIN_ORBIT_DISTANCE = 8;
const MAX_ORBIT_DISTANCE = 150;
const MAX_POLAR_ANGLE = Math.PI * 0.49;

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

interface Flight {
  startedAt: number;
  fromPosition: Vector3;
  fromTarget: Vector3;
  toPosition: Vector3;
  toTarget: Vector3;
}

export interface CameraRig {
  jumpTo(view: CameraView): void;
  flyTo(view: CameraView): void;
  update(nowMs: number): void;
  dispose(): void;
}

export function createCameraRig(camera: PerspectiveCamera, domElement: HTMLElement): CameraRig {
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.minDistance = MIN_ORBIT_DISTANCE;
  controls.maxDistance = MAX_ORBIT_DISTANCE;
  controls.maxPolarAngle = MAX_POLAR_ANGLE;

  let flight: Flight | null = null;
  const cancelFlight = () => {
    flight = null;
  };
  controls.addEventListener('start', cancelFlight);

  return {
    jumpTo(view) {
      flight = null;
      camera.position.set(...view.position);
      controls.target.set(...view.target);
      controls.update();
    },
    flyTo(view) {
      flight = {
        startedAt: performance.now(),
        fromPosition: camera.position.clone(),
        fromTarget: controls.target.clone(),
        toPosition: new Vector3(...view.position),
        toTarget: new Vector3(...view.target),
      };
    },
    update(nowMs) {
      if (flight) {
        const progress = Math.min((nowMs - flight.startedAt) / FLIGHT_DURATION_MS, 1);
        const eased = easeInOutCubic(progress);
        camera.position.lerpVectors(flight.fromPosition, flight.toPosition, eased);
        controls.target.lerpVectors(flight.fromTarget, flight.toTarget, eased);
        if (progress >= 1) flight = null;
      }
      controls.update();
    },
    dispose() {
      controls.removeEventListener('start', cancelFlight);
      controls.dispose();
    },
  };
}

export const equipmentCloseupView = (x: number, baseY: number, z: number): CameraView => ({
  position: [x + 8, baseY + 19, z + 19],
  target: [x, baseY + 1, z],
});

export const areaCloseupView = (x: number, baseY: number, z: number): CameraView => ({
  position: [x + 10, baseY + 29, z + 29],
  target: [x, baseY + 1, z],
});
