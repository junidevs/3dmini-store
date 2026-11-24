import type { PillEffect } from '@3dmini/contracts';
import type { ReactNode } from 'react';
import { cn } from '../cn.js';

export interface ElementalCategoryPillProps {
  href: string;
  /** Effect of the category atmosphere; `none` renders a plain outlined pill. */
  effect: PillEffect;
  children: ReactNode;
  className?: string;
}

/**
 * Category tag that quietly smoulders (ADR-0029, styles in `@3dmini/ui/atmosphere.css`):
 * a drifting 1 px heat edge and an irregular glow; sparks rise only on hover or focus.
 * Pure CSS - no client JavaScript; text stays ink on surface (AA).
 */
export function ElementalCategoryPill({
  href,
  effect,
  children,
  className,
}: ElementalCategoryPillProps) {
  const lit = effect !== 'none';
  return (
    <a
      href={href}
      data-effect={lit ? effect : undefined}
      className={cn(
        'rounded-pill text-ink bg-surface inline-flex h-8 items-center px-3.5 text-sm transition-colors',
        lit ? 'igni' : 'border-line hover:border-ink-muted border',
        className,
      )}
    >
      {children}
      {lit ? (
        <>
          <span className="igni-spark" aria-hidden />
          <span className="igni-spark" aria-hidden />
          <span className="igni-spark" aria-hidden />
        </>
      ) : null}
    </a>
  );
}
