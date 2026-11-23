import type { Block } from '@3dmini/contracts';
import { Accordion, Button } from '@3dmini/ui';
import type { ReactNode } from 'react';
import { Countdown } from './countdown.js';

export interface BlockContext {
  locale: string;
  /** Server-side slot that renders products for a product-grid query (data stays in the app). */
  renderProductGrid: (
    block: Extract<Block, { type: 'product-grid' }>,
  ) => ReactNode | Promise<ReactNode>;
  /** Optional slots for product-bound blocks (3d-showcase, craft-specs). */
  renderProduct3d?: (
    block: Extract<Block, { type: '3d-showcase' }>,
  ) => ReactNode | Promise<ReactNode>;
  renderCraftSpecs?: (
    block: Extract<Block, { type: 'craft-specs' }>,
  ) => ReactNode | Promise<ReactNode>;
  /** Request time, passed from the server so countdowns hydrate without a mismatch. */
  now: number;
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="font-display text-3xl font-medium tracking-tight md:text-4xl">{children}</h2>
  );
}

/**
 * Server-driven page renderer (ADR-0014). The switch is exhaustive (lint rule
 * switch-exhaustiveness-check), so adding a block type to the contracts union forces a
 * renderer here.
 */
export async function renderBlock(
  block: Block,
  ctx: BlockContext,
  index: number,
): Promise<ReactNode> {
  switch (block.type) {
    case 'hero':
      return (
        <section className="grid gap-6 py-12 md:py-20">
          {block.eyebrow ? (
            <p className="text-ink-muted text-xs font-semibold tracking-[0.12em] uppercase">
              {block.eyebrow}
            </p>
          ) : null}
          <h1 className="font-display text-display max-w-4xl font-normal">{block.title}</h1>
          {block.body ? <p className="text-ink-muted max-w-2xl text-lg">{block.body}</p> : null}
          {block.cta ? (
            <div>
              <Button asChild size="lg">
                <a href={block.cta.href}>{block.cta.label}</a>
              </Button>
            </div>
          ) : null}
        </section>
      );
    case 'product-grid':
      return (
        <section className="grid gap-8 py-10">
          {block.title ? <SectionTitle>{block.title}</SectionTitle> : null}
          {await ctx.renderProductGrid(block)}
        </section>
      );
    case 'story':
      return (
        <section className="border-line grid gap-6 border-t py-14 md:grid-cols-[1fr_2fr]">
          <SectionTitle>{block.title}</SectionTitle>
          <div className="text-ink-muted grid gap-4 text-lg">
            {block.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </section>
      );
    case 'countdown':
      return (
        <section
          data-theme="forge"
          className="my-8 flex flex-col items-center gap-3 rounded-lg px-6 py-8 text-center md:flex-row md:justify-between md:text-left"
        >
          <p className="text-lg font-semibold">{block.title}</p>
          <Countdown endsAt={block.endsAt} initialNow={ctx.now} />
        </section>
      );
    case 'faq':
      return (
        <section className="grid gap-6 py-14">
          {block.title ? <SectionTitle>{block.title}</SectionTitle> : null}
          <Accordion
            items={block.items.map((item, i) => ({
              id: `${index}-${i}`,
              title: item.q,
              body: item.a,
            }))}
          />
        </section>
      );
    case '3d-showcase':
      return ctx.renderProduct3d ? (
        <section className="grid gap-8 py-14 md:grid-cols-[1fr_1.2fr] md:items-center">
          <SectionTitle>{block.title}</SectionTitle>
          {await ctx.renderProduct3d(block)}
        </section>
      ) : null;
    case 'craft-specs':
      return ctx.renderCraftSpecs ? (
        <section className="py-10">{await ctx.renderCraftSpecs(block)}</section>
      ) : null;
    case 'gallery':
      // Gallery renderer needs media lookups; it ships with the media library (skipped, never crashes a page).
      return null;
  }
}

export async function BlockRenderer({ blocks, ctx }: { blocks: Block[]; ctx: BlockContext }) {
  const rendered = await Promise.all(blocks.map((block, i) => renderBlock(block, ctx, i)));
  return (
    <>
      {rendered.map((node, i) => (
        <div key={i}>{node}</div>
      ))}
    </>
  );
}

export { Countdown } from './countdown.js';
