import { z } from 'zod';
import { localeSchema } from '../market.js';
import type { Currency } from '../money.js';
import { LINE_STATUSES } from './order-state.js';

export * from './pricing.js';
export * from './order-state.js';
export * from './eta.js';

// ---------------------------------------------------------------- shipping (fake adapter data)
export interface ShippingMethod {
  id: string;
  carrier: 'inpost' | 'dpd' | 'dhl';
  countries: readonly string[] | 'EU';
  pickupPoint: boolean;
  priceMinor: Partial<Record<Currency, number>>;
  transitDays: [number, number];
  codAllowed: boolean;
  labels: { pl: string; en: string };
}

/** Furgonetka broker methods (ADR-0009). Local dev uses FakeShippingAdapter with these rates. */
export const SHIPPING_METHODS: readonly ShippingMethod[] = [
  {
    id: 'inpost_locker',
    carrier: 'inpost',
    countries: ['PL'],
    pickupPoint: true,
    priceMinor: { PLN: 1499 },
    transitDays: [1, 2],
    codAllowed: true,
    labels: { pl: 'InPost Paczkomat 24/7', en: 'InPost parcel locker' },
  },
  {
    id: 'inpost_courier',
    carrier: 'inpost',
    countries: ['PL'],
    pickupPoint: false,
    priceMinor: { PLN: 1699 },
    transitDays: [1, 2],
    codAllowed: true,
    labels: { pl: 'Kurier InPost', en: 'InPost courier' },
  },
  {
    id: 'dpd_courier',
    carrier: 'dpd',
    countries: ['PL'],
    pickupPoint: false,
    priceMinor: { PLN: 1799 },
    transitDays: [1, 2],
    codAllowed: true,
    labels: { pl: 'Kurier DPD', en: 'DPD courier' },
  },
  {
    id: 'dpd_pickup',
    carrier: 'dpd',
    countries: ['PL'],
    pickupPoint: true,
    priceMinor: { PLN: 1299 },
    transitDays: [1, 3],
    codAllowed: false,
    labels: { pl: 'DPD Pickup', en: 'DPD Pickup point' },
  },
  {
    id: 'dpd_eu',
    carrier: 'dpd',
    countries: 'EU',
    pickupPoint: false,
    priceMinor: { EUR: 1490 },
    transitDays: [3, 6],
    codAllowed: false,
    labels: { pl: 'DPD Europa', en: 'DPD Europe' },
  },
];

export const PICKUP_POINTS: readonly {
  id: string;
  carrier: 'inpost' | 'dpd';
  name: string;
  address: string;
  city: string;
}[] = [
  {
    id: 'WAW01M',
    carrier: 'inpost',
    name: 'WAW01M',
    address: 'ul. Marszałkowska 104',
    city: 'Warszawa',
  },
  {
    id: 'WAW214A',
    carrier: 'inpost',
    name: 'WAW214A',
    address: 'ul. Puławska 145',
    city: 'Warszawa',
  },
  { id: 'KRA08N', carrier: 'inpost', name: 'KRA08N', address: 'ul. Dietla 50', city: 'Kraków' },
  {
    id: 'GDA33M',
    carrier: 'inpost',
    name: 'GDA33M',
    address: 'ul. Grunwaldzka 82',
    city: 'Gdańsk',
  },
  { id: 'POZ12A', carrier: 'inpost', name: 'POZ12A', address: 'ul. Głogowska 21', city: 'Poznań' },
  {
    id: 'PL11053',
    carrier: 'dpd',
    name: 'DPD Pickup Żabka',
    address: 'ul. Nowy Świat 22',
    city: 'Warszawa',
  },
  {
    id: 'PL11821',
    carrier: 'dpd',
    name: 'DPD Pickup Lewiatan',
    address: 'ul. Karmelicka 9',
    city: 'Kraków',
  },
];

export function methodsFor(country: string, euCountries: readonly string[]): ShippingMethod[] {
  return SHIPPING_METHODS.filter((m) =>
    m.countries === 'EU'
      ? country !== 'PL' && euCountries.includes(country)
      : m.countries.includes(country),
  );
}

// --------------------------------------------------------------------------- inputs
export const PAYMENT_METHODS = ['card', 'blik', 'p24', 'cod'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const cartLineInputSchema = z
  .object({ variantId: z.uuid(), quantity: z.number().int().min(1).max(20) })
  .strict();
export const cartQuantitySchema = z.object({ quantity: z.number().int().min(0).max(20) }).strict();
export const couponInputSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{3,32}$/),
  })
  .strict();

const postal = z.string().trim().max(12);
export const addressSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    line1: z.string().trim().min(3).max(160),
    line2: z.string().trim().max(160).optional(),
    city: z.string().trim().min(2).max(80),
    postalCode: postal,
    countryCode: z.string().regex(/^[A-Z]{2}$/),
  })
  .strict()
  .refine((a) => a.countryCode !== 'PL' || /^\d{2}-\d{3}$/.test(a.postalCode), {
    message: 'Polish postal code must look like 00-000',
    path: ['postalCode'],
  });
export type Address = z.infer<typeof addressSchema>;

export const nipSchema = z
  .string()
  .regex(/^\d{10}$/)
  .refine((nip) => {
    const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
    const sum = w.reduce((a, x, i) => a + x * Number(nip[i]), 0);
    return sum % 11 === Number(nip[9]);
  }, 'invalid NIP checksum');

