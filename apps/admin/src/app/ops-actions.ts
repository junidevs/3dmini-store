'use server';

import { parseMoneyInput, warsawLocalToIso } from '@3dmini/contracts';
import { revalidatePath } from 'next/cache';
import { type ActionState, bool, fail, int, str, toActionState } from '../lib/action-state';
import { adminSend } from '../lib/api';

const ID = /^[0-9a-f-]{36}$/;

/** Server Actions for the operations back office; every call is audited by the api. */

export async function transitionLine(_: ActionState, fd: FormData): Promise<ActionState> {
  const lineId = str(fd, 'lineId');
  const to = str(fd, 'to');
  if (!ID.test(lineId) || !to) return fail('Brak pozycji lub statusu.');
  const r = await adminSend('POST', `/order-lines/${lineId}/transition`, {
    to,
    ...(str(fd, 'note') ? { note: str(fd, 'note') } : {}),
  });
  revalidatePath('/orders', 'layout');
  revalidatePath('/production');
  return toActionState(r, 'Status zmieniony.');
}

export async function cancelOrder(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'orderId');
  if (!ID.test(id)) return fail('Brak zamówienia.');
  const r = await adminSend('POST', `/orders/${id}/cancel`);
  revalidatePath(`/orders/${id}`);
  return toActionState(r, 'Zamówienie anulowane.');
}

export async function createShipment(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'orderId');
  if (!ID.test(id)) return fail('Brak zamówienia.');
  const r = await adminSend('POST', `/orders/${id}/shipments`, {
    weightGrams: int(fd, 'weightGrams', 0),
    ...(str(fd, 'packaging') ? { packaging: str(fd, 'packaging') } : {}),
  });
  revalidatePath(`/orders/${id}`);
  return toActionState(r, 'Etykieta utworzona (symulator Furgonetki).');
}

export async function shipmentStep(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'shipmentId');
  const step = str(fd, 'step') === 'deliver' ? 'deliver' : 'ship';
  if (!ID.test(id)) return fail('Brak przesyłki.');
  const r = await adminSend('POST', `/shipments/${id}/${step}`);
  revalidatePath('/orders', 'layout');
  return toActionState(r, step === 'ship' ? 'Przesyłka nadana.' : 'Oznaczono jako doręczoną.');
}

export async function refundOrder(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'orderId');
  if (!ID.test(id)) return fail('Brak zamówienia.');
  const amount = parseMoneyInput(str(fd, 'amount'));
  if (amount === null || amount <= 0) return fail('Podaj kwotę zwrotu, np. 49,99.');
  const r = await adminSend('POST', `/orders/${id}/refunds`, {
    amountMinor: amount,
    reason: str(fd, 'reason'),
  });
  revalidatePath(`/orders/${id}`);
  return toActionState(r, 'Zwrot środków zlecony.');
}

export async function receiveWithdrawal(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'withdrawalId');
  if (!ID.test(id)) return fail('Brak zgłoszenia.');
  const r = await adminSend('POST', `/withdrawals/${id}/received`);
  revalidatePath('/returns');
  return toActionState(r, 'Zwrot przyjęty, stan magazynu uzupełniony.');
}

export async function decideClaim(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'claimId');
  if (!ID.test(id)) return fail('Brak reklamacji.');
  const r = await adminSend('POST', `/claims/${id}/decision`, {
    decision: str(fd, 'decision') === 'rejected' ? 'rejected' : 'approved',
    resolution: str(fd, 'resolution'),
  });
  revalidatePath('/returns');
  return toActionState(r, 'Decyzja zapisana, klient dostanie e-mail.');
}

export async function replyTicket(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'ticketId');
  if (!ID.test(id)) return fail('Brak zgłoszenia.');
  const r = await adminSend('POST', `/tickets/${id}/replies`, {
    body: str(fd, 'body'),
    status: str(fd, 'status') || 'pending',
  });
  revalidatePath(`/tickets/${id}`);
  revalidatePath('/tickets');
  return toActionState(r, 'Odpowiedź wysłana.');
}

export async function saveCoupon(_: ActionState, fd: FormData): Promise<ActionState> {
  const kind = str(fd, 'kind') === 'fixed' ? 'fixed' : 'percent';
  const value = kind === 'fixed' ? parseMoneyInput(str(fd, 'value')) : int(fd, 'value', 0);
  if (value === null || value <= 0) return fail('Podaj wartość rabatu.');
  const min = str(fd, 'minSubtotal') ? parseMoneyInput(str(fd, 'minSubtotal')) : null;
  const limit = int(fd, 'usageLimit', 0);
  const r = await adminSend('PUT', '/coupons', {
    code: str(fd, 'code'),
    kind,
    value,
    currency: kind === 'fixed' ? 'PLN' : null,
    minSubtotalMinor: min,
    startsAt: warsawLocalToIso(str(fd, 'startsAt')),
    endsAt: warsawLocalToIso(str(fd, 'endsAt')),
    usageLimit: limit > 0 ? limit : null,
    active: bool(fd, 'active'),
    description: str(fd, 'description'),
  });
  revalidatePath('/coupons');
  return toActionState(r, 'Kupon zapisany.');
}

export async function saveCost(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'variantId');
  if (!ID.test(id)) return fail('Brak wariantu.');
  const m = (k: string) => parseMoneyInput(str(fd, k) || '0') ?? 0;
  const r = await adminSend('PUT', `/variants/${id}/cost`, {
    resinMl: int(fd, 'resinMl'),
    resinPricePerLiterMinor: m('resinPricePerLiter'),
    printMinutes: int(fd, 'printMinutes'),
    machineRatePerHourMinor: m('machineRatePerHour'),
    failurePct: int(fd, 'failurePct'),
    paintingMinutes: int(fd, 'paintingMinutes'),
    paintingRatePerHourMinor: m('paintingRatePerHour'),
    packagingMinor: m('packaging'),
    otherMinor: m('other'),
  });
  revalidatePath('/costs');
  return toActionState(r, 'Koszt zapisany.');
}
