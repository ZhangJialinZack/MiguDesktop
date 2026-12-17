import {
  DEFAULT_WINDOW_SIZE,
  LYRICS_BOTTOM_MARGIN,
  LYRICS_WINDOW_SIZE,
  MAX_WINDOW_SIZE,
  MIN_WINDOW_SIZE,
  MINI_PLAYER_MARGIN,
  MINI_PLAYER_SIZE,
  TASKBAR_LYRICS_DEFAULT_HEIGHT,
  TASKBAR_LYRICS_WIDTH,
} from '../shared/defaults';
import type {
  ScreenPoint,
  TaskbarLyricsAlign,
  WindowBounds,
} from '../shared/types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BoundsDisplay {
  id?: number;
  bounds?: Rect;
  workArea: Rect;
  primary?: boolean;
}

export interface BoundsClampOptions {
  minWidth?: number;
  minHeight?: number;
}

export interface SizeValidationResult {
  ok: boolean;
  width: number;
  height: number;
  error?: string;
}

export interface MiniPlayerDefaults {
  size: { width: number; height: number };
  margin: number;
}

export interface LyricsPositionDefaults {
  size: { width: number; height: number };
  margin: number;
}

export function clampValue(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeDisplay(display: BoundsDisplay): BoundsDisplay {
  return display;
}

export function getPrimaryDisplay(
  displays: readonly BoundsDisplay[],
): BoundsDisplay | null {
  if (displays.length === 0) return null;
  return displays.find((display) => display.primary) ?? displays[0]!;
}

export function intersectionArea(a: Rect, b: Rect): number {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= left || bottom <= top) return 0;
  return (right - left) * (bottom - top);
}

/**
 * Choose the display whose work area overlaps the rect the most. When the rect
 * does not touch any currently connected display, fall back to the primary one.
 */
export function pickDisplayForRect(
  rect: Rect,
  displays: readonly BoundsDisplay[],
): { display: BoundsDisplay | null; intersects: boolean } {
  const primary = getPrimaryDisplay(displays);
  if (!primary) return { display: null, intersects: false };

  let best: BoundsDisplay | null = null;
  let bestArea = 0;
  for (const rawDisplay of displays) {
    const display = normalizeDisplay(rawDisplay);
    const area = intersectionArea(rect, display.workArea);
    if (area > bestArea) {
      bestArea = area;
      best = display;
    }
  }

  if (!best || bestArea <= 0) {
    return { display: primary, intersects: false };
  }
  return { display: best, intersects: true };
}

export function centerRectInWorkArea(
  width: number,
  height: number,
  workArea: Rect,
): { x: number; y: number; width: number; height: number } {
  const clampedWidth = clampValue(
    Math.round(width),
    MIN_WINDOW_SIZE.width,
    Math.max(MIN_WINDOW_SIZE.width, workArea.width),
  );
  const clampedHeight = clampValue(
    Math.round(height),
    MIN_WINDOW_SIZE.height,
    Math.max(MIN_WINDOW_SIZE.height, workArea.height),
  );
  return {
    x: Math.round(workArea.x + (workArea.width - clampedWidth) / 2),
    y: Math.round(workArea.y + (workArea.height - clampedHeight) / 2),
    width: clampedWidth,
    height: clampedHeight,
  };
}

/**
 * Resolve persisted Window Bounds against the displays that are connected right
 * now. Width/height are never smaller than the minimum, and a window that was
 * saved on a disconnected monitor is clamped into the primary work area.
 */