// ------------------------------------------------------------------ attribution (S11)
const utm = z.string().trim().max(200);
export const attributionSchema = z
  .object({
    utm_source: utm.optional(),
    utm_medium: utm.optional(),
    utm_campaign: utm.optional(),
    utm_term: utm.optional(),
    utm_content: utm.optional(),
    gclid: utm.optional(),
    fbclid: utm.optional(),
    msclkid: utm.optional(),
    landing: z.string().trim().max(300).optional(),
    referrer: z.string().trim().max(300).optional(),
  })
  .strict();
export type Attribution = z.infer<typeof attributionSchema>;
export const ATTRIBUTION_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
  'fbclid',
  'msclkid',
] as const;

export const checkoutInputSchema = z
  .object({
    email: z.email().max(254),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ]{9,16}$/)
      .optional(),
    address: addressSchema,
    shippingMethod: z.string().max(40),
    pickupPointId: z.string().max(40).optional(),
    paymentMethod: z.enum(PAYMENT_METHODS),
    invoice: z
      .object({ company: z.string().trim().min(2).max(200), nip: nipSchema })
      .strict()
      .optional(),
    consents: z.object({ terms: z.literal(true), marketing: z.boolean() }).strict(),
    locale: localeSchema,
    attribution: attributionSchema.optional(),
  })
  .strict();
export type CheckoutInput = z.infer<typeof checkoutInputSchema>;

export const orderLookupSchema = z
  .object({ number: z.string().trim().max(32), email: z.email().max(254) })
  .strict();

export const withdrawalInputSchema = z
  .object({
    lineIds: z.array(z.uuid()).min(1).max(50),
    name: z.string().trim().min(2).max(120),
    email: z.email().max(254),
    reason: z.string().trim().max(1000).optional(),
  })
  .strict();

export const CLAIM_KINDS = ['transit_damage', 'missing_part', 'print_defect', 'other'] as const;
export const claimInputSchema = z
  .object({
    lineId: z.uuid(),
    kind: z.enum(CLAIM_KINDS),
    description: z.string().trim().min(10).max(2000),
    verificationCode: z.string().regex(/^[A-Z0-9]{6}$/),
  })
  .strict();

export const TICKET_TOPICS = ['order', 'shipping', 'product', 'payment', 'other'] as const;
export const ticketInputSchema = z
  .object({
    email: z.email().max(254),
    name: z.string().trim().max(120).optional(),
    topic: z.enum(TICKET_TOPICS),
    subject: z.string().trim().min(3).max(160),
    message: z.string().trim().min(10).max(5000),
    orderNumber: z.string().trim().max(32).optional(),
  })
  .strict();

export const magicLinkRequestSchema = z
  .object({ email: z.email().max(254), locale: localeSchema })
  .strict();
export const magicLinkVerifySchema = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{32,64}$/) })
  .strict();

// ---------------------------------------------------------------------- admin inputs
export const lineTransitionSchema = z
  .object({ to: z.enum(LINE_STATUSES), note: z.string().max(500).optional() })
  .strict();
export const shipmentInputSchema = z
  .object({
    weightGrams: z.number().int().min(1).max(30_000),
    packaging: z.string().max(200).optional(),
  })
  .strict();
export const refundInputSchema = z
  .object({
    amountMinor: z.number().int().min(1).max(100_000_000),
    reason: z.string().trim().min(3).max(300),
  })
  .strict();
export const couponAdminSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{3,32}$/),
    kind: z.enum(['percent', 'fixed']),
    value: z.number().int().min(1).max(100_000_000),
    currency: z.enum(['PLN', 'EUR', 'USD']).nullable(),
    minSubtotalMinor: z.number().int().min(0).nullable(),
    startsAt: z.iso.datetime({ offset: true }).nullable(),
    endsAt: z.iso.datetime({ offset: true }).nullable(),
    usageLimit: z.number().int().min(1).nullable(),
    active: z.boolean(),
    description: z.string().max(200).default(''),
  })
  .strict()
  .refine((c) => c.kind !== 'percent' || c.value <= 90, {
    message: 'percent max 90',
    path: ['value'],
  });
export const variantCostSchema = z
  .object({
    resinMl: z.number().int().min(0).max(100_000),
    resinPricePerLiterMinor: z.number().int().min(0),
    printMinutes: z.number().int().min(0).max(100_000),
    machineRatePerHourMinor: z.number().int().min(0),
    failurePct: z.number().int().min(0).max(90),
    paintingMinutes: z.number().int().min(0).max(100_000),
    paintingRatePerHourMinor: z.number().int().min(0),
    packagingMinor: z.number().int().min(0),
    otherMinor: z.number().int().min(0),
  })
  .strict();
export type VariantCostInput = z.infer<typeof variantCostSchema>;

/** Unit cost in minor units: materials + machine + failure allowance + painting + packaging. */
export function unitCostMinor(c: VariantCostInput): number {
  const resin = Math.round((c.resinMl * c.resinPricePerLiterMinor) / 1000);
  const machine = Math.round((c.printMinutes * c.machineRatePerHourMinor) / 60);
  const failure = Math.round(((resin + machine) * c.failurePct) / 100);
  const painting = Math.round((c.paintingMinutes * c.paintingRatePerHourMinor) / 60);
  return resin + machine + failure + painting + c.packagingMinor + c.otherMinor;
}

export const ticketReplySchema = z
  .object({
    body: z.string().trim().min(1).max(5000),
    status: z.enum(['open', 'pending', 'closed']),
  })
  .strict();
export const claimDecisionSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    resolution: z.string().trim().min(3).max(1000),
  })
  .strict();
