import { z } from 'zod';
import { localeSchema } from '../market.js';
import { addressSchema, nipSchema } from './index.js';

/**
 * Launch-completion contracts (ADR-0026): account extras, stock alerts, production, packaging,
 * EPR, reconciliation, cost dashboard, CSV import. Pure helpers are unit tested.
 */

// ------------------------------------------------------------------ customer account
export const stockAlertInputSchema = z
  .object({
    email: z.email().max(254),
    productId: z.uuid(),
    variantId: z.uuid().optional(),
    kind: z.enum(['back_in_stock', 'drop']).default('back_in_stock'),
    locale: localeSchema,
  })
  .strict();

export const savedAddressSchema = z
  .object({
    label: z.string().trim().max(60).default(''),
    address: addressSchema,
    company: z
      .object({ company: z.string().trim().min(2).max(200), nip: nipSchema })
      .strict()
      .nullable()
      .default(null),
    isDefault: z.boolean().default(false),
  })
  .strict();

export const profileInputSchema = z
  .object({
    name: z.string().trim().max(120).nullable(),
    marketingConsent: z.boolean(),
  })
  .strict();

export const accountDeleteSchema = z.object({ confirm: z.literal('DELETE') }).strict();

// ---------------------------------------------------------------------- production
/** Owner-entered supplier/manual link: empty or an https URL (never javascript:/data:). */
export const supplierLinkSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || /^https:\/\/[^\s<>"']+$/.test(v), 'Link must start with https://')
  .default('');

export const printerInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    model: z.string().trim().min(1).max(80),
    technology: z.enum(['msla', 'dlp', 'sla', 'fdm']),
    resolutionUm: z.number().int().min(5).max(500),
    url: supplierLinkSchema,
    active: z.boolean(),
  })
  .strict();

export const resinInputSchema = z
  .object({
    brand: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(80),
    color: z.string().trim().max(40).default(''),
    kind: z.enum(['standard', 'abs_like', 'tough', 'water_washable', 'plant_based', 'other']),
    pricePerLiterMinor: z.number().int().min(0).max(10_000_000),
    stockMl: z.number().int().min(0).max(1_000_000),
    lowStockMl: z.number().int().min(0).max(1_000_000),
    supplier: z.string().trim().max(120).default(''),
    buyUrl: supplierLinkSchema,
    active: z.boolean(),
  })
  .strict();

export const PRINT_JOB_FLOW = {
  queued: ['printing'],
  printing: ['washed', 'failed'],
  washed: ['cured', 'failed'],
  cured: ['qa_passed', 'failed'],
  failed: ['queued'],
  qa_passed: [],
} as const satisfies Record<string, readonly string[]>;
export type PrintJobStatus = keyof typeof PRINT_JOB_FLOW;
export const PRINT_JOB_STATUS_LIST = Object.keys(PRINT_JOB_FLOW) as PrintJobStatus[];

export function canMovePrintJob(from: PrintJobStatus, to: PrintJobStatus): boolean {
  return (PRINT_JOB_FLOW[from] as readonly string[]).includes(to);
}

export const printJobInputSchema = z
  .object({
    printerId: z.uuid().nullable(),
    resinId: z.uuid().nullable(),
    lineIds: z.array(z.uuid()).min(1).max(50),
    resinMl: z.number().int().min(0).max(10_000),
  })
  .strict();
export const printJobMoveSchema = z
  .object({
    to: z.enum(PRINT_JOB_STATUS_LIST as [PrintJobStatus, ...PrintJobStatus[]]),
    failureReason: z.string().trim().max(300).optional(),
  })
  .strict();

// ------------------------------------------------------------------ packaging + EPR
export const PACKAGING_MATERIALS = [
  'paper',
  'plastic',
  'glass',
  'metal',
  'wood',
  'composite',
  'other',
] as const;
export const packagingItemSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    material: z.enum(PACKAGING_MATERIALS),
    weightGrams: z.number().int().min(1).max(10_000),
    supplier: z.string().trim().max(120).default(''),
    docRef: z.string().trim().max(120).default(''),
    buyUrl: supplierLinkSchema,
    active: z.boolean(),
  })
  .strict();

export const eprRegistrationSchema = z
  .object({
    countryCode: z.string().regex(/^[A-Z]{2}$/),
    registry: z.string().trim().min(2).max(40),
    registrationNumber: z.string().trim().min(1).max(80),
    scheme: z.string().trim().max(120).default(''),
    reportingPeriod: z.enum(['monthly', 'quarterly', 'yearly']),
    validUntil: z.iso.date().nullable(),
  })
  .strict();

/** Packing: chosen packaging items (id x quantity) -> grams per material for EPR reports. */
export function packagingGrams(
  items: readonly { material: string; weightGrams: number; quantity: number }[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of items) out[i.material] = (out[i.material] ?? 0) + i.weightGrams * i.quantity;
  return out;
}

