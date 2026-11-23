'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { CartUiProvider } from './cart';

/** Client state: TanStack Query for interactive data (cart, checkout), i18n for client islands. */
export function Providers({
  children,
  locale,
  messages,
}: {
  children: ReactNode;
  locale: string;
  messages: AbstractIntlMessages;
}) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Europe/Warsaw">
        <CartUiProvider>{children}</CartUiProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}
