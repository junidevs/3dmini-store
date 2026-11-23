'use client';

import { toast } from '@3dmini/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Turns one-shot query flags set by Server Action redirects (`?created=1`, `?deleted=1`,
 * `?warn=...`) into toasts, then removes them from the URL so a refresh does not repeat them.
 */
const NOUN: [RegExp, string, string, string?][] = [
  [
    /^\/products(\/|$)/,
    'Utworzono produkt.',
    'Usunięto szkic produktu.',
    'Sprawdź warianty, ceny i media w zakładkach produktu.',
  ],
  [
    /^\/categories(\/|$)/,
    'Utworzono kategorię.',
    'Usunięto kategorię.',
    'Dodaj stronę kategorii w „Strony”.',
  ],
  [/^\/pages(\/|$)/, 'Utworzono stronę.', 'Usunięto stronę.'],
];

function describeWarning(code: string): string {
  if (code === 'variant') return 'wariant (sprawdź, czy SKU jest unikalne)';
  if (code === 'price') return 'cena';
  if (code === 'stock') return 'stan początkowy';
  if (code.startsWith('media:')) return `pliki (${code.slice(6)}) - sprawdź format i rozmiar`;
  return code;
}

export function FlashToaster() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const created = params.get('created');
  const deleted = params.get('deleted');
  const warn = params.get('warn');

  useEffect(() => {
    if (!created && !deleted && !warn) return;
    const noun = NOUN.find(([re]) => re.test(pathname));
    // Fixed ids: React strict mode runs the effect twice in development.
    if (created)
      toast.success(noun?.[1] ?? 'Utworzono.', { id: 'flash-created', description: noun?.[3] });
    if (deleted) toast.success(noun?.[2] ?? 'Usunięto.', { id: 'flash-deleted' });
    if (warn)
      toast.warning('Nie wszystko się zapisało', {
        description: `${warn.split(',').map(describeWarning).join(', ')}.`,
        duration: 12_000,
        id: 'flash-warn',
      });
    const rest = new URLSearchParams(params.toString());
    for (const key of ['created', 'deleted', 'warn']) rest.delete(key);
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [created, deleted, warn, pathname, params, router]);

  return null;
}
