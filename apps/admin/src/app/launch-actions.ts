'use server';

import { parseMoneyInput } from '@3dmini/contracts';
import { revalidatePath } from 'next/cache';
import { type ActionState, bool, fail, int, str, toActionState } from '../lib/action-state';
import { adminSend, adminSendText, adminUpstream } from '../lib/api';

const ID = /^[0-9a-f-]{36}$/;
const idOrNew = (v: string) => (ID.test(v) ? v : 'new');
const money = (fd: FormData, key: string) => parseMoneyInput(str(fd, key));

/** Server Actions for the launch-completion back office (ADR-0026); the api audits every call. */

export async function resolveTask(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'taskId');
  if (!ID.test(id)) return fail('Brak zadania.');
  const r = await adminSend('POST', `/tasks/${id}/resolve`);
  revalidatePath('/tasks');
  revalidatePath('/');
  return toActionState(r, 'Zadanie zamknięte.');
}

export async function saveCannedReply(_: ActionState, fd: FormData): Promise<ActionState> {
  const r = await adminSend('PUT', `/canned-replies/${idOrNew(str(fd, 'id'))}`, {
    title: str(fd, 'title'),
    body: str(fd, 'body'),
  });
  revalidatePath('/tickets', 'layout');
  return toActionState(r, 'Odpowiedź zapisana.');
}

export async function deleteCannedReply(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'id');
  if (!ID.test(id)) return fail('Brak odpowiedzi.');
  const r = await adminSend('DELETE', `/canned-replies/${id}`);
  revalidatePath('/tickets', 'layout');
  return toActionState(r, 'Usunięto.');
}

export async function savePrinter(_: ActionState, fd: FormData): Promise<ActionState> {
  const r = await adminSend('PUT', `/printers/${idOrNew(str(fd, 'id'))}`, {
    name: str(fd, 'name'),
    model: str(fd, 'model'),
    technology: str(fd, 'technology') || 'msla',
    resolutionUm: int(fd, 'resolutionUm', 50),
    url: str(fd, 'url'),
    active: bool(fd, 'active'),
  });
  revalidatePath('/production', 'layout');
  return toActionState(r, 'Drukarka zapisana.');
}

export async function saveResin(_: ActionState, fd: FormData): Promise<ActionState> {
  const price = money(fd, 'price');
  if (price === null) return fail('Podaj cenę za litr, np. 129,00.');
  const r = await adminSend('PUT', `/resins/${idOrNew(str(fd, 'id'))}`, {
    brand: str(fd, 'brand'),
    name: str(fd, 'name'),
    color: str(fd, 'color'),
    kind: str(fd, 'kind') || 'standard',
    pricePerLiterMinor: price,
    stockMl: int(fd, 'stockMl', 0),
    lowStockMl: int(fd, 'lowStockMl', 500),
    supplier: str(fd, 'supplier'),
    buyUrl: str(fd, 'buyUrl'),
    active: bool(fd, 'active'),
  });
  revalidatePath('/production', 'layout');
  return toActionState(r, 'Żywica zapisana.');
}

export async function createPrintJob(_: ActionState, fd: FormData): Promise<ActionState> {
  const lineIds = fd
    .getAll('lineIds')
    .filter((v): v is string => typeof v === 'string' && ID.test(v));
  if (lineIds.length === 0) return fail('Zaznacz pozycje do druku.');
  const printerId = str(fd, 'printerId');
  const resinId = str(fd, 'resinId');
  const r = await adminSend('POST', '/print-jobs', {
    lineIds,
    printerId: ID.test(printerId) ? printerId : null,
    resinId: ID.test(resinId) ? resinId : null,
    resinMl: int(fd, 'resinMl', 0),
  });
  revalidatePath('/production', 'layout');
  return toActionState(r, 'Zlecenie druku utworzone.');
}

export async function movePrintJob(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'jobId');
  if (!ID.test(id)) return fail('Brak zlecenia.');
  const reason = str(fd, 'failureReason');
  const r = await adminSend('POST', `/print-jobs/${id}/move`, {
    to: str(fd, 'to'),
    ...(reason ? { failureReason: reason } : {}),
  });
  revalidatePath('/production', 'layout');
  revalidatePath('/orders', 'layout');
  return toActionState(r, 'Status zlecenia zmieniony.');
}

export async function savePackaging(_: ActionState, fd: FormData): Promise<ActionState> {
  const r = await adminSend('PUT', `/packaging/${idOrNew(str(fd, 'id'))}`, {
    name: str(fd, 'name'),
    material: str(fd, 'material'),
    weightGrams: int(fd, 'weightGrams', 0),
    supplier: str(fd, 'supplier'),
    docRef: str(fd, 'docRef'),
    buyUrl: str(fd, 'buyUrl'),
    active: bool(fd, 'active'),
  });
  revalidatePath('/packaging');
  return toActionState(r, 'Opakowanie zapisane.');
}

export async function saveEpr(_: ActionState, fd: FormData): Promise<ActionState> {
  const r = await adminSend('PUT', '/epr', {
    countryCode: str(fd, 'countryCode').toUpperCase(),
    registry: str(fd, 'registry'),
    registrationNumber: str(fd, 'registrationNumber'),
    scheme: str(fd, 'scheme'),
    reportingPeriod: str(fd, 'reportingPeriod') || 'yearly',
    validUntil: str(fd, 'validUntil') || null,
  });
  revalidatePath('/packaging');
  return toActionState(r, 'Rejestracja zapisana.');
}

