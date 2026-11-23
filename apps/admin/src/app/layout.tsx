import { MODE_COOKIE, ModeToggle, Toaster, parseColorMode } from '@3dmini/ui';
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { cookies, headers } from 'next/headers';
import { type ReactNode, Suspense } from 'react';
import { FlashToaster } from '../components/flash-toaster';
import { NavDrawer } from '../components/nav-drawer';
import { NonceBridge } from '../components/nonce-bridge';
import { type StaffMe, adminGet } from '../lib/api';
import './globals.css';

// Self-hosted Geist (OFL, src/fonts) - same faces as the storefront, Polish glyphs included.
const geist = localFont({
  src: '../fonts/Geist-Variable.woff2',
  weight: '100 900',
  variable: '--font-geist',
  display: 'swap',
});
const geistMono = localFont({
  src: '../fonts/GeistMono-Variable.woff2',
  weight: '100 900',
  variable: '--font-geist-mono',
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  title: { default: 'Panel', template: '%s · Panel 3dmini-store' },
  robots: { index: false, follow: false },
};

const ROLE_PL: Record<string, string> = {
  owner: 'właściciel',
  ops: 'operacje',
  production: 'produkcja',
  support: 'obsługa klienta',
  content: 'treści',
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const [cookieStore, me, nonce] = await Promise.all([
    cookies(),
    adminGet<StaffMe>('/me').catch(() => null),
    headers().then((h) => h.get('x-nonce') ?? undefined),
  ]);
  const mode = parseColorMode(cookieStore.get(MODE_COOKIE)?.value);
  return (
    <html
      lang="pl"
      data-mode={mode === 'system' ? undefined : mode}
      className={`${geist.variable} ${geistMono.variable}`}
    >
      <body className="min-h-dvh text-[14px]">
        <NonceBridge nonce={nonce} />
        <div className="min-h-dvh md:grid md:grid-cols-[240px_minmax(0,1fr)]">
          <NavDrawer
            brand={
              <a href="/" className="text-[15px] font-semibold tracking-tight">
                3dmini-store
              </a>
            }
            tools={
              <ModeToggle
                initial={mode}
                labels={{ toggle: 'Motyw', system: 'systemowy', light: 'jasny', dark: 'ciemny' }}
              />
            }
            footer={
              me ? (
                <div className="border-line flex items-center gap-3 border-t px-2 pt-4">
                  <span className="bg-tile text-ink grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-medium uppercase">
                    {me.email.slice(0, 1)}
                  </span>
                  <span className="grid min-w-0 text-xs leading-tight">
                    <span className="text-ink truncate font-medium">{me.email}</span>
                    <span className="text-ink-muted">
                      {ROLE_PL[me.role] ?? me.role}
                      {me.authMode === 'dev' ? ' · tryb lokalny' : ''}
                    </span>
                  </span>
                </div>
              ) : (
                <p className="text-danger px-2 text-xs">Brak dostępu do API panelu.</p>
              )
            }
          />
          <main className="mx-auto w-full max-w-[1200px] min-w-0 px-4 py-6 md:p-10">
            {children}
          </main>
        </div>
        <Toaster label="Powiadomienia" />
        <Suspense fallback={null}>
          <FlashToaster />
        </Suspense>
      </body>
    </html>
  );
}
