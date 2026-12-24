import type { AlertLevel, TrackingBox } from '../types/twin';

export interface CctvFrame {
  cameraId: string;
  clockLabel: string;
  timeSec: number;
  boxes: readonly TrackingBox[];
}

const LEVEL_STROKE: Record<AlertLevel, string> = {
  normal: '#5eead4',
  warning: '#fbbf24',
  critical: '#f87171',
};
const SCAN_BAND_PERIOD_SEC = 4;
const SCAN_BAND_HEIGHT_RATIO = 0.06;
const LABEL_HEIGHT = 26;
const LABEL_FONT = '19px ui-monospace, monospace';
const OVERLAY_FONT = '20px ui-monospace, monospace';
const OVERLAY_MARGIN = 12;
const OVERLAY_LINE_HEIGHT = 20;
const WATERMARK = 'REPLAY · SIMULATED';

const drawTrackingBox = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  box: TrackingBox,
) => {
  const x = box.x * width;
  const y = box.y * height;
  const color = LEVEL_STROKE[box.level];

  context.strokeStyle = color;
  context.lineWidth = box.level === 'normal' ? 2 : 3;
  context.strokeRect(x, y, box.width * width, box.height * height);

  context.font = LABEL_FONT;
  const labelWidth = context.measureText(box.label).width + 12;
  const labelTop = Math.max(y - LABEL_HEIGHT, 0);
  context.fillStyle = color;
  context.fillRect(x, labelTop, labelWidth, LABEL_HEIGHT);
  context.fillStyle = '#0b1220';
  context.textBaseline = 'middle';
  context.fillText(box.label, x + 6, labelTop + LABEL_HEIGHT / 2);
};

export function drawCctvFrame(canvas: HTMLCanvasElement, frame: CctvFrame): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);

  const bandY = ((frame.timeSec % SCAN_BAND_PERIOD_SEC) / SCAN_BAND_PERIOD_SEC) * height;
  context.fillStyle = 'rgba(226, 232, 240, 0.06)';
  context.fillRect(0, bandY, width, height * SCAN_BAND_HEIGHT_RATIO);

  frame.boxes.forEach((box) => drawTrackingBox(context, width, height, box));

  context.font = OVERLAY_FONT;
  context.textBaseline = 'top';
  context.shadowColor = 'rgba(2, 6, 23, 0.9)';
  context.shadowBlur = 4;
  context.fillStyle = 'rgba(226, 232, 240, 0.95)';
  context.fillText(frame.cameraId, OVERLAY_MARGIN, OVERLAY_MARGIN);
  context.fillText(frame.clockLabel, OVERLAY_MARGIN, height - OVERLAY_MARGIN - OVERLAY_LINE_HEIGHT);
  context.fillStyle = 'rgba(56, 189, 248, 0.95)';
  context.fillText(WATERMARK, width - context.measureText(WATERMARK).width - OVERLAY_MARGIN, OVERLAY_MARGIN);
  context.shadowBlur = 0;
}
