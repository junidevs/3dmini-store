import { describe, expect, it } from 'vitest';
import { ATELIER_DARK_THEME, ATELIER_THEME, contrastRatio } from '../theme.js';
import {
  ATMOSPHERE_PRESETS,
  accentColorFromPixels,
  ATMOSPHERE_PRESET_IDS,
  atmospherePresetSchema,
  clampTint,
  compositeHex,
  hexToOklab,
  oklabToHex,
  resolveAtmosphere,
} from './index.js';

const SAMPLE_COLOURS = [
  '#000000',
  '#FFFFFF',
  '#FF0000',
  '#00FF00',
  '#0000FF',
  '#FFFF00',
  '#FF00FF',
  '#00FFFF',
  '#8B0000',
  '#7C3AED',
  '#C2410C',
  '#1F2937',
];

describe('atmosphere registry', () => {
  it('every preset matches its schema and id', () => {
    for (const id of ATMOSPHERE_PRESET_IDS) {
      const preset = ATMOSPHERE_PRESETS[id];
      expect(atmospherePresetSchema.parse(preset).id).toBe(id);
    }
  });

  it('round-trips colours through OKLab', () => {
    for (const hex of SAMPLE_COLOURS) expect(oklabToHex(hexToOklab(hex))).toBe(hex);
  });

  it('clamps any tint to a mid-lightness, non-neon glow', () => {
    for (const hex of SAMPLE_COLOURS) {
      const [L, a, b] = hexToOklab(clampTint(hex));
      expect(L).toBeGreaterThanOrEqual(0.47);
      expect(L).toBeLessThanOrEqual(0.81);
      expect(Math.hypot(a, b)).toBeLessThanOrEqual(0.18);
    }
  });

  it('keeps body text at WCAG AA over the glow for every preset, tint and mode', () => {
    for (const id of ATMOSPHERE_PRESET_IDS) {
      for (const colour of [null, ...SAMPLE_COLOURS]) {
        const r = resolveAtmosphere({
          categoryPreset: id,
          product: { preset: null, color: colour, strength: 1 },
          dominantColor: null,
        });
        for (const [mode, theme] of [
          ['light', ATELIER_THEME],
          ['dark', ATELIER_DARK_THEME],
        ] as const) {
          for (const glow of [r.glow, r.glowAlt]) {
            const bg = compositeHex(glow, theme.bg, r.glowOpacity[mode]);
            expect(
              contrastRatio(theme['ink-muted'], bg),
              `${id} ${colour} ${mode}`,
            ).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(theme.ink, bg)).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });

  it('resolves product override > category > neutral and applies the extracted colour', () => {
    expect(
      resolveAtmosphere({ categoryPreset: null, product: null, dominantColor: null }).preset,
    ).toBe('neutral-studio');
    const cat = resolveAtmosphere({
      categoryPreset: 'medieval-fire',
      product: null,
      dominantColor: null,
    });
    expect(cat.preset).toBe('medieval-fire');
    expect(cat.glow).toBe(ATMOSPHERE_PRESETS['medieval-fire'].glow);
    const own = resolveAtmosphere({
      categoryPreset: 'medieval-fire',
      product: { preset: 'arcane-magic', color: null, strength: 0.35 },
      dominantColor: '#B91C1C',
    });
    expect(own.preset).toBe('arcane-magic');
    expect(own.tint).not.toBeNull();
    expect(own.glow).not.toBe(ATMOSPHERE_PRESETS['arcane-magic'].glow);
    const off = resolveAtmosphere({
      categoryPreset: 'medieval-fire',
      product: { preset: null, color: '#00FF00', strength: 0 },
      dominantColor: null,
    });
    expect(off.tint).toBeNull();
  });
});

describe('accentColorFromPixels', () => {
  const image = (fill: (x: number, y: number) => [number, number, number], size = 16) => {
    const px = new Uint8Array(size * size * 3);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) px.set(fill(x, y), (y * size + x) * 3);
    return px;
  };

  it('ignores a grey studio backdrop and returns the colour of the subject', () => {
    const px = image((x, y) =>
      x > 5 && x < 11 && y > 4 && y < 12 ? [170, 30, 25] : [200, 200, 198],
    );
    const [, a] = hexToOklab(accentColorFromPixels(px, 16)!);
    expect(a).toBeGreaterThan(0.1); // red
  });

  it('returns null for a neutral (raw resin) photo', () => {
    expect(
      accentColorFromPixels(
        image(() => [128, 128, 126]),
        16,
      ),
    ).toBeNull();
  });
});
