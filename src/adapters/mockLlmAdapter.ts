import type {
  AgentEvent,
  AgentEventType,
  AlertLevel,
  CopilotContext,
  CopilotPlace,
  EquipmentSnapshot,
  LlmAnswer,
  LlmCopilot,
  LlmDiagnosis,
} from '../types/twin';

const MOCK_LATENCY_MS = 650;
const SEVERITY_RANK: Record<AlertLevel, number> = { normal: 0, warning: 1, critical: 2 };

export const COPILOT_PRESET_QUESTIONS: readonly string[] = [
  '目前最需要優先處理的異常是什麼？',
  '逃生動線有沒有受阻？',
  '動力配電盤 B2 在哪裡？',
];

interface EventNarrative {
  headline: (event: AgentEvent) => string;
  rootCause: string;
  recommendation: string;
}

const EVENT_NARRATIVES: Partial<Record<AgentEventType, EventNarrative>> = {
  object_dropped: {
    headline: (event) => `${event.floorId} 中軸通道出現掉落物`,
    rootCause: '人員搬運途中物品脫落，位置落在攝影機覆蓋邊緣，後續畫面可能追蹤不到。',
    recommendation: '通知該層巡檢人員 5 分鐘內清除，並確認是否影響通行寬度。',
  },
  camera_blindspot: {
    headline: (event) => `${event.floorId} 掉落物滯留於攝影機盲區`,
    rootCause: '掉落物超過 5 秒未移除，且位於雙核心夾道的覆蓋邊緣，單一攝影機無法持續確認現場。',
    recommendation: '立即派員到場，並評估在中軸通道南端加裝一支補盲攝影機。',
  },
  exit_blocked: {
    headline: (event) => `${event.floorId} 主核心樓梯口遭堵塞`,
    rootCause: '搬運人員把物品暫放在樓梯前廳門口，佔用逃生動線。',
    recommendation: '列為最高優先：立刻移除堵塞物，並向該層主管確認暫放原因。',
  },
  intrusion: {
    headline: (event) => `${event.floorId} 會議室於下班時段有人進入`,
    rootCause: '非授權時段偵測到人員由北側走道進入大型會議室，門禁紀錄無對應刷卡。',
    recommendation: '請保全到場確認身分，並調閱前 15 秒切片保存。',
  },
};

const FLOOR_ALIASES: Record<string, readonly string[]> = {
  '1F': ['1F', '1樓', '一樓'],
  '2F': ['2F', '2樓', '二樓'],
  '3F': ['3F', '3樓', '三樓'],
  '4F': ['4F', '4樓', '四樓'],
};

const normalize = (text: string) => text.replace(/\s+/g, '').toUpperCase();

const bySeverityThenRecency = (a: AgentEvent, b: AgentEvent) =>
  SEVERITY_RANK[b.level] - SEVERITY_RANK[a.level] || b.timestamp.localeCompare(a.timestamp);

const alertEvents = (context: CopilotContext) =>
  context.recentEvents.filter((event) => event.level !== 'normal').sort(bySeverityThenRecency);

const alarmingEquipment = (context: CopilotContext) =>
  context.equipment.filter((snapshot) => snapshot.activeAlarm !== undefined);

const eventStateLabel = (event: AgentEvent, context: CopilotContext) =>
  context.activeEventIds.includes(event.id) ? '目前告警中' : '稍早發生，圍籬已解除';

const diagnoseEvent = (event: AgentEvent): LlmDiagnosis | null => {
  const narrative = EVENT_NARRATIVES[event.eventType];
  if (!narrative) return null;
  return {
    id: `diag-${event.id}`,
    relatedEventIds: [event.id],
    headline: narrative.headline(event),
    rootCause: narrative.rootCause,
    recommendation: narrative.recommendation,
    level: event.level,
    focusFloorId: event.floorId,
    focusZoneId: event.targetZoneId,
    focusCameraId: event.sourceCameraId,
  };
};

