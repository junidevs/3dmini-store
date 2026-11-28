/**
 * What the stage needs from an atmosphere (ADR-0029). Deliberately self-contained: the viewer
 * does not depend on the shop's contracts, so it can be published on its own. The shop's
 * `ResolvedAtmosphere` (packages/contracts) is structurally compatible and is passed as is.
 */
export const LIGHTING_RIGS = ['category', 'studio', 'rim', 'torch', 'moon'] as const;
export type LightingRig = (typeof LIGHTING_RIGS)[number];

export interface StageRig {
  key: string;
  keyIntensity: number;
  rim: string;
  rimIntensity: number;
  ambient: string;
  ambientIntensity: number;
}

export type StageBackdrop =
  | { kind: 'gradient' }
  | { kind: 'embers'; count: number; rise: number }
  | { kind: 'dust'; count: number }
  | { kind: 'mist'; height: number };

export interface StageAtmosphere {
  /** Glow colours (#RRGGBB) used by backdrop effects. */
  glow: string;
  glowAlt: string;
  /** Light rig of the `category` lighting option. */
  rig: StageRig;
  backdrop: StageBackdrop;
}

/** Neutral studio: white key light, soft rim, no backdrop effect. */
export const NEUTRAL_ATMOSPHERE: StageAtmosphere = {
  glow: '#9A958C',
  glowAlt: '#5E5B55',
  rig: {
    key: '#FFFFFF',
    keyIntensity: 2.2,
    rim: '#E8EEF5',
    rimIntensity: 1.2,
    ambient: '#F2F0EC',
    ambientIntensity: 0.9,
  },
  backdrop: { kind: 'gradient' },
};
