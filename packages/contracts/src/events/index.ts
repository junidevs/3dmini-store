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
