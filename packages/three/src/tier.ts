/**
 * Device tiering for the 3D viewer (ADR-0012, MASTER_PROMPT <three_d_experience>).
 * 0 = poster only, 1 = poster + manual 3D (weak device / Save-Data / slow network),
 * 2 = 3D on demand at low DPR, 3 = 3D with full quality.
 * iOS Safari exposes neither navigator.connection nor deviceMemory, so screen size and the
 * tier remembered for this device are used there; the user can always switch.
 */
export type Tier = 0 | 1 | 2 | 3;

export interface TierSignals {
  webgl2: boolean;
  saveData?: boolean | undefined;
  effectiveType?: string | undefined;
  deviceMemory?: number | undefined;
  hardwareConcurrency?: number | undefined;
  reducedMotion?: boolean | undefined;
  isIOS?: boolean | undefined;
  screenWidth?: number | undefined;
  crashedBefore?: boolean | undefined;
  remembered?: Tier | undefined;
}

export function detectTier(s: TierSignals): Tier {
  if (!s.webgl2) return 0;
  if (s.remembered !== undefined) return s.remembered;
  let tier: Tier = 3;
  if (
    s.saveData ||
    s.effectiveType === 'slow-2g' ||
    s.effectiveType === '2g' ||
    s.effectiveType === '3g'
  )
    tier = 1;
  else if (
    (s.deviceMemory !== undefined && s.deviceMemory < 4) ||
    (s.hardwareConcurrency !== undefined && s.hardwareConcurrency < 4)
  )
    tier = 2;
  else if (s.isIOS && (s.screenWidth ?? 0) < 400) tier = 2;
  if (s.crashedBefore) tier = Math.max(0, tier - 1) as Tier;
  return tier;
}

/** Device pixel ratio clamp per tier (iPhones report DPR 3). */
export function dprForTier(tier: Tier): [number, number] {
  return tier >= 3 ? [1, 2] : [1, 1.5];
}

export const SCALE_REFERENCE_MM = [28, 32, 54, 75] as const;

/** Height of a 1.8 m human at the given miniature scale ("heroic" 28-32 mm ~ 1:56 - 1:60). */
export function scaleRatioLabel(scaleMm: number): string {
  const ratio = Math.round(1800 / scaleMm);
  return `~1:${ratio}`;
}
