'use client';

import { formatMoney } from '@3dmini/contracts';
import type MiniSearch from 'minisearch';
import { useLocale, useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { api } from '../lib/client-api';
import { type ErrorTranslator, toastError } from '../lib/notify';

interface Doc {
  id: string;
  slug: string;
  name: string;
  category: string;
  type: string;
  priceMinor: number | null;
  poster: string | null;
}

const fold = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');

/** PL/EN synonyms (rycerz/knight) - data, extended from admin in S10 follow-up. */
const SYNONYMS: Record<string, string[]> = {
  rycerz: ['knight'],
  knight: ['rycerz'],
  smok: ['dragon'],
  dragon: ['smok'],
  mag: ['mage', 'wizard'],
  mage: ['mag'],
  lucznik: ['archer'],
  archer: ['lucznik'],
  podstawka: ['base'],
  base: ['podstawka'],
};

/**
 * Client-side instant search (ADR-0013): the small JSON index is fetched on first open, then
 * MiniSearch gives prefix + fuzzy matching with Polish diacritics folded. Keyboard friendly.
 */
export function SearchDialog() {
  const t = useTranslations('nav');
  const te = useTranslations('errors') as unknown as ErrorTranslator;
  const locale = useLocale() as AppLocale;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<{
    ms: MiniSearch<Doc>;
    docs: Doc[];
    currency: 'PLN' | 'EUR' | 'USD';
  } | null>(null);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  async function load() {
    if (index) return;
    const [{ default: MiniSearchCtor }, data] = await Promise.all([
      import('minisearch'),
      api<{ documents: Doc[]; currency: 'PLN' | 'EUR' | 'USD' }>(`/search/index?locale=${locale}`),
    ]);
    const ms = new MiniSearchCtor<Doc>({
      fields: ['name', 'category'],
      storeFields: ['id'],
      processTerm: (term) => fold(term),
      searchOptions: { prefix: true, fuzzy: 0.2, boost: { name: 2 } },
    });
    ms.addAll(data.documents);
    setIndex({ ms, docs: data.documents, currency: data.currency });
  }

  const results: Doc[] = (() => {
    if (!index || !query.trim()) return index?.docs.slice(0, 6) ?? [];
    const terms = fold(query).split(/\s+/).filter(Boolean);
    const expanded = terms.flatMap((w) => [w, ...(SYNONYMS[w] ?? [])]).join(' ');
    const ids = index.ms.search(expanded, { combineWith: 'OR' }).map((r) => r.id as string);
    return ids
      .map((id) => index.docs.find((d) => d.id === id))
      .filter((d): d is Doc => Boolean(d))
      .slice(0, 8);
  })();

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v)
          load().catch((error: unknown) => {
            toastError(error, te, 'search-index');
          });
      }}
    >
      <Dialog.Trigger
        className="border-line text-ink-muted hover:text-ink rounded-pill inline-flex h-9 items-center gap-2 border px-3.5 text-sm"
        onMouseEnter={() => void load()}
      >
        {t('search')} <kbd className="hidden font-mono text-[10px] md:inline">⌘K</kbd>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]" />
        <Dialog.Content
          className="bg-surface text-ink border-line shadow-pop fixed top-[12vh] left-1/2 z-50 w-[min(640px,92vw)] -translate-x-1/2 overflow-hidden rounded-lg border"
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">{t('search')}</Dialog.Title>
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, results.length - 1));
              if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
              if (e.key === 'Enter' && results[active])
                window.location.href = hrefFor(locale, 'product', results[active].slug);
            }}
            placeholder={t('searchPlaceholder')}
            className="border-line w-full border-b bg-transparent px-5 py-4 text-lg outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-activedescendant={results[active] ? `sr-${results[active].id}` : undefined}
          />
          <ul
            id="search-results"
            ref={listRef}
            role="listbox"
            className="max-h-[60vh] overflow-y-auto p-2"
          >
            {index && query && results.length === 0 ? (
              <li className="text-ink-muted px-3 py-6 text-center text-sm">{t('searchEmpty')}</li>
            ) : null}
            {results.map((d, i) => (
              <li key={d.id} id={`sr-${d.id}`} role="option" aria-selected={i === active}>
                <a
                  href={hrefFor(locale, 'product', d.slug)}
                  className={`flex items-center gap-3 rounded-sm px-3 py-2 ${i === active ? 'bg-tile' : ''}`}
                  onMouseEnter={() => {
                    setActive(i);
                  }}
                >
                  <span className="bg-tile h-12 w-10 shrink-0 overflow-hidden rounded-sm">
                    {d.poster ? (
                      // eslint-disable-next-line @next/next/no-img-element -- thumbnail
                      <img src={d.poster} alt="" className="h-full w-full object-cover" />
                    ) : null}
                  </span>
                  <span className="grid flex-1 text-sm">
                    <span className="font-medium">{d.name}</span>
                    <span className="text-ink-muted text-xs">{d.category}</span>
                  </span>
                  {d.priceMinor !== null && index ? (
                    <span className="tabular text-sm">
                      {formatMoney(
                        { amountMinor: d.priceMinor, currency: index.currency },
                        locale === 'pl' ? 'pl-PL' : 'en-IE',
                      )}
                    </span>
                  ) : null}
                </a>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
