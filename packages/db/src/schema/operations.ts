import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, tsNullable, updatedAt } from './_shared.js';
import { products, variants } from './catalog.js';
import { customers, invoices, orders, payments } from './commerce.js';

/**
 * Launch completion (S4-S11, ADR-0026): wishlist, stock alerts / drop waitlist, saved addresses,
 * passkeys, production catalogs + print queue, packaging catalog + EPR registry, reconciliation,
 * admin tasks, canned replies, cost dashboard. Money: bigint minor units + currency.
 */
const money = () => bigint({ mode: 'number' });

// ------------------------------------------------------------------ customer account
export const wishlistItems = pgTable(
  'wishlist_items',
  {
    customerId: uuid()
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.customerId, t.productId] })],
);

/** Back-in-stock and drop waitlist sign-ups; position = order of sign-up per variant. */
export const stockAlerts = pgTable(
  'stock_alerts',
  {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull(),
    customerId: uuid().references(() => customers.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    variantId: uuid().references(() => variants.id, { onDelete: 'cascade' }),
    kind: text().notNull().default('back_in_stock'),
    locale: text().notNull().default('pl'),
    createdAt: createdAt(),
    notifiedAt: tsNullable(),
  },
  (t) => [
    uniqueIndex('stock_alerts_pending_uq')
      .on(t.email, t.productId, t.kind)
      .where(sql`${t.notifiedAt} is null`),
    index('stock_alerts_product_idx').on(t.productId, t.createdAt),
    check('stock_alerts_kind', sql`${t.kind} in ('back_in_stock','drop')`),
    check('stock_alerts_email_lower', sql`${t.email} = lower(${t.email})`),
  ],
);

export const customerAddresses = pgTable(
  'customer_addresses',
  {
    id: uuid().primaryKey().defaultRandom(),
    customerId: uuid()
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    label: text().notNull().default(''),
    address: jsonb().notNull(),
    company: jsonb(),
    isDefault: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index('customer_addresses_customer_idx').on(t.customerId)],
);

/** WebAuthn credentials (passkeys, @simplewebauthn). Public key only - never a secret. */
export const passkeys = pgTable(
  'passkeys',
  {
    id: text().primaryKey(),
    customerId: uuid()
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    publicKey: text().notNull(),
    counter: bigint({ mode: 'number' }).notNull().default(0),
    transports: jsonb().$type<string[]>().notNull().default([]),
    deviceType: text().notNull().default('singleDevice'),
    backedUp: boolean().notNull().default(false),
    name: text().notNull().default(''),
    createdAt: createdAt(),
    lastUsedAt: tsNullable(),
  },
  (t) => [index('passkeys_customer_idx').on(t.customerId)],
);

export const webauthnChallenges = pgTable('webauthn_challenges', {
  id: uuid().primaryKey().defaultRandom(),
  challenge: text().notNull(),
  customerId: uuid(),
  purpose: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  usedAt: tsNullable(),
});

// ---------------------------------------------------------------------- production
export const printers = pgTable('printers', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  model: text().notNull(),
  technology: text().notNull().default('msla'),
  resolutionUm: integer().notNull().default(50),
  /** Manual / spare parts shop for the printer (owner-entered link). */
  url: text().notNull().default(''),
  active: boolean().notNull().default(true),
  createdAt: createdAt(),
});

export const resins = pgTable(
  'resins',
  {
    id: uuid().primaryKey().defaultRandom(),
    brand: text().notNull(),
    name: text().notNull(),
    color: text().notNull().default(''),
    kind: text().notNull().default('standard'),
    pricePerLiterMinor: money().notNull().default(0),
    stockMl: integer().notNull().default(0),
    lowStockMl: integer().notNull().default(500),
    supplier: text().notNull().default(''),
    /** Where to reorder this resin (owner-entered link, shown next to low-stock alerts). */
    buyUrl: text().notNull().default(''),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [check('resins_stock_nonneg', sql`${t.stockMl} >= 0`)],
);

export const PRINT_JOB_STATUSES = [
  'queued',
  'printing',
  'failed',
  'washed',
  'cured',
  'qa_passed',
] as const;

export const printJobs = pgTable(
  'print_jobs',
  {
    id: uuid().primaryKey().defaultRandom(),
    number: integer().generatedAlwaysAsIdentity({ startWith: 1 }),
    printerId: uuid().references(() => printers.id, { onDelete: 'set null' }),
    resinId: uuid().references(() => resins.id, { onDelete: 'set null' }),
    lineIds: jsonb().$type<string[]>().notNull().default([]),
    resinMl: integer().notNull().default(0),
    status: text().notNull().default('queued'),
    failureReason: text(),
    createdAt: createdAt(),
    startedAt: tsNullable(),
    finishedAt: tsNullable(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('print_jobs_status_idx').on(t.status, t.createdAt),
    check(
      'print_jobs_status',
      sql`${t.status} in ('queued','printing','failed','washed','cured','qa_passed')`,
    ),
  ],
);

// --------------------------------------------------------------- packaging and EPR
export const packagingItems = pgTable(
  'packaging_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    material: text().notNull(),
    weightGrams: integer().notNull(),
    supplier: text().notNull().default(''),
    docRef: text().notNull().default(''),
    buyUrl: text().notNull().default(''),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'packaging_material',
      sql`${t.material} in ('paper','plastic','glass','metal','wood','composite','other')`,
    ),
    check('packaging_weight', sql`${t.weightGrams} > 0`),
  ],
);

