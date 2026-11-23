import { ExternalLink } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

/** Admin primitives: ElevenLabs-style minimal surfaces, thin borders, pill actions. */

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="grid gap-1">
        {back ? (
          <a href={back.href} className="text-ink-muted hover:text-ink text-xs">
            ← {back.label}
          </a>
        ) : null}
        <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
        {description ? <p className="text-ink-muted max-w-2xl text-sm">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Card({
  title,
  description,
  children,
  actions,
  className,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`border-line bg-surface min-w-0 rounded-md border p-4 sm:p-6 ${className ?? ''}`}
    >
      {title || actions ? (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title ? <h2 className="text-base font-medium">{title}</h2> : null}
            {description ? <p className="text-ink-muted mt-0.5 text-xs">{description}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`relative grid gap-1.5 text-sm ${className ?? ''}`}>
      <span className="text-ink-muted text-xs font-medium">{label}</span>
      {children}
      {hint ? <span className="text-ink-muted text-xs">{hint}</span> : null}
    </label>
  );
}

const inputClass =
  'border-line bg-bg text-ink placeholder:text-ink-muted/60 h-10 w-full rounded-sm border px-3 text-sm outline-none focus:border-ink';

export function Input(props: ComponentProps<'input'>) {
  return <input {...props} className={`${inputClass} ${props.className ?? ''}`} />;
}

export function Textarea(props: ComponentProps<'textarea'>) {
  return (
    <textarea
      {...props}
      className={`${inputClass} h-auto min-h-24 py-2 ${props.className ?? ''}`}
    />
  );
}

/** Styled dropdown / date picker / tags shared with the storefront (`@3dmini/ui`, design tokens). */
export { DatePicker, Select, TagsInput } from '@3dmini/ui';

export function Checkbox({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" {...props} className="h-4 w-4 accent-[var(--color-accent)]" />
      {label}
    </label>
  );
}

export function LinkButton({
  href,
  children,
  variant = 'primary',
}: {
  href: string;
  children: ReactNode;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <a
      href={href}
      className={`rounded-pill inline-flex h-10 items-center gap-2 px-5 text-sm font-medium ${
        variant === 'primary'
          ? 'bg-accent text-accent-ink hover:opacity-90'
          : 'border-line bg-surface hover:bg-tile border'
      }`}
    >
      {children}
    </a>
  );
}

const STATUS_STYLES: Record<string, string> = {
  active: 'bg-success/15 text-success',
  draft: 'bg-tile text-ink-muted',
  archived: 'bg-tile text-ink-muted line-through',
  demo: 'border border-line text-ink-muted',
  warn: 'bg-highlight/15 text-highlight',
  danger: 'bg-danger/15 text-danger',
};

export function Pill({
  tone,
  children,
}: {
  tone: keyof typeof STATUS_STYLES;
  children: ReactNode;
}) {
  return (
    <span
      className={`rounded-pill inline-flex items-center px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[tone] ?? STATUS_STYLES.draft}`}
    >
      {children}
    </span>
  );
}

export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="border-line bg-surface overflow-x-auto rounded-md border">
      <table className="tabular w-full text-left text-sm">{children}</table>
    </div>
  );
}

export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={`text-ink-muted border-line border-b px-4 py-3 text-xs font-medium ${className ?? ''}`}
    >
      {children}
    </th>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <td className={`border-line border-b px-4 py-3 align-middle ${className ?? ''}`}>{children}</td>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border-line text-ink-muted grid place-items-center gap-2 rounded-md border border-dashed p-12 text-center text-sm">
      <p className="text-ink font-medium">{title}</p>
      {children}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="border-line bg-surface min-w-0 rounded-md border p-4 sm:p-5">
      <p className="text-ink-muted text-xs">{label}</p>
      <p className="tabular mt-2 text-xl font-medium tracking-tight break-words sm:text-3xl">
        {value}
      </p>
      {hint ? <p className="text-ink-muted mt-1 text-xs">{hint}</p> : null}
    </div>
  );
}

/** Owner-entered supplier/manual link (https only, validated by the api), opens a new tab. */
export function ExternalAnchor({ href, label }: { href: string | undefined; label: string }) {
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="text-ink inline-flex h-10 items-center gap-1 text-sm underline underline-offset-4"
    >
      {label} <ExternalLink size={12} aria-hidden />
    </a>
  ) : null;
}
