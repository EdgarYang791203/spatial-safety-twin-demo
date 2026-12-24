import type { ClipSource } from './eventSource';
import { CCTV_MEDIA_SOURCES } from './mockCctvTracks';

const RETRIEVAL_LATENCY_MS = 600;

export function createMockClipSource(): ClipSource {
  return {
    requestClip(event) {
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve({
            eventId: event.id,
            cameraId: event.sourceCameraId,
            rangeSec: event.clipRangeSec,
            mediaSrc: CCTV_MEDIA_SOURCES[event.sourceCameraId] ?? null,
          });
        }, RETRIEVAL_LATENCY_MS);
      });
    },
  };
}
