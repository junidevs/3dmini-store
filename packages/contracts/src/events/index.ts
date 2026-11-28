import { z } from 'zod';
import { currencySchema } from '../money.js';

/** Domain events published through the outbox (ADR-0011, docs/events/catalog.md). */
export const eventPayloads = {
  'catalog.product_published': z.object({ productId: z.uuid() }).strict(),
  'catalog.product_unpublished': z.object({ productId: z.uuid() }).strict(),
  'pages.page_published': z.object({ pageId: z.uuid(), key: z.string() }).strict(),
  'pricing.price_changed': z
    .object({
      variantId: z.uuid(),
      currency: currencySchema,
      oldAmountMinor: z.number().int().nullable(),
      newAmountMinor: z.number().int(),
    })
    .strict(),
  'settings.setting_changed': z.object({ key: z.string(), version: z.number().int() }).strict(),
  'orders.order_placed': z.object({ orderId: z.uuid() }).strict(),
  'orders.order_cancelled': z
    .object({ orderId: z.uuid(), by: z.enum(['customer', 'staff', 'system']) })
    .strict(),
  'orders.order_line_status_changed': z
    .object({ orderId: z.uuid(), lineId: z.uuid(), from: z.string(), to: z.string() })
    .strict(),
  'payments.payment_succeeded': z.object({ orderId: z.uuid(), paymentId: z.uuid() }).strict(),
  'payments.payment_failed': z
    .object({ orderId: z.uuid(), paymentId: z.uuid(), reason: z.string() })
    .strict(),
  'payments.refund_issued': z
    .object({ orderId: z.uuid(), refundId: z.uuid(), amountMinor: z.number().int() })
    .strict(),
  'shipping.shipment_shipped': z.object({ orderId: z.uuid(), shipmentId: z.uuid() }).strict(),
  'shipping.shipment_delivered': z.object({ orderId: z.uuid(), shipmentId: z.uuid() }).strict(),
  'returns.withdrawal_submitted': z.object({ orderId: z.uuid(), withdrawalId: z.uuid() }).strict(),
  'returns.claim_submitted': z.object({ orderId: z.uuid(), claimId: z.uuid() }).strict(),
  'support.ticket_created': z.object({ ticketId: z.uuid() }).strict(),
  'support.ticket_replied': z.object({ ticketId: z.uuid() }).strict(),
  'identity.signed_in': z
    .object({
      customerId: z.uuid(),
      method: z.enum(['magic_link', 'passkey']),
      device: z.string().max(300),
    })
    .strict(),
  'catalog.back_in_stock': z.object({ productId: z.uuid() }).strict(),
  /** A 3D model was uploaded (or needs re-processing): the worker optimises it (ADR-0031). */
  'media.model_uploaded': z.object({ mediaId: z.uuid() }).strict(),
  'identity.magic_link_requested': z
    .object({ email: z.email(), token: z.string(), locale: z.enum(['pl', 'en']) })
    .strict(),
} as const;

export type EventType = keyof typeof eventPayloads;
export type EventPayload<T extends EventType> = z.infer<(typeof eventPayloads)[T]>;
export const EVENT_TYPES = Object.keys(eventPayloads) as EventType[];

export const eventEnvelopeSchema = z.object({
  id: z.uuid(),
  type: z.string(),
  version: z.number().int().min(1),
  aggregateId: z.string(),
  occurredAt: z.iso.datetime({ offset: true }),
  payload: z.unknown(),
});
export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;

export function isEventType(type: string): type is EventType {
  return Object.hasOwn(eventPayloads, type);
}

/** pg-boss queue name for subscribers of an event type. */
export function eventQueueName(type: EventType): string {
  return `event.${type}`;
}