export function resolveWindowBounds(
  input: WindowBounds,
  displays: readonly BoundsDisplay[],
  options: BoundsClampOptions = {},
): WindowBounds {
  const minWidth = options.minWidth ?? MIN_WINDOW_SIZE.width;
  const minHeight = options.minHeight ?? MIN_WINDOW_SIZE.height;

  const rawWidth = finiteNumber(input.width, DEFAULT_WINDOW_SIZE.width);
  const rawHeight = finiteNumber(input.height, DEFAULT_WINDOW_SIZE.height);
  const hasPosition =
    typeof input.x === 'number' &&
    Number.isFinite(input.x) &&
    typeof input.y === 'number' &&
    Number.isFinite(input.y);
  const rawX = hasPosition ? (input.x as number) : null;
  const rawY = hasPosition ? (input.y as number) : null;

  const primary = getPrimaryDisplay(displays);
  if (!primary) {
    return {
      x: rawX === null ? null : Math.round(rawX),
      y: rawY === null ? null : Math.round(rawY),
      width: Math.max(minWidth, Math.round(rawWidth)),
      height: Math.max(minHeight, Math.round(rawHeight)),
      isMaximized: input.isMaximized === true,
    };
  }

  let target = primary;
  if (hasPosition) {
    const savedRect: Rect = {
      x: rawX as number,
      y: rawY as number,
      width: Math.max(minWidth, Math.round(rawWidth)),
      height: Math.max(minHeight, Math.round(rawHeight)),
    };
    target = pickDisplayForRect(savedRect, displays).display ?? primary;
  }

  const area = target.workArea;
  const maxWidth = Math.max(minWidth, Math.floor(area.width));
  const maxHeight = Math.max(minHeight, Math.floor(area.height));
  const width = clampValue(Math.round(rawWidth), minWidth, maxWidth);
  const height = clampValue(Math.round(rawHeight), minHeight, maxHeight);

  let x: number;
  let y: number;
  if (!hasPosition) {
    x = Math.round(area.x + (area.width - width) / 2);
    y = Math.round(area.y + (area.height - height) / 2);
  } else {
    x = clampValue(
      Math.round(rawX as number),
      area.x,
      Math.max(area.x, area.x + area.width - width),
    );
    y = clampValue(
      Math.round(rawY as number),
      area.y,
      Math.max(area.y, area.y + area.height - height),
    );
  }

  return { x, y, width, height, isMaximized: input.isMaximized === true };
}

/**
 * Validate a user-requested Main Window size from the Settings Window.
 * Allowed range: 900x600 up to min(3840x2160, current display work area).
 */
export function validateRequestedWindowSize(
  width: number,
  height: number,
  workArea: Rect,
  options: { maxWidth?: number; maxHeight?: number } = {},
): SizeValidationResult {
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  ) {
    return {
      ok: false,
      width: MIN_WINDOW_SIZE.width,
      height: MIN_WINDOW_SIZE.height,
      error: '宽度和高度必须为有效数字',
    };
  }

  const roundedWidth = Math.round(width);
  const roundedHeight = Math.round(height);
  const minWidth = MIN_WINDOW_SIZE.width;
  const minHeight = MIN_WINDOW_SIZE.height;
  const maxWidth = Math.min(
    options.maxWidth ?? MAX_WINDOW_SIZE.width,
    Math.floor(workArea.width),
  );
  const maxHeight = Math.min(
    options.maxHeight ?? MAX_WINDOW_SIZE.height,
    Math.floor(workArea.height),
  );

  if (maxWidth < minWidth || maxHeight < minHeight) {
    return {
      ok: false,
      width: roundedWidth,
      height: roundedHeight,
      error: `当前屏幕可用区域不足最小窗口尺寸（${minWidth}×${minHeight}）`,
    };
  }
  if (roundedWidth < minWidth || roundedWidth > maxWidth) {
    return {
      ok: false,
      width: roundedWidth,
      height: roundedHeight,
      error: `宽度需在 ${minWidth}–${maxWidth} 之间`,
    };
  }
  if (roundedHeight < minHeight || roundedHeight > maxHeight) {
    return {
      ok: false,
      width: roundedWidth,
      height: roundedHeight,
      error: `高度需在 ${minHeight}–${maxHeight} 之间`,
    };
  }
  return { ok: true, width: roundedWidth, height: roundedHeight };
}

