import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from 'three/webgpu';
import {
  COLUMN_POSITIONS,
  COLUMN_RADIAL_SEGMENTS,
  COLUMN_RADIUS,
  CORE_MAIN,
  CORE_WEST,
  CORNER_PILLAR_LEG,
  CORNER_PILLAR_THICKNESS,
  EXTERIOR_WALL_THICKNESS,
  FLOOR_IDS,
  LOBBY_ENTRANCE_GAP,
  LOBBY_FLOOR_ID,
  PARTITION_THICKNESS,
  type Rect,
  SHELL,
  SLAB_THICKNESS,
  STAIR_BLOCK_HEIGHT,
  WALL_HEIGHT,
  type WallSegment,
  floorBaseY,
  northPartitionWallsFor,
} from '../scene/floorplan010';
import type { FloorId } from '../types/twin';

export interface FadeMaterial {
  material: MeshStandardMaterial;
  baseOpacity: number;
}

export interface FloorHandle {
  id: FloorId;
  group: Group;
  baseY: number;
  fadeMaterials: FadeMaterial[];
  partitionWalls: { mesh: Mesh; fade: FadeMaterial } | null;
  slab: Mesh;
  floorPickTargets: Object3D[];
}

export interface BuildingModel {
  root: Group;
  floors: Map<FloorId, FloorHandle>;
}

const PALETTE = {
  slab: 0x1a2634,
  partition: 0xcbd5e1,
  core: 0x8ea3ba,
  shaft: 0x45586f,
  column: 0xa9bccf,
  cornerPillar: 0xe2e8f0,
  glass: 0x38bdf8,
};
const GLASS_OPACITY = 0.16;
const SOLID_RENDER_ORDER = 0;
const GLASS_RENDER_ORDER = 1;
const XRAY_WALL_OPACITY = 0.25;

const boxFromRect = (rect: Rect, minY: number, maxY: number) => {
  const geometry = new BoxGeometry(rect.maxX - rect.minX, maxY - minY, rect.maxZ - rect.minZ);
  geometry.translate((rect.minX + rect.maxX) / 2, (minY + maxY) / 2, (rect.minZ + rect.maxZ) / 2);
  return geometry;
};

const wallRect = (wall: WallSegment, thickness: number): Rect => {
  const half = thickness / 2;
  return {
    minX: Math.min(wall.ax, wall.bx) - half,
    maxX: Math.max(wall.ax, wall.bx) + half,
    minZ: Math.min(wall.az, wall.bz) - half,
    maxZ: Math.max(wall.az, wall.bz) + half,
  };
};

const wallsGeometry = (walls: readonly WallSegment[], thickness: number) =>
  walls.map((wall) => boxFromRect(wallRect(wall, thickness), SLAB_THICKNESS, SLAB_THICKNESS + WALL_HEIGHT));

const mergeAndRelease = (geometries: BufferGeometry[]) => {
  const merged = mergeGeometries(geometries);
  geometries.forEach((geometry) => geometry.dispose());
  return merged;
};

const glassBandRects = (floorId: FloorId): Rect[] => {
  const t = EXTERIOR_WALL_THICKNESS;
  const north: Rect = { minX: SHELL.minX, maxX: SHELL.maxX, minZ: SHELL.minZ, maxZ: SHELL.minZ + t };
  const west: Rect = { minX: SHELL.minX, maxX: SHELL.minX + t, minZ: SHELL.minZ, maxZ: SHELL.maxZ };
  const east: Rect = { minX: SHELL.maxX - t, maxX: SHELL.maxX, minZ: SHELL.minZ, maxZ: SHELL.maxZ };
  const southZ = { minZ: SHELL.maxZ - t, maxZ: SHELL.maxZ };
  const south: Rect[] =
    floorId === LOBBY_FLOOR_ID
      ? [
          { minX: SHELL.minX, maxX: LOBBY_ENTRANCE_GAP.minX, ...southZ },
          { minX: LOBBY_ENTRANCE_GAP.maxX, maxX: SHELL.maxX, ...southZ },
        ]
      : [{ minX: SHELL.minX, maxX: SHELL.maxX, ...southZ }];
  return [north, west, east, ...south];
};

const cornerPillarRects = (): Rect[] => {
  const leg = CORNER_PILLAR_LEG;
  const t = CORNER_PILLAR_THICKNESS;
  const corners = [
    { x: SHELL.minX, z: SHELL.minZ, dx: 1, dz: 1 },
    { x: SHELL.maxX, z: SHELL.minZ, dx: -1, dz: 1 },
    { x: SHELL.minX, z: SHELL.maxZ, dx: 1, dz: -1 },
    { x: SHELL.maxX, z: SHELL.maxZ, dx: -1, dz: -1 },
  ];
  return corners.flatMap(({ x, z, dx, dz }) => [
    {
      minX: Math.min(x, x + dx * leg),
      maxX: Math.max(x, x + dx * leg),
      minZ: Math.min(z, z + dz * t),
      maxZ: Math.max(z, z + dz * t),
    },
    {
      minX: Math.min(x, x + dx * t),
      maxX: Math.max(x, x + dx * t),
      minZ: Math.min(z, z + dz * leg),
      maxZ: Math.max(z, z + dz * leg),
    },
  ]);
};

