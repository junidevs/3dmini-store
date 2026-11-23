import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, tsNullable, updatedAt } from './_shared.js';
import { variants } from './catalog.js';

/**
 * Commerce contexts (S4-S9): customers, carts, reservations, coupons, orders, payments,
 * shipments, returns, support, finance. Money: bigint minor units + currency.
 */
const money = () => bigint({ mode: 'number' });

// ------------------------------------------------------------------ identity / customers
export const customers = pgTable(
  'customers',
  {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull(),
    name: text(),
    marketingConsent: boolean().notNull().default(false),
    createdAt: createdAt(),
    lastLoginAt: tsNullable(),
  },
  (t) => [
    uniqueIndex('customers_email_uq').on(t.email),
    check('customers_email_lower', sql`${t.email} = lower(${t.email})`),
  ],
);

export const magicLinks = pgTable('magic_links', {
  tokenHash: text().primaryKey(),
  email: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  usedAt: tsNullable(),
  createdAt: createdAt(),
});

// ------------------------------------------------------------------------- cart
export const carts = pgTable('carts', {
  id: uuid().primaryKey().defaultRandom(),
  tokenHash: text().notNull().unique(),
  customerId: uuid().references(() => customers.id, { onDelete: 'set null' }),
  countryCode: char({ length: 2 }).notNull().default('PL'),
  currency: char({ length: 3 }).notNull().default('PLN'),
  couponCode: text(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const cartLines = pgTable(
  'cart_lines',
  {
    cartId: uuid()
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    variantId: uuid()
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    quantity: integer().notNull(),
    addedAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.variantId] }),
    check('cart_lines_qty', sql`${t.quantity} between 1 and 20`),
  ],
);

export const stockReservations = pgTable(
  'stock_reservations',
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid().notNull(),
    variantId: uuid()
      .notNull()
      .references(() => variants.id, { onDelete: 'restrict' }),
    quantity: integer().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    status: text().notNull().default('active'),
    createdAt: createdAt(),
    settledAt: tsNullable(),
  },
  (t) => [
    index('stock_reservations_active_idx')
      .on(t.expiresAt)
      .where(sql`${t.status} = 'active'`),
    index('stock_reservations_order_idx').on(t.orderId),
    check('stock_reservations_status', sql`${t.status} in ('active','committed','released')`),
    check('stock_reservations_qty', sql`${t.quantity} > 0`),
  ],
);

// --------------------------------------------------------------------- promotions
export const coupons = pgTable(
  'coupons',
  {
    code: text().primaryKey(),
    kind: text().notNull(),
    value: integer().notNull(),
    currency: char({ length: 3 }),
    minSubtotalMinor: money(),
    startsAt: tsNullable(),
    endsAt: tsNullable(),
    usageLimit: integer(),
    usedCount: integer().notNull().default(0),
    active: boolean().notNull().default(true),
    description: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [
    check('coupons_kind', sql`${t.kind} in ('percent','fixed')`),
    check('coupons_value', sql`${t.value} > 0 and (${t.kind} <> 'percent' or ${t.value} <= 90)`),
    check('coupons_code_upper', sql`${t.code} = upper(${t.code})`),
  ],
);

// ------------------------------------------------------------------------ orders
export const orderNumberSeq = pgSequence('order_number_seq', { startWith: 1001 });

export const orders = pgTable(
  'orders',
  {
    id: uuid().primaryKey().defaultRandom(),
    number: text().notNull().unique(),
    customerId: uuid().references(() => customers.id, { onDelete: 'set null' }),
    email: text().notNull(),
    phone: text(),
    locale: text().notNull().default('pl'),
    status: text().notNull().default('pending_payment'),
    countryCode: char({ length: 2 }).notNull(),
    currency: char({ length: 3 }).notNull(),
    taxRegime: text().notNull(),
    subtotalMinor: money().notNull(),
    discountMinor: money().notNull().default(0),
    shippingMinor: money().notNull().default(0),
    codFeeMinor: money().notNull().default(0),
    totalMinor: money().notNull(),
    vatMinor: money().notNull().default(0),
    couponCode: text(),
    shippingMethod: text().notNull(),
    pickupPoint: jsonb(),
    shippingAddress: jsonb().notNull(),
    billing: jsonb(),
    paymentMethod: text().notNull(),
    etaFrom: date(),
    etaTo: date(),
    lookupTokenHash: text().notNull(),
    consents: jsonb().notNull(),
    attribution: jsonb(),
    createdAt: createdAt(),
    paidAt: tsNullable(),
    cancelledAt: tsNullable(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('orders_email_idx').on(t.email),
    index('orders_status_idx').on(t.status, t.createdAt),
    check('orders_total_nonneg', sql`${t.totalMinor} >= 0`),
  ],
);

export const ORDER_LINE_STATUSES = [
  'pending_payment',
  'awaiting_cod',
  'paid',
  'in_production',
  'quality_check',
  'painting',
  'packing',
  'ready_to_ship',
  'shipped',
  'delivered',
  'cancelled',
  'return_requested',
  'returned',
  'refunded',
  'backordered',
] as const;

export const orderLines = pgTable(
  'order_lines',
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    variantId: uuid()
      .notNull()
      .references(() => variants.id, { onDelete: 'restrict' }),
    productId: uuid().notNull(),
    sku: text().notNull(),
    name: text().notNull(),
    scaleMm: integer().notNull(),
    finish: text().notNull(),
    availability: text().notNull(),
    quantity: integer().notNull(),
    unitPriceMinor: money().notNull(),
    discountMinor: money().notNull().default(0),
    totalMinor: money().notNull(),
    vatRateBp: integer().notNull(),
    vatMinor: money().notNull(),
    status: text().notNull(),
    editionNumber: integer(),
    createdAt: createdAt(),
  },
  (t) => [
    index('order_lines_order_idx').on(t.orderId),
    index('order_lines_status_idx').on(t.status),
    check('order_lines_qty', sql`${t.quantity} > 0`),
  ],
);

export const orderLineEvents = pgTable(
  'order_line_events',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    lineId: uuid()
      .notNull()
      .references(() => orderLines.id, { onDelete: 'cascade' }),
    fromStatus: text(),
    toStatus: text().notNull(),
    actor: text().notNull(),
    note: text(),
    at: createdAt(),
  },
  (t) => [index('order_line_events_line_idx').on(t.lineId)],
);