export const packOutSchema = z
  .object({
    weightGrams: z.number().int().min(1).max(30_000),
    items: z
      .array(z.object({ id: z.uuid(), quantity: z.number().int().min(1).max(20) }).strict())
      .max(20)
      .default([]),
    packaging: z.string().max(200).optional(),
  })
  .strict();

// --------------------------------------------------------------- finance and admin
export const costEntrySchema = z
  .object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    service: z.string().trim().min(2).max(60),
    amountMinor: z.number().int().min(0).max(100_000_000),
    currency: z.enum(['PLN', 'EUR', 'USD']),
    note: z.string().trim().max(200).default(''),
  })
  .strict();

export const cannedReplySchema = z
  .object({
    title: z.string().trim().min(2).max(80),
    body: z.string().trim().min(2).max(5000),
  })
  .strict();

export const payoutImportSchema = z
  .object({
    provider: z.enum(['stripe', 'cod', 'simulator']),
    reference: z.string().trim().min(2).max(80),
    paidOn: z.iso.date(),
    feeMinor: z.number().int().min(0).max(100_000_000).default(0),
    csv: z.string().min(10).max(2_000_000),
  })
  .strict();

/**
 * Minimal RFC 4180 CSV parser (quotes, escaped quotes, CRLF, BOM). Delimiter auto-detected
 * from the header (comma or semicolon - Polish Excel exports use semicolons).
 */
export function parseCsv(input: string, maxRows = 5000): Record<string, string>[] {
  const text = input.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charAt(i);
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      if (rows.length > maxRows) throw new Error(`CSV has more than ${maxRows} rows`);
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v !== '')) rows.push(row);
  const [header, ...body] = rows;
  if (!header) return [];
  const keys = header.map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

