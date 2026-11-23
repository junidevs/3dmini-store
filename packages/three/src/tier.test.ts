import { describe, expect, it } from 'vitest';
import { detectTier, dprForTier, scaleRatioLabel } from './tier.js';

describe('detectTier', () => {
  it('poster only without WebGL2', () => {
    expect(detectTier({ webgl2: false })).toBe(0);
  });
  it('Save-Data and slow networks get the manual tier', () => {
    expect(detectTier({ webgl2: true, saveData: true })).toBe(1);
    expect(detectTier({ webgl2: true, effectiveType: '3g' })).toBe(1);
  });
  it('weak devices and small iPhones get the low tier', () => {
    expect(detectTier({ webgl2: true, deviceMemory: 2 })).toBe(2);
    expect(detectTier({ webgl2: true, isIOS: true, screenWidth: 375 })).toBe(2);
  });
  it('a crash on the previous load lowers the tier; remembered choice wins', () => {
    expect(detectTier({ webgl2: true, crashedBefore: true })).toBe(2);
    expect(detectTier({ webgl2: true, remembered: 1 })).toBe(1);
  });
  it('clamps DPR', () => {
    expect(dprForTier(2)).toEqual([1, 1.5]);
    expect(dprForTier(3)).toEqual([1, 2]);
    expect(scaleRatioLabel(32)).toBe('~1:56');
  });
});
