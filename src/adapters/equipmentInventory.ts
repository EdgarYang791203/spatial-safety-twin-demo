import type { EquipmentCategory, EquipmentStatus, FloorId } from '../types/twin';

export interface AlarmCodes {
  warning: string;
  fault: string;
}

export interface MetricProfile {
  key: string;
  label: string;
  unit: string;
  decimals: number;
  base: number;
  peak: number;
  standby: number;
  drift: number;
  warnThreshold?: number;
  faultThreshold?: number;
  alarmCodes?: AlarmCodes;
}

export interface EquipmentDefinition {
  equipmentId: string;
  name: string;
  category: EquipmentCategory;
  floorId: FloorId;
  zoneId: string;
  linkedCameraId: string;
  baselineStatus: EquipmentStatus;
}

const OVERTEMP_CODES: AlarmCodes = { warning: 'TEMP_HIGH_01', fault: 'OVERTEMP_02' };
const AIR_QUALITY_CODES: AlarmCodes = { warning: 'CO2_HIGH_01', fault: 'CO2_CRIT_02' };

export const METRIC_PROFILES: Record<EquipmentCategory, readonly MetricProfile[]> = {
  panel: [
    { key: 'temp_c', label: '盤體溫度', unit: '°C', decimals: 1, base: 42, peak: 57, standby: 27, drift: 0.4, warnThreshold: 65, faultThreshold: 80, alarmCodes: OVERTEMP_CODES },
    { key: 'load_pct', label: '負載率', unit: '%', decimals: 0, base: 58, peak: 84, standby: 0, drift: 2 },
    { key: 'power_kw', label: '輸出功率', unit: 'kW', decimals: 1, base: 36, peak: 52, standby: 0, drift: 1 },
  ],
  hvac: [
    { key: 'temp_c', label: '壓縮機溫度', unit: '°C', decimals: 1, base: 48, peak: 63, standby: 26, drift: 0.4, warnThreshold: 70, faultThreshold: 85, alarmCodes: OVERTEMP_CODES },
    { key: 'load_pct', label: '負載率', unit: '%', decimals: 0, base: 55, peak: 86, standby: 0, drift: 2 },
    { key: 'power_kw', label: '耗電功率', unit: 'kW', decimals: 1, base: 85, peak: 128, standby: 0, drift: 2 },
  ],
  conveyor: [
    { key: 'temp_c', label: '馬達溫度', unit: '°C', decimals: 1, base: 51, peak: 64, standby: 27, drift: 0.4, warnThreshold: 68, faultThreshold: 82, alarmCodes: OVERTEMP_CODES },
    { key: 'load_pct', label: '負載率', unit: '%', decimals: 0, base: 62, peak: 88, standby: 0, drift: 2 },
    { key: 'speed_mpm', label: '線速', unit: 'm/min', decimals: 1, base: 28, peak: 36, standby: 0, drift: 0.5 },
  ],
  ups: [
    { key: 'temp_c', label: '電池溫度', unit: '°C', decimals: 1, base: 29, peak: 35, standby: 25, drift: 0.3, warnThreshold: 40, faultThreshold: 50, alarmCodes: OVERTEMP_CODES },
    { key: 'load_pct', label: '負載率', unit: '%', decimals: 0, base: 45, peak: 72, standby: 0, drift: 2 },
    { key: 'battery_pct', label: '電池電量', unit: '%', decimals: 0, base: 98, peak: 94, standby: 100, drift: 0.5 },
  ],
  sensor: [
    { key: 'co2_ppm', label: 'CO₂ 濃度', unit: 'ppm', decimals: 0, base: 620, peak: 940, standby: 450, drift: 12, warnThreshold: 1000, faultThreshold: 1500, alarmCodes: AIR_QUALITY_CODES },
    { key: 'temp_c', label: '環境溫度', unit: '°C', decimals: 1, base: 24.5, peak: 26.8, standby: 24, drift: 0.2 },
    { key: 'humidity_pct', label: '相對濕度', unit: '%', decimals: 0, base: 55, peak: 62, standby: 55, drift: 1 },
  ],
};

export const FAULT_DRILL_EQUIPMENT_ID = 'EQP_2F_Panel01';

export const EQUIPMENT_INVENTORY: readonly EquipmentDefinition[] = [
  { equipmentId: 'EQP_1F_Panel01', name: '主配電盤 A1', category: 'panel', floorId: '1F', zoneId: 'ZONE_1F_CoreMain', linkedCameraId: 'CAM_1F_03', baselineStatus: 'running' },
  { equipmentId: 'EQP_1F_Conveyor01', name: '主分揀輸送機 01', category: 'conveyor', floorId: '1F', zoneId: 'ZONE_1F_NorthBay', linkedCameraId: 'CAM_1F_01', baselineStatus: 'running' },
  { equipmentId: 'EQP_1F_Ups01', name: '不斷電系統 UPS-01', category: 'ups', floorId: '1F', zoneId: 'ZONE_1F_RingCorridor', linkedCameraId: 'CAM_1F_04', baselineStatus: 'running' },
  { equipmentId: 'EQP_1F_Sensor01', name: '大廳環境感測站', category: 'sensor', floorId: '1F', zoneId: 'ZONE_1F_Lobby', linkedCameraId: 'CAM_1F_02', baselineStatus: 'running' },
  { equipmentId: 'EQP_2F_Conveyor01', name: '精密輸送線 L1', category: 'conveyor', floorId: '2F', zoneId: 'ZONE_2F_NorthBay', linkedCameraId: 'CAM_2F_01', baselineStatus: 'running' },
  { equipmentId: 'EQP_2F_Hvac01', name: '冰水空調機組 CH-01', category: 'hvac', floorId: '2F', zoneId: 'ZONE_2F_RingCorridor', linkedCameraId: 'CAM_2F_03', baselineStatus: 'running' },
  { equipmentId: FAULT_DRILL_EQUIPMENT_ID, name: '動力配電盤 B2', category: 'panel', floorId: '2F', zoneId: 'ZONE_2F_CenterAisle', linkedCameraId: 'CAM_2F_02', baselineStatus: 'running' },
  { equipmentId: 'EQP_2F_Sensor01', name: '溫濕度感測站', category: 'sensor', floorId: '2F', zoneId: 'ZONE_2F_RingCorridor', linkedCameraId: 'CAM_2F_04', baselineStatus: 'running' },
  { equipmentId: 'EQP_3F_Ups01', name: '機房備援 UPS-02', category: 'ups', floorId: '3F', zoneId: 'ZONE_3F_ExecWest', linkedCameraId: 'CAM_3F_04', baselineStatus: 'idle' },
  { equipmentId: 'EQP_3F_Panel01', name: '樓層分電盤 C1', category: 'panel', floorId: '3F', zoneId: 'ZONE_3F_CoreMain', linkedCameraId: 'CAM_3F_03', baselineStatus: 'running' },
  { equipmentId: 'EQP_4F_Hvac01', name: '頂層空調箱 AHU-01', category: 'hvac', floorId: '4F', zoneId: 'ZONE_4F_RingCorridor', linkedCameraId: 'CAM_4F_03', baselineStatus: 'running' },
  { equipmentId: 'EQP_4F_Sensor01', name: '會議室空氣感測站', category: 'sensor', floorId: '4F', zoneId: 'ZONE_4F_ConfNorth', linkedCameraId: 'CAM_4F_01', baselineStatus: 'running' },
];
