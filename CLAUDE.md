# Project Core: Spatial Safety Twin Demo

## 1. Mission & Phase Boundary
本專案是乙方廠商對大型企業／園區／倉儲客戶的**提案用互動 Demo（Proposal MVP）**，目標是在「不改動客戶既有系統（WMS／調度系統／舊有九宮格監控）」的前提下，展示多樓層企業總部／商辦大樓（定案底圖：`010.png` 雙核心現代商辦格局）的 3D 透視拆層與即時公安／安防監控概念。

- **Current Phase (Phase 1 - In Scope，策略 B)：**
  - 網頁版暗黑戰情室 UI ＋ 4 層雙核心商辦大樓 3D 局部透視（底圖：`010.png`，`40.0 m × 27.5 m`、15 根圓柱；點擊單層 → 上層淡出/掀開 → Zoom In）。
  - **建築分層策略 B（混合分層 ＋ 隔間 X-Ray 透視）：**
    - 外殼、雙核心筒、15 根圓柱 4 層全保留。
    - `1F–2F`（作業／設備層）：省略或簡化北側內隔間牆，騰出開放北翼擺放主機台群。
    - `3F–4F`（機房混合／總部管理層）：保留北側會議室、小室與東北休憩區主隔間牆。
    - 前端提供「**隔間透視（X-Ray）**」切換開關：開啟時 `BLDG_*_Walls` 切換為半透明（`opacity: 0.25`、`depthWrite: false`），方便穿透隔間辨識與點擊後方機具。
  - 公安／安防監控掃視：`CAM_*` 攝影機點位與半透明視錐（FOV）、`ZONE_*` 電子圍籬告警變色（逃生/梯廳堵塞、非授權闖入、雙核心中軸盲區雜物/異常）、模擬 CCTV 影像流（`<video>` 時間軸 ＋ `<canvas>` 追蹤框疊層）與 15 秒異常切片回放互動。
  - **機具即時狀態與點擊互動（原 Phase 2 前移至 Phase 1）：** 啟用 `TelemetryInteractionGroup`，實作 12 台代表性 `EQP_*` 機具狀態燈色、Hover 單一浮動 Tooltip、Click 抽屜詳情與手動故障注入；詳細規格見 `docs/equipment-telemetry-spec.md`。
  - LLM 異常歸因摘要與自然語言查詢副駕駛（含預設提問按鈕 Preset Chips，並預留即時 API 接孔）。
- **Phase 2 Expansion Hooks (Reserve Interfaces Only, Do NOT Implement Yet):**
  - 開放翼區貨架／儲格互動（`RACK_*`）與上百台設備規模化配置。
  - 多廠區（`廠區 A/B/C`、`HQ`）分散式 `Agent` 與 `調度系統`、真實 IoT / SCADA WebSocket 串流的事件匯流。
  - MediaMTX（RTSP → WebRTC / WHEP）與 WebCodecs 15 秒環形緩衝實景串流。
- **Explicit Out-of-Scope (Do NOT Attempt):**
  - 禁止試圖從 CCTV 或影片自動重建 3D 室內模型（高風險、非本方案路線）。
  - 禁止撰寫會寫入或修改客戶既有 WMS／ERP／調度系統核心的邏輯（嚴守 Read-Only Observer 旁路原則）。
  - 不在前端訓練或執行重型 YOLO 模型，提案階段以時間軸事件驅動視覺追蹤框。
  - 不整合 Google Maps 3D Tiles、Godot 或外部重型物理引擎。

## 2. Tech Stack & Toolchain
- Frontend: Vue 3 (Composition API `<script setup lang="ts">`), TypeScript (strict), Vite, Tailwind CSS
- Package Manager: `pnpm`
- 3D Engine: `three`（優先採用 `WebGPURenderer` 搭配自動降級 WebGL 2；撰寫 `three/webgpu` 或 `three/tsl` 前**務必先檢查 `node_modules/three` 實際匯出版本**，避免使用過期或不存在的 API）
- Assets: Blender 匯出低多邊形白模 `.glb`（目標 < 3MB，支援 Draco 壓縮）