const diagnoseCompoundRisk = (events: readonly AgentEvent[]): LlmDiagnosis[] => {
  const blocked = events.filter((event) => event.eventType === 'exit_blocked');
  return blocked.flatMap((exitEvent) => {
    const blindspot = events.find(
      (event) => event.eventType === 'camera_blindspot' && event.floorId === exitEvent.floorId,
    );
    if (!blindspot) return [];
    return [
      {
        id: `diag-compound-${exitEvent.id}`,
        relatedEventIds: [blindspot.id, exitEvent.id],
        headline: `${exitEvent.floorId} 複合風險：盲區雜物與逃生口堵塞接連發生`,
        rootCause: '同一層在一分鐘內先後出現盲區掉落物與樓梯口堵塞，兩者都落在雙核心夾道，研判是同一批搬運作業造成。',
        recommendation: '暫停該層搬運作業，清空中軸通道與樓梯前廳後再復工。',
        level: 'critical',
        focusFloorId: exitEvent.floorId,
        focusZoneId: exitEvent.targetZoneId,
        focusCameraId: exitEvent.sourceCameraId,
      },
    ];
  });
};

const diagnoseEquipment = (snapshot: EquipmentSnapshot): LlmDiagnosis => {
  const isCritical = snapshot.activeAlarm?.severity === 'critical';
  return {
    id: `diag-${snapshot.equipmentId}`,
    relatedEventIds: [],
    headline: `${snapshot.floorId} ${snapshot.name} ${isCritical ? '故障停機' : '指標偏高'}`,
    rootCause: `${snapshot.activeAlarm?.code ?? ''}：${snapshot.activeAlarm?.message ?? ''}`,
    recommendation: isCritical
      ? `派維修人員到 ${snapshot.zoneId}，並以 ${snapshot.linkedCameraId} 確認周邊是否淨空。`
      : '持續觀察趨勢；若 10 分鐘內未回落，安排降載或檢修。',
    level: isCritical ? 'critical' : 'warning',
    focusFloorId: snapshot.floorId,
    focusZoneId: snapshot.zoneId,
    focusCameraId: snapshot.linkedCameraId,
    focusEquipmentId: snapshot.equipmentId,
  };
};

const buildDiagnoses = (context: CopilotContext): LlmDiagnosis[] => {
  const events = alertEvents(context);
  const latestPerZone = new Map<string, AgentEvent>();
  for (const event of [...events].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
    latestPerZone.set(event.targetZoneId, event);
  }
  const eventDiagnoses = [...latestPerZone.values()]
    .map(diagnoseEvent)
    .filter((diagnosis): diagnosis is LlmDiagnosis => diagnosis !== null);
  return [
    ...diagnoseCompoundRisk(events),
    ...eventDiagnoses,
    ...alarmingEquipment(context).map(diagnoseEquipment),
  ].sort((a, b) => SEVERITY_RANK[b.level] - SEVERITY_RANK[a.level]);
};

const answerPriority = (context: CopilotContext): Omit<LlmAnswer, 'id' | 'question'> => {
  const [topEvent] = alertEvents(context);
  const [faultedEquipment] = alarmingEquipment(context).filter(
    (snapshot) => snapshot.activeAlarm?.severity === 'critical',
  );
  if (topEvent && (topEvent.level === 'critical' || !faultedEquipment)) {
    return {
      answer: `優先處理 ${topEvent.targetZoneId}（${eventStateLabel(topEvent, context)}）：${topEvent.summary}來源攝影機 ${topEvent.sourceCameraId}，信心 ${Math.round(topEvent.confidence * 100)}%。`,
      focusZoneId: topEvent.targetZoneId,
      focusCameraId: topEvent.sourceCameraId,
    };
  }
  if (faultedEquipment) {
    return {
      answer: `優先處理 ${faultedEquipment.name}（${faultedEquipment.equipmentId}）：${faultedEquipment.activeAlarm?.message ?? ''}`,
      focusEquipmentId: faultedEquipment.equipmentId,
    };
  }
  return { answer: '目前沒有預警或告警事件，各樓層巡檢正常。' };
};

