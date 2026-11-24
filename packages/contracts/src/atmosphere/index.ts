import { z } from 'zod';
import { hexColorSchema } from '../theme.js';

/**
 * Atmosphere engine (ADR-0029): one preset per category (overridable per product) drives both
 * the page (CSS variables for the backdrop glow, category pills) and the 3D stage (light rig,
 * backdrop effect). An optional product colour - extracted from the poster on upload or set by
 * hand - tints the preset glow ("Spotify effect"). Everything is data: no per-product code.
 */
export const ATMOSPHERE_PRESET_IDS = [
  'neutral-studio',
  'medieval-fire',
  'arcane-magic',
  'dark-fantasy-mist',
] as const;
export type AtmospherePresetId = (typeof ATMOSPHERE_PRESET_IDS)[number];
export const atmospherePresetIdSchema = z.enum(ATMOSPHERE_PRESET_IDS);

/** Light rigs of the 3D stage; `category` = the preset's own rig. */
export const LIGHTING_RIGS = ['category', 'studio', 'rim', 'torch', 'moon'] as const;
export type LightingRig = (typeof LIGHTING_RIGS)[number];

export const PILL_EFFECTS = ['none', 'ember', 'frost', 'arcane'] as const;
export type PillEffect = (typeof PILL_EFFECTS)[number];

export const backdropSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('gradient') }).strict(),
  z
    .object({
      kind: z.literal('embers'),
      /** Particle count on desktop (mobile never animates particles). */
      count: z.number().int().min(0).max(64),
      rise: z.number().min(0.01).max(0.3),
    })
    .strict(),
  z.object({ kind: z.literal('dust'), count: z.number().int().min(0).max(96) }).strict(),
  z.object({ kind: z.literal('mist'), height: z.number().min(0.05).max(0.6) }).strict(),
]);
export type Backdrop = z.infer<typeof backdropSchema>;

export const atmospherePresetSchema = z
  .object({
    id: atmospherePresetIdSchema,
    label: z.object({ pl: z.string(), en: z.string() }).strict(),
    /** Backdrop glow colours (centre + edge), mixed over the page background. */
    glow: hexColorSchema,
    glowAlt: hexColorSchema,
    /** Glow strength per colour mode (8-15 % in dark, softer in light so text keeps AA). */
    glowOpacity: z
      .object({ light: z.number().min(0).max(0.12), dark: z.number().min(0).max(0.15) })
      .strict(),
    /** 3D light rig of the "category" lighting mode. */
    rig: z
      .object({
        key: hexColorSchema,
        keyIntensity: z.number().min(0).max(6),
        rim: hexColorSchema,
        rimIntensity: z.number().min(0).max(8),
        ambient: hexColorSchema,
        ambientIntensity: z.number().min(0).max(3),
      })
      .strict(),
    backdrop: backdropSchema,
    pill: z.enum(PILL_EFFECTS),
  })
  .strict();
export type AtmospherePreset = z.infer<typeof atmospherePresetSchema>;

export const ATMOSPHERE_PRESETS: Record<AtmospherePresetId, AtmospherePreset> = {
  'neutral-studio': {
    id: 'neutral-studio',
    label: { pl: 'Studio neutralne', en: 'Neutral studio' },
    glow: '#9A958C',
    glowAlt: '#5E5B55',
    glowOpacity: { light: 0.05, dark: 0.08 },
    rig: {
      key: '#FFFFFF',
      keyIntensity: 2.2,
      rim: '#E8EEF5',
      rimIntensity: 1.2,
      ambient: '#F2F0EC',
      ambientIntensity: 0.9,
    },
    backdrop: { kind: 'gradient' },
    pill: 'none',
  },
  'medieval-fire': {
    id: 'medieval-fire',
    label: { pl: 'Żar kuźni (średniowiecze, smoki)', en: 'Forge embers (medieval, dragons)' },
    glow: '#E0782F',
    glowAlt: '#7A2A10',
    glowOpacity: { light: 0.08, dark: 0.14 },
    rig: {
      key: '#FFE2C4',
      keyIntensity: 1.9,
      rim: '#FF8A3D',
      rimIntensity: 4.2,
      ambient: '#3A2218',
      ambientIntensity: 0.55,
    },
    backdrop: { kind: 'embers', count: 36, rise: 0.08 },
    pill: 'ember',
  },
  'arcane-magic': {
    id: 'arcane-magic',
    label: { pl: 'Eteryczna magia', en: 'Arcane magic' },
    glow: '#7FA8E8',
    glowAlt: '#3B3F8F',
    glowOpacity: { light: 0.07, dark: 0.12 },
    rig: {
      key: '#EAF0FF',
      keyIntensity: 1.8,
      rim: '#8FB4FF',
      rimIntensity: 3.4,
      ambient: '#1C2238',
      ambientIntensity: 0.6,
    },
    backdrop: { kind: 'dust', count: 56 },
    pill: 'arcane',
  },
  'dark-fantasy-mist': {
    id: 'dark-fantasy-mist',
    label: { pl: 'Mgła i światło księżyca', en: 'Mist and moonlight' },
    glow: '#8FA3B5',
    glowAlt: '#2A3340',
    glowOpacity: { light: 0.06, dark: 0.11 },
    rig: {
      key: '#D8E4F0',
      keyIntensity: 1.5,
      rim: '#A9C4E0',
      rimIntensity: 3,
      ambient: '#161C24',
      ambientIntensity: 0.5,
    },
    backdrop: { kind: 'mist', height: 0.25 },
    pill: 'frost',
  },
};