## 3. Blender 單位縮放比例與 `.glb` 匯出規範（定案底圖：`010.png`）
程式化佔位白模與後續 Blender 實模必須共用同一套尺寸與座標基準，確保抽換模型時鏡頭運鏡與 `CAM_*` / `ZONE_*` 錨點完全對齊：

- **單位系統：** Metric（公制）、長度單位 `Meters (m)`、`Unit Scale = 1.0`。
- **底圖檔案：** `reference/010.png`（不進版控；來源：https://www.arcsite.com/template/office-floor-plan）。
- **建築基準尺寸（比例約 `1.45 : 1`，維持底圖等比）：**
  - 單層樓板外框：**寬 `40.0 m`（X 軸：`[-20, 20]`）× 深 `27.5 m`（Z 軸：`[-13.75, 13.75]`）**，以底圖「外牆黑框邊界」對應此尺寸；北（圖面上方）為 `-Z`。
  - 標準層高（Floor-to-Floor）：**`3.8 m`**（樓板厚 `0.25 m`，淨牆高 `3.55 m`）。
  - 總樓層：**4 層（`1F–4F`）**，各層 Y 基準面分別為 `0.0 m`、`3.8 m`、`7.6 m`、`11.4 m`（總高約 `15.2 m`）。
  - 外牆／主隔間厚：外牆與帷幕帶約 `0.25 m`、內隔間約 `0.15 m`；內部黑圓柱半徑約 `0.35 m`（8–12 邊形）。
- **物件拆分提醒（策略 B）：** `BLDG_<Floor>_Walls`（北側室內隔間）必須與 `BLDG_<Floor>_Shell`、`CoreWest`、`CoreMain` 維持獨立物件，X-Ray 透視開關才能只淡化隔間牆而不影響樓板與核心量體；`1F–2F` 的 `.glb` 可省略 `BLDG_1F_Walls`／`BLDG_2F_Walls` 或僅保留必要低矮分界。
- **底圖去噪規範：** 匯入 `010.png` 描模時，手動忽略所有辦公桌椅、會議長桌／圓桌、沙發、衛浴潔具、門扇開合弧線、踏步細線與細窗框；僅建立外框與 L 型角柱、黑圓柱、雙核心量體與主隔間牆。
- **匯出設定（glTF 2.0 `.glb`）：**
  - 匯出前全選執行 `Ctrl + A → All Transforms`（確保 `Scale = (1, 1, 1)`）。
  - 勾選 `+Y Up`（Three.js 預設右手法則 Y 軸朝上；Blender Z 軸朝上會自動轉換）。
  - 勾選 `Apply Modifiers`、啟用 `Draco Compression`（Compression level 6）。
  - 目標檔名：`public/models/hq_twin_010.glb`（< 3MB）。

## 4. Architecture, Layer Separation & Object Inventory
場景必須拆為三個獨立 `THREE.Group`，方便未來擴充而免重做模型：
1. `ArchitectureGroup`：4 層外殼、柱網（15 根）、玻璃帷幕帶與雙核心量體（Phase 1 啟用，負責拆層透視動畫）；`1F–2F` 採簡化北側隔間、`3F–4F` 保留北側隔間。
2. `SafetyMonitoringGroup`：監視器圖示、半透明 FOV 視錐、地面電子圍籬（Phase 1 啟用）。
   - **樓層 `ZONE_*` 對齊調整：**
     - `1F–2F`：北側區命名為 `ZONE_1F_NorthBay`、`ZONE_2F_NorthBay`（對應開放設備作業區）；其餘保留 `CenterAisle`、`CoreMain`、`RingCorridor`、`ExecWest`、`1F_Lobby`。
     - `3F–4F`：保留 `ConfNorth`、`BreakoutNE`、`CenterAisle`、`CoreMain`、`RingCorridor`、`ExecWest`。
