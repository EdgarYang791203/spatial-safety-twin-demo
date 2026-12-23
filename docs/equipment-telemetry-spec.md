# Equipment Telemetry & Strategy B Interaction Spec

本文件定義 `Spatial Safety Twin Demo` 在 **策略 B（混合分層 ＋ 隔間 X-Ray 透視）** 下，`TelemetryInteractionGroup` 的機具資料契約、狀態色票、點位清單、三層模擬機制與點擊互動規格。

## 1. Data Contract (`src/types/twin.ts`)

```ts
export type EquipmentStatus =
  | 'running'
  | 'idle'
  | 'warning'
  | 'fault'
  | 'maintenance'
  | 'offline';

export type EquipmentCategory =
  | 'panel'       // 配電盤
  | 'hvac'        // 空調／冰水主機／AHU
  | 'conveyor'    // 輸送機／分揀線
  | 'ups'         // 不斷電系統／機櫃
  | 'sensor';     // 環境感測站

export type SimulationScenario = 'normal' | 'peak' | 'fault_drill';

export interface EquipmentMetric {
  key: string;             // e.g. 'temp_c' | 'power_kw' | 'load_pct' | 'co2_ppm'
  label: string;           // e.g. '核心溫度'
  value: number;
  unit: string;            // e.g. '°C' | 'kW' | '%' | 'ppm'
  warnThreshold?: number;
  faultThreshold?: number;
  history: number[];       // 最近 20 筆數值，供詳情面板迷你折線圖使用
}

export interface EquipmentAlarm {
  code: string;            // e.g. 'OVERTEMP_02' | 'PHASE_DROP_01'
  message: string;
  severity: 'warning' | 'critical';
  since: string;           // ISO 8601
}

export interface EquipmentSnapshot {
  equipmentId: string;     // matches EQP_<Floor>_<Id>
  name: string;
  category: EquipmentCategory;
  floorId: '1F' | '2F' | '3F' | '4F';
  zoneId: string;          // matches ZONE_*
  linkedCameraId: string;  // matches CAM_*
  status: EquipmentStatus;
  healthScore: number;     // 0..100
  metrics: EquipmentMetric[];
  updatedAt: string;       // ISO 8601
  activeAlarm?: EquipmentAlarm;
}

export interface EquipmentAdapter {
  getSnapshots(): EquipmentSnapshot[];
  subscribe(onUpdate: (items: EquipmentSnapshot[]) => void): () => void;
  injectStatus(equipmentId: string, status: EquipmentStatus, reason?: string): void;
  setScenario(mode: SimulationScenario): void;
  resetSimulation(): void;
}
```

## 2. Status Visual Mapping（6 個狀態值／5 組戰情室色票）

| Status | 中文標籤 | 建議狀態色（燈柱／底座／UI Badge） | 3D 動畫行為 |
| :--- | :--- | :--- | :--- |
| `running` | 運轉中 | 翠綠 `#22C55E` | 穩定常亮 |
| `idle` | 待機 | 灰藍 `#64748B` | 低亮度常亮 |
| `warning` | 預警 | 琥珀黃 `#F59E0B` | 慢速呼吸（週期約 `1.6s`） |
| `fault` | 故障 | 高對比紅 `#EF4444` | 明顯閃爍（週期約 `0.6s`）＋ 底座光環擴張 |
| `maintenance` | 檢修中 | 紫灰 `#8B5CF6` | 穩定微亮 |
| `offline` | 離線 | 暗紫灰／深灰 `#475569` | 熄燈／降亮度（與 `idle` 區分可加斜線或低飽和 HUD Badge） |

## 3. Initial Equipment Inventory（12 台代表性機具）

實作時請依據 `010.png` 既有程式化幾何座標常數換算 `(x, z)`（落在 `[-20, 20] × [-13.75, 13.75]` 內），避免與 15 根圓柱、雙核心量體或 `3F–4F` 隔間牆重疊：

