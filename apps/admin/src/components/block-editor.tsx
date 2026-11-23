'use client';

import { isoToWarsawLocal, warsawLocalToIso } from '@3dmini/contracts';
import { DatePicker, Select } from '@3dmini/ui';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';

type AnyBlock = Record<string, unknown> & { type: string };

const BLOCK_TYPES: { type: string; label: string; make: () => AnyBlock }[] = [
  { type: 'hero', label: 'Hero', make: () => ({ type: 'hero', title: 'Nagłówek' }) },
  {
    type: 'product-grid',
    label: 'Siatka produktów',
    make: () => ({ type: 'product-grid', query: { limit: 8, sort: 'position' } }),
  },
  {
    type: 'story',
    label: 'Historia / tekst',
    make: () => ({ type: 'story', title: 'Tytuł', paragraphs: ['Treść'] }),
  },
  {
    type: 'faq',
    label: 'FAQ',
    make: () => ({ type: 'faq', items: [{ q: 'Pytanie', a: 'Odpowiedź' }] }),
  },
  {
    type: 'countdown',
    label: 'Odliczanie (drop)',
    make: () => ({
      type: 'countdown',
      title: 'Drop kończy się za',
      endsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    }),
  },
  {
    type: '3d-showcase',
    label: 'Model 3D produktu',
    make: () => ({ type: '3d-showcase', title: 'Zobacz w 3D', productSlug: '' }),
  },
  {
    type: 'craft-specs',
    label: 'Specyfikacja wykonania',
    make: () => ({ type: 'craft-specs', productSlug: '' }),
  },
];

const input =
  'border-line bg-bg h-9 w-full rounded-sm border px-2.5 text-sm outline-none focus:border-ink';

function F({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="text-ink-muted text-xs">{label}</span>
      {children}
    </label>
  );
}

/**
 * Server-driven page block editor (ADR-0014). Produces the JSON stored in page_versions; the API
 * validates it strictly with the Zod block union, so this editor cannot create invalid pages.
 */
