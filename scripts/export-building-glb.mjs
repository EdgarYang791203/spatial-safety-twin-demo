import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const OUTPUT_FILE = 'public/models/hq_twin_010.glb';
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
};

const vite = await createServer({
  root: projectRoot,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
});

try {
  const { buildProceduralArchitecture } = await vite.ssrLoadModule('/src/layers/architectureLayer.ts');
  const { Mesh } = await import('three/webgpu');
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');

  const building = buildProceduralArchitecture();

  for (const floor of building.floors.values()) {
    for (const { material, baseOpacity } of floor.fadeMaterials) {
      material.transparent = baseOpacity < 1;
      material.opacity = baseOpacity;
    }
  }

  const instancedMeshes = [];
  building.root.traverse((object) => {
    if (object.isInstancedMesh) instancedMeshes.push(object);
  });
  for (const instanced of instancedMeshes) {
    const instanceGeometries = Array.from({ length: instanced.count }, (_, index) => {
      const matrix = instanced.matrix.clone();
      instanced.getMatrixAt(index, matrix);
      return instanced.geometry.clone().applyMatrix4(matrix);
    });
    const merged = new Mesh(mergeGeometries(instanceGeometries), instanced.material);
    merged.name = instanced.name;
    instanced.parent.add(merged);
    instanced.parent.remove(instanced);
  }

  building.root.updateMatrixWorld(true);
  const glb = await new GLTFExporter().parseAsync(building.root, { binary: true });

  const outputPath = path.join(projectRoot, OUTPUT_FILE);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, Buffer.from(glb));

  const nodeNames = [];
  building.root.traverse((object) => nodeNames.push(object.name));
  console.log(`Wrote ${OUTPUT_FILE} (${(glb.byteLength / 1024).toFixed(1)} KB, ${nodeNames.length} nodes)`);
} finally {
  await vite.close();
}