| Equipment ID | 樓層 | 類型 | 顯示名稱 | 相對擺放錨點 | 關聯 `zoneId` | 關聯 `linkedCameraId` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `EQP_1F_Panel01` | 1F | `panel` | 主配電盤 A1 | 右主核心東側井道旁 | `ZONE_1F_CoreMain` | `CAM_1F_03` |
| `EQP_1F_Conveyor01` | 1F | `conveyor` | 主分揀輸送機 01 | 北翼開放區（簡化北隔間後） | `ZONE_1F_NorthBay` | `CAM_1F_01` |
| `EQP_1F_Ups01` | 1F | `ups` | 不斷電系統 UPS-01 | 左核心島東南井道旁 | `ZONE_1F_RingCorridor` | `CAM_1F_04` |
| `EQP_1F_Sensor01` | 1F | `sensor` | 大廳環境感測站 | 1F 主出入口大廳內側 | `ZONE_1F_Lobby` | `CAM_1F_02` |
| `EQP_2F_Conveyor01` | 2F | `conveyor` | 精密輸送線 L1 | 北翼開放作業區 | `ZONE_2F_NorthBay` | `CAM_2F_01` |
| `EQP_2F_Hvac01` | 2F | `hvac` | 冰水空調機組 CH-01 | 東翼開放區 | `ZONE_2F_RingCorridor` | `CAM_2F_03` |
| `EQP_2F_Panel01` | 2F | `panel` | 動力配電盤 B2 | 雙核心中軸通道南端（北端會被核心筒牆遮住） | `ZONE_2F_CenterAisle` | `CAM_2F_02` |
| `EQP_2F_Sensor01` | 2F | `sensor` | 溫濕度感測站 | 南翼開放作業區 | `ZONE_2F_RingCorridor` | `CAM_2F_04` |
| `EQP_3F_Ups01` | 3F | `ups` | 機房備援 UPS-02 | 左核心島井道西側 | `ZONE_3F_ExecWest` | `CAM_3F_04` |
| `EQP_3F_Panel01` | 3F | `panel` | 樓層分電盤 C1 | 右主核心東側井道旁 | `ZONE_3F_CoreMain` | `CAM_3F_03` |
| `EQP_4F_Hvac01` | 4F | `hvac` | 頂層空調箱 AHU-01 | 東翼靠東北側井道旁 | `ZONE_4F_RingCorridor` | `CAM_4F_03` |
| `EQP_4F_Sensor01` | 4F | `sensor` | 會議室空氣感測站 | 北側大會議室內（隔間保留） | `ZONE_4F_ConfNorth` | `CAM_4F_01` |

*(建議以 `2F` 作為「異常演練」預設焦點層：`EQP_2F_Panel01` 緊鄰 `ZONE_2F_CenterAisle` 與 `CAM_2F_02`，可自然串起「雙核心盲區 ＋ 配電盤過熱」複合劇本。)*

## 4. Three-Layer Mock Simulation (`src/adapters/mockEquipmentAdapter.ts`)

1. **基礎心跳微幅波動（禁止使用完全隨機亂跳狀態）**
   - 單一 `setInterval`（間隔 `1500 ms`）更新所有機具指標；`running` 狀態做平滑小幅漂移（如溫度 `±0.4°C`、負載 `±2%`），並維護長度上限 `20` 的 `history` 陣列。
   - 切換為 `peak` 模式時，拉高負載與溫度基準值（部分機具逼近預警閾值）。
2. **有限狀態機（FSM）＋ 可控異常演練劇本（`fault_drill`）**
   - 狀態合法轉移建議限制為：`running → warning → fault → maintenance → running`（`idle` / `offline` 可手動切換或從 `running` 停機進入）。此限制只套用在劇本驅動的轉移；手動故障注入允許跨狀態直跳（例如 `running → fault`）。
   - 切換 `fault_drill` 時依時間軸依序觸發（`resetSimulation()` 或切換回 `normal` 須清除所有劇本計時器）：
     - `t = 0s`：全部恢復基準運轉態，焦點提示在 `2F`。
     - `t = 5s`：`EQP_2F_Panel01`（或 `EQP_2F_Conveyor01`）核心溫度越過 `warnThreshold`，轉為 `warning` 並產生預警摘要。
     - `t = 12s`：該機具轉為 `fault`，掛載 `OVERTEMP_02` 告警碼，連動 `ZONE_2F_CenterAisle`（或對應 `zoneId`）升級預警／告警並標示關聯攝影機 `CAM_2F_02`。
     - 同步透過回呼或事件匯流介面通知 `SafetyMonitoringGroup` 與模擬 LLM 摘要面板（若有實作）。
