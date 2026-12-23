import { CORE_MAIN, CORE_WEST, LOBBY_ENTRANCE_GAP, NORTH_CONFERENCE_ROOM, SHELL } from './floorplan010';

export interface EquipmentPlacement {
  x: number;
  z: number;
  rotationY: number;
  insidePartition: boolean;
}

const QUARTER_TURN = Math.PI / 2;
const midpoint = (a: number, b: number) => (a + b) / 2;

const coreNorthZ = CORE_MAIN.bounds.minZ;
const coreSouthZ = CORE_MAIN.bounds.maxZ;
const northBayZ = midpoint(SHELL.minZ, coreNorthZ);
const southWingZ = midpoint(coreSouthZ, SHELL.maxZ);
const eastWingX = midpoint(CORE_MAIN.bounds.maxX, SHELL.maxX);
const coreMainEastSideX = CORE_MAIN.bounds.maxX + 0.95;
const [officeDividerNorthZ, officeDividerSouthZ] = CORE_WEST.officeDividerZ;

const openFloor = (x: number, z: number, rotationY = 0): EquipmentPlacement => ({
  x,
  z,
  rotationY,
  insidePartition: false,
});

export const EQUIPMENT_PLACEMENTS: Readonly<Record<string, EquipmentPlacement>> = {
  EQP_1F_Panel01: openFloor(coreMainEastSideX, -1, QUARTER_TURN),
  EQP_1F_Conveyor01: openFloor(5.5, northBayZ),
  EQP_1F_Ups01: openFloor(CORE_WEST.bounds.maxX - 1.9, CORE_WEST.bounds.maxZ + 1.1),
  EQP_1F_Sensor01: openFloor(midpoint(LOBBY_ENTRANCE_GAP.minX, LOBBY_ENTRANCE_GAP.maxX), SHELL.maxZ - 3),
  EQP_2F_Conveyor01: openFloor(4.5, northBayZ),
  EQP_2F_Hvac01: openFloor(eastWingX, 2),
  EQP_2F_Panel01: openFloor(CORE_WEST.bounds.maxX - 0.9, CORE_WEST.bounds.maxZ + 0.6),
  EQP_2F_Sensor01: openFloor(7.5, southWingZ),
  EQP_3F_Ups01: openFloor(CORE_WEST.shaftWallX - 0.9, midpoint(officeDividerNorthZ, officeDividerSouthZ)),
  EQP_3F_Panel01: openFloor(coreMainEastSideX, -1, QUARTER_TURN),
  EQP_4F_Hvac01: openFloor(eastWingX, coreNorthZ + 1.7),
  EQP_4F_Sensor01: {
    x: midpoint(NORTH_CONFERENCE_ROOM.minX, NORTH_CONFERENCE_ROOM.maxX),
    z: midpoint(NORTH_CONFERENCE_ROOM.minZ, NORTH_CONFERENCE_ROOM.maxZ),
    rotationY: 0,
    insidePartition: true,
  },
};