3. `TelemetryInteractionGroup`：**Phase 1 啟用 `EQP_*`（共 12 台代表性機具，見 `docs/equipment-telemetry-spec.md`）**；`RACK_*` 維持 Phase 2 預留空掛點。
   - **Phase 1 實作定案：**
     - 12 台 `EQP_*` 採獨立網格、每台狀態燈柱與底座各自擁有材質實例，狀態色直接改材質；Phase 2 規模擴大或啟用 `RACK_*` 時再改用 `InstancedMesh`。
     - `EQP_2F_Panel01` 擺放於雙核心中軸通道南端（北端會被核心筒牆遮住）。
     - 手動故障注入允許跨狀態直跳；狀態機的合法轉移限制只套用在異常演練劇本。
     - 感測站（`sensor`）的預警告警碼為 `CO2_HIGH_01`，注入按鈕文案為「模擬濃度偏高」。

### Naming Contract (Never merge meshes with Ctrl+J)
- `BLDG_<Floor>_<Part>`：建築結構（`Floor` 為 `1F`–`4F`）
- `CAM_<Floor>_<Id>`：攝影機與視錐錨點
- `ZONE_<Floor>_<Id>`：公安／安防電子圍籬
- `EQP_<Floor>_<Id>`：機具即時狀態與點擊互動點位（Phase 1，清單見 `docs/equipment-telemetry-spec.md`）
- `RACK_<Floor>_<Id>`：開放翼區資產／貨架掛點（Phase 2 預留）

### Per-Floor Object Inventory (`010.png`, apply to `<Floor> = 1F..4F`)
| Object ID | 對應空間位置（依 `010.png` 平面） | Phase | 用途說明 |
| :--- | :--- | :--- | :--- |
| `BLDG_<Floor>_Shell` | 樓層群組錨點 / 樓板外框（40m × 27.5m） | 1 | 拆層升降與淡出控制基準 |
| `BLDG_<Floor>_Walls` | 北側會議室、小室、東北休憩區等主隔間牆（僅 `3F–4F`；`1F–2F` 省略） | 1 | 白模牆體，X-Ray 開啟時半透明 |
| `BLDG_<Floor>_Glass` | 四周簡化玻璃帷幕環帶與 4 座 L 型角柱 | 1 | 商辦外觀輪廓（省略細窗框） |
| `BLDG_<Floor>_Columns` | 北/西/南側黑圓柱（共 15 根：北排 6、南排 6、西側中間 3、東側無；建議 `InstancedMesh`） | 1 | 垂直柱網與空間比例參考 |
| `BLDG_<Floor>_CoreWest` | 左核心島（3 間獨立辦公室＋右側 3 格井道） | 1 | 西側核心量體 |
| `BLDG_<Floor>_CoreMain` | 右主核心島（雙跑樓梯簡化量體＋衛浴區＋東側 2 井道） | 1 | 中央逃生核心量體 |
| `CAM_<Floor>_01` | 西北角外環走道 | 1 | 掃視北側開放區與接待區入口 |
| `CAM_<Floor>_02` | 雙核心中軸通道北端 | 1 | 直視雙核心夾道與主樓梯前廳（盲區演示） |
| `CAM_<Floor>_03` | 東南側外環走道 | 1 | 掃視東翼與南側主通道 |
| `CAM_<Floor>_04` | 西南側外環走道 | 1 | 掃視西側獨立辦公室走廊與南側走道 |
| `ZONE_<Floor>_CenterAisle` | 左核心島與右主核心島之間垂直中軸通道 | 1 | 關鍵演示：`camera_blindspot` / `object_dropped` |
| `ZONE_<Floor>_CoreMain` | 右主核心島西側樓梯口與前廳 | 1 | 關鍵演示：`exit_blocked` |
| `ZONE_<Floor>_RingCorridor` | 雙核心外側環狀主走道 | 1 | 一般巡檢與通道佔用預警 |
| `ZONE_<Floor>_ConfNorth` | 北側大型會議室（僅 `3F–4F`） | 1 | 關鍵演示：下班時段 `intrusion` |
| `ZONE_<Floor>_ExecWest` | 左核心島 3 間獨立辦公室範圍 | 1 | 管制區闖入預警（Phase 2 可再細拆為 W1–W3） |
| `ZONE_<Floor>_BreakoutNE` | 東北角休憩／茶水區（僅 `3F–4F`） | 1 | 異常滯留／環境安全提醒 |
| `ZONE_<Floor>_NorthBay` | 北翼開放設備作業區（僅 `1F–2F`） | 1 | 機具作業區告警連動 |
| `ZONE_1F_Lobby` | 僅 `1F` 額外設置：主出入口大廳（南或北側中央） | 1 | 大樓進出門禁重點監控 |
| `EQP_<Floor>_<Id>` | 12 台代表性機具，樓層、錨點與關聯 `ZONE_*`／`CAM_*` 見 `docs/equipment-telemetry-spec.md` 第 3 節 | 1 | 狀態燈色、Hover Tooltip、Click 抽屜與故障注入 |
| `RACK_<Floor>_OpenE` | 東翼開放區域 | 2 | 預留資產／倉儲擴充空間 |
| `RACK_<Floor>_OpenS` | 南翼開放區域 | 2 | 預留資產／倉儲擴充空間 |

