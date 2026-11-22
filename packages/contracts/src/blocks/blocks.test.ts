import { describe, expect, it } from 'vitest';
import { blockSchema, parseBlocksLenient } from './index.js';

describe('page blocks', () => {
  it('parses a valid hero and applies product-grid defaults', () => {
    const { blocks, rejected } = parseBlocksLenient([
      { type: 'hero', title: 'Miniatury' },
      { type: 'product-grid', query: {} },
    ]);
    expect(rejected).toBe(0);
    expect(blocks[1]).toMatchObject({
      type: 'product-grid',
      query: { limit: 8, sort: 'position' },
    });
  });

  it('drops unknown and invalid blocks instead of failing the page', () => {
    const { blocks, rejected } = parseBlocksLenient([
      { type: 'marquee', html: '<script>' },
      { type: 'hero', title: 'ok', extra: 1 },
      { type: 'faq', items: [{ q: 'Q', a: 'A' }] },
    ]);
    expect(rejected).toBe(2);
    expect(blocks).toHaveLength(1);
  });

  it('rejects external or javascript: CTA links', () => {
    for (const href of ['https://evil.example', 'javascript:alert(1)', '//evil.example']) {
      const result = blockSchema.safeParse({ type: 'hero', title: 't', cta: { label: 'x', href } });
      expect(result.success, href).toBe(false);
    }
  });
});
