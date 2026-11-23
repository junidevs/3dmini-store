import { z } from 'zod';
import { currencySchema } from '../money.js';
import { countryCodeSchema } from '../market.js';

/**
 * Typed platform settings registry (ADR-0015). Values live in `platform_settings`; code reads
 * them only through SettingsService. Defaults are demo values - the owner sets real ones in
 * /platform-settings.
 */
export const STAFF_ROLES = ['owner', 'ops', 'production', 'support', 'content'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

interface SettingDefinition<S extends z.ZodType> {
  schema: S;
  default: z.infer<S>;
  unit?: string;
  description: string;
  ownerRole: StaffRole;
  /** Safe to expose to the storefront through /v1/settings/public. */
  public: boolean;
}

function define<S extends z.ZodType>(def: SettingDefinition<S>): SettingDefinition<S> {
  return def;
}

const perCurrency = z.partialRecord(currencySchema, z.number().int().nonnegative());
const localized = z.object({ pl: z.string().max(500), en: z.string().max(500) }).strict();

export const settingsRegistry = {
  'brand.name': define({
    schema: z.string().min(1).max(60),
    default: '3dmini-store',
    description: 'Customer-facing brand name (ADR-0024).',
    ownerRole: 'owner',
    public: true,
  }),
  'tax.regime': define({
    schema: z.enum(['vat_active', 'exempt']),
    default: 'vat_active',
    description: 'VAT regime (ADR-0002). exempt = art. 113 exemption, rate 0 and "zw" invoices.',
    ownerRole: 'owner',
    public: true,
  }),
  'checkout.stripe_session_expiry_minutes': define({
    schema: z.number().int().min(30).max(1440),
    default: 30,
    unit: 'min',
    description: 'Stripe Checkout Session expiry. Stripe minimum is 30 minutes.',
    ownerRole: 'owner',
    public: false,
  }),
  'inventory.reservation_ttl_minutes': define({
    schema: z.number().int().min(5).max(1440),
    default: 35,
    unit: 'min',
    description: 'Stock reservation lifetime; must be >= session expiry + 5 minutes.',
    ownerRole: 'ops',
    public: true,
  }),
  'inventory.low_stock_threshold': define({
    schema: z.number().int().min(0).max(1000),
    default: 3,
    unit: 'units',
    description: 'Available units at or below which a variant is flagged as low stock.',
    ownerRole: 'ops',
    public: false,
  }),
  'drops.max_units_per_customer': define({
    schema: z.number().int().min(1).max(50),
    default: 2,
    unit: 'units',
    description: 'Maximum units of one drop per customer.',
    ownerRole: 'ops',
    public: true,
  }),
  'drops.max_units_per_ip': define({
    schema: z.number().int().min(1).max(200),
    default: 4,
    unit: 'units',
    description: 'Maximum units of one drop per IP address (hashed).',
    ownerRole: 'ops',
    public: false,
  }),
  'cod.countries': define({
    schema: z.array(countryCodeSchema).max(30),
    default: ['PL'],
    description: 'Countries where cash on delivery is offered.',
    ownerRole: 'ops',
    public: true,
  }),
  'cod.max_order_value': define({
    schema: perCurrency,
    default: { PLN: 100000 },
    unit: 'minor units',
    description: 'Maximum order value for cash on delivery, per currency.',
    ownerRole: 'owner',
    public: true,
  }),
  'cod.fee': define({
    schema: perCurrency,
    default: { PLN: 900 },
    unit: 'minor units',
    description: 'Cash on delivery fee, per currency.',
    ownerRole: 'owner',
    public: true,
  }),
  'shipping.free_threshold': define({
    schema: perCurrency,
    default: { PLN: 25000, EUR: 6000 },
    unit: 'minor units',
    description: 'Free-shipping threshold per currency (gross cart value).',
    ownerRole: 'owner',
    public: true,
  }),
  'fulfillment.daily_cutoff': define({
    schema: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    default: '13:00',
    unit: 'HH:MM Europe/Warsaw',
    description: 'Orders paid before the cut-off count as today in the ETA engine.',
    ownerRole: 'ops',
    public: true,
  }),
  'fulfillment.lead_time_days': define({
    schema: z
      .object({
        in_stock: z.number().int().min(0).max(60),
        made_to_order: z.number().int().min(0).max(120),
        painting: z.number().int().min(0).max(180),
      })
      .strict(),
    default: { in_stock: 1, made_to_order: 7, painting: 21 },
    unit: 'business days',
    description: 'Lead time per availability type before handover to the carrier.',
    ownerRole: 'production',
    public: true,
  }),
  'withdrawal.period_days': define({
    schema: z.number().int().min(14).max(60),
    default: 14,
    unit: 'days',
    description: 'Withdrawal period shown to customers (statutory minimum 14 days).',
    ownerRole: 'owner',
    public: true,
  }),
  'email.daily_quota_alert_pct': define({
    schema: z.number().int().min(10).max(100),
    default: 70,
    unit: '%',
    description: 'Alert when this share of the email provider daily quota is used.',
    ownerRole: 'ops',
    public: false,
  }),
  'finance.accountant_email': define({
    schema: z.union([z.email(), z.literal('')]),
    default: '',
    description: 'Monthly accountant pack recipient (sent on the 1st). Empty = not sent.',
    ownerRole: 'owner',
    public: false,
  }),
  'finance.monthly_budget_cap': define({
    schema: perCurrency,
    default: { EUR: 6000 },
    unit: 'minor/month',
    description:
      'Monthly spend cap for infrastructure and services (ADR-0018). Cost dashboard alerts at 50/80/100%.',
    ownerRole: 'owner',
    public: false,
  }),
  'maintenance.message': define({
    schema: localized,
    default: { pl: '', en: '' },
    description: 'Banner shown while maintenance mode flag is on.',
    ownerRole: 'ops',
    public: true,
  }),
} as const;

export type SettingKey = keyof typeof settingsRegistry;
export type SettingValue<K extends SettingKey> = z.infer<(typeof settingsRegistry)[K]['schema']>;
export type SettingsValues = { [K in SettingKey]: SettingValue<K> };

export const SETTING_KEYS = Object.keys(settingsRegistry) as SettingKey[];

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(settingsRegistry, key);
}

export function defaultSettings(): SettingsValues {
  return Object.fromEntries(
    SETTING_KEYS.map((k) => [k, structuredClone(settingsRegistry[k].default)]),
  ) as SettingsValues;
}

export function parseSetting<K extends SettingKey>(key: K, value: unknown): SettingValue<K> {
  return settingsRegistry[key].schema.parse(value) as SettingValue<K>;
}

/** Cross-key invariants checked before any settings change is saved. */
export function validateSettings(values: SettingsValues): string[] {
  const errors: string[] = [];
  const ttl = values['inventory.reservation_ttl_minutes'];
  const expiry = values['checkout.stripe_session_expiry_minutes'];
  if (ttl < expiry + 5) {
    errors.push(
      `inventory.reservation_ttl_minutes (${ttl}) must be >= checkout.stripe_session_expiry_minutes + 5 (${expiry + 5})`,
    );
  }
  return errors;
}

export function publicSettings(values: SettingsValues): Partial<SettingsValues> {
  return Object.fromEntries(
    SETTING_KEYS.filter((k) => settingsRegistry[k].public).map((k) => [k, values[k]]),
  );
}