/** Per-product override stored in `products.atmosphere` (admin). */
export const productAtmosphereSchema = z
  .object({
    /** null = the category preset. */
    preset: atmospherePresetIdSchema.nullable().default(null),
    /** Manual tint; null = the colour extracted from the poster. */
    color: hexColorSchema.nullable().default(null),
    /** How strongly the product colour tints the preset glow (0 = off). */
    strength: z.number().min(0).max(1).default(0.35),
  })
  .strict();
export type ProductAtmosphere = z.infer<typeof productAtmosphereSchema>;

/** What the storefront receives: preset resolved, tint applied, colours safe to use. */
export const resolvedAtmosphereSchema = z.object({
  preset: atmospherePresetIdSchema,
  glow: hexColorSchema,
  glowAlt: hexColorSchema,
  glowOpacity: z.object({ light: z.number(), dark: z.number() }),
  rig: atmospherePresetSchema.shape.rig,
  backdrop: backdropSchema,
  pill: z.enum(PILL_EFFECTS),
  /** The product colour that tinted the glow, if any (after clamping). */
  tint: hexColorSchema.nullable(),
});
export type ResolvedAtmosphere = z.infer<typeof resolvedAtmosphereSchema>;

// ------------------------------------------------------------------ colour maths (OKLab)
type Lab = [number, number, number];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToOklab(hex: string): Lab {
  const c = (i: number) => toLinear(Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const r = c(1);
  const g = c(3);
  const b = c(5);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabToHex([L, a, b]: Lab): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${rgb
    .map((c) =>
      Math.round(Math.min(1, Math.max(0, toGamma(c))) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

/** Keeps a tint usable as a backdrop glow: mid lightness, bounded chroma (no neon, no mud). */
export function clampTint(hex: string): string {
  const [L, a, b] = hexToOklab(hex);
  const chroma = Math.hypot(a, b);
  const maxChroma = 0.16;
  const k = chroma > maxChroma ? maxChroma / chroma : 1;
  return oklabToHex([Math.min(0.78, Math.max(0.5, L)), a * k, b * k]);
}

/** Linear mix in OKLab (perceptually even), t = 0 → a, t = 1 → b. */
export function mixOklab(aHex: string, bHex: string, t: number): string {
  const [aL, aA, aB] = hexToOklab(aHex);
  const [bL, bA, bB] = hexToOklab(bHex);
  return oklabToHex([aL + (bL - aL) * t, aA + (bA - aA) * t, aB + (bB - aB) * t]);
}

/** Colour of `fg` painted with `alpha` over `bg` (sRGB compositing, as the browser does). */
export function compositeHex(fg: string, bg: string, alpha: number): string {
  const ch = (hex: string, i: number) => Number.parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5]
    .map((i) =>
      Math.round(ch(fg, i) * alpha + ch(bg, i) * (1 - alpha))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

/**
 * Category preset + product override + extracted colour → what the page and the stage use.
 * Pure and deterministic, so the server renders it (no client theme provider, no flash).
 */
export function resolveAtmosphere(input: {
  categoryPreset: AtmospherePresetId | null;
  product: ProductAtmosphere | null;
  dominantColor: string | null;
}): ResolvedAtmosphere {
  const presetId = input.product?.preset ?? input.categoryPreset ?? 'neutral-studio';
  const preset = ATMOSPHERE_PRESETS[presetId];
  const strength = input.product?.strength ?? 0.35;
  const source = input.product?.color ?? input.dominantColor;
  const tint = source && strength > 0 ? clampTint(source) : null;
  return {
    preset: presetId,
    glow: tint ? mixOklab(preset.glow, tint, strength) : preset.glow,
    glowAlt: tint ? mixOklab(preset.glowAlt, tint, strength * 0.5) : preset.glowAlt,
    glowOpacity: preset.glowOpacity,
    rig: preset.rig,
    backdrop: preset.backdrop,
    pill: preset.pill,
    tint,
  };
}

/**
 * Accent colour of a product photo for the atmosphere tint. A plain histogram picks the grey
 * backdrop of a studio shot, so pixels are weighted by OKLab chroma (and centre distance): the
 * painted miniature wins over the tile. `rgb` = tightly packed 8-bit RGB, `size` x `size`.
 * Returns null for neutral images (raw resin on grey) - the preset glow is used then.
 */
export function accentColorFromPixels(rgb: Uint8Array, size: number): string | null {
  let wSum = 0;
  let L = 0;
  let A = 0;
  let B = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 3;
      const hex = `#${[rgb[i] ?? 0, rgb[i + 1] ?? 0, rgb[i + 2] ?? 0]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')}`;
      const [l, a, b] = hexToOklab(hex);
      const chroma = Math.hypot(a, b);
      if (chroma < 0.04 || l < 0.12 || l > 0.97) continue;
      const dx = x / (size - 1) - 0.5;
      const dy = y / (size - 1) - 0.5;
      const centre = 1 - Math.min(1, Math.hypot(dx, dy) * 1.4);
      const w = chroma * chroma * (0.35 + centre);
      wSum += w;
      L += l * w;
      A += a * w;
      B += b * w;
    }
  }
  // Too little colour in the picture: treat it as neutral.
  if (wSum < size * size * 0.0004) return null;
  return oklabToHex([L / wSum, A / wSum, B / wSum]);
}