*(在還沒有真實 `.glb` 前，以程式化幾何體嚴格依照上述尺寸與 ID 建立 Mock 雙核心大樓，並透過單一 `loadBuildingModel()` 切換來源。)*

## 5. Suggested Directory Layout
- `src/types/`：資料契約（`FloorId`, `ZoneStatus`, `AgentEvent`, `TimelineEvent`, `LlmDiagnosis`, `EquipmentSnapshot`, `EquipmentAdapter`）
- `src/adapters/`：資料來源抽象層（`mockTimelineAdapter.ts`、`mockLlmAdapter.ts`，未來可抽換為 `wsAgentAdapter.ts`、`llmApiAdapter.ts`）；`mockEquipmentAdapter.ts` 為三層機具遙測模擬器（未來可抽換為 WebSocket / MQTT Adapter）
- `src/scene/`：`WebGPURenderer` 初始化與降級、`Camera` 運鏡控制、`.glb`／程式化白模載入器與資源釋放
- `src/layers/`：`architectureLayer.ts`、`safetyLayer.ts`、`telemetryLayer.ts`（低面數機具模板、狀態燈色更新、pick target 管理）
- `src/components/`：戰情室 HUD、樓層切換器、CCTV 模擬疊層播放器、LLM 副駕駛側邊欄；`EquipmentDrawer.vue` 為點擊機具後滑出的即時指標、告警碼、聯動 CCTV 與手動故障注入面板
- `docs/equipment-telemetry-spec.md`：機具狀態契約、模擬機制、X-Ray 與 Raycaster 互動規格
- `public/models/`：壓縮後的 `.glb`（`hq_twin_010.glb`）
- `public/media/`：模擬 CCTV 短片（無實體檔案時提供純程式時間軸 fallback）

## 6. Data Contract Baseline (Align with Site Agent Architecture)
模擬事件必須與未來「各區 `Agent` 讀 `MP4` → 回報事件給 `調度系統`／`PAD`」保持同一套欄位：
```ts
export type AlertLevel = 'normal' | 'warning' | 'critical';

export interface AgentEvent {
  id: string;
  timestamp: string;         // ISO 8601
  siteId: string;            // e.g. 'HQ' | 'SITE_A'
  floorId: string;           // '1F' | '2F' | '3F' | '4F'
  sourceCameraId: string;    // matches CAM_*
  targetZoneId: string;      // matches ZONE_*
  eventType: 'exit_blocked' | 'intrusion' | 'object_dropped' | 'camera_blindspot' | 'normal_patrol';
  level: AlertLevel;
  confidence: number;        // 0..1
  summary: string;
  clipRangeSec: [number, number]; // [start, end] on CCTV timeline
}
```

