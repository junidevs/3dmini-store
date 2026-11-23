import {
  type DbHandle,
  type Executor,
  customers,
  magicLinks,
  orders,
  publishEvent,
  sessions,
} from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { randomToken, sha256 } from '../../common/http.js';
import { ProblemException } from '../../common/problem.js';
import { DB } from '../../database/database.module.js';

const LINK_TTL_MIN = 15;
const IDLE_DAYS = 30;
const ABSOLUTE_DAYS = 90;

export interface SessionCustomer {
  id: string;
  email: string;
  name: string | null;
  marketingConsent: boolean;
  sessionId: string;
}

/**
 * Customer identity (S5, ADR-0007): passwordless magic link (single use, 15 min, stored hashed)
 * and opaque 256-bit session tokens stored as SHA-256 with idle + absolute timeouts.
 * Passkeys (PasskeysService, @simplewebauthn) share the session issuance (openSession).
 */
@Injectable()
export class AuthService {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  async requestLink(email: string, locale: 'pl' | 'en'): Promise<void> {
    const normalized = email.toLowerCase();
    const token = randomToken(32);
    await this.handle.db.transaction(async (tx) => {
      await tx.insert(magicLinks).values({
        tokenHash: sha256(token),
        email: normalized,
        expiresAt: sql`now() + make_interval(mins => ${LINK_TTL_MIN})`,
      });
      // The worker emails the link; the raw token lives only in the outbox row until sent.
      await publishEvent(tx, 'identity.magic_link_requested', normalized, {
        email: normalized,
        token,
        locale,
      });
    });
  }

  /** Consumes a magic link and opens a session; returns the raw session token for the cookie. */
  async verifyLink(
    token: string,
    meta: { userAgent?: string | undefined; ip: string },
  ): Promise<{ sessionToken: string; maxAgeSeconds: number }> {
    return this.handle.db.transaction(async (tx) => {
      const [link] = await tx
        .update(magicLinks)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(magicLinks.tokenHash, sha256(token)),
            isNull(magicLinks.usedAt),
            gt(magicLinks.expiresAt, sql`now()`),
          ),
        )
        .returning();
      if (!link)
        throw ProblemException.unprocessable(
          'This sign-in link is invalid or has expired - request a new one',
        ).withCode('magic_link_invalid');
      const [customer] = await tx
        .insert(customers)
        .values({ email: link.email, lastLoginAt: new Date() })
        .onConflictDoUpdate({ target: customers.email, set: { lastLoginAt: new Date() } })
        .returning({ id: customers.id });
      if (!customer) throw new Error('customer upsert failed');
      // Guest orders placed with this email become visible in the account.
      await tx
        .update(orders)
        .set({ customerId: customer.id })
        .where(and(eq(orders.email, link.email), isNull(orders.customerId)));
      return this.openSession(tx, customer.id, meta, 'magic_link');
    });
  }

  /** Issues an opaque session (hash stored) and publishes a sign-in event for login alerts. */
  async openSession(
    tx: Executor,
    customerId: string,
    meta: { userAgent?: string | undefined; ip: string },
    method: 'magic_link' | 'passkey',
  ): Promise<{ sessionToken: string; maxAgeSeconds: number }> {
    const sessionToken = randomToken(32);
    await tx.insert(sessions).values({
      tokenHash: sha256(sessionToken),
      subjectType: 'customer',
      subjectId: customerId,
      idleExpiresAt: sql`now() + make_interval(days => ${IDLE_DAYS})`,
      absoluteExpiresAt: sql`now() + make_interval(days => ${ABSOLUTE_DAYS})`,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      ipHash: sha256(meta.ip),
    });
    await tx.update(customers).set({ lastLoginAt: new Date() }).where(eq(customers.id, customerId));
    await publishEvent(tx, 'identity.signed_in', customerId, {
      customerId,
      method,
      device: meta.userAgent?.slice(0, 300) ?? 'unknown',
    });
    return { sessionToken, maxAgeSeconds: ABSOLUTE_DAYS * 86_400 };
  }

  async customerFromSession(token: string | undefined): Promise<SessionCustomer | null> {
    if (!token) return null;
    const [row] = await this.handle.db
      .select({
        sessionId: sessions.id,
        id: customers.id,
        email: customers.email,
        name: customers.name,
        marketingConsent: customers.marketingConsent,
      })
      .from(sessions)
      .innerJoin(customers, eq(customers.id, sessions.subjectId))
      .where(
        and(
          eq(sessions.tokenHash, sha256(token)),
          eq(sessions.subjectType, 'customer'),
          isNull(sessions.revokedAt),
          gt(sessions.idleExpiresAt, sql`now()`),
          gt(sessions.absoluteExpiresAt, sql`now()`),
        ),
      )
      .limit(1);
    if (!row) return null;
    await this.handle.db
      .update(sessions)
      .set({
        lastSeenAt: new Date(),
        idleExpiresAt: sql`least(now() + make_interval(days => ${IDLE_DAYS}), ${sessions.absoluteExpiresAt})`,
      })
      .where(eq(sessions.id, row.sessionId));
    return row;
  }

  async revoke(token: string | undefined): Promise<void> {
    if (!token) return;
    await this.handle.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.tokenHash, sha256(token)));
  }

  async accountOrders(customerId: string) {
    return this.handle.db
      .select({
        number: orders.number,
        status: orders.status,
        totalMinor: orders.totalMinor,
        currency: orders.currency,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(eq(orders.customerId, customerId))
      .orderBy(desc(orders.createdAt))
      .limit(100);
  }

  async sessionsOf(customerId: string) {
    return this.handle.db
      .select({
        id: sessions.id,
        createdAt: sessions.createdAt,
        lastSeenAt: sessions.lastSeenAt,
        userAgent: sessions.userAgent,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.subjectId, customerId),
          eq(sessions.subjectType, 'customer'),
          isNull(sessions.revokedAt),
          gt(sessions.absoluteExpiresAt, sql`now()`),
        ),
      )
      .orderBy(desc(sessions.lastSeenAt))
      .limit(20);
  }

  async revokeSession(customerId: string, sessionId: string): Promise<void> {
    await this.handle.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.id, sessionId), eq(sessions.subjectId, customerId)));
  }
}
