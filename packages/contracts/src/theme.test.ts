import { describe, expect, it } from 'vitest';
import {
  ATELIER_DARK_THEME,
  ATELIER_THEME,
  FORGE_THEME,
  checkThemeContrast,
  contrastRatio,
  themeTokensSchema,
} from './theme.js';

describe('theme tokens', () => {
  it('both design directions pass WCAG 2.2 AA', () => {
    expect(checkThemeContrast(ATELIER_THEME)).toEqual([]);
    expect(checkThemeContrast(ATELIER_DARK_THEME)).toEqual([]);
    expect(checkThemeContrast(FORGE_THEME)).toEqual([]);
  });

  it('computes known ratios', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#A9360A', '#EEEDEA')).toBeGreaterThan(4.5);
  });

  it('rejects raw CSS and unknown tokens', () => {
    expect(
      themeTokensSchema.safeParse({ ...ATELIER_THEME, bg: 'red; background:url(x)' }).success,
    ).toBe(false);
    expect(themeTokensSchema.safeParse({ ...ATELIER_THEME, extra: '#000000' }).success).toBe(false);
  });

  it('flags low-contrast themes', () => {
    expect(checkThemeContrast({ ...ATELIER_THEME, 'ink-muted': '#BBBBBB' }).length).toBeGreaterThan(
      0,
    );
  });
});
