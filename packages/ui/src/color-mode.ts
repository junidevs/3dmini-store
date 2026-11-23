/** Colour mode helpers shared by server layouts and the client toggle (no 'use client'). */
export const COLOR_MODES = ['system', 'light', 'dark'] as const;
export type ColorMode = (typeof COLOR_MODES)[number];
export const MODE_COOKIE = 'mode';

export function parseColorMode(value: string | undefined): ColorMode {
  return value === 'light' || value === 'dark' ? value : 'system';
}
