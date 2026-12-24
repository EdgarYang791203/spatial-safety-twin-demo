import type { FloorId } from '../types/twin';
import {
  CORE_MAIN,
  CORE_MAIN_STAIR_LOBBY,
  CORE_WEST,
  FLOOR_IDS,
  LOBBY_ENTRANCE_GAP,
  LOBBY_FLOOR_ID,
  NORTH_BREAKOUT_ROOM,
  NORTH_CONFERENCE_ROOM,
  type Rect,
  SHELL,
} from './floorplan010';

export interface ZoneDefinition {
  zoneId: string;
  floorId: FloorId;
  label: string;
  aliases: readonly string[];
  outline: Rect;
  hole?: Rect;
  insidePartition: boolean;
}

export interface CameraDefinition {
  cameraId: string;
  floorId: FloorId;
  label: string;
  x: number;
  z: number;
  aimX: number;
  aimZ: number;
  range: number;
  horizontalFovDeg: number;
}

export const CAMERA_MOUNT_HEIGHT = 3;

const RING_CORRIDOR_WIDTH = 1.6;
const WALL_CLEARANCE = 0.2;
const ZONE_GAP = 0.3;
const NORTH_BAY_SIDE_MARGIN = 1.2;
const NORTH_BAY_NORTH_MARGIN = 0.8;
const LOBBY_SIDE_EXTENSION = 2;
const LOBBY_SOUTH_MARGIN = 0.5;
const CAMERA_CORNER_INSET_X = 2.6;
const CAMERA_CORNER_INSET_Z = 2.4;
const AISLE_CAMERA_SETBACK = 1;

const expand = (rect: Rect, margin: number): Rect => ({
  minX: rect.minX - margin,
  maxX: rect.maxX + margin,
  minZ: rect.minZ - margin,
  maxZ: rect.maxZ + margin,
});

const CORES: Rect = {
  minX: Math.min(CORE_WEST.bounds.minX, CORE_MAIN.bounds.minX),
  maxX: Math.max(CORE_WEST.bounds.maxX, CORE_MAIN.bounds.maxX),
  minZ: Math.min(CORE_WEST.bounds.minZ, CORE_MAIN.bounds.minZ),
  maxZ: Math.max(CORE_WEST.bounds.maxZ, CORE_MAIN.bounds.maxZ),
};
const RING_OUTER = expand(CORES, RING_CORRIDOR_WIDTH);

const CENTER_AISLE: Rect = {
  minX: CORE_WEST.bounds.maxX + WALL_CLEARANCE,
  maxX: CORE_MAIN.bounds.minX - WALL_CLEARANCE,
  minZ: CORES.minZ,
  maxZ: CORES.maxZ,
};
const EXEC_WEST: Rect = expand(
  {
    minX: CORE_WEST.bounds.minX,
    maxX: CORE_WEST.shaftWallX,
    minZ: CORE_WEST.bounds.minZ,
    maxZ: CORE_WEST.bounds.maxZ,
  },
  -WALL_CLEARANCE,
);
const NORTH_BAY: Rect = {
  minX: SHELL.minX + NORTH_BAY_SIDE_MARGIN,
  maxX: SHELL.maxX - NORTH_BAY_SIDE_MARGIN,
  minZ: SHELL.minZ + NORTH_BAY_NORTH_MARGIN,
  maxZ: RING_OUTER.minZ - ZONE_GAP,
};
const LOBBY: Rect = {
  minX: LOBBY_ENTRANCE_GAP.minX - LOBBY_SIDE_EXTENSION,
  maxX: LOBBY_ENTRANCE_GAP.maxX + LOBBY_SIDE_EXTENSION,
  minZ: RING_OUTER.maxZ + ZONE_GAP,
  maxZ: SHELL.maxZ - LOBBY_SOUTH_MARGIN,
};

const FLOORS_WITH_NORTH_ROOMS: readonly FloorId[] = ['3F', '4F'];

