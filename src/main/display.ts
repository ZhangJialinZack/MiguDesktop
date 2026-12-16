import { screen } from 'electron';
import type { BoundsDisplay } from './window-bounds';

/**
 * Snapshot all currently connected displays in the pure shape window-bounds
 * functions consume. The primary display is explicitly flagged because
 * Electron's Display objects do not carry a `primary` boolean.
 */
export function getBoundsDisplays(): BoundsDisplay[] {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().map((display) => ({
    id: display.id,
    bounds: {
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
    },
    workArea: {
      x: display.workArea.x,
      y: display.workArea.y,
      width: display.workArea.width,
      height: display.workArea.height,
    },
    primary: display.id === primary.id,
  }));
}
