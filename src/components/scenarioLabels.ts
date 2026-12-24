import type { SimulationScenario } from '../types/twin';

export const SCENARIO_LABEL: Record<SimulationScenario, string> = {
  normal: '離峰',
  peak: '壓力測試',
  fault_drill: '異常演練',
};

export const SCENARIO_ORDER: readonly SimulationScenario[] = ['normal', 'peak', 'fault_drill'];
