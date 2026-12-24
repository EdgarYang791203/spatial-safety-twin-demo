import type { FloorId } from '../types/twin';

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WallSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

export interface PlanPoint {
  x: number;
  z: number;
}

const IMAGE_SHELL_PX = { left: 292, right: 2068, top: 128, bottom: 1348 };
const SHELL_WIDTH_M = 40;
const METERS_PER_PIXEL = SHELL_WIDTH_M / (IMAGE_SHELL_PX.right - IMAGE_SHELL_PX.left);
const IMAGE_CENTER_PX = {
  x: (IMAGE_SHELL_PX.left + IMAGE_SHELL_PX.right) / 2,
  y: (IMAGE_SHELL_PX.top + IMAGE_SHELL_PX.bottom) / 2,
};

const roundToCentimeter = (meters: number) => Math.round(meters * 100) / 100;
const xFromPx = (px: number) => roundToCentimeter((px - IMAGE_CENTER_PX.x) * METERS_PER_PIXEL);
const zFromPx = (py: number) => roundToCentimeter((py - IMAGE_CENTER_PX.y) * METERS_PER_PIXEL);

const rectFromPx = (left: number, right: number, top: number, bottom: number): Rect => ({
  minX: xFromPx(left),
  maxX: xFromPx(right),
  minZ: zFromPx(top),
  maxZ: zFromPx(bottom),
});

const wallFromPx = (ax: number, ay: number, bx: number, by: number): WallSegment => ({
  ax: xFromPx(ax),
  az: zFromPx(ay),
  bx: xFromPx(bx),
  bz: zFromPx(by),
});

export const FLOOR_IDS: readonly FloorId[] = ['1F', '2F', '3F', '4F'];
export const FLOOR_TO_FLOOR = 3.8;
export const SLAB_THICKNESS = 0.25;
export const WALL_HEIGHT = FLOOR_TO_FLOOR - SLAB_THICKNESS;
export const EXTERIOR_WALL_THICKNESS = 0.25;
export const PARTITION_THICKNESS = 0.15;
export const COLUMN_RADIUS = 0.35;
export const COLUMN_RADIAL_SEGMENTS = 12;
export const CORNER_PILLAR_LEG = 1.25;
export const CORNER_PILLAR_THICKNESS = 0.45;
export const STAIR_BLOCK_HEIGHT = 1.4;

export const floorBaseY = (floorId: FloorId) => FLOOR_IDS.indexOf(floorId) * FLOOR_TO_FLOOR;

export const SHELL: Rect = rectFromPx(
  IMAGE_SHELL_PX.left,
  IMAGE_SHELL_PX.right,
  IMAGE_SHELL_PX.top,
  IMAGE_SHELL_PX.bottom,
);

const COLUMN_ROW_X_PX = [372, 696, 1021, 1346, 1672, 1997];
const NORTH_COLUMN_ROW_Y_PX = 197;
const SOUTH_COLUMN_ROW_Y_PX = 1275;
const WEST_COLUMN_X_PX = 372;
const WEST_MIDDLE_COLUMN_Y_PX = [467, 737, 1012];

export const COLUMN_POSITIONS: readonly PlanPoint[] = [
  ...COLUMN_ROW_X_PX.map((px) => ({ x: xFromPx(px), z: zFromPx(NORTH_COLUMN_ROW_Y_PX) })),
  ...COLUMN_ROW_X_PX.map((px) => ({ x: xFromPx(px), z: zFromPx(SOUTH_COLUMN_ROW_Y_PX) })),
  ...WEST_MIDDLE_COLUMN_Y_PX.map((py) => ({ x: xFromPx(WEST_COLUMN_X_PX), z: zFromPx(py) })),
];

export const CORE_WEST = {
  bounds: rectFromPx(537, 1040, 507, 1057),
  shaftWallX: xFromPx(860),
  officeDividerZ: [zFromPx(723), zFromPx(885)] as const,
  partitionWalls: [
    wallFromPx(537, 507, 860, 507),
    wallFromPx(537, 1057, 860, 1057),
    wallFromPx(537, 507, 537, 1057),
    wallFromPx(537, 723, 860, 723),
    wallFromPx(537, 885, 860, 885),
  ],
  structuralWalls: [
    wallFromPx(860, 507, 860, 1057),
    wallFromPx(860, 507, 1040, 507),
    wallFromPx(1040, 507, 1040, 1057),
    wallFromPx(860, 1057, 1040, 1057),
  ],
  shafts: [
    rectFromPx(895, 1003, 543, 635),
    rectFromPx(895, 1003, 643, 735),
    rectFromPx(895, 1003, 755, 1022),
  ],
};

export const CORE_MAIN = {
  bounds: rectFromPx(1152, 1675, 507, 1057),
  partitionWalls: [wallFromPx(1188, 708, 1640, 708), wallFromPx(1188, 853, 1640, 853)],
  structuralWalls: [
    wallFromPx(1152, 507, 1675, 507),
    wallFromPx(1675, 507, 1675, 1057),
    wallFromPx(1152, 1057, 1675, 1057),
    wallFromPx(1152, 507, 1152, 747),
    wallFromPx(1152, 820, 1152, 1057),
  ],
  shafts: [rectFromPx(1537, 1640, 630, 695), rectFromPx(1530, 1640, 867, 930)],
  stair: rectFromPx(1300, 1630, 722, 840),
};

const NORTH_PARTITION_WALLS: readonly WallSegment[] = [
  wallFromPx(1150, 165, 1150, 432),
  wallFromPx(1150, 432, 1912, 432),
  wallFromPx(1478, 165, 1478, 432),
  wallFromPx(1672, 165, 1672, 432),
];

const FLOORS_WITH_NORTH_PARTITIONS: readonly FloorId[] = ['3F', '4F'];

export const northPartitionWallsFor = (floorId: FloorId): readonly WallSegment[] =>
  FLOORS_WITH_NORTH_PARTITIONS.includes(floorId) ? NORTH_PARTITION_WALLS : [];

export const NORTH_CONFERENCE_ROOM: Rect = rectFromPx(1150, 1478, 165, 432);
export const NORTH_BREAKOUT_ROOM: Rect = rectFromPx(1672, 2050, 165, 432);
export const CORE_MAIN_STAIR_LOBBY: Rect = rectFromPx(1152, 1300, 708, 853);

export const LOBBY_ENTRANCE_GAP = { minX: -3, maxX: 3 };
export const LOBBY_FLOOR_ID: FloorId = '1F';