/**
 * Resolve the persisted Mini Player top-left point. Defaults to the bottom-right
 * corner of the primary work area with a 24px margin, and keeps a saved point on
 * a currently connected display.
 */
export function resolveMiniPlayerPosition(
  position: ScreenPoint | null | undefined,
  displays: readonly BoundsDisplay[],
  defaults: MiniPlayerDefaults = {
    size: { ...MINI_PLAYER_SIZE },
    margin: MINI_PLAYER_MARGIN,
  },
): ScreenPoint {
  const size = defaults.size;
  const margin = defaults.margin;
  const primary = getPrimaryDisplay(displays);

  if (!primary) {
    if (
      position &&
      Number.isFinite(position.x) &&
      Number.isFinite(position.y)
    ) {
      return { x: Math.round(position.x), y: Math.round(position.y) };
    }
    return {
      x: Math.max(0, DEFAULT_WINDOW_SIZE.width - size.width - margin),
      y: Math.max(0, DEFAULT_WINDOW_SIZE.height - size.height - margin),
    };
  }

  const area = primary.workArea;
  const defaultPosition: ScreenPoint = {
    x: Math.round(area.x + Math.max(0, area.width - size.width - margin)),
    y: Math.round(area.y + Math.max(0, area.height - size.height - margin)),
  };

  if (
    !position ||
    !Number.isFinite(position.x) ||
    !Number.isFinite(position.y)
  ) {
    return defaultPosition;
  }

  const rect: Rect = {
    x: position.x,
    y: position.y,
    width: size.width,
    height: size.height,
  };
  const picked = pickDisplayForRect(rect, displays);
  if (!picked.intersects || !picked.display) {
    return defaultPosition;
  }

  const targetArea = picked.display.workArea;
  return {
    x: clampValue(
      Math.round(position.x),
      targetArea.x,
      Math.max(targetArea.x, targetArea.x + targetArea.width - size.width),
    ),
    y: clampValue(
      Math.round(position.y),
      targetArea.y,
      Math.max(targetArea.y, targetArea.y + targetArea.height - size.height),
    ),
  };
}

/**
 * Resolve the persisted Desktop Lyrics top-left point. Defaults to horizontally
 * centered near the bottom of the primary work area with a 28px margin, and
 * clamps a saved point into the display it currently overlaps (or falls back to
 * the primary default when that display is disconnected).
 */
export function resolveLyricsPosition(
  position: ScreenPoint | null | undefined,
  displays: readonly BoundsDisplay[],
  defaults: LyricsPositionDefaults = {
    size: { ...LYRICS_WINDOW_SIZE },
    margin: LYRICS_BOTTOM_MARGIN,
  },
): ScreenPoint {
  const size = defaults.size;
  const margin = defaults.margin;
  const primary = getPrimaryDisplay(displays);

  if (!primary) {
    if (
      position &&
      Number.isFinite(position.x) &&
      Number.isFinite(position.y)
    ) {
      return { x: Math.round(position.x), y: Math.round(position.y) };
    }
    return {
      x: Math.max(0, Math.round((DEFAULT_WINDOW_SIZE.width - size.width) / 2)),
      y: Math.max(0, DEFAULT_WINDOW_SIZE.height - size.height - margin),
    };
  }

  const area = primary.workArea;
  const defaultPosition: ScreenPoint = {
    x: Math.round(area.x + (area.width - size.width) / 2),
    y: Math.round(area.y + Math.max(0, area.height - size.height - margin)),
  };

  if (
    !position ||
    !Number.isFinite(position.x) ||
    !Number.isFinite(position.y)
  ) {
    return defaultPosition;
  }

  const rect: Rect = {
    x: position.x,
    y: position.y,
    width: size.width,
    height: size.height,
  };
  const picked = pickDisplayForRect(rect, displays);
  if (!picked.intersects || !picked.display) {
    return defaultPosition;
  }

  const targetArea = picked.display.workArea;
  return {
    x: clampValue(
      Math.round(position.x),
      targetArea.x,
      Math.max(targetArea.x, targetArea.x + targetArea.width - size.width),
    ),
    y: clampValue(
      Math.round(position.y),
      targetArea.y,
      Math.max(targetArea.y, targetArea.y + targetArea.height - size.height),
    ),
  };
}