export const payments = pgTable(
  'payments',
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    provider: text().notNull(),
    method: text().notNull(),
    status: text().notNull().default('pending'),
    amountMinor: money().notNull(),
    currency: char({ length: 3 }).notNull(),
    providerRef: text(),
    failureReason: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('payments_order_idx').on(t.orderId),
    check(
      'payments_status',
      sql`${t.status} in ('pending','succeeded','failed','cancelled','refunded','partially_refunded')`,
    ),
  ],
);

export const refunds = pgTable('refunds', {
  id: uuid().primaryKey().defaultRandom(),
  paymentId: uuid()
    .notNull()
    .references(() => payments.id, { onDelete: 'restrict' }),
  orderId: uuid().notNull(),
  amountMinor: money().notNull(),
  reason: text().notNull(),
  status: text().notNull().default('succeeded'),
  actor: text().notNull(),
  createdAt: createdAt(),
});

export const shipments = pgTable(
  'shipments',
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    carrier: text().notNull(),
    method: text().notNull(),
    trackingNumber: text().notNull(),
    labelKey: text(),
    status: text().notNull().default('label_created'),
    weightGrams: integer(),
    packaging: jsonb(),
    packoutPhotos: jsonb().$type<string[]>().notNull().default([]),
    insuredValueMinor: money(),
    createdAt: createdAt(),
    shippedAt: tsNullable(),
    deliveredAt: tsNullable(),
  },
  (t) => [index('shipments_order_idx').on(t.orderId)],
);

export const notificationsLog = pgTable(
  'notifications_log',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    dedupeKey: text().notNull(),
    channel: text().notNull().default('email'),
    recipient: text().notNull(),
    template: text().notNull(),
    orderId: uuid(),
    status: text().notNull(),
    error: text(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('notifications_dedupe_uq').on(t.dedupeKey)],
);

// ----------------------------------------------------------------------- returns
export const withdrawals = pgTable('withdrawals', {
  id: uuid().primaryKey().defaultRandom(),
  orderId: uuid()
    .notNull()
    .references(() => orders.id, { onDelete: 'restrict' }),
  lineIds: jsonb().$type<string[]>().notNull(),
  name: text().notNull(),
  email: text().notNull(),
  reason: text(),
  statementAt: createdAt(),
  status: text().notNull().default('received'),
  acknowledgedAt: tsNullable(),
});

export const claims = pgTable('claims', {
  id: uuid().primaryKey().defaultRandom(),
  orderId: uuid()
    .notNull()
    .references(() => orders.id, { onDelete: 'restrict' }),
  lineId: uuid().notNull(),
  kind: text().notNull(),
  description: text().notNull(),
  verificationCode: text().notNull(),
  photos: jsonb().$type<string[]>().notNull().default([]),
  riskScore: integer().notNull().default(0),
  status: text().notNull().default('submitted'),
  resolution: text(),
  decidedBy: text(),
  createdAt: createdAt(),
  decidedAt: tsNullable(),
});

// ----------------------------------------------------------------------- support
export const tickets = pgTable(
  'tickets',
  {
    id: uuid().primaryKey().defaultRandom(),
    number: integer().generatedAlwaysAsIdentity({ startWith: 501 }),
    orderId: uuid(),
    email: text().notNull(),
    name: text(),
    topic: text().notNull(),
    subject: text().notNull(),
    status: text().notNull().default('open'),
    slaDueAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('tickets_status_idx').on(t.status, t.slaDueAt)],
);

export const ticketMessages = pgTable('ticket_messages', {
  id: bigserial({ mode: 'number' }).primaryKey(),
  ticketId: uuid()
    .notNull()
    .references(() => tickets.id, { onDelete: 'cascade' }),
  author: text().notNull(),
  authorName: text(),
  body: text().notNull(),
  createdAt: createdAt(),
});

// ----------------------------------------------------------------------- finance
export const variantCosts = pgTable('variant_costs', {
  variantId: uuid()
    .primaryKey()
    .references(() => variants.id, { onDelete: 'cascade' }),
  resinMl: integer().notNull().default(0),
  resinPricePerLiterMinor: money().notNull().default(0),
  printMinutes: integer().notNull().default(0),
  machineRatePerHourMinor: money().notNull().default(0),
  failurePct: integer().notNull().default(0),
  paintingMinutes: integer().notNull().default(0),
  paintingRatePerHourMinor: money().notNull().default(0),
  packagingMinor: money().notNull().default(0),
  otherMinor: money().notNull().default(0),
  updatedAt: updatedAt(),
});

export const invoices = pgTable('invoices', {
  id: uuid().primaryKey().defaultRandom(),
  orderId: uuid()
    .notNull()
    .references(() => orders.id, { onDelete: 'restrict' }),
  number: text().notNull().unique(),
  kind: text().notNull().default('invoice'),
  provider: text().notNull(),
  totalMinor: money().notNull(),
  vatMinor: money().notNull(),
  currency: char({ length: 3 }).notNull(),
  documentKey: text(),
  issuedAt: createdAt(),
});
