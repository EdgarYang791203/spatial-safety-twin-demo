import { WebGPURenderer } from 'three/webgpu';

export type RendererBackendKind = 'webgpu' | 'webgl2';

const MAX_PIXEL_RATIO = 2;

export interface RendererHandle {
  renderer: WebGPURenderer;
  backend: RendererBackendKind;
}

export async function createRenderer(canvas: HTMLCanvasElement): Promise<RendererHandle> {
  const renderer = new WebGPURenderer({ canvas, antialias: true });
  await renderer.init();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  const backend: RendererBackendKind = 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2';
  return { renderer, backend };
}
