import type { TrackingBox } from '../adapters/mockCctvTracks';
import type { AlertLevel } from '../types/twin';

export interface CctvFrame {
  cameraId: string;
  clockLabel: string;
  timeSec: number;
  boxes: readonly TrackingBox[];
  hasVideo: boolean;
}

const LEVEL_STROKE: Record<AlertLevel, string> = {
  normal: '#5eead4',
  warning: '#fbbf24',
  critical: '#f87171',
};
const HORIZON_RATIO = 0.36;
const FLOOR_LINE_COUNT = 9;
const DEPTH_LINE_COUNT = 6;
const SCAN_BAND_PERIOD_SEC = 4;
const LABEL_HEIGHT = 26;
const LABEL_FONT = '19px ui-monospace, monospace';
const OVERLAY_FONT = '20px ui-monospace, monospace';
const OVERLAY_MARGIN = 12;

const vanishingPointRatio = (cameraId: string) => {
  const seed = [...cameraId].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return 0.35 + (seed % 7) * 0.05;
};

const drawSyntheticScene = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  frame: CctvFrame,
) => {
  const horizonY = height * HORIZON_RATIO;
  const vanishingX = width * vanishingPointRatio(frame.cameraId);

  const wall = context.createLinearGradient(0, 0, 0, horizonY);
  wall.addColorStop(0, '#0b1220');
  wall.addColorStop(1, '#1c2a3d');
  context.fillStyle = wall;
  context.fillRect(0, 0, width, horizonY);

  const floor = context.createLinearGradient(0, horizonY, 0, height);
  floor.addColorStop(0, '#16202f');
  floor.addColorStop(1, '#2a394d');
  context.fillStyle = floor;
  context.fillRect(0, horizonY, width, height - horizonY);

  context.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  context.lineWidth = 1;
  context.beginPath();
  for (let index = 0; index <= FLOOR_LINE_COUNT; index += 1) {
    const bottomX = (index / FLOOR_LINE_COUNT) * width * 2 - width / 2;
    context.moveTo(vanishingX, horizonY);
    context.lineTo(bottomX, height);
  }
  for (let index = 1; index <= DEPTH_LINE_COUNT; index += 1) {
    const y = horizonY + (height - horizonY) * (index / DEPTH_LINE_COUNT) ** 2;
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();

  const bandY = ((frame.timeSec % SCAN_BAND_PERIOD_SEC) / SCAN_BAND_PERIOD_SEC) * height;
  context.fillStyle = 'rgba(226, 232, 240, 0.05)';
  context.fillRect(0, bandY, width, height * 0.06);
};

const drawTrackingBox = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  box: TrackingBox,
) => {
  const x = box.x * width;
  const y = box.y * height;
  const boxWidth = box.width * width;
  const boxHeight = box.height * height;
  const color = LEVEL_STROKE[box.level];

  context.strokeStyle = color;
  context.lineWidth = box.level === 'normal' ? 1.5 : 2.5;
  context.strokeRect(x, y, boxWidth, boxHeight);

  context.font = LABEL_FONT;
  const labelWidth = context.measureText(box.label).width + 12;
  context.fillStyle = color;
  context.fillRect(x, y - LABEL_HEIGHT, labelWidth, LABEL_HEIGHT);
  context.fillStyle = '#0b1220';
  context.textBaseline = 'middle';
  context.fillText(box.label, x + 6, y - LABEL_HEIGHT / 2);
};

export function drawCctvFrame(canvas: HTMLCanvasElement, frame: CctvFrame): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  if (!frame.hasVideo) drawSyntheticScene(context, width, height, frame);
  frame.boxes.forEach((box) => drawTrackingBox(context, width, height, box));

  context.font = OVERLAY_FONT;
  context.textBaseline = 'top';
  context.fillStyle = 'rgba(226, 232, 240, 0.9)';
  context.fillText(frame.cameraId, OVERLAY_MARGIN, OVERLAY_MARGIN);
  context.fillText(frame.clockLabel, OVERLAY_MARGIN, height - OVERLAY_MARGIN - 20);
  const watermark = 'SIMULATED';
  context.fillStyle = 'rgba(251, 191, 36, 0.9)';
  context.fillText(watermark, width - context.measureText(watermark).width - OVERLAY_MARGIN, OVERLAY_MARGIN);
}