export async function deleteEpr(_: ActionState, fd: FormData): Promise<ActionState> {
  const c = str(fd, 'countryCode');
  if (!/^[A-Z]{2}$/.test(c)) return fail('Brak kraju.');
  const r = await adminSend('DELETE', `/epr/${c}`);
  revalidatePath('/packaging');
  return toActionState(r, 'Usunięto.');
}

export async function packOut(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'orderId');
  if (!ID.test(id)) return fail('Brak zamówienia.');
  const items = fd
    .getAll('item')
    .filter((v): v is string => typeof v === 'string' && ID.test(v))
    .map((itemId) => ({ id: itemId, quantity: Math.max(1, int(fd, `qty-${itemId}`, 1)) }));
  const r = await adminSend('POST', `/orders/${id}/pack-out`, {
    weightGrams: int(fd, 'weightGrams', 0),
    items,
  });
  revalidatePath(`/orders/${id}`);
  return toActionState(r, 'Paczka spakowana, etykieta utworzona.');
}

export async function uploadPackoutPhoto(_: ActionState, fd: FormData): Promise<ActionState> {
  const shipmentId = str(fd, 'shipmentId');
  const orderId = str(fd, 'orderId');
  const file = fd.get('photo');
  if (!ID.test(shipmentId) || !(file instanceof File) || file.size === 0)
    return fail('Wybierz zdjęcie paczki.');
  if (file.size > 12 * 1024 * 1024) return fail('Zdjęcie jest za duże (max 12 MB).');
  const body = new FormData();
  body.set('file', file);
  const res = await adminUpstream(`/v1/admin/shipments/${shipmentId}/photos`, {
    method: 'POST',
    body,
  });
  if (ID.test(orderId)) revalidatePath(`/orders/${orderId}`);
  return res.ok
    ? { ok: true, message: 'Zdjęcie zapisane.' }
    : fail('Nie udało się zapisać zdjęcia.');
}

async function fileOrText(fd: FormData, fileKey: string, textKey: string): Promise<string> {
  const file = fd.get(fileKey);
  if (file instanceof File && file.size > 0) return file.text();
  return str(fd, textKey);
}

export async function importPayout(_: ActionState, fd: FormData): Promise<ActionState> {
  const csv = await fileOrText(fd, 'file', 'csv');
  if (csv.length < 10) return fail('Wklej lub wybierz plik CSV.');
  const fee = money(fd, 'fee') ?? 0;
  const q = new URLSearchParams({
    provider: str(fd, 'provider') || 'stripe',
    reference: str(fd, 'reference'),
    paidOn: str(fd, 'paidOn'),
    feeMinor: String(fee),
  });
  const r = await adminSendText<{ rows: number; matched: number; mismatches: unknown[] }>(
    'POST',
    `/payouts?${q.toString()}`,
    csv,
  );
  revalidatePath('/reconciliation');
  revalidatePath('/tasks');
  if (r.ok && r.data)
    return {
      ok: true,
      message: `Zaimportowano ${r.data.rows} wierszy: zgodne ${r.data.matched}, do sprawdzenia ${r.data.mismatches.length}.`,
    };
  return toActionState(r, '');
}

export async function saveCostEntry(_: ActionState, fd: FormData): Promise<ActionState> {
  const amount = money(fd, 'amount');
  if (amount === null) return fail('Podaj kwotę, np. 31,50.');
  const r = await adminSend('PUT', '/cost-entries', {
    month: str(fd, 'month'),
    service: str(fd, 'service'),
    amountMinor: amount,
    currency: str(fd, 'currency') || 'EUR',
    note: str(fd, 'note'),
  });
  revalidatePath('/cost-dashboard');
  return toActionState(r, 'Koszt zapisany.');
}

export async function deleteCostEntry(_: ActionState, fd: FormData): Promise<ActionState> {
  const month = str(fd, 'month');
  const service = str(fd, 'service');
  const r = await adminSend('DELETE', `/cost-entries/${month}/${encodeURIComponent(service)}`);
  revalidatePath('/cost-dashboard');
  return toActionState(r, 'Usunięto.');
}

export async function releaseWaitlist(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'productId');
  if (!ID.test(id)) return fail('Brak produktu.');
  const r = await adminSend('POST', `/stock-alerts/${id}/release`);
  revalidatePath('/stock-alerts');
  return toActionState(r, 'Powiadomienia zlecone - worker wyśle e-maile w ciągu minuty.');
}

export interface ImportReport extends ActionState {
  report?: {
    dryRun: boolean;
    rows: number;
    errors: { row: number; message: string }[];
    plan: {
      productsCreated: number;
      productsUpdated: number;
      variantsCreated: number;
      variantsUpdated: number;
    };
  };
}

export async function importProducts(_: ImportReport, fd: FormData): Promise<ImportReport> {
  const csv = await fileOrText(fd, 'file', 'csv');
  if (csv.length < 10) return fail('Wybierz plik CSV.');
  const dryRun = str(fd, 'mode') !== 'write';
  const r = await adminSendText<NonNullable<ImportReport['report']>>(
    'POST',
    `/products/import?dryRun=${dryRun ? '1' : '0'}`,
    csv,
  );
  revalidatePath('/products', 'layout');
  if (!r.ok || !r.data) return toActionState(r, '');
  const report = r.data;
  if (report.errors.length)
    return {
      ok: false,
      message: `Błędy w ${report.errors.length} wierszach - nic nie zapisano.`,
      report,
    };
  return {
    ok: true,
    message: report.dryRun
      ? 'Sprawdzono - plik jest poprawny. Wybierz „Zapisz zmiany”, aby zaimportować.'
      : 'Zaimportowano.',
    report,
  };
}
