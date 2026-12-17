import { describe, expect, it } from 'vitest';
import {
  getPrimaryDisplay,
  intersectionArea,
  pickDisplayForRect,
  resolveLyricsPosition,
  resolveMiniPlayerPosition,
  resolveTaskbarLyricsBounds,
  resolveWindowBounds,
  validateRequestedWindowSize,
  type BoundsDisplay,
} from '../src/main/window-bounds';
import { TASKBAR_LYRICS_WIDTH } from '../src/shared/defaults';
import type { WindowBounds } from '../src/shared/types';

const primary: BoundsDisplay = {
  id: 1,
  primary: true,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  workArea: { x: 0, y: 0, width: 1920, height: 1040 },
};

const secondary: BoundsDisplay = {
  id: 2,
  bounds: { x: 1920, y: 0, width: 1280, height: 1024 },
  workArea: { x: 1920, y: 0, width: 1280, height: 984 },
};

function bounds(overrides: Partial<WindowBounds> = {}): WindowBounds {
  return {
    x: null,
    y: null,
    width: 1280,
    height: 800,
    isMaximized: false,
    ...overrides,
  };
}

describe('window-bounds helpers', () => {
  it('chooses the flagged primary display and computes intersections', () => {
    expect(getPrimaryDisplay([secondary, primary])?.id).toBe(1);
    expect(getPrimaryDisplay([])).toBeNull();
    expect(
      intersectionArea(
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 50, y: 50, width: 100, height: 100 },
      ),
    ).toBe(2500);
    expect(
      intersectionArea(
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 200, y: 0, width: 100, height: 100 },
      ),
    ).toBe(0);
  });

  it('picks the display with the largest overlap and falls back to primary', () => {
    const picked = pickDisplayForRect(
      { x: 1800, y: 100, width: 1280, height: 800 },
      [primary, secondary],
    );
    expect(picked.intersects).toBe(true);
    expect(picked.display?.id).toBe(2);

    const missing = pickDisplayForRect(
      { x: 5000, y: 2000, width: 1280, height: 800 },
      [primary, secondary],
    );
    expect(missing.intersects).toBe(false);
    expect(missing.display?.id).toBe(1);
  });
});

describe('resolveWindowBounds', () => {
  it('centers the default 1280x800 window on the primary work area', () => {
    const result = resolveWindowBounds(bounds(), [primary, secondary]);
    expect(result).toEqual({
      x: 320,
      y: 120,
      width: 1280,
      height: 800,
      isMaximized: false,
    });
  });

  it('keeps saved bounds on a connected secondary display', () => {
    const result = resolveWindowBounds(
      bounds({ x: 2000, y: 100, width: 1100, height: 700 }),
      [primary, secondary],
    );
    expect(result).toEqual({
      x: 2000,
      y: 100,
      width: 1100,
      height: 700,
      isMaximized: false,
    });
  });

  it('clamps a window saved on a disconnected monitor into the primary display', () => {
    const result = resolveWindowBounds(
      bounds({ x: 2500, y: 200, width: 1280, height: 800 }),
      [primary],
    );
    expect(result.x).toBe(640);
    expect(result.y).toBe(200);
    expect(result.width).toBe(1280);
    expect(result.height).toBe(800);
  });

  it('clamps partially off-screen bounds fully inside the work area', () => {
    const result = resolveWindowBounds(
      bounds({ x: -80, y: -40, width: 1280, height: 800 }),
      [primary],
    );
    expect(result.x).toBe(0);
    expect(result.y).toBe(0);
  });

  it('enforces the minimum size and caps size to the current work area', () => {
    const tiny = resolveWindowBounds(
      bounds({ x: 0, y: 0, width: 300, height: 100 }),
      [primary],
    );
    expect(tiny.width).toBe(900);
    expect(tiny.height).toBe(600);

    const oversized = resolveWindowBounds(
      bounds({ x: 0, y: 0, width: 3000, height: 2000 }),
      [primary],
    );
    expect(oversized.width).toBe(1920);
    expect(oversized.height).toBe(1040);
  });

  it('preserves the maximized flag and handles an empty display list', () => {
    const maximized = resolveWindowBounds(
      bounds({ x: 0, y: 0, isMaximized: true }),
      [primary],
    );
    expect(maximized.isMaximized).toBe(true);

    const noDisplays = resolveWindowBounds(
      bounds({ width: 100, height: 100, x: 12, y: 34 }),
      [],
    );
    expect(noDisplays).toEqual({
      x: 12,
      y: 34,
      width: 900,
      height: 600,
      isMaximized: false,
    });
  });
});

describe('validateRequestedWindowSize', () => {
  const workArea = primary.workArea;

  it('accepts valid sizes within the work area', () => {
    expect(validateRequestedWindowSize(1280, 800, workArea)).toEqual({
      ok: true,
      width: 1280,
      height: 800,
    });
    expect(validateRequestedWindowSize(900, 600, workArea).ok).toBe(true);
  });

  it('rejects sizes below the minimum with a descriptive error', () => {
    const tooNarrow = validateRequestedWindowSize(899, 800, workArea);
    expect(tooNarrow.ok).toBe(false);
    expect(tooNarrow.error).toContain('900');

    const tooShort = validateRequestedWindowSize(1280, 599, workArea);
    expect(tooShort.ok).toBe(false);
    expect(tooShort.error).toContain('600');
  });

  it('caps sizes to the current display work area', () => {
    const wide = validateRequestedWindowSize(3000, 800, workArea);
    expect(wide.ok).toBe(false);
    expect(wide.error).toContain('1920');

    const tall = validateRequestedWindowSize(1280, 1041, workArea);
    expect(tall.ok).toBe(false);
    expect(tall.error).toContain('1040');

    expect(validateRequestedWindowSize(1280, 1000, workArea).ok).toBe(true);
  });

  it('still applies the absolute 3840x2160 cap on huge displays', () => {
    const huge = { x: 0, y: 0, width: 5120, height: 2880 };
    const result = validateRequestedWindowSize(4000, 2000, huge);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('3840');

    const tall = validateRequestedWindowSize(3000, 2400, huge);
    expect(tall.ok).toBe(false);
    expect(tall.error).toContain('2160');
  });

  it('rejects non-finite and negative input', () => {
    expect(validateRequestedWindowSize(Number.NaN, 800, workArea).ok).toBe(false);
    expect(validateRequestedWindowSize(1280, Number.POSITIVE_INFINITY, workArea).ok).toBe(
      false,
    );
    expect(validateRequestedWindowSize(-1280, 800, workArea).ok).toBe(false);
  });
});

