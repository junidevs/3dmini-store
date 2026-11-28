import { formatMoneyInput, STOCK_REASON_CODES } from '@3dmini/contracts';
import { ExternalLink } from 'lucide-react';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ActionForm } from '../../../components/action-form';
import { MediaUploader } from '../../../components/media-uploader';
import {
  Card,
  Field,
  Input,
  PageHeader,
  Pill,
  Select,
  Table,
  Td,
  Th,
} from '../../../components/ui';
import { AutoRefresh } from '../../../components/auto-refresh';
import { formatMb, formatTriangles, modelErrorPl } from '../../../lib/format';
import { ViewerClient } from '../../../components/viewer-client';
import {
  AdminApiError,
  type AdminCategoryRow,
  type AdminProduct,
  type AuditItem,
  adminGet,
} from '../../../lib/api';
import {
  adjustStock,
  createVariant,
  deleteMedia,
  deleteProduct,
  deleteVariant,
  setPrices,
  updateMedia,
  updateProduct,
  updateVariant,
} from '../actions';
import { type CraftCatalog, ProductFields } from '../product-fields';
import { env } from '../../../env';

export const metadata = { title: 'Edycja produktu' };

const TABS = [
  ['general', 'Ogólne'],
  ['variants', 'Warianty, ceny i stany'],
  ['media', 'Media i model 3D'],
  ['history', 'Historia zmian'],
] as const;

const REASON_PL: Record<string, string> = {
  received: 'Przyjęcie z produkcji/dostawy',
  correction: 'Korekta inwentaryzacyjna',
  damaged: 'Uszkodzenie',
  returned: 'Zwrot klienta',
  production: 'Zużycie w produkcji',
  other: 'Inne',
};