export function BlockEditor({
  initial,
  categories,
}: {
  initial: AnyBlock[];
  categories: { key: string; name: string }[];
}) {
  const [blocks, setBlocks] = useState<AnyBlock[]>(initial);
  const update = (i: number, patch: Record<string, unknown>) => {
    setBlocks(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  };
  const move = (i: number, d: -1 | 1) => {
    const next = [...blocks];
    const [b] = next.splice(i, 1);
    if (b) next.splice(i + d, 0, b);
    setBlocks(next);
  };
  const str = (b: AnyBlock, k: string) => (typeof b[k] === 'string' ? b[k] : '');

  return (
    <div className="grid gap-4">
      <input type="hidden" name="blocks" value={JSON.stringify(blocks)} />
      {blocks.length === 0 ? (
        <p className="text-ink-muted text-sm">Pusta strona - dodaj pierwszy blok.</p>
      ) : null}
      {blocks.map((b, i) => (
        <div key={i} className="border-line bg-bg grid gap-3 rounded-md border p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium">
              <span className="text-ink-muted">{i + 1}.</span>{' '}
              {BLOCK_TYPES.find((t) => t.type === b.type)?.label ?? b.type}
            </p>
            <div className="flex gap-1">
              <button
                type="button"
                aria-label="W górę"
                disabled={i === 0}
                onClick={() => {
                  move(i, -1);
                }}
                className="hover:bg-tile rounded-sm p-1.5 disabled:opacity-30"
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                aria-label="W dół"
                disabled={i === blocks.length - 1}
                onClick={() => {
                  move(i, 1);
                }}
                className="hover:bg-tile rounded-sm p-1.5 disabled:opacity-30"
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                aria-label="Usuń blok"
                onClick={() => {
                  setBlocks(blocks.filter((_, j) => j !== i));
                }}
                className="hover:bg-tile text-danger rounded-sm p-1.5"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>

          {b.type === 'hero' ? (
            <div className="grid gap-3 md:grid-cols-2">
              <F label="Nadtytuł">
                <input
                  className={input}
                  value={str(b, 'eyebrow')}
                  onChange={(e) => {
                    update(i, { eyebrow: e.target.value || undefined });
                  }}
                />
              </F>
              <F label="Tytuł">
                <input
                  className={input}
                  value={str(b, 'title')}
                  onChange={(e) => {
                    update(i, { title: e.target.value });
                  }}
                />
              </F>
              <F label="Tekst">
                <textarea
                  className={`${input} h-20 py-2`}
                  value={str(b, 'body')}
                  onChange={(e) => {
                    update(i, { body: e.target.value || undefined });
                  }}
                />
              </F>
              <div className="grid gap-3">
                <F label="Przycisk - tekst">
                  <input
                    className={input}
                    value={(b.cta as { label?: string } | undefined)?.label ?? ''}
                    onChange={(e) => {
                      const href = (b.cta as { href?: string } | undefined)?.href ?? '/';
                      update(i, {
                        cta: e.target.value ? { label: e.target.value, href } : undefined,
                      });
                    }}
                  />
                </F>
                <F label="Przycisk - adres (wewnętrzny, np. /kategoria/fantasy)">
                  <input
                    className={input}
                    value={(b.cta as { href?: string } | undefined)?.href ?? ''}
                    onChange={(e) => {
                      const label = (b.cta as { label?: string } | undefined)?.label ?? 'Zobacz';
                      update(i, { cta: { label, href: e.target.value } });
                    }}
                  />
                </F>
              </div>
            </div>
          ) : null}

          {b.type === 'product-grid' ? (
            <div className="grid gap-3 md:grid-cols-3">
              <F label="Tytuł sekcji">
                <input
                  className={input}
                  value={str(b, 'title')}
                  onChange={(e) => {
                    update(i, { title: e.target.value || undefined });
                  }}
                />
              </F>
              <F label="Kategoria">
                <Select
                  className="h-9 px-2.5"
                  value={(b.query as { categorySlug?: string }).categorySlug ?? ''}
                  onValueChange={(v) => {
                    update(i, {
                      query: { ...(b.query as object), categorySlug: v || undefined },
                    });
                  }}
                >
                  <option value="">Wszystkie</option>
                  {categories.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </F>
              <F label="Liczba produktów">
                <input
                  className={input}
                  type="number"
                  min={1}
                  max={24}
                  value={(b.query as { limit?: number }).limit ?? 8}
                  onChange={(e) => {
                    update(i, { query: { ...(b.query as object), limit: Number(e.target.value) } });
                  }}
                />
              </F>
              <F label="Kolejność">
                <Select
                  className="h-9 px-2.5"
                  value={(b.query as { sort?: string }).sort ?? 'position'}
                  onValueChange={(v) => {
                    update(i, { query: { ...(b.query as object), sort: v } });
                  }}
                >
                  <option value="position">Ręczna (pozycja)</option>
                  <option value="newest">Najnowsze najpierw</option>
                </Select>
              </F>
            </div>
          ) : null}

          {b.type === 'story' ? (
            <div className="grid gap-3">
              <F label="Tytuł">
                <input
                  className={input}
                  value={str(b, 'title')}
                  onChange={(e) => {
                    update(i, { title: e.target.value });
                  }}
                />
              </F>
              <F label="Akapity (pusta linia oddziela akapity)">
                <textarea
                  className={`${input} h-32 py-2`}
                  value={(b.paragraphs as string[]).join('\n\n')}
                  onChange={(e) => {
                    update(i, {
                      paragraphs: e.target.value
                        .split(/\n\s*\n/)
                        .map((p) => p.trim())
                        .filter(Boolean)
                        .slice(0, 8),
                    });
                  }}
                />
              </F>
            </div>
          ) : null}

          {b.type === 'faq' ? (
            <div className="grid gap-3">
              <F label="Tytuł">
                <input
                  className={input}
                  value={str(b, 'title')}
                  onChange={(e) => {
                    update(i, { title: e.target.value || undefined });
                  }}
                />
              </F>
              {(b.items as { q: string; a: string }[]).map((item, k) => (
                <div key={k} className="grid gap-2 md:grid-cols-[1fr_2fr_auto]">
                  <input
                    className={input}
                    aria-label="Pytanie"
                    value={item.q}
                    onChange={(e) => {
                      const items = [...(b.items as { q: string; a: string }[])];
                      items[k] = { ...item, q: e.target.value };
                      update(i, { items });
                    }}
                  />
                  <input
                    className={input}
                    aria-label="Odpowiedź"
                    value={item.a}
                    onChange={(e) => {
                      const items = [...(b.items as { q: string; a: string }[])];
                      items[k] = { ...item, a: e.target.value };
                      update(i, { items });
                    }}
                  />
                  <button
                    type="button"
                    className="text-danger text-xs"
                    onClick={() => {
                      update(i, { items: (b.items as unknown[]).filter((_, j) => j !== k) });
                    }}
                  >
                    Usuń
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="w-max text-xs underline"
                onClick={() => {
                  update(i, {
                    items: [...(b.items as unknown[]), { q: 'Pytanie', a: 'Odpowiedź' }],
                  });
                }}
              >
                + pytanie
              </button>
            </div>
          ) : null}

          {b.type === 'countdown' ? (
            <div className="grid gap-3 md:grid-cols-2">
              <F label="Tytuł">
                <input
                  className={input}
                  value={str(b, 'title')}
                  onChange={(e) => {
                    update(i, { title: e.target.value });
                  }}
                />
              </F>
              <F label="Koniec (czas polski)">
                <DatePicker
                  mode="datetime"
                  required
                  className="h-9 px-2.5"
                  value={isoToWarsawLocal(str(b, 'endsAt'))}
                  onValueChange={(v) => {
                    const iso = warsawLocalToIso(v);
                    if (iso) update(i, { endsAt: iso });
                  }}
                />
              </F>
            </div>
          ) : null}

          {b.type === '3d-showcase' || b.type === 'craft-specs' ? (
            <div className="grid gap-3 md:grid-cols-2">
              {b.type === '3d-showcase' ? (
                <F label="Tytuł">
                  <input
                    className={input}
                    value={str(b, 'title')}
                    onChange={(e) => {
                      update(i, { title: e.target.value });
                    }}
                  />
                </F>
              ) : null}
              <F label="Klucz produktu (np. storm-mage)">
                <input
                  className={input}
                  value={str(b, 'productSlug')}
                  onChange={(e) => {
                    update(i, { productSlug: e.target.value });
                  }}
                />
              </F>
            </div>
          ) : null}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {BLOCK_TYPES.map((t) => (
          <button
            key={t.type}
            type="button"
            onClick={() => {
              setBlocks([...blocks, t.make()]);
            }}
            className="border-line hover:bg-tile rounded-pill border px-3 py-1.5 text-xs"
          >
            + {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