describe('resolveMiniPlayerPosition', () => {
  const defaultSize = { size: { width: 340, height: 88 }, margin: 24 };

  it('defaults to the bottom-right corner of the primary work area', () => {
    expect(resolveMiniPlayerPosition(null, [primary, secondary], defaultSize)).toEqual({
      x: 1556,
      y: 928,
    });
  });

  it('keeps a saved position on a connected secondary display', () => {
    expect(
      resolveMiniPlayerPosition({ x: 2000, y: 120 }, [primary, secondary], defaultSize),
    ).toEqual({ x: 2000, y: 120 });
  });

  it('falls back to the primary default when a saved display is gone', () => {
    expect(
      resolveMiniPlayerPosition({ x: 2600, y: 300 }, [primary], defaultSize),
    ).toEqual({ x: 1556, y: 928 });
  });

  it('clamps a partially off-screen saved position into the display', () => {
    expect(
      resolveMiniPlayerPosition({ x: 1900, y: 1000 }, [primary], defaultSize),
    ).toEqual({ x: 1580, y: 952 });
  });
});

describe('resolveLyricsPosition', () => {
  it('defaults to bottom-centered on the primary work area with a 28px margin', () => {
    expect(resolveLyricsPosition(null, [primary, secondary])).toEqual({
      x: 700,
      y: 896,
    });
  });

  it('keeps a saved position on a connected secondary display', () => {
    expect(
      resolveLyricsPosition({ x: 2000, y: 120 }, [primary, secondary]),
    ).toEqual({ x: 2000, y: 120 });
  });

  it('falls back to the primary default when a saved display is gone', () => {
    expect(resolveLyricsPosition({ x: 2600, y: 300 }, [primary])).toEqual({
      x: 700,
      y: 896,
    });
  });

  it('clamps a partially off-screen saved position into its display', () => {
    expect(resolveLyricsPosition({ x: 1500, y: 980 }, [primary])).toEqual({
      x: 1400,
      y: 924,
    });
  });
});

describe('resolveTaskbarLyricsBounds', () => {
  const win11Display: BoundsDisplay = {
    primary: true,
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1032 },
  };

  it('keeps the compact taskbar width constant at 300px', () => {
    expect(TASKBAR_LYRICS_WIDTH).toBe(300);
  });

  it('anchors to the bottom-left Win11 taskbar strip (48px height)', () => {
    expect(
      resolveTaskbarLyricsBounds([win11Display], 'left', null, TASKBAR_LYRICS_WIDTH),
    ).toEqual({
      x: 12,
      y: 1032,
      width: 300,
      height: 48,
    });
  });

  it('anchors to the bottom-right strip clearing the tray when right-aligned', () => {
    expect(
      resolveTaskbarLyricsBounds([win11Display], 'right', null, TASKBAR_LYRICS_WIDTH),
    ).toEqual({
      x: 1400,
      y: 1032,
      width: 300,
      height: 48,
    });
  });

  it('clamps a saved horizontal offset within the display bounds', () => {
    expect(
      resolveTaskbarLyricsBounds([win11Display], 'left', 1800, TASKBAR_LYRICS_WIDTH),
    ).toEqual({
      x: 1620,
      y: 1032,
      width: 300,
      height: 48,
    });
  });

  it('anchors right-aligned lyrics just left of TrayNotifyWnd with a 12 DIP margin', () => {
    const trayAvoidRightPx = 1688;
    expect(
      resolveTaskbarLyricsBounds(
        [win11Display],
        'right',
        null,
        TASKBAR_LYRICS_WIDTH,
        trayAvoidRightPx,
      ),
    ).toEqual({
      x: 1388,
      y: 1032,
      width: 300,
      height: 48,
    });
  });

  it('clamps saved/dragged offsets so lyrics never cover the system tray', () => {
    const trayAvoidRightPx = 1500;
    expect(
      resolveTaskbarLyricsBounds(
        [win11Display],
        'right',
        1800,
        TASKBAR_LYRICS_WIDTH,
        trayAvoidRightPx,
      ).x,
    ).toBe(1200);
    expect(
      resolveTaskbarLyricsBounds(
        [win11Display],
        'left',
        1400,
        TASKBAR_LYRICS_WIDTH,
        trayAvoidRightPx,
      ).x,
    ).toBe(1200);
    // A manually dragged position that is still in the free area is preserved.
    expect(
      resolveTaskbarLyricsBounds(
        [win11Display],
        'left',
        900,
        TASKBAR_LYRICS_WIDTH,
        trayAvoidRightPx,
      ).x,
    ).toBe(900);
  });

  it('falls back to existing right alignment when the tray area cannot fit the window', () => {
    expect(
      resolveTaskbarLyricsBounds(
        [win11Display],
        'right',
        null,
        TASKBAR_LYRICS_WIDTH,
        200,
      ),
    ).toEqual({
      x: 1400,
      y: 1032,
      width: 300,
      height: 48,
    });
  });
});