const KIND_PL: Record<string, string> = {
  poster: 'Zdjęcie główne',
  image: 'Galeria',
  glb: 'Model 3D',
};
const SHOP_URL = env.SHOP_PUBLIC_URL;

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; created?: string; warn?: string }>;
}) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let product: AdminProduct;
  try {
    product = await adminGet<AdminProduct>(`/products/${id}`);
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 404) notFound();
    throw error;
  }
  const tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as (typeof TABS)[number][0]) : 'general';
  const name = product.translations.pl?.name ?? product.key;
  const model = product.media.find((m) => m.kind === 'glb' && m.status === 'ready');
  const modelProcessing = product.media.some((m) => m.kind === 'glb' && m.status === 'processing');
  const poster = product.media.find((m) => m.kind === 'poster');
  const shopUrl = product.translations.pl
    ? `${SHOP_URL}/produkt/${product.translations.pl.slug}`
    : null;

  return (
    <>
      <PageHeader
        title={name}
        description={`Klucz: ${product.key}`}
        back={{ href: '/products', label: 'Produkty' }}
        actions={
          <div className="flex items-center gap-2">
            <Pill tone={product.status}>
              {{ draft: 'szkic', active: 'aktywny', archived: 'archiwum' }[product.status]}
            </Pill>
            {product.isPlaceholder ? <Pill tone="demo">demo</Pill> : null}
            {shopUrl && product.status === 'active' ? (
              <a
                href={shopUrl}
                target="_blank"
                rel="noreferrer"
                className="text-ink-muted hover:text-ink inline-flex items-center gap-1 text-xs"
              >
                Zobacz w sklepie <ExternalLink size={12} aria-hidden />
              </a>
            ) : null}
          </div>
        }
      />

      <nav
        className="border-line mb-8 flex [scrollbar-width:none] gap-6 overflow-x-auto overflow-y-hidden border-b text-sm [&::-webkit-scrollbar]:hidden"
        aria-label="Sekcje produktu"
      >
        {TABS.map(([key, label]) => (
          <a
            key={key}
            href={`/products/${id}?tab=${key}`}
            aria-current={tab === key ? 'page' : undefined}
            className={`-mb-px border-b-2 pb-3 whitespace-nowrap ${tab === key ? 'border-ink text-ink font-medium' : 'text-ink-muted hover:text-ink border-transparent'}`}
          >
            {label}
          </a>
        ))}
      </nav>

      {tab === 'general' ? <GeneralTab product={product} /> : null}
      {tab === 'variants' ? <VariantsTab product={product} /> : null}
      {tab === 'media' ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="grid content-start gap-6">
            <Card
              title="Dodaj pliki"
              description="Zdjęcie główne jest pierwszym obrazem strony (LCP) i plakatem modelu 3D."
            >
              <MediaUploader productId={id} />
            </Card>
            <Card title={`Pliki (${product.media.length})`}>
              {product.media.length === 0 ? (
                <p className="text-ink-muted text-sm">Brak plików.</p>
              ) : (
                <ul className="grid gap-4">
                  {product.media.map((m) => (
                    <li
                      key={m.id}
                      className="border-line grid gap-4 rounded-md border p-4 md:grid-cols-[96px_1fr]"
                    >
                      <div className="bg-tile grid aspect-[4/5] place-items-center overflow-hidden rounded-sm text-xs">
                        {m.kind === 'glb' ? (
                          <span className="text-ink-muted">GLB</span>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element -- admin thumbnail
                          <img src={m.url} alt="" className="h-full w-full object-cover" />
                        )}
                      </div>
                      <div className="grid gap-3">
                        <p className="text-ink-muted flex flex-wrap gap-2 text-xs">
                          <Pill tone={m.kind === 'poster' ? 'active' : 'draft'}>
                            {KIND_PL[m.kind] ?? m.kind}
                          </Pill>
                          {m.isPlaceholder ? <Pill tone="demo">placeholder</Pill> : null}
                          {m.kind === 'glb' && m.status === 'processing' ? (
                            <Pill tone="warn">optymalizacja...</Pill>
                          ) : null}
                          {m.kind === 'glb' && m.status === 'failed' ? (
                            <Pill tone="danger">odrzucony</Pill>
                          ) : null}
                          {m.width ? `${m.width}×${m.height}px` : null}
                          {m.bytes ? ` · ${(m.bytes / 1024).toFixed(0)} kB` : null}
                        </p>
                        {m.kind === 'glb' && m.processing ? (
                          <p className="text-ink-muted text-xs">
                            Oryginał {formatTriangles(m.processing.sourceTriangles)} trójkątów (
                            {formatMb(m.processing.sourceBytes)}) → komputer{' '}
                            {formatTriangles(m.processing.high.triangles)} (
                            {formatMb(m.processing.high.bytes)}), telefon{' '}
                            {formatTriangles(m.processing.low.triangles)} (
                            {formatMb(m.processing.low.bytes)}).
                          </p>
                        ) : null}
                        {m.kind === 'glb' && m.status === 'failed' ? (
                          <p className="text-danger text-xs">
                            Model nie przeszedł optymalizacji: {modelErrorPl(m.processingError)}.
                            Popraw plik źródłowy i wgraj go ponownie.
                          </p>
                        ) : null}
                        <ActionForm
                          action={updateMedia.bind(null, id, m.id)}
                          submitLabel="Zapisz"
                          inline
                        >
                          <Field label="Opis alternatywny PL" className="min-w-48 flex-1">
                            <Input name="altPl" defaultValue={m.altPl} maxLength={300} />
                          </Field>
                          <Field label="Opis EN" className="min-w-48 flex-1">
                            <Input name="altEn" defaultValue={m.altEn} maxLength={300} />
                          </Field>
                          <Field label="Rola" className="w-40">
                            <Select name="kind" defaultValue={m.kind}>
                              {m.kind === 'glb' ? (
                                <option value="glb">Model 3D</option>
                              ) : (
                                <>
                                  <option value="poster">Zdjęcie główne</option>
                                  <option value="image">Galeria</option>
                                </>
                              )}
                            </Select>
                          </Field>
                          <Field label="Kolejność" className="w-24">
                            <Input name="position" type="number" defaultValue={m.position} />
                          </Field>
                        </ActionForm>
                        <ActionForm
                          action={deleteMedia.bind(null, id, m.id)}
                          submitLabel="Usuń plik"
                          submitVariant="danger"
                          confirmMessage="Usunąć ten plik na stałe?"
                          inline
                        >
                          {null}
                        </ActionForm>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <div className="grid content-start gap-3 lg:sticky lg:top-10">
            <p className="text-ink-muted text-xs font-medium">Podgląd 3D</p>
            {model ? (
              <ViewerClient
                src={model.url}
                lowSrc={model.lowUrl}
                posterUrl={poster?.url}
                posterAlt={poster?.altPl ?? name}
                scalesMm={[...new Set(product.variants.map((v) => v.scaleMm))].sort(
                  (a, b) => a - b,
                )}
                autoLoad
              />
            ) : (
              <div className="border-line text-ink-muted grid aspect-[4/5] place-items-center rounded-lg border border-dashed p-6 text-center text-sm">
                {modelProcessing
                  ? 'Optymalizujemy model 3D (zwykle kilka sekund)...'
                  : 'Brak modelu 3D. Wgraj plik .glb, aby zobaczyć podgląd.'}
              </div>
            )}
            {modelProcessing ? <AutoRefresh everyMs={3000} /> : null}
          </div>
        </div>
      ) : null}
      {tab === 'history' ? (
        <HistoryTab productId={id} variantIds={product.variants.map((v) => v.id)} />
      ) : null}
    </>
  );
}

async function GeneralTab({ product }: { product: AdminProduct }) {
  const [categories, printers, resins] = await Promise.all([
    adminGet<AdminCategoryRow[]>('/categories'),
    adminGet<CraftCatalog['printers']>('/printers').catch(() => []),
    adminGet<CraftCatalog['resins']>('/resins').catch(() => []),
  ]);
  return (
    <div className="grid gap-6">
      <ActionForm action={updateProduct.bind(null, product.id)} submitLabel="Zapisz zmiany">
        <ProductFields product={product} categories={categories} craft={{ printers, resins }} />
      </ActionForm>
      <Card
        title="Usuń produkt"
        description="Szkic zostanie usunięty. Produkt, który był aktywny, zostanie zarchiwizowany - zamówienia i historia cen zostają."
      >
        <ActionForm
          action={deleteProduct.bind(null, product.id)}
          submitLabel="Usuń / archiwizuj"
          submitVariant="danger"
          confirmMessage="Na pewno usunąć lub zarchiwizować ten produkt?"
          inline
        >
          {null}
        </ActionForm>
      </Card>
    </div>
  );
}

function VariantsTab({ product }: { product: AdminProduct }) {
  const id = product.id;
  return (
    <div className="grid gap-6">
      {product.variants.length === 0 ? (
        <p className="text-ink-muted text-sm">
          Produkt nie ma jeszcze wariantów - dodaj pierwszy poniżej.
        </p>
      ) : null}
      {product.variants.map((v) => (
        <Card
          key={v.id}
          title={v.sku}
          description={`${v.scaleMm} mm · ${v.finish === 'painted' ? 'malowana' : 'surowa żywica'}`}
          actions={
            <span className="tabular text-sm">
              Stan: <strong>{v.onHand}</strong>{' '}
              <span className="text-ink-muted">
                · rez. {v.reserved} · dostępne {v.onHand - v.reserved}
              </span>
            </span>
          }
        >
          <div className="grid gap-6 xl:grid-cols-3">
            <div className="grid content-start gap-2">
              <p className="text-xs font-medium">Wariant</p>
              <ActionForm
                action={updateVariant.bind(null, id, v.id)}
                submitLabel="Zapisz"
                className="grid gap-3"
              >
                <Field label="SKU">
                  <Input name="sku" defaultValue={v.sku} required />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Skala">
                    <Select name="scaleMm" defaultValue={String(v.scaleMm)}>
                      {[28, 32, 54, 75].map((s) => (
                        <option key={s} value={s}>
                          {s} mm
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Wykończenie">
                    <Select name="finish" defaultValue={v.finish}>
                      <option value="unpainted">Surowa żywica</option>
                      <option value="painted">Malowana</option>
                    </Select>
                  </Field>
                </div>
                <input type="hidden" name="position" value={v.position} />
                <input type="hidden" name="taxClass" value={v.taxClass} />
              </ActionForm>
            </div>
            <div className="grid content-start gap-2">
              <p className="text-xs font-medium">Ceny brutto (z VAT)</p>
              <ActionForm
                action={setPrices.bind(null, id, v.id)}
                submitLabel="Zapisz ceny"
                className="grid gap-3"
              >
                {(['PLN', 'EUR', 'USD'] as const).map((c) => (
                  <div key={c} className="grid grid-cols-[48px_1fr_1fr] items-end gap-2">
                    <span className="text-ink-muted pb-2.5 font-mono text-xs">{c}</span>
                    <Field label="Cena">
                      <Input
                        name={`${c}.amount`}
                        inputMode="decimal"
                        placeholder="—"
                        defaultValue={formatMoneyInput(v.prices[c]?.amountMinor)}
                      />
                    </Field>
                    <Field label="Przekreślona">
                      <Input
                        name={`${c}.compareAt`}
                        inputMode="decimal"
                        placeholder="—"
                        defaultValue={formatMoneyInput(v.prices[c]?.compareAtMinor)}
                      />
                    </Field>
                  </div>
                ))}
                <p className="text-ink-muted text-xs">
                  Puste pole = brak sprzedaży w tej walucie. Obniżka pokaże najniższą cenę z 30 dni
                  (Omnibus).
                </p>
              </ActionForm>
            </div>
            <div className="grid content-start gap-2">
              <p className="text-xs font-medium">Zmiana stanu</p>
              <ActionForm
                action={adjustStock.bind(null, id, v.id)}
                submitLabel="Zmień stan"
                resetOnSuccess
                className="grid gap-3"
              >
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Ilość (+/-)">
                    <Input name="delta" type="number" required placeholder="+10" />
                  </Field>
                  <Field label="Powód">
                    <Select name="reason">
                      {STOCK_REASON_CODES.map((r) => (
                        <option key={r} value={r}>
                          {REASON_PL[r]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Field label="Notatka">
                  <Input name="note" maxLength={500} />
                </Field>
              </ActionForm>
              <ActionForm
                action={deleteVariant.bind(null, id, v.id)}
                submitLabel="Usuń wariant"
                submitVariant="danger"
                confirmMessage={`Usunąć wariant ${v.sku}?`}
                inline
              >
                {null}
              </ActionForm>
            </div>
          </div>
        </Card>
      ))}
      <Card
        title="Dodaj wariant"
        description="Każda kombinacja skali i wykończenia to osobny SKU ze swoją ceną i stanem."
      >
        <ActionForm
          action={createVariant.bind(null, id)}
          submitLabel="Dodaj wariant"
          resetOnSuccess
          inline
        >
          <Field label="SKU" className="w-56">
            <Input name="sku" required placeholder={`${product.key.toUpperCase()}-32-U`} />
          </Field>
          <Field label="Skala" className="w-28">
            <Select name="scaleMm" defaultValue="32">
              {[28, 32, 54, 75].map((s) => (
                <option key={s} value={s}>
                  {s} mm
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Wykończenie" className="w-40">
            <Select name="finish">
              <option value="unpainted">Surowa żywica</option>
              <option value="painted">Malowana</option>
            </Select>
          </Field>
          <input type="hidden" name="position" value={product.variants.length} />
        </ActionForm>
      </Card>
    </div>
  );
}

async function HistoryTab({ productId, variantIds }: { productId: string; variantIds: string[] }) {
  const [own, ...perVariant] = await Promise.all([
    adminGet<{ items: AuditItem[] }>(`/audit?entity=product&entityId=${productId}&limit=100`),
    ...variantIds.map((v) =>
      adminGet<{ items: AuditItem[] }>(`/audit?entity=variant&entityId=${v}&limit=50`),
    ),
  ]);
  const items = [...own.items, ...perVariant.flatMap((r) => r.items)].sort((a, b) => b.id - a.id);
  return items.length === 0 ? (
    <p className="text-ink-muted text-sm">Brak zmian.</p>
  ) : (
    <Table>
      <thead>
        <tr>
          <Th>Kiedy</Th>
          <Th>Kto</Th>
          <Th>Zmiana</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((i) => (
          <tr key={i.id}>
            <Td className="text-ink-muted whitespace-nowrap">
              {new Date(i.at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })}
            </Td>
            <Td>{i.actorId}</Td>
            <Td className="font-mono text-xs">{i.action}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
