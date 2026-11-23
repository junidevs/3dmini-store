'use client';

import { formatMoney } from '@3dmini/contracts';
import { useLocale } from 'next-intl';
import type { ComponentProps, ReactNode } from 'react';
import { ApiError } from '../lib/client-api';

const inputClass =
  'border-line bg-bg text-ink placeholder:text-ink-muted/70 focus-visible:border-ink h-11 w-full rounded-md border px-3.5 text-[15px] outline-none transition-colors aria-[invalid=true]:border-red-600';

/** Labelled text input; `error` is announced through aria-describedby. */
export function Field({
  label,
  error,
  hint,
  className,
  ...props
}: ComponentProps<'input'> & { label: string; error?: string | undefined; hint?: string }) {
  const id = props.id ?? props.name;
  return (
    <label className={`grid gap-1.5 text-sm ${className ?? ''}`} htmlFor={id}>
      <span className="text-ink-muted">{label}</span>
      <input
        id={id}
        className={inputClass}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      />
      {hint && !error ? <span className="text-ink-muted text-xs">{hint}</span> : null}
      {error ? (
        <span id={`${id}-error`} className="text-xs text-red-600">
          {error}
        </span>
      ) : null}
    </label>
  );
}

export function TextArea({
  label,
  className,
  ...props
}: ComponentProps<'textarea'> & { label: string }) {
  const id = props.id ?? props.name;
  return (
    <label className={`grid gap-1.5 text-sm ${className ?? ''}`} htmlFor={id}>
      <span className="text-ink-muted">{label}</span>
      <textarea
        id={id}
        className={`${inputClass} h-auto min-h-28 py-2.5 leading-relaxed`}
        {...props}
      />
    </label>
  );
}

export function Select({
  label,
  children,
  className,
  ...props
}: ComponentProps<'select'> & { label: string; children: ReactNode }) {
  const id = props.id ?? props.name;
  return (
    <label className={`grid gap-1.5 text-sm ${className ?? ''}`} htmlFor={id}>
      <span className="text-ink-muted">{label}</span>
      <select id={id} className={inputClass} {...props}>
        {children}
      </select>
    </label>
  );
}

export function Check({
  label,
  className,
  ...props
}: ComponentProps<'input'> & { label: ReactNode }) {
  return (
    <label className={`flex items-start gap-3 text-sm leading-relaxed ${className ?? ''}`}>
      <input type="checkbox" className="accent-ink mt-1 size-4 shrink-0" {...props} />
      <span>{label}</span>
    </label>
  );
}

/** Radio card used for shipping and payment methods. */
export function OptionCard({
  name,
  value,
  checked,
  onChange,
  disabled,
  title,
  meta,
  aside,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  disabled?: boolean;
  title: ReactNode;
  meta?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-md border px-4 py-3.5 text-sm transition-colors ${
        checked ? 'border-ink bg-surface' : 'border-line hover:border-ink-muted'
      } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => {
          onChange(value);
        }}
        className="accent-ink size-4"
      />
      <span className="grid flex-1 gap-0.5">
        <span className="font-medium">{title}</span>
        {meta ? <span className="text-ink-muted text-xs">{meta}</span> : null}
      </span>
      {aside ? <span className="tabular">{aside}</span> : null}
    </label>
  );
}

export function Section({
  title,
  children,
  id,
}: {
  title: string;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-h` : undefined} className="grid gap-4">
      <h2 id={id ? `${id}-h` : undefined} className="text-lg font-medium tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Notice({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'error' | 'success';
  children: ReactNode;
}) {
  const cls =
    tone === 'error'
      ? 'border-red-600/40 text-red-700 dark:text-red-400'
      : tone === 'success'
        ? 'border-emerald-600/40 text-emerald-700 dark:text-emerald-400'
        : 'border-line text-ink-muted';
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-md border px-4 py-3 text-sm ${cls}`}
    >
      {children}
    </p>
  );
}

/** Trimmed string value of a form field ('' for files or missing fields). */
export function formText(f: FormData, key: string): string {
  const v = f.get(key);
  return typeof v === 'string' ? v.trim() : '';
}

/** Maps a problem+json error to a flat path -> message record and a top message. */
export function problemOf(
  error: unknown,
  fallback: string,
): { message: string; fields: Record<string, string> } {
  if (error instanceof ApiError) {
    const fields: Record<string, string> = {};
    for (const e of error.errors) fields[e.path] = e.message;
    return { message: error.detail ?? fallback, fields };
  }
  return { message: fallback, fields: {} };
}

export function useMoney() {
  const locale = useLocale();
  return (minor: number, currency: string) =>
    formatMoney(
      { amountMinor: minor, currency: currency as 'PLN' | 'EUR' | 'USD' },
      locale === 'pl' ? 'pl-PL' : 'en-IE',
    );
}

export function useDate() {
  const locale = useLocale();
  return (iso: string | Date, withTime = false) =>
    new Intl.DateTimeFormat(locale === 'pl' ? 'pl-PL' : 'en-IE', {
      dateStyle: 'medium',
      ...(withTime ? { timeStyle: 'short' } : {}),
      timeZone: 'Europe/Warsaw',
    }).format(new Date(iso));
}

export function PageTitle({ children, eyebrow }: { children: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="grid gap-2">
      {eyebrow ? (
        <p className="text-ink-muted font-mono text-xs tracking-[0.12em] uppercase">{eyebrow}</p>
      ) : null}
      <h1 className="text-3xl font-medium tracking-tight md:text-4xl">{children}</h1>
    </header>
  );
}
