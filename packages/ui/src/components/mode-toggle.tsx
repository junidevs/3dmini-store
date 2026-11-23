'use client';

import { useState } from 'react';
import { COLOR_MODES, type ColorMode, MODE_COOKIE } from '../color-mode.js';

export interface ModeToggleProps {
  initial: ColorMode;
  labels: { toggle: string; system: string; light: string; dark: string };
}

function Icon({ mode }: { mode: ColorMode }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (mode === 'light') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  }
  if (mode === 'dark') {
    return (
      <svg {...common}>
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </svg>
  );
}

/**
 * Light / dark / system switch (ADR-0024). The choice is a non-sensitive first-party cookie so
 * the server renders <html data-mode> without a flash; "system" removes it and follows
 * prefers-color-scheme.
 */
export function ModeToggle({ initial, labels }: ModeToggleProps) {
  const [mode, setMode] = useState<ColorMode>(initial);
  const next = COLOR_MODES[(COLOR_MODES.indexOf(mode) + 1) % COLOR_MODES.length] ?? 'system';

  function apply(value: ColorMode) {
    setMode(value);
    const root = document.documentElement;
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    if (value === 'system') {
      root.removeAttribute('data-mode');
      document.cookie = `${MODE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
    } else {
      root.setAttribute('data-mode', value);
      document.cookie = `${MODE_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    }
  }

  return (
    <button
      type="button"
      onClick={() => {
        apply(next);
      }}
      aria-label={`${labels.toggle}: ${labels[mode]}`}
      title={`${labels.toggle}: ${labels[mode]}`}
      className="border-line text-ink hover:bg-tile rounded-pill inline-flex h-9 w-9 items-center justify-center border transition-colors"
    >
      <Icon mode={mode} />
    </button>
  );
}