3. **手動故障注入（Q&A 互動控制）**
   - UI 提供受控的模擬操作按鈕（歸類在 `Simulated Stream` 工具列與 `EquipmentDrawer` 內）：
     - 對當前選取機具執行：`模擬過熱（warning）`、`強制故障（fault）`、`標記檢修（maintenance）`、`恢復正常（running）`。
     - 立即更新 3D 狀態燈柱／底座色與 `healthScore`，並寫入 `activeAlarm` 與時間戳。
     - 感測站（`sensor`）的告警指標是 CO₂ 濃度，預警告警碼為 `CO2_HIGH_01`、故障為 `CO2_CRIT_02`，對應按鈕文案為「模擬濃度偏高」；其餘類型為 `TEMP_HIGH_01`／`OVERTEMP_02` 與「模擬過熱」。

## 5. 3D Model Templates & Interaction UX

- **低面數模板（`src/layers/telemetryLayer.ts`）：**
  - 建立 4～5 種幾何體組合模板（立式機櫃 `ups`、壁掛/立式配電箱 `panel`、空調機組 `hvac`、矮長輸送段 `conveyor`、細立桿感測站 `sensor`）。
  - 每台機具頂部配置高對比狀態燈柱，底部配置薄片發光底座圈（Hover／Selected 時加強外框或亮度）。
  - 建議以 `userData.equipmentId` 標記互動網格；若同類部件改採 `InstancedMesh`，務必同步建立 `equipmentIdToIndex` 與 `indexToEquipmentId`。
  - **Phase 1 現況：** 12 台 `EQP_*` 採獨立網格，每台的狀態燈柱與底座各自擁有材質實例，狀態色直接改材質；Phase 2 設備規模擴大或啟用 `RACK_*` 時再改用 `InstancedMesh`。
- **X-Ray 隔間透視切換：**
  - 引擎對外暴露 `setPartitionXRay(enabled: boolean)`。
  - `enabled = true`：`BLDG_3F_Walls`、`BLDG_4F_Walls`（及 `1F–2F` 若尚有殘留內隔間）設為 `transparent: true, opacity: 0.25, depthWrite: false`；`CoreWest` / `CoreMain` 維持不透明或極輕微淡化（預設建議維持不透明以保留空間方向感，可視實測調整）。
  - 當使用者點擊右側清單或直接選取位於隔間內的機具（如 `EQP_4F_Sensor01`）時，可自動開啟 X-Ray 透視。
- **Hover / Click 互動與解耦：**
  - **Hover：** `Raycaster` 僅檢測註冊的 `EQP_*` pick targets（忽略牆體、玻璃、FOV）；將機具世界座標投影為 2D 螢幕座標，更新**單一浮動 Tooltip**（顯示名稱、ID、狀態），不在場景中建立常駐 CSS2D 標籤群。
  - **Click：** 確認 `pointerdown → pointerup` 移動距離 `≤ 5px`（排除拖曳旋轉）後，取得 `equipmentId` → 通知 Vue 更新 `selectedEquipmentId` → 呼叫引擎 `focusEquipment(equipmentId)` 平滑運鏡 → 展開 `EquipmentDrawer.vue` 顯示指標、迷你折線圖、異常碼、`linkedCameraId` 快速跳轉按鈕與手動注入按鈕。
- **無深層 Reactivity 規範：** 所有 Three.js 物件、材質、`InstancedMesh` 與 `Raycaster` 僅留在 `src/layers/` 與 `src/scene/` 內，Vue 端只接收純 DTO 陣列（`EquipmentSnapshot[]`）與基本型別狀態。