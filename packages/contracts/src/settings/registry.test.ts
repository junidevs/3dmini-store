import { describe, expect, it } from 'vitest';
import {
  SETTING_KEYS,
  defaultSettings,
  parseSetting,
  publicSettings,
  settingsRegistry,
  validateSettings,
} from './registry.js';

describe('settings registry', () => {
  it('every default satisfies its own schema', () => {
    for (const key of SETTING_KEYS) {
      expect(() => settingsRegistry[key].schema.parse(settingsRegistry[key].default)).not.toThrow();
    }
  });

  it('defaults satisfy cross-key rules', () => {
    expect(validateSettings(defaultSettings())).toEqual([]);
  });

  it('rejects a reservation TTL shorter than session expiry + 5 min', () => {
    const values = defaultSettings();
    values['inventory.reservation_ttl_minutes'] = 30;
    expect(validateSettings(values)).toHaveLength(1);
  });

  it('rejects Stripe session expiry below the Stripe minimum of 30 minutes', () => {
    expect(() => parseSetting('checkout.stripe_session_expiry_minutes', 10)).toThrow();
  });

  it('never exposes private settings', () => {
    const pub = publicSettings(defaultSettings());
    expect(pub).not.toHaveProperty('drops.max_units_per_ip');
    expect(pub).toHaveProperty('brand.name');
  });
});
