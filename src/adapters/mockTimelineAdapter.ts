import type { TimelineEvent } from '../types/twin';
import type { AgentEventHandler, AgentEventSource } from './eventSource';

const SITE_ID = 'HQ';
const TIMELINE_START = Date.parse('2026-12-23T19:30:00+08:00');

const isoAt = (atSec: number) => new Date(TIMELINE_START + atSec * 1000).toISOString();

export const MOCK_TIMELINE: readonly TimelineEvent[] = [
  {
    atSec: 4,
    event: {
      id: 'evt-0001',
      timestamp: isoAt(4),
      siteId: SITE_ID,
      floorId: '2F',
      sourceCameraId: 'CAM_2F_01',
      targetZoneId: 'ZONE_2F_RingCorridor',
      eventType: 'normal_patrol',
      level: 'normal',
      confidence: 0.97,
      summary: '2F 環狀走道例行巡檢，通道淨空。',
      clipRangeSec: [0, 15],
    },
  },
  {
    atSec: 18,
    event: {
      id: 'evt-0002',
      timestamp: isoAt(18),
      siteId: SITE_ID,
      floorId: '3F',
      sourceCameraId: 'CAM_3F_02',
      targetZoneId: 'ZONE_3F_CenterAisle',
      eventType: 'object_dropped',
      level: 'warning',
      confidence: 0.82,
      summary: '3F 雙核心中軸通道偵測到掉落物，位於攝影機覆蓋邊緣。',
      clipRangeSec: [12, 27],
    },
  },
  {
    atSec: 33,
    event: {
      id: 'evt-0003',
      timestamp: isoAt(33),
      siteId: SITE_ID,
      floorId: '3F',
      sourceCameraId: 'CAM_3F_02',
      targetZoneId: 'ZONE_3F_CoreMain',
      eventType: 'exit_blocked',
      level: 'critical',
      confidence: 0.91,
      summary: '3F 主核心樓梯前廳遭物品堵塞，逃生動線受阻。',
      clipRangeSec: [27, 42],
    },
  },
  {
    atSec: 51,
    event: {
      id: 'evt-0004',
      timestamp: isoAt(51),
      siteId: SITE_ID,
      floorId: '4F',
      sourceCameraId: 'CAM_4F_01',
      targetZoneId: 'ZONE_4F_ConfNorth',
      eventType: 'intrusion',
      level: 'critical',
      confidence: 0.88,
      summary: '4F 北側大型會議室於下班時段偵測到非授權人員進入。',
      clipRangeSec: [45, 60],
    },
  },
];

export function createMockTimelineAdapter(
  timeline: readonly TimelineEvent[] = MOCK_TIMELINE,
): AgentEventSource {
  const handlers = new Set<AgentEventHandler>();
  let timers: ReturnType<typeof setTimeout>[] = [];

  const stop = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  return {
    subscribe(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    start() {
      stop();
      timers = timeline.map(({ atSec, event }) =>
        setTimeout(() => handlers.forEach((handler) => handler(event)), atSec * 1000),
      );
    },
    stop,
  };
}
