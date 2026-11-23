'use client';

import { toast } from '@3dmini/ui';
import { ApiError, NetworkError } from './client-api';

/** next-intl translator for the `errors` namespace (dynamic keys are checked with `has`). */
export interface ErrorTranslator {
  (key: string, values?: Record<string, string | number>): string;
  has: (key: string) => boolean;
}

export interface DescribedError {
  /** Short, customer-language headline (from the problem code, else the HTTP status). */
  title: string;
  /** Optional second line: retry hint or the number of fields to fix. */
  description?: string;
  /** path -> message for inline field errors. */
  fields: Record<string, string>;
}

/**
 * Turns any thrown value into a translated message. The API's English `detail` is never shown to
 * customers: the stable `code` (packages/contracts PROBLEM_CODES) or the status picks the text.
 */
export function describeError(error: unknown, te: ErrorTranslator): DescribedError {
  if (error instanceof NetworkError) return { title: te('network'), fields: {} };
  if (!(error instanceof ApiError)) return { title: te('generic'), fields: {} };
  const fields: Record<string, string> = {};
  for (const e of error.errors) fields[e.path] = e.message;
  const byCode = error.code && te.has(`codes.${error.code}`) ? te(`codes.${error.code}`) : null;
  const byStatus = te.has(`status.${error.status}`)
    ? te(`status.${error.status}`)
    : te(error.status >= 500 ? 'status.500' : 'generic');
  const count = Object.keys(fields).length;
  const description = error.retryAfter
    ? te('retryIn', { seconds: error.retryAfter })
    : count > 0
      ? te('fields', { count })
      : undefined;
  return { title: byCode ?? byStatus, ...(description ? { description } : {}), fields };
}

/** Shows an error toast; repeated identical errors (same id) replace each other. */
export function toastError(error: unknown, te: ErrorTranslator, id?: string): void {
  // The customer closed the passkey / WebAuthn prompt: not an error worth a toast.
  // (@simplewebauthn wraps the DOMException but keeps its name.)
  if (error instanceof Error && ['NotAllowedError', 'AbortError'].includes(error.name)) return;
  const d = describeError(error, te);
  toast.error(d.title, { id: id ?? d.title, description: d.description });
}

const FLASH_KEY = 'toast-flash';

/** Queues a success toast for the next page load (used right before a full navigation). */
export function flashNext(message: string): void {
  try {
    sessionStorage.setItem(FLASH_KEY, message);
  } catch {
    // Storage blocked (private mode): the destination page is feedback enough.
  }
}

/** Reads and clears the queued flash message (called once on mount). */
export function takeFlash(): string | null {
  try {
    const message = sessionStorage.getItem(FLASH_KEY);
    if (message) sessionStorage.removeItem(FLASH_KEY);
    return message;
  } catch {
    return null;
  }
}
