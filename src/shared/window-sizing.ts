export const SETTINGS_WINDOW_WIDTH = 640;
export const SETTINGS_WINDOW_DEFAULT_HEIGHT = 680;
export const SETTINGS_WINDOW_MIN_HEIGHT = 480;
export const SETTINGS_WINDOW_WORKAREA_MARGIN = 40;

/**
 * Keep the Settings window fully visible on small / high-DPI displays while
 * preserving the original 680px height on large monitors. Content scrolls
 * vertically inside the window when the available work area is shorter.
 */
export function computeSettingsWindowHeight(workAreaHeight: number): number {
  if (!Number.isFinite(workAreaHeight)) {
    return SETTINGS_WINDOW_DEFAULT_HEIGHT;
  }
  return Math.round(
    Math.min(
      SETTINGS_WINDOW_DEFAULT_HEIGHT,
      Math.max(
        SETTINGS_WINDOW_MIN_HEIGHT,
        workAreaHeight - SETTINGS_WINDOW_WORKAREA_MARGIN,
      ),
    ),
  );
}
