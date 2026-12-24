import type { AlertLevel } from '../types/twin';

const SEVERITY_RANK: Record<AlertLevel, number> = { normal: 0, warning: 1, critical: 2 };

export const higherAlertLevel = (a: AlertLevel, b: AlertLevel): AlertLevel =>
  SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;

export const highestAlertLevel = (levels: Iterable<AlertLevel>): AlertLevel => {
  let highest: AlertLevel = 'normal';
  for (const level of levels) highest = higherAlertLevel(highest, level);
  return highest;
};

export const collectLevels = <T>(
  items: Iterable<T>,
  idOf: (item: T) => string,
  levelOf: (item: T) => AlertLevel,
): Map<string, AlertLevel> => {
  const levels = new Map<string, AlertLevel>();
  for (const item of items) {
    const id = idOf(item);
    levels.set(id, higherAlertLevel(levels.get(id) ?? 'normal', levelOf(item)));
  }
  return levels;
};

export interface AlertBoard {
  replaceSource(source: string, levels: ReadonlyMap<string, AlertLevel>): void;
  forEach(visit: (id: string, level: AlertLevel) => void): void;
}

export function createAlertBoard(onChange: (id: string, level: AlertLevel) => void): AlertBoard {
  const levelsBySource = new Map<string, ReadonlyMap<string, AlertLevel>>();
  const effectiveLevels = new Map<string, AlertLevel>();

  const mergedLevelOf = (id: string) =>
    highestAlertLevel([...levelsBySource.values()].map((levels) => levels.get(id) ?? 'normal'));

  return {
    replaceSource(source, levels) {
      const affectedIds = new Set([...(levelsBySource.get(source)?.keys() ?? []), ...levels.keys()]);
      levelsBySource.set(source, levels);
      for (const id of affectedIds) {
        const merged = mergedLevelOf(id);
        if ((effectiveLevels.get(id) ?? 'normal') === merged) continue;
        effectiveLevels.set(id, merged);
        onChange(id, merged);
      }
    },
    forEach(visit) {
      effectiveLevels.forEach((level, id) => visit(id, level));
    },
  };
}
