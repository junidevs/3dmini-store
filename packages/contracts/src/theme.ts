import { z } from 'zod';

/**
 * Category theme tokens (ADR-0014). Only hex colours are accepted (OKLCH support arrives with
 * the admin editor in S1); raw CSS is never accepted from admin input.
 */
export const THEME_TOKENS = [
  'bg',
  'surface',
  'ink',
  'ink-muted',
  'line',
  'accent',
  'accent-ink',
] as const;
export type ThemeToken = (typeof THEME_TOKENS)[number];

export const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Colour must be #RRGGBB');

export const themeTokensSchema = z
  .object(
    Object.fromEntries(THEME_TOKENS.map((t) => [t, hexColorSchema])) as Record<
      ThemeToken,
      typeof hexColorSchema
    >,
  )
  .strict();
export type ThemeTokens = z.infer<typeof themeTokensSchema>;

function channel(hex: string, offset: number): number {
  const v = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

/** WCAG 2.x contrast ratio between two #RRGGBB colours. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Pairs that must meet WCAG 2.2 AA: 4.5:1 for text, 3:1 for UI boundaries. */
export const THEME_CONTRAST_RULES: readonly { fg: ThemeToken; bg: ThemeToken; min: number }[] = [
  { fg: 'ink', bg: 'bg', min: 4.5 },
  { fg: 'ink', bg: 'surface', min: 4.5 },
  { fg: 'ink-muted', bg: 'bg', min: 4.5 },
  { fg: 'ink-muted', bg: 'surface', min: 4.5 },
  { fg: 'accent-ink', bg: 'accent', min: 4.5 },
  { fg: 'accent', bg: 'bg', min: 3 },
];

export function checkThemeContrast(tokens: ThemeTokens): string[] {
  return THEME_CONTRAST_RULES.flatMap(({ fg, bg, min }) => {
    const ratio = contrastRatio(tokens[fg], tokens[bg]);
    return ratio < min ? [`${fg} on ${bg}: ${ratio.toFixed(2)}:1 < ${min}:1`] : [];
  });
}

/** Directions from docs/design/DESIGN.md (must match packages/ui/src/styles/tokens.css). */
export const ATELIER_THEME: ThemeTokens = {
  bg: '#FAFAF9',
  surface: '#FFFFFF',
  ink: '#0A0A0A',
  'ink-muted': '#5F5E5A',
  line: '#E7E5E4',
  accent: '#0A0A0A',
  'accent-ink': '#FFFFFF',
};

/** Atelier dark mode (ADR-0024, ElevenLabs-style true black). */
export const ATELIER_DARK_THEME: ThemeTokens = {
  bg: '#0A0A0A',
  surface: '#141414',
  ink: '#FAFAFA',
  'ink-muted': '#A3A3A3',
  line: '#262626',
  accent: '#FAFAFA',
  'accent-ink': '#0A0A0A',
};

export const FORGE_THEME: ThemeTokens = {
  bg: '#0D0F1A',
  surface: '#161A2B',
  ink: '#F2F1F7',
  'ink-muted': '#A3A6BD',
  line: '#2A2F47',
  accent: '#7C3AED',
  'accent-ink': '#FFFFFF',
};
