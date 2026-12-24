import type { TimelineEvent, TimelineProfile } from '../types/twin';
import type { AgentEventHandler, TimelinePlayer, TimelineState } from './eventSource';

const SITE_ID = 'HQ';
const TIMELINE_DURATION_SEC = 60;
const TICK_INTERVAL_MS = 100;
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
    atSec: 23,
    event: {
      id: 'evt-0003',
      timestamp: isoAt(23),
      siteId: SITE_ID,
      floorId: '3F',
      sourceCameraId: 'CAM_3F_02',
      targetZoneId: 'ZONE_3F_CenterAisle',
      eventType: 'camera_blindspot',
      level: 'critical',
      confidence: 0.86,
      summary: '3F 中軸通道掉落物滯留於攝影機盲區邊緣超過 5 秒，升級為盲區告警。',
      clipRangeSec: [12, 27],
    },
  },
  {
    atSec: 33,
    event: {
      id: 'evt-0004',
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
      id: 'evt-0005',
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

const STRESS_TEST_EXTRA_EVENTS: readonly TimelineEvent[] = [
  {
    atSec: 9,
    event: {
      id: 'evt-1001',
      timestamp: isoAt(9),
      siteId: SITE_ID,
      floorId: '1F',
      sourceCameraId: 'CAM_1F_03',
      targetZoneId: 'ZONE_1F_RingCorridor',
      eventType: 'object_dropped',
      level: 'warning',
      confidence: 0.79,
      summary: '1F 南側環狀走道遭棧板佔用，通行寬度不足。',
      clipRangeSec: [5, 20],
    },
  },
  {
    atSec: 26,
    event: {
      id: 'evt-1002',
      timestamp: isoAt(26),
      siteId: SITE_ID,
      floorId: '2F',
      sourceCameraId: 'CAM_2F_02',
      targetZoneId: 'ZONE_2F_CoreMain',
      eventType: 'exit_blocked',
      level: 'critical',
      confidence: 0.9,
      summary: '2F 主核心樓梯前廳堆放物料，逃生動線受阻。',
      clipRangeSec: [20, 35],
    },
  },
  {
    atSec: 40,
    event: {
      id: 'evt-1003',
      timestamp: isoAt(40),
      siteId: SITE_ID,
      floorId: '4F',
      sourceCameraId: 'CAM_4F_04',
      targetZoneId: 'ZONE_4F_ExecWest',
      eventType: 'intrusion',
      level: 'warning',
      confidence: 0.74,
      summary: '4F 西側獨立辦公室外有人員長時間徘徊。',
      clipRangeSec: [35, 50],
    },
  },
];

export const MOCK_TIMELINES: Record<TimelineProfile, readonly TimelineEvent[]> = {
  off_peak: MOCK_TIMELINE,
  stress_test: [...MOCK_TIMELINE, ...STRESS_TEST_EXTRA_EVENTS].sort((a, b) => a.atSec - b.atSec),
};

const isActiveAt = (entry: TimelineEvent, sec: number) =>
  entry.atSec <= sec && sec < entry.event.clipRangeSec[1];

export function createMockTimelinePlayer(
  initialTimeline: readonly TimelineEvent[] = MOCK_TIMELINE,
  durationSec = TIMELINE_DURATION_SEC,
): TimelinePlayer {
  let timeline = initialTimeline;
  const stateHandlers = new Set<(state: TimelineState) => void>();
  const triggerHandlers = new Set<AgentEventHandler>();
  let currentSec = 0;
  let playing = true;
  let replayEventId: string | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastTickMs = 0;

  const getState = (): TimelineState => ({
    currentSec,
    durationSec,
    playing,
    activeEvents: timeline.filter((entry) => isActiveAt(entry, currentSec)).map((entry) => entry.event),
    replayEventId,
  });

  const publish = () => {
    const state = getState();
    stateHandlers.forEach((handler) => handler(state));
  };

  const announceCrossed = (fromSec: number, toSec: number) => {
    for (const { atSec, event } of timeline) {
      if (fromSec < atSec && atSec <= toSec) triggerHandlers.forEach((handler) => handler(event));
    }
  };

  const advance = (elapsedSec: number) => {
    const previousSec = currentSec;
    const nextSec = previousSec + elapsedSec;
    const replayed = timeline.find((entry) => entry.event.id === replayEventId);
    if (replayed) {
      const clipEndSec = replayed.event.clipRangeSec[1];
      currentSec = Math.min(nextSec, clipEndSec);
      if (currentSec >= clipEndSec) playing = false;
      return;
    }
    if (nextSec >= durationSec) {
      announceCrossed(previousSec, durationSec);
      currentSec = nextSec - durationSec;
      announceCrossed(-1, currentSec);
      return;
    }
    currentSec = nextSec;
    announceCrossed(previousSec, currentSec);
  };

  const tick = () => {
    const nowMs = performance.now();
    const elapsedSec = (nowMs - lastTickMs) / 1000;
    lastTickMs = nowMs;
    if (!playing) return;
    advance(elapsedSec);
    publish();
  };

  const startTicking = () => {
    if (timer) return;
    lastTickMs = performance.now();
    timer = setInterval(tick, TICK_INTERVAL_MS);
  };

  const stopTicking = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  const replayedClipRange = () =>
    timeline.find((entry) => entry.event.id === replayEventId)?.event.clipRangeSec ?? null;

  const jumpTo = (sec: number, nextReplayEventId: string | null, nextPlaying: boolean) => {
    currentSec = Math.min(Math.max(sec, 0), durationSec);
    replayEventId = nextReplayEventId;
    playing = nextPlaying;
    publish();
  };

  return {
    get events() {
      return timeline;
    },
    durationSec,
    getState,
    subscribe(handler) {
      stateHandlers.add(handler);
      startTicking();
      handler(getState());
      return () => {
        stateHandlers.delete(handler);
        if (stateHandlers.size === 0) stopTicking();
      };
    },
    onEventTriggered(handler) {
      triggerHandlers.add(handler);
      return () => {
        triggerHandlers.delete(handler);
      };
    },
    play() {
      const clipRange = replayedClipRange();
      if (clipRange) {
        const isAtClipEnd = currentSec >= clipRange[1];
        jumpTo(isAtClipEnd ? clipRange[0] : currentSec, replayEventId, true);
        return;
      }
      const isAtEnd = currentSec >= durationSec;
      jumpTo(isAtEnd ? 0 : currentSec, null, true);
    },
    pause() {
      jumpTo(currentSec, replayEventId, false);
    },
    seek(sec) {
      const clipRange = replayedClipRange();
      if (clipRange) {
        jumpTo(Math.min(Math.max(sec, clipRange[0]), clipRange[1]), replayEventId, playing);
        return;
      }
      jumpTo(sec, null, playing);
    },
    replayClip(eventId) {
      const replayed = timeline.find((entry) => entry.event.id === eventId);
      if (replayed) jumpTo(replayed.event.clipRangeSec[0], eventId, true);
    },
    restart() {
      jumpTo(0, null, true);
    },
    loadTimeline(nextTimeline) {
      timeline = nextTimeline;
      jumpTo(0, null, true);
    },
  };
}
