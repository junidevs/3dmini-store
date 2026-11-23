import { type VariantProps, cva } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '../cn.js';

const badgeVariants = cva(
  'inline-flex items-center rounded-pill px-2.5 py-0.5 text-xs font-semibold uppercase tracking-[0.08em]',
  {
    variants: {
      tone: {
        neutral: 'bg-surface text-ink',
        highlight: 'bg-highlight text-highlight-ink',
        accent: 'bg-accent text-accent-ink',
        outline: 'border border-line text-ink-muted',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export type BadgeProps = ComponentProps<'span'> & VariantProps<typeof badgeVariants>;

/** Small-caps label ("NEW", "LIMITED", "PRE-ORDER", "PLACEHOLDER"). */
export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
