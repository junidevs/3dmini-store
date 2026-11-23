import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ActionForm } from '../../../components/action-form';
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
import { packOut, uploadPackoutPhoto } from '../../launch-actions';
import { AdminApiError, adminGet } from '../../../lib/api';
import {
  LINE_STATUS_PL,
  ORDER_STATUS_PL,
  PAYMENT_PL,
  dt,
  pln,
  statusTone,
} from '../../../lib/format';
import {
  cancelOrder,
  createShipment,
  refundOrder,
  shipmentStep,
  transitionLine,
} from '../../ops-actions';

export const metadata = { title: 'Zamówienie' };

interface OrderDetail {
  id: string;
  number: string;
  email: string;
  phone: string | null;
  status: string;
  createdAt: string;
  currency: string;
  locale: string;
  taxRegime: string;
  couponCode: string | null;
  consents: { terms?: boolean; marketing?: boolean } | null;
  totals: {
    subtotalMinor: number;
    discountMinor: number;
    shippingMinor: number;
    codFeeMinor: number;
    vatMinor: number;
    totalMinor: number;
  };
  shipping: {
    method: { pl: string };
    pickupPoint: string | null;
    address: {
      name: string;
      line1: string;
      line2?: string;
      city: string;
      postalCode: string;
      countryCode: string;
    };
    etaFrom: string | null;
    etaTo: string | null;
  };
  billing: { company?: string; nip?: string } | null;
  paymentMethod: string;
  lines: {
    id: string;
    name: string;
    sku: string;
    scaleMm: number;
    finish: string;
    quantity: number;
    totalMinor: number;
    status: string;
    editionNumber: number | null;
    next: string[];
    events: {
      id: string;
      fromStatus: string | null;
      toStatus: string;
      actor: string;
      note: string | null;
      at: string;
    }[];
  }[];
  payments: {
    id: string;
    provider: string;
    method: string;
    status: string;
    amountMinor: number;
    createdAt: string;
    providerRef: string | null;
  }[];
  refunds: { id: string; amountMinor: number; reason: string; status: string; createdAt: string }[];
  shipmentsDetail: {
    id: string;
    carrier: string;
    trackingNumber: string | null;
    status: string;
    weightGrams: number;
    packoutPhotos: string[];
    insuredValueMinor: number | null;
    packaging: { materials?: Record<string, number> } | null;
    shippedAt: string | null;
    deliveredAt: string | null;
    createdAt: string;
  }[];
  withdrawals: { id: string; statementAt: string; status: string }[];
  claimsDetail: { id: string; kind: string; status: string; createdAt: string }[];
  refundableMinor: number;
  can: { cancel: boolean };
}

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let o: OrderDetail;
  const packagingItems = await adminGet<
    { id: string; name: string; material: string; weightGrams: number; active: boolean }[]
  >('/packaging').catch(() => []);
  try {
    o = await adminGet<OrderDetail>(`/orders/${id}`);
  } catch (e) {
    if (e instanceof AdminApiError && e.status === 404) notFound();
    throw e;
  }
  const a = o.shipping.address;
  const shippable = o.lines.some((l) => ['ready_to_ship', 'packing'].includes(l.status));
  return (
    <>
      <PageHeader
        back={{ href: '/orders', label: 'Zamówienia' }}
        title={`Zamówienie ${o.number}`}
        description={`Złożone ${dt(o.createdAt)} · ${o.email} · język ${o.locale.toUpperCase()} · VAT: ${o.taxRegime}`}
        actions={
          <>
            <Pill tone={statusTone(o.status)}>{ORDER_STATUS_PL[o.status] ?? o.status}</Pill>
            <a
              href={`/orders/${o.id}/packing-slip`}
              target="_blank"
              rel="noreferrer"
              className="border-line hover:bg-tile rounded-pill inline-flex h-8 items-center border px-3 text-xs"
            >
              List pakowy
            </a>
            {o.can.cancel ? (
              <ActionForm
                action={cancelOrder}
                inline
                submitLabel="Anuluj zamówienie"
                submitVariant="danger"
                confirmMessage="Anulować całe zamówienie? Rezerwacje wrócą na stan, opłacone kwoty trzeba zwrócić."
              >
                <input type="hidden" name="orderId" value={o.id} />
              </ActionForm>
            ) : null}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="grid content-start gap-6">
          <Card
            title="Pozycje"
            description="Każda pozycja ma własny status. Dozwolone przejścia wynikają z maszyny stanów."
          >
            <div className="grid gap-4">
              {o.lines.map((l) => (
                <div key={l.id} className="border-line grid gap-3 rounded-sm border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">
                        {l.name} · {l.scaleMm} mm · {l.finish === 'painted' ? 'malowana' : 'surowa'}
                      </p>
                      <p className="text-ink-muted font-mono text-xs">
                        {l.sku} · ×{l.quantity} · {pln(l.totalMinor, o.currency)}
                        {l.editionNumber ? ` · egz. nr ${l.editionNumber}` : ''}
                      </p>
                    </div>
                    <Pill tone={statusTone(l.status)}>{LINE_STATUS_PL[l.status] ?? l.status}</Pill>
                  </div>
                  {l.next.length ? (
                    <ActionForm action={transitionLine} inline submitLabel="Zmień status">
                      <input type="hidden" name="lineId" value={l.id} />
                      <Select
                        name="to"
                        defaultValue={l.next[0]}
                        className="w-52"
                        aria-label="Nowy status"
                      >
                        {l.next.map((s) => (
                          <option key={s} value={s}>
                            → {LINE_STATUS_PL[s] ?? s}
                          </option>
                        ))}
                      </Select>
                      <Input
                        name="note"
                        placeholder="Notatka (opcjonalnie)"
                        className="w-64"
                        maxLength={500}
                      />
                    </ActionForm>
                  ) : null}
                  {l.events.length ? (
                    <details className="text-xs">
                      <summary className="text-ink-muted cursor-pointer">
                        Historia ({l.events.length})
                      </summary>
                      <ol className="mt-2 grid gap-1">
                        {l.events.map((e) => (
                          <li key={e.id} className="text-ink-muted">
                            <span className="tabular">{dt(e.at)}</span> ·{' '}
                            {e.fromStatus
                              ? `${LINE_STATUS_PL[e.fromStatus] ?? e.fromStatus} → `
                              : ''}
                            <span className="text-ink">
                              {LINE_STATUS_PL[e.toStatus] ?? e.toStatus}
                            </span>{' '}
                            · {e.actor}
                            {e.note ? ` · „${e.note}”` : ''}
                          </li>
                        ))}
                      </ol>
                    </details>
                  ) : null}
                </div>
              ))}
            </div>
          </Card>

          <Card
            title="Wysyłka"
            description="Wybierz opakowania z katalogu - waga materiałów trafia do raportu EPR. Każda paczka jest ubezpieczona na wartość zamówienia. Lokalnie etykiety generuje symulator Furgonetki."
          >
            {o.shipmentsDetail.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Przewoźnik</Th>
                    <Th>Numer</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Waga</Th>
                    <Th>Akcja</Th>
                  </tr>
                </thead>
                <tbody>
                  {o.shipmentsDetail.map((s) => (
                    <tr key={s.id}>
                      <Td className="uppercase">{s.carrier}</Td>
                      <Td className="font-mono text-xs">{s.trackingNumber ?? '—'}</Td>
                      <Td>{s.status}</Td>
                      <Td className="text-right">
                        {s.weightGrams} g
                        {s.packaging?.materials ? (
                          <span className="text-ink-muted block text-[11px]">
                            {Object.entries(s.packaging.materials)
                              .map(([m, g]) => `${m} ${g} g`)
                              .join(', ')}
                          </span>
                        ) : null}
                      </Td>
                      <Td>
                        {s.status === 'label_created' ? (
                          <ActionForm action={shipmentStep} inline submitLabel="Nadaj">
                            <input type="hidden" name="shipmentId" value={s.id} />
                            <input type="hidden" name="step" value="ship" />
                          </ActionForm>
                        ) : s.status === 'shipped' ? (
                          <ActionForm action={shipmentStep} inline submitLabel="Doręczono">
                            <input type="hidden" name="shipmentId" value={s.id} />
                            <input type="hidden" name="step" value="deliver" />
                          </ActionForm>
                        ) : (
                          <span className="text-ink-muted text-xs">{dt(s.deliveredAt)}</span>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : null}
            {o.shipmentsDetail.map((s) => (
              <div key={`photos-${s.id}`} className="border-line mt-4 grid gap-2 border-t pt-4">
                <p className="text-ink-muted text-xs">
                  Zdjęcia z pakowania {s.trackingNumber ?? ''} ({s.packoutPhotos.length}/6) - dowód
                  przy reklamacjach.
                  {s.insuredValueMinor
                    ? ` Ubezpieczenie: ${pln(s.insuredValueMinor, o.currency)}.`
                    : ''}
                </p>
                {s.packoutPhotos.length ? (
                  <ul className="flex flex-wrap gap-2">
                    {s.packoutPhotos.map((key) => (
                      <li key={key}>
                        <a href={`/api/files/${key}`} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element -- private evidence via proxy */}
                          <img
                            src={`/api/files/${key}`}
                            alt="Zdjęcie paczki"
                            className="border-line h-20 w-20 rounded-sm border object-cover"
                          />
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {s.packoutPhotos.length < 6 ? (
                  <ActionForm
                    action={uploadPackoutPhoto}
                    inline
                    submitLabel="Dodaj zdjęcie"
                    resetOnSuccess
                  >
                    <input type="hidden" name="shipmentId" value={s.id} />
                    <input type="hidden" name="orderId" value={o.id} />
                    <Input
                      name="photo"
                      type="file"
                      accept="image/*"
                      capture="environment"
                      required
                      className="w-64 py-1.5"
                    />
                  </ActionForm>
                ) : null}
              </div>
            ))}
            {shippable || o.shipmentsDetail.length === 0 ? (
              <div className="border-line mt-4 grid gap-3 border-t pt-4">
                {packagingItems.some((i) => i.active) ? (
                  <ActionForm action={packOut} submitLabel="Spakuj i utwórz etykietę">
                    <input type="hidden" name="orderId" value={o.id} />
                    <fieldset className="grid gap-1.5 text-sm">
                      <legend className="text-ink-muted mb-1 text-xs font-medium">
                        Opakowania
                      </legend>
                      {packagingItems
                        .filter((i) => i.active)
                        .map((i) => (
                          <div key={i.id} className="flex items-center gap-3">
                            <label className="flex flex-1 items-center gap-2">
                              <input
                                type="checkbox"
                                name="item"
                                value={i.id}
                                className="accent-[var(--color-accent)]"
                              />
                              {i.name}
                              <span className="text-ink-muted text-xs">
                                {i.material} · {i.weightGrams} g
                              </span>
                            </label>
                            <Input
                              name={`qty-${i.id}`}
                              type="number"
                              min={1}
                              max={20}
                              defaultValue={1}
                              aria-label={`Ilość: ${i.name}`}
                              className="h-8 w-16"
                            />
                          </div>
                        ))}
                    </fieldset>
                    <Field label="Waga paczki (g)" className="w-40">
                      <Input
                        name="weightGrams"
                        type="number"
                        min={1}
                        max={30000}
                        defaultValue={250}
                        required
                      />
                    </Field>
                  </ActionForm>
                ) : (
                  <ActionForm action={createShipment} inline submitLabel="Utwórz etykietę">
                    <input type="hidden" name="orderId" value={o.id} />
                    <Field label="Waga (g)">
                      <Input
                        name="weightGrams"
                        type="number"
                        min={1}
                        max={30000}
                        defaultValue={250}
                        className="w-28"
                      />
                    </Field>
                    <Field label="Opakowanie (EPR) materiał:gramy" className="w-72">
                      <Input name="packaging" placeholder="paper:120, plastic:8" />
                    </Field>
                  </ActionForm>
                )}
              </div>
            ) : null}
          </Card>

          <Card title="Płatności i zwroty">
            <Table>
              <thead>
                <tr>
                  <Th>Data</Th>
                  <Th>Rodzaj</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Kwota</Th>
                </tr>
              </thead>
              <tbody>
                {o.payments.map((p) => (
                  <tr key={p.id}>
                    <Td className="text-ink-muted">{dt(p.createdAt)}</Td>
                    <Td>
                      {PAYMENT_PL[p.method] ?? p.method}{' '}
                      <span className="text-ink-muted text-xs">({p.provider})</span>
                    </Td>
                    <Td>
                      <Pill tone={statusTone(p.status === 'succeeded' ? 'paid' : p.status)}>
                        {p.status}
                      </Pill>
                    </Td>
                    <Td className="text-right">{pln(p.amountMinor, o.currency)}</Td>
                  </tr>
                ))}
                {o.refunds.map((r) => (
                  <tr key={r.id}>
                    <Td className="text-ink-muted">{dt(r.createdAt)}</Td>
                    <Td>Zwrot · {r.reason}</Td>
                    <Td>{r.status}</Td>
                    <Td className="text-right">−{pln(r.amountMinor, o.currency)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {o.refundableMinor > 0 ? (
              <div className="mt-4">
                <ActionForm
                  action={refundOrder}
                  inline
                  submitLabel="Zwróć środki"
                  submitVariant="danger"
                  confirmMessage="Zlecić zwrot środków? Tej operacji nie można cofnąć."
                >
                  <input type="hidden" name="orderId" value={o.id} />
                  <Field label={`Kwota (max ${pln(o.refundableMinor, o.currency)})`}>
                    <Input
                      name="amount"
                      inputMode="decimal"
                      placeholder="0,00"
                      className="w-36"
                      required
                    />
                  </Field>
                  <Field label="Powód" className="w-72">
                    <Input
                      name="reason"
                      required
                      minLength={3}
                      maxLength={300}
                      placeholder="np. odstąpienie od umowy"
                    />
                  </Field>
                </ActionForm>
              </div>
            ) : null}
          </Card>
        </div>

        <aside className="grid content-start gap-6">
          <Card title="Podsumowanie">
            <dl className="tabular grid grid-cols-[1fr_auto] gap-y-1.5 text-sm">
              <dt className="text-ink-muted">Produkty</dt>
              <dd>{pln(o.totals.subtotalMinor, o.currency)}</dd>
              {o.totals.discountMinor ? (
                <>
                  <dt className="text-ink-muted">
                    Rabat {o.couponCode ? `(${o.couponCode})` : ''}
                  </dt>
                  <dd>−{pln(o.totals.discountMinor, o.currency)}</dd>
                </>
              ) : null}
              <dt className="text-ink-muted">Dostawa</dt>
              <dd>{pln(o.totals.shippingMinor, o.currency)}</dd>
              {o.totals.codFeeMinor ? (
                <>
                  <dt className="text-ink-muted">Pobranie</dt>
                  <dd>{pln(o.totals.codFeeMinor, o.currency)}</dd>
                </>
              ) : null}
              <dt className="font-medium">Razem</dt>
              <dd className="font-medium">{pln(o.totals.totalMinor, o.currency)}</dd>
              <dt className="text-ink-muted text-xs">w tym VAT</dt>
              <dd className="text-ink-muted text-xs">{pln(o.totals.vatMinor, o.currency)}</dd>
            </dl>
          </Card>
          <Card title="Klient i dostawa">
            <div className="grid gap-3 text-sm">
              <p>
                {a.name}
                <br />
                {a.line1}
                {a.line2 ? `, ${a.line2}` : ''}
                <br />
                {a.postalCode} {a.city}, {a.countryCode}
              </p>
              <p className="text-ink-muted">
                {o.email}
                {o.phone ? ` · ${o.phone}` : ''}
              </p>
              <p>
                {o.shipping.method.pl}
                {o.shipping.pickupPoint ? ` · punkt ${o.shipping.pickupPoint}` : ''}
              </p>
              <p className="text-ink-muted">
                ETA:{' '}
                {o.shipping.etaFrom
                  ? `${dt(o.shipping.etaFrom, false)} – ${dt(o.shipping.etaTo, false)}`
                  : '—'}
              </p>
              {o.billing?.company ? (
                <p>
                  Faktura: {o.billing.company} · NIP {o.billing.nip}
                </p>
              ) : null}
              <p className="text-ink-muted text-xs">
                Zgoda marketingowa: {o.consents?.marketing ? 'tak' : 'nie'}
              </p>
            </div>
          </Card>
          {o.withdrawals.length || o.claimsDetail.length ? (
            <Card title="Zwroty i reklamacje">
              <ul className="grid gap-2 text-sm">
                {o.withdrawals.map((w) => (
                  <li key={w.id}>
                    Odstąpienie · {dt(w.statementAt)} · {w.status}
                  </li>
                ))}
                {o.claimsDetail.map((c) => (
                  <li key={c.id}>
                    Reklamacja ({c.kind}) · {dt(c.createdAt)} · {c.status}
                  </li>
                ))}
              </ul>
              <a href="/returns" className="mt-3 inline-block text-sm underline underline-offset-4">
                Przejdź do zwrotów →
              </a>
            </Card>
          ) : null}
        </aside>
      </div>
    </>
  );
}
