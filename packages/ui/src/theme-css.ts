import { THEME_TOKENS, type ThemeTokens, themeTokensSchema } from '@3dmini/contracts';

/**
 * Renders a category theme as CSS custom properties scoped to [data-theme-id="..."]
 * (ADR-0014). Values are re-validated against the hex whitelist here, so even a corrupted
 * database row cannot inject CSS. Returns null when the tokens are invalid.
 */
export function themeCss(themeId: string, tokens: unknown): string | null {
  if (!/^[a-z0-9-]{1,64}$/.test(themeId)) return null;
  const parsed = themeTokensSchema.safeParse(tokens);
  if (!parsed.success) return null;
  const t: ThemeTokens = parsed.data;
  const vars = THEME_TOKENS.map((key) => `--color-${key}:${t[key]};`).join('');
  return `[data-theme-id="${themeId}"]{${vars}--color-tile:${t.surface};--color-highlight:${t.accent};--color-highlight-ink:${t['accent-ink']};--color-focus:${t.accent};}`;
}
