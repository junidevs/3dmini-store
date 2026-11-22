import { ATELIER_THEME, FORGE_THEME } from '@3dmini/contracts';
import { describe, expect, it } from 'vitest';
import { parsePlaceholderSize, placeholderSvg } from './placeholder.js';
import { themeCss } from './theme-css.js';

describe('placeholder', () => {
  it('escapes labels and clamps size', () => {
    const svg = placeholderSvg(99999, 10, '<script>alert(1)</script>');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('width="4000"');
  });
  it('parses bounded sizes only', () => {
    expect(parsePlaceholderSize('1600x2000')).toEqual({ width: 1600, height: 2000 });
    expect(parsePlaceholderSize('99999x1')).toBeNull();
    expect(parsePlaceholderSize('10x10;rm')).toBeNull();
  });
});

describe('themeCss', () => {
  it('renders validated tokens', () => {
    expect(themeCss('limited-drops', FORGE_THEME)).toContain('--color-bg:#0D0F1A;');
  });
  it('refuses CSS injection in values or ids', () => {
    expect(themeCss('x', { ...ATELIER_THEME, bg: 'red}body{display:none' })).toBeNull();
    expect(themeCss('x"]{}', ATELIER_THEME)).toBeNull();
  });
});
