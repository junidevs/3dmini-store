import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, tsNullable } from './_shared.js';

/** Append-only audit log with a hash chain (trigger in migration 0001). */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    at: createdAt(),
    actorType: text().notNull(),
    actorId: text(),
    action: text().notNull(),
    entity: text().notNull(),
    entityId: text(),
    diff: jsonb(),
    prevHash: text(),
    hash: text().notNull().default(''),
  },
  (t) => [index('audit_logs_entity_idx').on(t.entity, t.entityId)],
);

/** Transactional outbox (ADR-0011). */
export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: uuid().primaryKey().defaultRandom(),
    type: text().notNull(),
    version: integer().notNull().default(1),
    aggregateId: text().notNull(),
    payload: jsonb().notNull(),
    occurredAt: createdAt(),
    status: text().notNull().default('pending'),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    publishedAt: tsNullable(),
    lastError: text(),
  },
  (t) => [
    index('outbox_pending_idx')
      .on(t.nextAttemptAt)
      .where(sql`${t.status} = 'pending'`),
    check('outbox_status_valid', sql`${t.status} in ('pending','published','dead')`),
  ],
);

/** Idempotent consumers: one row per (consumer, event). */
export const inboxEvents = pgTable(
  'inbox_events',
  {
    consumer: text().notNull(),
    eventId: uuid().notNull(),
    processedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.consumer, t.eventId] })],
);

/** Idempotency-Key store for payment/order/refund/claim mutations. */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    scope: text().notNull(),
    key: text().notNull(),
    requestHash: text().notNull(),
    state: text().notNull().default('in_flight'),
    statusCode: integer(),
    response: jsonb(),
    createdAt: createdAt(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.scope, t.key] }),
    check('idempotency_state_valid', sql`${t.state} in ('in_flight','done')`),
  ],
);

export const processedWebhookEvents = pgTable(
  'processed_webhook_events',
  {
    provider: text().notNull(),
    eventId: text().notNull(),
    processedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.eventId] })],
);

/** Bounded context: identity (ADR-0007). */
export const staffUsers = pgTable(
  'staff_users',
  {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull().unique(),
    displayName: text().notNull(),
    role: text().notNull(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    check('staff_role_valid', sql`${t.role} in ('owner','ops','production','support','content')`),
    check('staff_email_lower', sql`${t.email} = lower(${t.email})`),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid().primaryKey().defaultRandom(),
    tokenHash: text().notNull().unique(),
    subjectType: text().notNull(),
    subjectId: uuid().notNull(),
    createdAt: createdAt(),
    lastSeenAt: createdAt(),
    idleExpiresAt: timestamp({ withTimezone: true }).notNull(),
    absoluteExpiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: tsNullable(),
    userAgent: text(),
    ipHash: text(),
  },
  (t) => [
    index('sessions_subject_idx').on(t.subjectType, t.subjectId),
    check('sessions_subject_type_valid', sql`${t.subjectType} in ('customer','staff')`),
  ],
);
