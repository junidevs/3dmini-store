import { MODE_COOKIE, ModeToggle, parseColorMode } from '@3dmini/ui';
import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { type StaffMe, adminGet } from '../lib/api';
import './globals.css';

const geist = Geist({ subsets: ['latin', 'latin-ext'], variable: '--font-geist', display: 'swap' });
const geistMono = Geist_Mono({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-geist-mono',
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  title: { default: 'Panel', template: '%s | Panel 3dmini-store' },
  robots: { index: false, follow: false },
};

const NAV = [
  { href: '/', label: 'Pulpit' },
  { href: '/products', label: 'Produkty' },
  { href: '/settings', label: 'Ustawienia platformy' },
];

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [cookieStore, me] = await Promise.all([
    cookies(),
    adminGet<StaffMe>('/me').catch(() => null),
  ]);
  const mode = parseColorMode(cookieStore.get(MODE_COOKIE)?.value);
  return (
    <html
      lang="pl"
      data-mode={mode === 'system' ? undefined : mode}
      className={`${geist.variable} ${geistMono.variable}`}
    >
      <body className="min-h-dvh text-[14px]">
        <div className="grid min-h-dvh md:grid-cols-[248px_1fr]">
          <aside className="border-line bg-surface flex flex-col border-b p-4 md:border-r md:border-b-0">
            <div className="mb-6 flex items-center justify-between gap-2">
              <p className="font-semibold tracking-tight">3dmini-store · panel</p>
              <ModeToggle
                initial={mode}
                labels={{ toggle: 'Motyw', system: 'systemowy', light: 'jasny', dark: 'ciemny' }}
              />
            </div>
            <nav aria-label="Panel">
              <ul className="grid gap-1">
                {NAV.map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="hover:bg-tile block rounded-sm px-3 py-2">
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <p className="text-ink-muted mt-8 text-xs">
              Szkielet Fazy 2: dane tylko do odczytu. Edycja produktów, motywów i ustawień - etapy
              S1 i S10.
            </p>
            {me ? (
              <p className="border-line text-ink-muted mt-auto border-t pt-4 text-xs">
                Zalogowano jako <span className="text-ink font-medium">{me.email}</span>
                {me.authMode === 'dev' ? ' (tryb lokalny, dane testowe)' : ''}
              </p>
            ) : null}
          </aside>
          <main className="p-4 md:p-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
