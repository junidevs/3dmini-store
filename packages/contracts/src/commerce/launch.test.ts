import { describe, expect, it } from 'vitest';
import {
  canMovePrintJob,
  csvCell,
  packagingGrams,
  parseAmountMinor,
  parseCsv,
  payoutRowsFromCsv,
  productCsvRowSchema,
  reconcile,
  resolveHelp,
  supplierLinkSchema,
  toCsv,
} from './launch.js';

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, CRLF, BOM and semicolons', () => {
    const rows = parseCsv('﻿a;b\r\n"x;1";"say ""hi"""\r\n\r\n2;3');
    expect(rows).toEqual([
      { a: 'x;1', b: 'say "hi"' },
      { a: '2', b: '3' },
    ]);
  });
  it('caps the number of rows', () => {
    expect(() => parseCsv('a\n1\n2\n3', 2)).toThrow(/more than 2/);
  });
});

describe('csv export', () => {
  it('neutralises formula injection but keeps negative numbers', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('-12.50')).toBe('-12.50');
    expect(csvCell('@SUM')).toBe("'@SUM");
    expect(toCsv(['a', 'b'], [[1, 'x,y']])).toBe('a,b\n1,"x,y"');
  });
});

describe('parseAmountMinor', () => {
  it('parses dot, comma and spaced amounts to integers', () => {
    expect(parseAmountMinor('123.45')).toBe(12345);
    expect(parseAmountMinor('1 234,5')).toBe(123450);
    expect(parseAmountMinor('-7')).toBe(-700);
    expect(() => parseAmountMinor('1.234')).toThrow();
  });
});

describe('reconcile', () => {
  const expected = new Map([
    ['3DM-2026-1001', { paidMinor: 12900, refundedMinor: 2000 }],
    ['3DM-2026-1002', { paidMinor: 5000, refundedMinor: 0 }],
  ]);
  it('matches charges and refunds and reports mismatches', () => {
    const rows = payoutRowsFromCsv(
      [
        'order_number,type,gross,fee',
        '3DM-2026-1001,charge,129.00,2.10',
        '3DM-2026-1001,refund,-20.00,0',
        '3DM-2026-1002,charge,49.00,1',
        '3DM-2026-9999,charge,10.00,0',
      ].join('\n'),
    );
    const r = reconcile(rows, expected);
    expect(r.matched).toHaveLength(2);
    expect(r.mismatches.map((m) => m.reason)).toEqual([
      'charge amount differs',
      'unknown order or not paid',
    ]);
  });
  it('rejects rows that are not order numbers', () => {
    expect(() => payoutRowsFromCsv('order_number,type,gross\nfoo,charge,1')).toThrow(/row 2/);
  });
});

describe('print jobs', () => {
  it('allows only the documented flow', () => {
    expect(canMovePrintJob('queued', 'printing')).toBe(true);
    expect(canMovePrintJob('queued', 'qa_passed')).toBe(false);
    expect(canMovePrintJob('failed', 'queued')).toBe(true);
    expect(canMovePrintJob('qa_passed', 'queued')).toBe(false);
  });
});

describe('packagingGrams', () => {
  it('sums grams per material', () => {
    expect(
      packagingGrams([
        { material: 'paper', weightGrams: 80, quantity: 1 },
        { material: 'paper', weightGrams: 5, quantity: 2 },
        { material: 'plastic', weightGrams: 3, quantity: 1 },
      ]),
    ).toEqual({ paper: 90, plastic: 3 });
  });
});

describe('product CSV row', () => {
  it('parses a valid row and rejects a bad scale', () => {
    const base = {
      sku: 'KN-28-U',
      product_slug: 'knight',
      category_slug: 'medieval',
      product_type: 'single',
      availability: 'in_stock',
      status: 'active',
      name_pl: 'Rycerz',
      name_en: 'Knight',
      scale_mm: '28',
      finish: 'unpainted',
      price_pln: '49,00',
      price_eur: '',
      price_usd: '12.5',
      stock: '4',
    };
    const ok = productCsvRowSchema.parse(base);
    expect(ok.price_pln).toBe(4900);
    expect(ok.price_eur).toBeNull();
    expect(ok.price_usd).toBe(1250);
    expect(ok.stock).toBe(4);
    expect(productCsvRowSchema.safeParse({ ...base, scale_mm: '30' }).success).toBe(false);
  });
});

describe('resolveHelp', () => {
  const order = {
    can: { cancel: true, invoice: false },
    lines: [{ canWithdraw: false, canClaim: false, status: 'paid' }],
    shipments: [],
    shipping: { etaFrom: '2026-12-01', etaTo: '2026-12-03' },
  };
  it('resolves without a ticket where possible', () => {
    expect(resolveHelp('where_is_order', order)).toEqual({
      kind: 'eta',
      etaFrom: '2026-12-01',
      etaTo: '2026-12-03',
    });
    expect(resolveHelp('cancel', order).kind).toBe('cancel');
    expect(resolveHelp('withdraw', order).kind).toBe('ticket');
    expect(resolveHelp('missing_part', order).kind).toBe('spare_part');
    expect(
      resolveHelp('where_is_order', { ...order, shipments: [{ trackingNumber: 'T1' }] }),
    ).toEqual({ kind: 'tracking', trackingNumbers: ['T1'] });
  });
});

describe('supplierLinkSchema', () => {
  it('accepts empty and https links only', () => {
    expect(supplierLinkSchema.parse('')).toBe('');
    expect(supplierLinkSchema.parse(' https://shop.example/resin?id=1 ')).toBe(
      'https://shop.example/resin?id=1',
    );
    for (const bad of ['http://shop.example', 'javascript:alert(1)', 'data:text/html,x', 'shop.pl'])
      expect(supplierLinkSchema.safeParse(bad).success).toBe(false);
  });
});
