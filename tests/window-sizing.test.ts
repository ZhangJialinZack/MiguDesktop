import { describe, expect, it } from 'vitest';
import {
  SETTINGS_WINDOW_DEFAULT_HEIGHT,
  SETTINGS_WINDOW_MIN_HEIGHT,
  computeSettingsWindowHeight,
} from '../src/shared/window-sizing';

describe('computeSettingsWindowHeight', () => {
  it('keeps the default height on normal/large displays', () => {
    expect(computeSettingsWindowHeight(1080)).toBe(
      SETTINGS_WINDOW_DEFAULT_HEIGHT,
    );
    expect(computeSettingsWindowHeight(720)).toBe(
      SETTINGS_WINDOW_DEFAULT_HEIGHT,
    );
    expect(computeSettingsWindowHeight(768)).toBe(
      SETTINGS_WINDOW_DEFAULT_HEIGHT,
    );
  });

  it('clamps to the work area minus margin on small/high-DPI displays', () => {
    expect(computeSettingsWindowHeight(650)).toBe(610);
    // 1366x768 at 125% scaling -> 614 DIP work-area height.
    expect(computeSettingsWindowHeight(614)).toBe(574);
    expect(computeSettingsWindowHeight(500)).toBe(SETTINGS_WINDOW_MIN_HEIGHT);
    expect(computeSettingsWindowHeight(400)).toBe(SETTINGS_WINDOW_MIN_HEIGHT);
  });

  it('falls back safely for invalid heights and always stays within bounds', () => {
    expect(computeSettingsWindowHeight(Number.NaN)).toBe(
      SETTINGS_WINDOW_DEFAULT_HEIGHT,
    );
    for (const height of [0, 300, 480, 600, 680, 1000, 2160]) {
      const computed = computeSettingsWindowHeight(height);
      expect(computed).toBeGreaterThanOrEqual(SETTINGS_WINDOW_MIN_HEIGHT);
      expect(computed).toBeLessThanOrEqual(SETTINGS_WINDOW_DEFAULT_HEIGHT);
    }
  });
});
