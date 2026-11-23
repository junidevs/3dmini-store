'use client';

import { toast } from '@3dmini/ui';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type AbstractIntlMessages, NextIntlClientProvider, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { ApiError } from '../lib/client-api';
import { type ErrorTranslator, takeFlash, toastError } from '../lib/notify';
import { CartUiProvider } from './cart';

/**
 * Toast policy for every query and mutation (set per call through `meta`):
 * - mutations: error toast unless `meta.errorToast === false`; success toast when
 *   `meta.success` is given (a translated string).
 * - queries: error toast unless `meta.errorToast === false` (pages that render their own error
 *   state opt out); a failed background refresh says the shown data may be stale.
 */
interface ToastMeta extends Record<string, unknown> {
  success?: string;
  errorToast?: boolean;
}
declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: ToastMeta;
    mutationMeta: ToastMeta;
  }
}

const noRetry = (failureCount: number, error: unknown) =>
  // 4xx answers are final; only transport errors and 5xx get one more try.
  !(error instanceof ApiError && error.status < 500) && failureCount < 1;

function QueryProvider({ children }: { children: ReactNode }) {
  const te = useTranslations('errors') as unknown as ErrorTranslator;
  const [client] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error, query) => {
            if (query.meta?.errorToast === false) return;
            if (query.state.data !== undefined) {
              toast.warning(te('refreshFailed'), { id: `refresh-${query.queryHash}` });
              return;
            }
            toastError(error, te, `query-${query.queryHash}`);
          },
        }),
        mutationCache: new MutationCache({
          onError: (error, _vars, _ctx, mutation) => {
            if (mutation.meta?.errorToast === false) return;
            toastError(error, te);
          },
          onSuccess: (_data, _vars, _ctx, mutation) => {
            if (mutation.meta?.success) toast.success(mutation.meta.success);
          },
        }),
        defaultOptions: {
          queries: { staleTime: 15_000, retry: noRetry, refetchOnWindowFocus: false },
          mutations: { retry: false },
        },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** Shows a success message queued by `flashNext` before a full page navigation. */
function FlashToast() {
  useEffect(() => {
    const message = takeFlash();
    if (message) toast.success(message);
  }, []);
  return null;
}

declare global {
  var __webpack_nonce__: string | undefined;
}

/**
 * Radix dialogs lock scrolling with a runtime <style> (react-remove-scroll / get-nonce); under the
 * nonce-based CSP that tag needs the request nonce, which get-nonce reads from this global.
 */
function exposeNonce(nonce: string | undefined): void {
  if (typeof window !== 'undefined' && nonce) globalThis.__webpack_nonce__ = nonce;
}

/** Client state: TanStack Query for interactive data (cart, checkout), i18n for client islands. */
export function Providers({
  children,
  locale,
  messages,
  nonce,
}: {
  children: ReactNode;
  locale: string;
  messages: AbstractIntlMessages;
  nonce?: string | undefined;
}) {
  useState(() => {
    exposeNonce(nonce);
  });
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Europe/Warsaw">
      <QueryProvider>
        <FlashToast />
        <CartUiProvider>{children}</CartUiProvider>
      </QueryProvider>
    </NextIntlClientProvider>
  );
}
