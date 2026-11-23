'use client';

import {
  ATELIER_DARK_THEME,
  ATELIER_THEME,
  FORGE_THEME,
  THEME_TOKENS,
  type ThemeTokens,
  checkThemeContrast,
} from '@3dmini/contracts';
import { useState } from 'react';

const LABELS: Record<string, string> = {
  bg: 'Tło strony',
  surface: 'Karty',
  ink: 'Tekst',
  'ink-muted': 'Tekst pomocniczy',
  line: 'Linie',
  accent: 'Akcent (przycisk)',
  'accent-ink': 'Tekst na akcencie',
};

const PRESETS: Record<string, ThemeTokens> = {
  'Atelier jasny': ATELIER_THEME,
  'Atelier ciemny': ATELIER_DARK_THEME,
  Forge: FORGE_THEME,
};

/**
 * Category theme editor with live preview and WCAG 2.2 AA contrast report (same check as the
 * API, which blocks saving below AA). Only #RRGGBB values are accepted - never raw CSS.
 */
export function ThemeEditor({ initial, name }: { initial: ThemeTokens | null; name: string }) {
  const [enabled, setEnabled] = useState(initial !== null);
  const [tokens, setTokens] = useState<ThemeTokens>(initial ?? ATELIER_THEME);
  const valid = THEME_TOKENS.every((t) => /^#[0-9a-fA-F]{6}$/.test(tokens[t]));
  const issues = valid ? checkThemeContrast(tokens) : ['Każdy kolor musi mieć format #RRGGBB'];

  return (
    <div className="grid gap-5">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="theme.enabled"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.target.checked);
          }}
          className="h-4 w-4"
        />
        Własny motyw kategorii (inaczej domyślny jasny/ciemny sklepu)
      </label>
      {enabled ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="grid gap-4">
            <div className="flex flex-wrap gap-2">
              {Object.entries(PRESETS).map(([label, preset]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setTokens(preset);
                  }}
                  className="border-line hover:bg-tile rounded-pill border px-3 py-1.5 text-xs"
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {THEME_TOKENS.map((t) => (
                <label key={t} className="grid gap-1.5 text-sm">
                  <span className="text-ink-muted text-xs">{LABELS[t]}</span>
                  <span className="border-line flex h-10 items-center gap-2 rounded-sm border px-2">
                    <input
                      type="color"
                      value={/^#[0-9a-fA-F]{6}$/.test(tokens[t]) ? tokens[t] : '#000000'}
                      onChange={(e) => {
                        setTokens({ ...tokens, [t]: e.target.value.toUpperCase() });
                      }}
                      className="h-7 w-7 cursor-pointer border-0 bg-transparent p-0"
                      aria-label={LABELS[t]}
                    />
                    <input
                      name={`theme.${t}`}
                      value={tokens[t]}
                      onChange={(e) => {
                        setTokens({ ...tokens, [t]: e.target.value.toUpperCase() });
                      }}
                      pattern="#[0-9A-Fa-f]{6}"
                      className="w-full bg-transparent font-mono text-xs outline-none"
                    />
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="grid content-start gap-3">
            <div
              className="overflow-hidden rounded-md border"
              style={{ background: tokens.bg, color: tokens.ink, borderColor: tokens.line }}
            >
              <div className="grid gap-3 p-5">
                <p
                  className="text-[11px] tracking-wide uppercase"
                  style={{ color: tokens['ink-muted'] }}
                >
                  Kategoria
                </p>
                <p className="text-2xl font-medium tracking-tight">{name || 'Nazwa kategorii'}</p>
                <div
                  className="grid gap-1 rounded-sm p-3"
                  style={{ background: tokens.surface, border: `1px solid ${tokens.line}` }}
                >
                  <span className="text-sm font-medium">Figurka 32 mm</span>
                  <span className="text-xs" style={{ color: tokens['ink-muted'] }}>
                    od 59,00 zł
                  </span>
                </div>
                <span
                  className="w-max rounded-full px-4 py-2 text-sm font-medium"
                  style={{ background: tokens.accent, color: tokens['accent-ink'] }}
                >
                  Do koszyka
                </span>
              </div>
            </div>
            {issues.length === 0 ? (
              <p className="text-success text-xs">Kontrast zgodny z WCAG 2.2 AA.</p>
            ) : (
              <ul className="text-danger grid gap-1 text-xs">
                {issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