/** CSV cell escaping for exports; neutralises spreadsheet formula injection (=,+,-,@). */
export function csvCell(value: unknown): string {
  let s =
    typeof value === 'string'
      ? value
      : typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint'
        ? String(value)
        : value instanceof Date
          ? value.toISOString()
          : value === null || value === undefined
            ? ''
            : JSON.stringify(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  return [header.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
}

/** Amount like "123.45", "123,45" or "1 234,50" -> minor units (integer). */
export function parseAmountMinor(raw: string): number {
  const clean = raw.replace(/[\s\u00A0]/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(clean)) throw new Error(`invalid amount "${raw}"`);
  const negative = clean.startsWith('-');
  const [whole = '0', frac = ''] = clean.replace('-', '').split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return negative ? -minor : minor;
}

export interface PayoutRow {
  orderNumber: string;
  kind: 'charge' | 'refund' | 'dispute' | 'cod';
  grossMinor: number;
  feeMinor: number;
}

/** Payout CSV columns: order_number, type (charge|refund|dispute|cod), gross, fee. */
export function payoutRowsFromCsv(csv: string): PayoutRow[] {
  return parseCsv(csv).map((r, i) => {
    const orderNumber = r.order_number ?? r.order ?? r.description ?? '';
    const kind = (r.type ?? r.kind ?? 'charge').toLowerCase();
    if (!/^3DM-\d{4}-\d{1,9}$/.test(orderNumber))
      throw new Error(`row ${i + 2}: order_number "${orderNumber}" is not an order number`);
    if (!['charge', 'refund', 'dispute', 'cod'].includes(kind))
      throw new Error(`row ${i + 2}: unknown type "${kind}"`);
    return {
      orderNumber,
      kind: kind as PayoutRow['kind'],
      grossMinor: parseAmountMinor(r.gross ?? r.amount ?? '0'),
      feeMinor: r.fee ? parseAmountMinor(r.fee) : 0,
    };
  });
}

export interface ReconcileResult {
  matched: { orderNumber: string; kind: PayoutRow['kind'] }[];
  mismatches: {
    orderNumber: string;
    reason: string;
    expectedMinor: number | null;
    actualMinor: number;
  }[];
}

/**
 * Matches payout rows to what the shop expects per order (charges = paid amount, refunds =
 * refunded amount as a negative). Anything that does not match becomes an admin task.
 */
export function reconcile(
  rows: readonly PayoutRow[],
  expected: ReadonlyMap<string, { paidMinor: number; refundedMinor: number }>,
): ReconcileResult {
  const result: ReconcileResult = { matched: [], mismatches: [] };
  for (const r of rows) {
    const e = expected.get(r.orderNumber);
    if (!e) {
      result.mismatches.push({
        orderNumber: r.orderNumber,
        reason: 'unknown order or not paid',
        expectedMinor: null,
        actualMinor: r.grossMinor,
      });
      continue;
    }
    const want = r.kind === 'refund' ? -e.refundedMinor : r.kind === 'dispute' ? null : e.paidMinor;
    if (want === null) {
      result.mismatches.push({
        orderNumber: r.orderNumber,
        reason: 'dispute - collect evidence',
        expectedMinor: null,
        actualMinor: r.grossMinor,
      });
    } else if (want !== r.grossMinor) {
      result.mismatches.push({
        orderNumber: r.orderNumber,
        reason: `${r.kind} amount differs`,
        expectedMinor: want,
        actualMinor: r.grossMinor,
      });
    } else result.matched.push({ orderNumber: r.orderNumber, kind: r.kind });
  }
  return result;
}

// ---------------------------------------------------------------- product CSV (S10)
export const PRODUCT_CSV_HEADER = [
  'sku',
  'product_slug',
  'category_slug',
  'product_type',
  'availability',
  'status',
  'name_pl',
  'name_en',
  'scale_mm',
  'finish',
  'price_pln',
  'price_eur',
  'price_usd',
  'stock',
] as const;

const optionalAmount = z.string().transform((s, ctx) => {
  if (s === '') return null;
  try {
    return parseAmountMinor(s);
  } catch {
    ctx.addIssue({ code: 'custom', message: 'invalid amount' });
    return z.NEVER;
  }
});

export const productCsvRowSchema = z.object({
  sku: z.string().regex(/^[A-Z0-9-]{3,40}$/),
  product_slug: z.string().regex(/^[a-z0-9-]{2,80}$/),
  category_slug: z.string().regex(/^[a-z0-9-]{2,80}$/),
  product_type: z.enum(['single', 'kit', 'bundle', 'base', 'spare_part', 'limited']),
  availability: z.enum(['in_stock', 'made_to_order', 'preorder']),
  status: z.enum(['draft', 'active', 'archived']).default('draft'),
  name_pl: z.string().trim().min(2).max(160),
  name_en: z.string().trim().min(2).max(160),
  scale_mm: z.coerce
    .number()
    .pipe(z.union([z.literal(28), z.literal(32), z.literal(54), z.literal(75)])),
  finish: z.enum(['unpainted', 'painted']),
  price_pln: optionalAmount,
  price_eur: optionalAmount,
  price_usd: optionalAmount,
  stock: z
    .string()
    .transform((s) => (s === '' ? null : Number(s)))
    .pipe(z.number().int().min(0).max(100_000).nullable()),
});
export type ProductCsvRow = z.infer<typeof productCsvRowSchema>;

export const productImportSchema = z
  .object({ csv: z.string().min(10).max(2_000_000), dryRun: z.boolean().default(true) })
  .strict();

// --------------------------------------------------------------- help wizard (S8)
export const HELP_PROBLEMS = [
  'where_is_order',
  'cancel',
  'withdraw',
  'damaged',
  'missing_part',
  'invoice',
  'change_address',
  'other',
] as const;
export type HelpProblem = (typeof HELP_PROBLEMS)[number];

export type HelpResolution =
  | { kind: 'tracking'; trackingNumbers: string[] }
  | { kind: 'cancel' }
  | { kind: 'withdraw' }
  | { kind: 'claim' }
  | { kind: 'spare_part' }
  | { kind: 'invoice' }
  | { kind: 'eta'; etaFrom: string | null; etaTo: string | null }
  | { kind: 'ticket'; reason: string };

/** Automatic resolution before a ticket (Steam-style order help, MASTER_PROMPT <support>). */
export function resolveHelp(
  problem: HelpProblem,
  order: {
    can: { cancel: boolean; invoice: boolean };
    lines: { canWithdraw: boolean; canClaim: boolean; status: string }[];
    shipments: { trackingNumber: string }[];
    shipping: { etaFrom: string | null; etaTo: string | null };
  },
): HelpResolution {
  switch (problem) {
    case 'where_is_order':
      return order.shipments.length
        ? { kind: 'tracking', trackingNumbers: order.shipments.map((s) => s.trackingNumber) }
        : { kind: 'eta', etaFrom: order.shipping.etaFrom, etaTo: order.shipping.etaTo };
    case 'cancel':
      return order.can.cancel ? { kind: 'cancel' } : { kind: 'ticket', reason: 'in_production' };
    case 'withdraw':
      return order.lines.some((l) => l.canWithdraw)
        ? { kind: 'withdraw' }
        : { kind: 'ticket', reason: 'not_delivered_or_expired' };
    case 'damaged':
      return order.lines.some((l) => l.canClaim)
        ? { kind: 'claim' }
        : { kind: 'ticket', reason: 'not_shipped' };
    case 'missing_part':
      return { kind: 'spare_part' };
    case 'invoice':
      return order.can.invoice ? { kind: 'invoice' } : { kind: 'ticket', reason: 'not_paid' };
    case 'change_address':
      return order.can.cancel
        ? { kind: 'ticket', reason: 'address_change_possible' }
        : { kind: 'ticket', reason: 'address_change_too_late' };
    case 'other':
      return { kind: 'ticket', reason: 'other' };
  }
}
