import type React from 'react';
import type { ImageSourcePropType } from 'react-native';

export type WatermarkMode = 'fixed' | 'floating' | 'tiled';

export type WatermarkPresetPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center';

export type WatermarkPosition = WatermarkPresetPosition | { x: number; y: number };

type WatermarkBase = {
  id?: string;
  mode?: WatermarkMode;
  position?: WatermarkPosition;
  opacity?: number;
  rotation?: number;
  interval?: number;
  animated?: boolean;
  tileSpacing?: number;
  safeArea?: boolean;
};

export type TextWatermarkConfig = WatermarkBase & {
  type: 'text';
  text: string;
  fontFamily?: string;
  fontSize?: number;
  color?: string;
};

export type ImageWatermarkConfig = WatermarkBase & {
  type: 'image';
  source: ImageSourcePropType;
  width?: number;
  height?: number;
};

export type ComponentWatermarkConfig = WatermarkBase & {
  type: 'component';
  render?: () => React.ReactNode;
  component?: React.ReactNode;
  width?: number;
  height?: number;
};

export type WatermarkConfig =
  | TextWatermarkConfig
  | ImageWatermarkConfig
  | ComponentWatermarkConfig;

export type Insets = Partial<{ top: number; left: number; right: number; bottom: number }>;

export type SafeBounds = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

export function clampOpacity(value: number | undefined, fallback = 0.35): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export function normalizeInterval(value: number | undefined, fallback = 10000): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 500) return fallback;
  return Math.round(value);
}

export function estimateWatermarkSize(item: WatermarkConfig): Size {
  if (item.type === 'text') {
    const fontSize = typeof item.fontSize === 'number' && item.fontSize > 0 ? item.fontSize : 14;
    const width = Math.max(40, Math.min(260, Math.ceil(item.text.length * fontSize * 0.62 + 12)));
    const height = Math.max(20, Math.ceil(fontSize * 1.5 + 8));
    return { width, height };
  }
  const width = typeof item.width === 'number' && item.width > 0 ? item.width : 96;
  const height = typeof item.height === 'number' && item.height > 0 ? item.height : 40;
  return { width, height };
}

export function computeSafeBounds(
  containerWidth: number,
  containerHeight: number,
  insets?: Insets,
  hasControls = true,
  useSafeArea = true
): SafeBounds {
  const edge = 12;
  const safeTop = useSafeArea ? insets?.top || 0 : 0;
  const safeBottom = useSafeArea ? insets?.bottom || 0 : 0;
  const safeLeft = useSafeArea ? insets?.left || 0 : 0;
  const safeRight = useSafeArea ? insets?.right || 0 : 0;

  // Reserve space above/below controls so watermarks avoid covering critical buttons and seek rail.
  const topControlPad = hasControls ? Math.min(52, Math.max(24, containerHeight * 0.16)) : 0;
  const bottomControlPad = hasControls ? Math.min(64, Math.max(28, containerHeight * 0.2)) : 0;

  const left = safeLeft + edge;
  const top = safeTop + edge + topControlPad;
  const right = safeRight + edge;
  const bottom = safeBottom + edge + bottomControlPad;

  const width = Math.max(0, containerWidth - left - right);
  const height = Math.max(0, containerHeight - top - bottom);
  return { left, top, width, height };
}

export function computeFixedPosition(
  position: WatermarkPosition | undefined,
  bounds: SafeBounds,
  itemSize: Size
): Point {
  const maxX = Math.max(0, bounds.width - itemSize.width);
  const maxY = Math.max(0, bounds.height - itemSize.height);
  if (position && typeof position === 'object') {
    const x = bounds.left + Math.max(0, Math.min(maxX, position.x));
    const y = bounds.top + Math.max(0, Math.min(maxY, position.y));
    return { x, y };
  }
  switch (position) {
    case 'top-left':
      return { x: bounds.left, y: bounds.top };
    case 'bottom-left':
      return { x: bounds.left, y: bounds.top + maxY };
    case 'bottom-right':
      return { x: bounds.left + maxX, y: bounds.top + maxY };
    case 'center':
      return { x: bounds.left + maxX / 2, y: bounds.top + maxY / 2 };
    case 'top-right':
    default:
      return { x: bounds.left + maxX, y: bounds.top };
  }
}

export function pickRandomPosition(
  bounds: SafeBounds,
  itemSize: Size,
  previous?: Point,
  rng: () => number = Math.random
): Point {
  const maxX = Math.max(0, bounds.width - itemSize.width);
  const maxY = Math.max(0, bounds.height - itemSize.height);
  if (maxX === 0 && maxY === 0) {
    return { x: bounds.left, y: bounds.top };
  }
  const minShift = Math.hypot(maxX, maxY) * 0.25;
  let candidate: Point = { x: bounds.left + maxX * 0.5, y: bounds.top + maxY * 0.5 };
  for (let i = 0; i < 5; i++) {
    const rx = Math.max(0, Math.min(1, rng()));
    const ry = Math.max(0, Math.min(1, rng()));
    candidate = {
      x: Math.floor(bounds.left + rx * maxX),
      y: Math.floor(bounds.top + ry * maxY),
    };
    if (!previous || Math.hypot(candidate.x - previous.x, candidate.y - previous.y) >= minShift) {
      break;
    }
  }
  return candidate;
}

export function computeTilePositions(
  bounds: SafeBounds,
  itemSize: Size,
  spacing = 72
): Point[] {
  if (bounds.width <= 0 || bounds.height <= 0) return [];
  const gap = typeof spacing === 'number' && Number.isFinite(spacing) && spacing >= 16 ? spacing : 72;
  const stepX = Math.max(40, itemSize.width + gap);
  const stepY = Math.max(32, itemSize.height + gap);
  const points: Point[] = [];
  for (let row = 0, y = bounds.top; y <= bounds.top + bounds.height - Math.min(itemSize.height, bounds.height); row++, y += stepY) {
    const stagger = row % 2 === 1 ? stepX * 0.35 : 0;
    for (let x = bounds.left + stagger; x <= bounds.left + bounds.width - Math.min(itemSize.width, bounds.width); x += stepX) {
      points.push({ x: Math.round(x), y: Math.round(y) });
      if (points.length >= 64) return points;
    }
  }
  if (!points.length) {
    points.push(computeFixedPosition('center', bounds, itemSize));
  }
  return points;
}
