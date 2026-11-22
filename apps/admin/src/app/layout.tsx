import type { Metadata } from 'next';
import { JetBrains_Mono, Manrope } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-manrope',
  display: 'swap',
});
const mono = JetBrains_Mono({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-jetbrains',
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  title: { default: 'Panel', template: '%s | Panel 3dmini' },
  robots: { index: false, follow: false },
};

const NAV = [
  { href: '/', label: 'Pulpit' },
  { href: '/products', label: 'Produkty' },
  { href: '/settings', label: 'Ustawienia platformy' },
];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl" className={`${manrope.variable} ${mono.variable}`}>
      <body className="min-h-dvh text-[14px]">
        <div className="grid min-h-dvh md:grid-cols-[248px_1fr]">
          <aside className="border-line bg-surface border-b p-4 md:border-r md:border-b-0">
            <p className="border-line mb-6 rounded-md border px-3 py-2 font-semibold">
              3dmini · panel
            </p>
            <nav aria-label="Panel">
              <ul className="grid gap-1">
                {NAV.map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="hover:bg-tile block rounded-md px-3 py-2">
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
          </aside>
          <main className="p-4 md:p-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