const answerEgress = (context: CopilotContext): Omit<LlmAnswer, 'id' | 'question'> => {
  const blocked = alertEvents(context).find((event) => event.eventType === 'exit_blocked');
  if (!blocked) return { answer: '目前沒有逃生口堵塞事件，各層主核心樓梯前廳皆淨空。' };
  return {
    answer: `有。${blocked.floorId} 主核心樓梯前廳（${blocked.targetZoneId}）${eventStateLabel(blocked, context)}：${blocked.summary}`,
    focusZoneId: blocked.targetZoneId,
    focusCameraId: blocked.sourceCameraId,
  };
};

const mentionedFloor = (question: string) =>
  Object.entries(FLOOR_ALIASES).find(([, aliases]) =>
    aliases.some((alias) => question.includes(normalize(alias))),
  )?.[0];

const placeKeywords = (place: CopilotPlace) =>
  [place.label.replace(place.floorId, ''), ...place.aliases].map(normalize);

const equipmentKeywords = (snapshot: EquipmentSnapshot) => {
  const compactName = normalize(snapshot.name);
  const nameWithoutCode = compactName.replace(/[A-Z0-9-]+$/, '');
  return [normalize(snapshot.equipmentId), compactName, nameWithoutCode].filter(
    (keyword) => keyword.length >= 2,
  );
};

const answerLocation = (
  question: string,
  context: CopilotContext,
): Omit<LlmAnswer, 'id' | 'question'> | null => {
  const floorId = mentionedFloor(question);
  const onMentionedFloor = (candidateFloorId: string) => !floorId || candidateFloorId === floorId;

  const equipment = context.equipment.find(
    (snapshot) =>
      onMentionedFloor(snapshot.floorId) &&
      equipmentKeywords(snapshot).some((keyword) => question.includes(keyword)),
  );
  if (equipment) {
    return {
      answer: `${equipment.name}（${equipment.equipmentId}）位於 ${equipment.floorId}，所屬區域 ${equipment.zoneId}，關聯攝影機 ${equipment.linkedCameraId}。`,
      focusEquipmentId: equipment.equipmentId,
    };
  }

  const zone = context.zones.find(
    (place) =>
      onMentionedFloor(place.floorId) &&
      placeKeywords(place).some((keyword) => question.includes(keyword)),
  );
  if (zone) {
    return { answer: `${zone.label} 對應電子圍籬 ${zone.id}。`, focusZoneId: zone.id };
  }
  return null;
};

const buildAnswer = (question: string, context: CopilotContext): Omit<LlmAnswer, 'id' | 'question'> => {
  const normalized = normalize(question);
  if (/逃生|樓梯|堵塞|疏散/.test(normalized) && !/哪|位置/.test(normalized)) return answerEgress(context);
  const location = answerLocation(normalized, context);
  if (location) return location;
  if (/逃生|樓梯|堵塞|疏散/.test(normalized)) return answerEgress(context);
  if (/優先|異常|告警|預警|狀況|風險/.test(normalized)) return answerPriority(context);
  return {
    answer: '模擬模式目前支援三類問題：異常優先順序、逃生動線狀態，以及機具或區域的位置（例如「3F 會議室在哪」）。',
  };
};

const afterLatency = <T>(produce: () => T): Promise<T> =>
  new Promise((resolve) => {
    setTimeout(() => resolve(produce()), MOCK_LATENCY_MS);
  });

export function createMockLlmCopilot(): LlmCopilot {
  let nextAnswerId = 1;
  return {
    diagnose(context) {
      return afterLatency(() => buildDiagnoses(context));
    },
    ask(question, context) {
      return afterLatency(() => ({
        id: `answer-${nextAnswerId++}`,
        question,
        ...buildAnswer(question, context),
      }));
    },
  };
}