function buildFloor(floorId: FloorId): FloorHandle {
  const fadeMaterials: FadeMaterial[] = [];
  const wallTop = SLAB_THICKNESS + WALL_HEIGHT;

  const createMaterial = (color: number, baseOpacity = 1) => {
    const material = new MeshStandardMaterial({
      color,
      roughness: 0.85,
      metalness: 0.05,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: baseOpacity === 1,
    });
    fadeMaterials.push({ material, baseOpacity });
    return material;
  };

  const createMesh = (part: string, geometry: BufferGeometry, material: MeshStandardMaterial) => {
    const mesh = new Mesh(geometry, material);
    mesh.name = `BLDG_${floorId}_${part}`;
    mesh.renderOrder = material.depthWrite ? SOLID_RENDER_ORDER : GLASS_RENDER_ORDER;
    return mesh;
  };

  const createPartGroup = (part: string, children: Mesh[]) => {
    const partGroup = new Group();
    partGroup.name = `BLDG_${floorId}_${part}`;
    partGroup.add(...children);
    return partGroup;
  };

  const coreMaterial = createMaterial(PALETTE.core);
  const shaftMaterial = createMaterial(PALETTE.shaft);
  const partitionMaterial = createMaterial(PALETTE.partition);

  const slab = createMesh('Slab', boxFromRect(SHELL, 0, SLAB_THICKNESS), createMaterial(PALETTE.slab));

  const northWalls = northPartitionWallsFor(floorId);
  const walls =
    northWalls.length > 0
      ? createMesh(
          'Walls',
          mergeAndRelease(wallsGeometry(northWalls, PARTITION_THICKNESS)),
          createMaterial(PALETTE.partition),
        )
      : null;

  const glass = createPartGroup('Glass', [
    createMesh(
      'Glass_Band',
      mergeAndRelease(glassBandRects(floorId).map((rect) => boxFromRect(rect, SLAB_THICKNESS, wallTop))),
      createMaterial(PALETTE.glass, GLASS_OPACITY),
    ),
    createMesh(
      'Glass_Corners',
      mergeAndRelease(cornerPillarRects().map((rect) => boxFromRect(rect, SLAB_THICKNESS, wallTop))),
      createMaterial(PALETTE.cornerPillar),
    ),
  ]);

  const columnGeometry = new CylinderGeometry(COLUMN_RADIUS, COLUMN_RADIUS, WALL_HEIGHT, COLUMN_RADIAL_SEGMENTS);
  const columns = new InstancedMesh(columnGeometry, createMaterial(PALETTE.column), COLUMN_POSITIONS.length);
  columns.name = `BLDG_${floorId}_Columns`;
  const columnMatrix = new Matrix4();
  COLUMN_POSITIONS.forEach((position, index) => {
    columnMatrix.makeTranslation(position.x, SLAB_THICKNESS + WALL_HEIGHT / 2, position.z);
    columns.setMatrixAt(index, columnMatrix);
  });
  columns.instanceMatrix.needsUpdate = true;

  const coreWest = createPartGroup('CoreWest', [
    createMesh(
      'CoreWest_Structure',
      mergeAndRelease(wallsGeometry(CORE_WEST.structuralWalls, EXTERIOR_WALL_THICKNESS)),
      coreMaterial,
    ),
    createMesh(
      'CoreWest_Offices',
      mergeAndRelease(wallsGeometry(CORE_WEST.partitionWalls, PARTITION_THICKNESS)),
      partitionMaterial,
    ),
    createMesh(
      'CoreWest_Shafts',
      mergeAndRelease(CORE_WEST.shafts.map((rect) => boxFromRect(rect, SLAB_THICKNESS, wallTop))),
      shaftMaterial,
    ),
  ]);

  const coreMain = createPartGroup('CoreMain', [
    createMesh(
      'CoreMain_Structure',
      mergeAndRelease(wallsGeometry(CORE_MAIN.structuralWalls, EXTERIOR_WALL_THICKNESS)),
      coreMaterial,
    ),
    createMesh(
      'CoreMain_Partitions',
      mergeAndRelease(wallsGeometry(CORE_MAIN.partitionWalls, PARTITION_THICKNESS)),
      partitionMaterial,
    ),
    createMesh(
      'CoreMain_Shafts',
      mergeAndRelease(CORE_MAIN.shafts.map((rect) => boxFromRect(rect, SLAB_THICKNESS, wallTop))),
      shaftMaterial,
    ),
    createMesh(
      'CoreMain_Stair',
      boxFromRect(CORE_MAIN.stair, SLAB_THICKNESS, SLAB_THICKNESS + STAIR_BLOCK_HEIGHT),
      shaftMaterial,
    ),
  ]);

  const baseY = floorBaseY(floorId);
  const group = new Group();
  group.name = `BLDG_${floorId}_Shell`;
  group.userData.floorId = floorId;
  group.position.y = baseY;
  group.add(slab, glass, columns, coreWest, coreMain);
  if (walls) group.add(walls);

  const wallsFade = fadeMaterials.find((entry) => entry.material === walls?.material);
  return {
    id: floorId,
    group,
    baseY,
    fadeMaterials,
    partitionWalls: walls && wallsFade ? { mesh: walls, fade: wallsFade } : null,
    slab,
    floorPickTargets: [slab, columns, ...coreWest.children, ...coreMain.children],
  };
}

export function buildProceduralArchitecture(): BuildingModel {
  const root = new Group();
  root.name = 'ArchitectureGroup';
  const floors = new Map<FloorId, FloorHandle>();
  for (const floorId of FLOOR_IDS) {
    const floor = buildFloor(floorId);
    floors.set(floorId, floor);
    root.add(floor.group);
  }
  return { root, floors };
}

export function applyPartitionXRay(model: BuildingModel, enabled: boolean): void {
  for (const floor of model.floors.values()) {
    if (!floor.partitionWalls) continue;
    const { mesh, fade } = floor.partitionWalls;
    fade.baseOpacity = enabled ? XRAY_WALL_OPACITY : 1;
    fade.material.depthWrite = !enabled;
    fade.material.needsUpdate = true;
    mesh.renderOrder = enabled ? GLASS_RENDER_ORDER : SOLID_RENDER_ORDER;
  }
}
