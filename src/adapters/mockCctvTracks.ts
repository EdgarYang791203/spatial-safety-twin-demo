import type { AlertLevel } from '../types/twin';

export interface TrackingBox {
  label: string;
  level: AlertLevel;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TrackKeyframe {
  sec: number;
  x: number;
  y: number;
  width: number;
  height: number;
  level?: AlertLevel;
}

interface Track {
  cameraId: string;
  label: string;
  keyframes: readonly TrackKeyframe[];
}

export const CCTV_MEDIA_SOURCES: Readonly<Partial<Record<string, string>>> = {};

const TRACKS: readonly Track[] = [
  {
    cameraId: 'CAM_2F_01',
    label: '巡檢人員',
    keyframes: [
      { sec: 0, x: 0.12, y: 0.42, width: 0.07, height: 0.3 },
      { sec: 8, x: 0.48, y: 0.4, width: 0.065, height: 0.28 },
      { sec: 15, x: 0.82, y: 0.44, width: 0.07, height: 0.3 },
    ],
  },
  {
    cameraId: 'CAM_3F_02',
    label: '人員',
    keyframes: [
      { sec: 12, x: 0.56, y: 0.3, width: 0.06, height: 0.26 },
      { sec: 16, x: 0.47, y: 0.44, width: 0.085, height: 0.36 },
      { sec: 20, x: 0.2, y: 0.5, width: 0.1, height: 0.42 },
    ],
  },
  {
    cameraId: 'CAM_3F_02',
    label: '掉落物',
    keyframes: [
      { sec: 16, x: 0.5, y: 0.74, width: 0.09, height: 0.08, level: 'normal' },
      { sec: 18, x: 0.5, y: 0.74, width: 0.09, height: 0.08, level: 'warning' },
      { sec: 23, x: 0.5, y: 0.74, width: 0.09, height: 0.08, level: 'critical' },
      { sec: 27, x: 0.5, y: 0.74, width: 0.09, height: 0.08 },
    ],
  },
  {
    cameraId: 'CAM_3F_02',
    label: '搬運人員',
    keyframes: [
      { sec: 27, x: 0.8, y: 0.38, width: 0.08, height: 0.34 },
      { sec: 31, x: 0.66, y: 0.36, width: 0.075, height: 0.32 },
      { sec: 34, x: 0.9, y: 0.4, width: 0.08, height: 0.34 },
    ],
  },
  {
    cameraId: 'CAM_3F_02',
    label: '堵塞物',
    keyframes: [
      { sec: 30, x: 0.58, y: 0.5, width: 0.16, height: 0.22, level: 'warning' },
      { sec: 33, x: 0.58, y: 0.5, width: 0.16, height: 0.22, level: 'critical' },
      { sec: 42, x: 0.58, y: 0.5, width: 0.16, height: 0.22 },
    ],
  },
  {
    cameraId: 'CAM_4F_01',
    label: '人員',
    keyframes: [
      { sec: 45, x: 0.9, y: 0.4, width: 0.05, height: 0.22 },
      { sec: 51, x: 0.7, y: 0.36, width: 0.045, height: 0.2 },
    ],
  },
  {
    cameraId: 'CAM_4F_01',
    label: '未授權人員',
    keyframes: [
      { sec: 51, x: 0.7, y: 0.36, width: 0.045, height: 0.2, level: 'critical' },
      { sec: 56, x: 0.58, y: 0.33, width: 0.04, height: 0.18 },
      { sec: 60, x: 0.62, y: 0.34, width: 0.04, height: 0.18 },
    ],
  },
];

const lerp = (from: number, to: number, ratio: number) => from + (to - from) * ratio;

const boxAt = (track: Track, sec: number): TrackingBox | null => {
  let level: AlertLevel = 'normal';
  for (let index = 0; index < track.keyframes.length - 1; index += 1) {
    const from = track.keyframes[index];
    const to = track.keyframes[index + 1];
    if (!from || !to) continue;
    level = from.level ?? level;
    if (sec < from.sec || sec > to.sec) continue;
    const ratio = (sec - from.sec) / (to.sec - from.sec || 1);
    return {
      label: track.label,
      level,
      x: lerp(from.x, to.x, ratio),
      y: lerp(from.y, to.y, ratio),
      width: lerp(from.width, to.width, ratio),
      height: lerp(from.height, to.height, ratio),
    };
  }
  return null;
};

export function trackingBoxesAt(cameraId: string, sec: number): TrackingBox[] {
  return TRACKS.filter((track) => track.cameraId === cameraId)
    .map((track) => boxAt(track, sec))
    .filter((box): box is TrackingBox => box !== null);
}
