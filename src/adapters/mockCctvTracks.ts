import type { AlertLevel, FloorId, TimelineProfile, TrackedActor, TrackedActorKind } from '../types/twin';

interface TrackKeyframe {
  sec: number;
  x: number;
  z: number;
  level?: AlertLevel;
}

interface Track {
  id: string;
  label: string;
  kind: TrackedActorKind;
  floorId: FloorId;
  keyframes: readonly TrackKeyframe[];
}

export const CCTV_MEDIA_SOURCES: Readonly<Partial<Record<string, string>>> = {};

const AISLE_X = -1.9;
const STAIR_DOOR = { x: -1.35, z: 1 };
const DROP_POINT = { x: -2.1, z: 2.4 };

const PALLET_POINT = { x: 7, z: 8 };

const BASE_TRACKS: readonly Track[] = [
  {
    id: 'track-patrol-2f',
    label: '巡檢人員',
    kind: 'person',
    floorId: '2F',
    keyframes: [
      { sec: 0, x: -13, z: -8.6 },
      { sec: 8, x: -3, z: -9.4 },
      { sec: 15, x: 7, z: -8.6 },
    ],
  },
  {
    id: 'track-carrier-3f',
    label: '人員',
    kind: 'person',
    floorId: '3F',
    keyframes: [
      { sec: 12, x: AISLE_X, z: 6.6 },
      { sec: 16, x: AISLE_X, z: 3 },
      { sec: 20, x: AISLE_X + 0.4, z: 7.6 },
    ],
  },
  {
    id: 'track-dropped-3f',
    label: '掉落物',
    kind: 'object',
    floorId: '3F',
    keyframes: [
      { sec: 16, ...DROP_POINT },
      { sec: 18, ...DROP_POINT, level: 'warning' },
      { sec: 23, ...DROP_POINT, level: 'critical' },
      { sec: 27, ...DROP_POINT },
    ],
  },
  {
    id: 'track-mover-3f',
    label: '搬運人員',
    kind: 'person',
    floorId: '3F',
    keyframes: [
      { sec: 27, x: AISLE_X, z: 7.4 },
      { sec: 30, x: AISLE_X - 0.3, z: 1.6 },
      { sec: 34, x: AISLE_X, z: 7.6 },
    ],
  },
  {
    id: 'track-blockage-3f',
    label: '堵塞物',
    kind: 'pile',
    floorId: '3F',
    keyframes: [
      { sec: 30, ...STAIR_DOOR, level: 'warning' },
      { sec: 33, ...STAIR_DOOR, level: 'critical' },
      { sec: 42, ...STAIR_DOOR },
    ],
  },
  {
    id: 'track-visitor-4f',
    label: '人員',
    kind: 'person',
    floorId: '4F',
    keyframes: [
      { sec: 45, x: -9, z: -10.4 },
      { sec: 51, x: -1.3, z: -9.8 },
    ],
  },
  {
    id: 'track-intruder-4f',
    label: '未授權人員',
    kind: 'person',
    floorId: '4F',
    keyframes: [
      { sec: 51, x: -1.3, z: -9.8, level: 'critical' },
      { sec: 55, x: 1.6, z: -10.6 },
      { sec: 60, x: 3.4, z: -9.2 },
    ],
  },
];

const STRESS_TEST_TRACKS: readonly Track[] = [
  {
    id: 'track-forklift-1f',
    label: '搬運人員',
    kind: 'person',
    floorId: '1F',
    keyframes: [
      { sec: 5, x: 13, z: 8.2 },
      { sec: 9, x: PALLET_POINT.x + 0.9, z: PALLET_POINT.z },
      { sec: 14, x: 0, z: 8.2 },
    ],
  },
  {
    id: 'track-pallet-1f',
    label: '佔用通道',
    kind: 'pile',
    floorId: '1F',
    keyframes: [
      { sec: 9, ...PALLET_POINT, level: 'warning' },
      { sec: 20, ...PALLET_POINT },
    ],
  },
  {
    id: 'track-blockage-2f',
    label: '堵塞物',
    kind: 'pile',
    floorId: '2F',
    keyframes: [
      { sec: 23, ...STAIR_DOOR, level: 'warning' },
      { sec: 26, ...STAIR_DOOR, level: 'critical' },
      { sec: 35, ...STAIR_DOOR },
    ],
  },
  {
    id: 'track-loiterer-4f',
    label: '徘徊人員',
    kind: 'person',
    floorId: '4F',
    keyframes: [
      { sec: 35, x: -5, z: 8.3 },
      { sec: 40, x: -11, z: 8.1, level: 'warning' },
      { sec: 45, x: -13, z: 8.4 },
      { sec: 50, x: -9.5, z: 8.1 },
    ],
  },
];

const TRACKS_BY_PROFILE: Record<TimelineProfile, readonly Track[]> = {
  off_peak: BASE_TRACKS,
  stress_test: [...BASE_TRACKS, ...STRESS_TEST_TRACKS],
};

const lerp = (from: number, to: number, ratio: number) => from + (to - from) * ratio;

const actorAt = (track: Track, sec: number): TrackedActor | null => {
  let level: AlertLevel = 'normal';
  for (let index = 0; index < track.keyframes.length - 1; index += 1) {
    const from = track.keyframes[index];
    const to = track.keyframes[index + 1];
    if (!from || !to) continue;
    level = from.level ?? level;
    if (sec < from.sec || sec >= to.sec) continue;
    const ratio = (sec - from.sec) / (to.sec - from.sec || 1);
    return {
      id: track.id,
      label: track.label,
      kind: track.kind,
      floorId: track.floorId,
      x: lerp(from.x, to.x, ratio),
      z: lerp(from.z, to.z, ratio),
      level,
    };
  }
  return null;
};

export function trackedActorsAt(sec: number, profile: TimelineProfile): TrackedActor[] {
  return TRACKS_BY_PROFILE[profile].map((track) => actorAt(track, sec)).filter((actor): actor is TrackedActor => actor !== null);
}