## 7. Engineering & UI Guardrails
- **Engine / Framework Decoupling:** 3D 核心邏輯（`src/scene/`、`src/layers/`、`src/adapters/`）必須維持純 TypeScript，不依賴 Vue API，也不在 `.vue` 元件內散落 `THREE.*` 場景操作；引擎層對外僅暴露乾淨的指令式介面（例：`focusFloor(floorId)`、`setZoneStatus(zoneId, level)`、`dispose()`），確保 UI 層未來抽換框架時核心可直接複用。
- **No Deep Reactivity on Three.js Objects:** 嚴禁將 `THREE.Scene`、`THREE.Camera`、`THREE.Mesh`、`THREE.InstancedMesh`、`WebGPURenderer` 等 Three.js 實例放入 Vue 的 `ref()` 或 `reactive()`（避免深層 Proxy 攔截高頻矩陣更新導致效能劣化或內部狀態異常）。引擎實例應存放於模組變數、`shallowRef()` 或 `markRaw()` 中，Vue 響應式狀態僅管理輕量 UI 欄位（如 `activeFloor`、`selectedZoneId`、`alerts[]`、`simulationMode`）。
- **WebGPU Init & Fallback:** `WebGPURenderer` 必須 `await renderer.init()`；需確認不支援 WebGPU 的環境能平滑回退 WebGL 2。
- **Performance:** 大量同類物件（如多樓層黑圓柱、預留儲格）優先用 `InstancedMesh` 並建立 `Map<Id, number>` 索引表。
- **Cleanup:** Vue 元件 `onBeforeUnmount` 必須呼叫引擎的 `dispose()` 取消動畫迴圈、移除事件監聽、執行 `renderer.dispose()` 與幾何/材質釋放；若未來啟用 WebCodecs，所有 `VideoFrame` 必須在 `finally` 呼叫 `frame.close()`。
- **Visual Style:** 暗黑工業戰情室風格（深灰／深藍底色＋高對比狀態色：灰白/青綠正常、琥珀黃預警、紅色閃爍告警）；畫面顯眼處固定顯示 `Simulated Stream（模擬驗證模式）` 標籤，維持提案專業透明度。
- **Single-Responsibility Changes:** 一次只實作一個里程碑任務，不自行擴寫未要求的後端服務、認證系統或資料庫。
- **X-Ray Transparency Sorting:** 切換 `BLDG_*_Walls` 為半透明時同步設定 `transparent: true`、`opacity: 0.25`、`depthWrite: false`（關閉透視時還原原始材質屬性），避免透明牆面遮擋後方 `EQP_*` 的深度寫入。
- **Scoped Raycasting & Drag Guard:** `Raycaster` 禁止掃描整棵 `scene.children`；僅檢測明確註冊的互動陣列（如 `TelemetryInteractionGroup` 機具網格與可點擊的 `CAM_*`），略過牆體、玻璃帷幕與半透明 FOV 視錐。透過 `pointerdown` 與 `pointerup` 位移門檻（建議 `> 5px` 視為旋轉視角）避免拖曳 `OrbitControls` 時誤觸選取。
- **InstancedMesh Reverse Lookup:** 使用 `InstancedMesh` 渲染機具或燈柱時，需同時維護 `equipmentIdToIndex: Map<string, number>` 與 `indexToEquipmentId: string[]`，並確認目標 `WebGPURenderer`／WebGL 2 fallback 版本下 `setColorAt()` 與 `instanceColor.needsUpdate` 正常生效。
- **Timer Cleanup:** `mockEquipmentAdapter` 的輪詢與劇本定時器必須在 `unsubscribe()` 與引擎／元件 `dispose()` 時確實清除。

## 8. Verification
每次修改完成後必須執行：
- `pnpm typecheck`
- `pnpm build`
並回報：修改檔案清單、是否符合三大圖層／命名契約／`010.png` 尺寸基準／引擎與框架解耦原則（確認無 Three.js 實例被 Vue 深層 reactive 包裝），以及需人工在瀏覽器確認的互動項目（拆層動畫、無 console error、響應式尺寸適配 `PAD` 平板寬度）。