export const eprRegistrations = pgTable('epr_registrations', {
  countryCode: char({ length: 2 }).primaryKey(),
  registry: text().notNull(),
  registrationNumber: text().notNull(),
  scheme: text().notNull().default(''),
  reportingPeriod: text().notNull().default('yearly'),
  validUntil: date(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// -------------------------------------------------------------- finance and admin
export const payouts = pgTable(
  'payouts',
  {
    id: uuid().primaryKey().defaultRandom(),
    provider: text().notNull(),
    reference: text().notNull(),
    currency: char({ length: 3 }).notNull(),
    amountMinor: money().notNull(),
    feeMinor: money().notNull().default(0),
    paidOn: date().notNull(),
    status: text().notNull().default('imported'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('payouts_ref_uq').on(t.provider, t.reference),
    check('payouts_provider', sql`${t.provider} in ('stripe','cod','simulator')`),
  ],
);

export const payoutItems = pgTable(
  'payout_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    payoutId: uuid()
      .notNull()
      .references(() => payouts.id, { onDelete: 'cascade' }),
    orderNumber: text().notNull(),
    paymentId: uuid().references(() => payments.id, { onDelete: 'set null' }),
    kind: text().notNull().default('charge'),
    grossMinor: money().notNull(),
    feeMinor: money().notNull().default(0),
    matched: boolean().notNull().default(false),
    note: text(),
  },
  (t) => [
    index('payout_items_payout_idx').on(t.payoutId),
    check('payout_items_kind', sql`${t.kind} in ('charge','refund','dispute','cod')`),
  ],
);

/** Work queue for humans: reconciliation mismatches, EPR alerts, low resin, disputes. */
export const adminTasks = pgTable(
  'admin_tasks',
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: text().notNull(),
    dedupeKey: text().notNull(),
    title: text().notNull(),
    details: jsonb().notNull().default({}),
    status: text().notNull().default('open'),
    createdAt: createdAt(),
    resolvedAt: tsNullable(),
    resolvedBy: text(),
  },
  (t) => [
    uniqueIndex('admin_tasks_dedupe_uq').on(t.dedupeKey),
    index('admin_tasks_status_idx').on(t.status, t.createdAt),
    check('admin_tasks_status', sql`${t.status} in ('open','done')`),
  ],
);

export const cannedReplies = pgTable('canned_replies', {
  id: uuid().primaryKey().defaultRandom(),
  title: text().notNull(),
  body: text().notNull(),
  createdAt: createdAt(),
});

/** Monthly spend per service entered by the owner (cost dashboard vs BUDGET_CAP, ADR-0018). */
export const costEntries = pgTable(
  'cost_entries',
  {
    month: char({ length: 7 }).notNull(),
    service: text().notNull(),
    amountMinor: money().notNull(),
    currency: char({ length: 3 }).notNull().default('EUR'),
    note: text().notNull().default(''),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.month, t.service] }),
    check('cost_entries_month', sql`${t.month} ~ '^[0-9]{4}-[0-9]{2}$'`),
    check('cost_entries_amount', sql`${t.amountMinor} >= 0`),
  ],
);

/** Credit notes reference the corrected invoice (KSeF correction flow via InvoicingPort). */
export const creditNotes = pgTable('credit_notes', {
  id: uuid().primaryKey().defaultRandom(),
  invoiceId: uuid()
    .notNull()
    .references(() => invoices.id, { onDelete: 'restrict' }),
  orderId: uuid()
    .notNull()
    .references(() => orders.id, { onDelete: 'restrict' }),
  refundId: uuid().notNull().unique(),
  number: text().notNull().unique(),
  provider: text().notNull(),
  amountMinor: money().notNull(),
  vatMinor: money().notNull(),
  currency: char({ length: 3 }).notNull(),
  issuedAt: createdAt(),
});

// ------------------------------------------------------------------ reviews (ADR-0030)
/**
 * Verified-purchase product reviews. Written only by the reviews module; one review per
 * customer and product. `order_line_id` proves the purchase (line shipped or delivered).
 */
export const productReviews = pgTable(
  'product_reviews',
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    customerId: uuid().references(() => customers.id, { onDelete: 'set null' }),
    orderLineId: uuid().notNull(),
    rating: integer().notNull(),
    title: text().notNull().default(''),
    body: text().notNull(),
    displayName: text().notNull(),
    locale: text().notNull().default('pl'),
    variantLabel: text(),
    status: text().notNull().default('pending'),
    reply: text(),
    moderationNote: text(),
    moderatedBy: text(),
    moderatedAt: tsNullable(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('product_reviews_customer_product_uq').on(t.customerId, t.productId),
    uniqueIndex('product_reviews_order_line_uq').on(t.orderLineId),
    index('product_reviews_product_status_idx').on(t.productId, t.status, t.createdAt),
    check('product_reviews_rating', sql`${t.rating} between 1 and 5`),
    check('product_reviews_status', sql`${t.status} in ('pending','published','rejected')`),
  ],
);