/**
 * Compute the exact taskbar strip rectangle on the primary display so the
 * built-in Taskbar Lyrics surface sits flush inside the Windows taskbar's
 * unused left or right space (Win11 48px / Win10 40px).
 */
export function resolveTaskbarLyricsBounds(
  displays: readonly BoundsDisplay[],
  align: TaskbarLyricsAlign = 'left',
  savedX: number | null | undefined = null,
  preferredWidth: number = TASKBAR_LYRICS_WIDTH,
  trayAvoidRightPx: number | null | undefined = null,
): Rect {
  const hasTrayAvoid =
    typeof trayAvoidRightPx === 'number' &&
    Number.isFinite(trayAvoidRightPx);
  const trayLimitRight = hasTrayAvoid
    ? Math.round(trayAvoidRightPx as number)
    : null;
  const primary = getPrimaryDisplay(displays);
  if (!primary) {
    const fallbackWidth = Math.max(240, Math.round(preferredWidth));
    const fallbackHeight = TASKBAR_LYRICS_DEFAULT_HEIGHT;
    const canFitTray =
      trayLimitRight !== null && trayLimitRight >= fallbackWidth;
    const x =
      typeof savedX === 'number' && Number.isFinite(savedX)
        ? Math.round(savedX)
        : align === 'right'
          ? canFitTray
            ? Math.max(0, trayLimitRight - fallbackWidth)
            : Math.max(0, DEFAULT_WINDOW_SIZE.width - fallbackWidth - 220)
          : 12;
    return {
      x,
      y: Math.max(0, DEFAULT_WINDOW_SIZE.height - fallbackHeight),
      width: fallbackWidth,
      height: fallbackHeight,
    };
  }

  const full = primary.bounds ?? primary.workArea;
  const work = primary.workArea;
  const bottomBar = Math.max(0, full.y + full.height - (work.y + work.height));
  const topBar = Math.max(0, work.y - full.y);

  let y: number;
  let height: number;
  if (bottomBar >= 24) {
    height = clampValue(Math.round(bottomBar), 36, 72);
    y = Math.round(full.y + full.height - height);
  } else if (topBar >= 24) {
    height = clampValue(Math.round(topBar), 36, 72);
    y = Math.round(full.y);
  } else {
    // Auto-hidden taskbar fallback: anchor to the bottom edge.
    height = TASKBAR_LYRICS_DEFAULT_HEIGHT;
    y = Math.round(full.y + full.height - height);
  }

  const maxWidth = Math.max(220, Math.floor(full.width * 0.42));
  const width = clampValue(Math.round(preferredWidth), 220, maxWidth);
  const canFitTray =
    trayLimitRight !== null && trayLimitRight - full.x >= width;
  const autoX = align === 'right'
    ? canFitTray
      ? trayLimitRight - width
      : Math.round(full.x + Math.max(12, full.width - width - 220))
    : Math.round(full.x + 12);

  const rawX =
    typeof savedX === 'number' && Number.isFinite(savedX) ? Math.round(savedX) : autoX;
  const fullMaxX = Math.round(full.x + full.width - width);
  const maxX = canFitTray
    ? Math.min(fullMaxX, trayLimitRight - width)
    : fullMaxX;
  const x = clampValue(
    rawX,
    Math.round(full.x),
    Math.max(Math.round(full.x), maxX),
  );

  return { x, y, width, height };
}