const zonesForFloor = (floorId: FloorId): ZoneDefinition[] => {
  const zone = (
    id: string,
    label: string,
    aliases: readonly string[],
    outline: Rect,
    options: { hole?: Rect; insidePartition?: boolean } = {},
  ): ZoneDefinition => ({
    zoneId: `ZONE_${floorId}_${id}`,
    floorId,
    label: `${floorId} ${label}`,
    aliases,
    outline,
    hole: options.hole,
    insidePartition: options.insidePartition ?? false,
  });

  const zones = [
    zone('CenterAisle', '雙核心中軸通道', ['中軸通道', '中軸', '夾道'], CENTER_AISLE),
    zone('CoreMain', '主核心樓梯前廳', ['樓梯前廳', '樓梯', '逃生口'], expand(CORE_MAIN_STAIR_LOBBY, -WALL_CLEARANCE)),
    zone('RingCorridor', '環狀主走道', ['環狀走道', '主走道', '走道'], RING_OUTER, { hole: CORES }),
    zone('ExecWest', '西側獨立辦公室', ['獨立辦公室', '辦公室'], EXEC_WEST),
  ];
  if (FLOORS_WITH_NORTH_ROOMS.includes(floorId)) {
    zones.push(
      zone('ConfNorth', '北側大型會議室', ['會議室'], expand(NORTH_CONFERENCE_ROOM, -WALL_CLEARANCE), {
        insidePartition: true,
      }),
      zone('BreakoutNE', '東北休憩區', ['休憩區', '茶水'], expand(NORTH_BREAKOUT_ROOM, -WALL_CLEARANCE), {
        insidePartition: true,
      }),
    );
  } else {
    zones.push(zone('NorthBay', '北翼設備作業區', ['設備作業區', '作業區', '北翼'], NORTH_BAY));
  }
  if (floorId === LOBBY_FLOOR_ID) zones.push(zone('Lobby', '主出入口大廳', ['大廳', '出入口'], LOBBY));
  return zones;
};

const aisleMidX = (CENTER_AISLE.minX + CENTER_AISLE.maxX) / 2;
const conferenceMidX = (NORTH_CONFERENCE_ROOM.minX + NORTH_CONFERENCE_ROOM.maxX) / 2;
const conferenceMidZ = (NORTH_CONFERENCE_ROOM.minZ + NORTH_CONFERENCE_ROOM.maxZ) / 2;

const camerasForFloor = (floorId: FloorId): CameraDefinition[] => {
  const camera = (
    id: string,
    label: string,
    position: readonly [number, number],
    aim: readonly [number, number],
    range: number,
    horizontalFovDeg = 70,
  ): CameraDefinition => ({
    cameraId: `CAM_${floorId}_${id}`,
    floorId,
    label: `${floorId} ${label}`,
    x: position[0],
    z: position[1],
    aimX: aim[0],
    aimZ: aim[1],
    range,
    horizontalFovDeg,
  });

  return [
    camera(
      '01',
      '西北角外環走道',
      [SHELL.minX + CAMERA_CORNER_INSET_X, SHELL.minZ + CAMERA_CORNER_INSET_Z],
      [conferenceMidX, conferenceMidZ],
      25,
      60,
    ),
    camera(
      '02',
      '雙核心中軸通道北端',
      [aisleMidX, CORES.minZ - AISLE_CAMERA_SETBACK],
      [aisleMidX, CORES.maxZ],
      14,
      50,
    ),
    camera(
      '03',
      '東南側外環走道',
      [SHELL.maxX - CAMERA_CORNER_INSET_X, SHELL.maxZ - CAMERA_CORNER_INSET_Z],
      [10, 4],
      17,
    ),
    camera(
      '04',
      '西南側外環走道',
      [SHELL.minX + CAMERA_CORNER_INSET_X, SHELL.maxZ - CAMERA_CORNER_INSET_Z],
      [-9, 5],
      17,
    ),
  ];
};

export const SAFETY_ZONES: readonly ZoneDefinition[] = FLOOR_IDS.flatMap(zonesForFloor);
export const SAFETY_CAMERAS: readonly CameraDefinition[] = FLOOR_IDS.flatMap(camerasForFloor);
