import { type BuildingModel, buildProceduralArchitecture } from '../layers/architectureLayer';

export const GLB_MODEL_URL = '/models/hq_twin_010.glb';

export type BuildingModelSource = { kind: 'procedural' } | { kind: 'glb'; url: string };

export async function loadBuildingModel(
  source: BuildingModelSource = { kind: 'procedural' },
): Promise<BuildingModel> {
  if (source.kind === 'glb') {
    throw new Error(`GLB building model loading is not implemented yet: ${source.url}`);
  }
  return buildProceduralArchitecture();
}
