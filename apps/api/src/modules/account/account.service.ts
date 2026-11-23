import type { Address } from '@3dmini/contracts';
import {
  type DbHandle,
  claims,
  customerAddresses,
  customers,
  orderLines,
  orders,
  passkeys,
  productTranslations,
  products,
  sessions,
  stockAlerts,
  tickets,
  variants,
  wishlistItems,
  withdrawals,
} from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { ProblemException } from '../../common/problem.js';
import { DB } from '../../database/database.module.js';
import { ShopService } from '../shop/shop.service.js';

const MAX_ADDRESSES = 10;
const MAX_WISHLIST = 200;

/**
 * Customer account extras (S5, ADR-0026): wishlist, saved addresses and company profiles,
 * profile + marketing consent, GDPR export/delete, back-in-stock and drop waitlist sign-ups,
 * one-click reorder.
 */
@Injectable()
export class AccountService {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(ShopService) private readonly shop: ShopService,
  ) {}

  private get db() {
    return this.handle.db;
  }

  // -------------------------------------------------------------------- wishlist
  wishlist(customerId: string, locale: 'pl' | 'en') {
    return this.db
      .select({
        productId: products.id,
        slug: productTranslations.slug,
        name: productTranslations.name,
        availability: products.availability,
        addedAt: wishlistItems.createdAt,
      })
      .from(wishlistItems)
      .innerJoin(products, eq(products.id, wishlistItems.productId))
      .innerJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, locale)),
      )
      .where(eq(wishlistItems.customerId, customerId))
      .orderBy(desc(wishlistItems.createdAt))
      .limit(MAX_WISHLIST);
  }

  async wishlistIds(customerId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: wishlistItems.productId })
      .from(wishlistItems)
      .where(eq(wishlistItems.customerId, customerId))
      .limit(MAX_WISHLIST);
    return rows.map((r) => r.id);
  }

  async addWish(customerId: string, productId: string): Promise<void> {
    const [p] = await this.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    if (!p) throw ProblemException.notFound('Product not found').withCode('product_not_found');
    const [{ n } = { n: 0 }] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(wishlistItems)
      .where(eq(wishlistItems.customerId, customerId));
    if (n >= MAX_WISHLIST)
      throw ProblemException.unprocessable('Wishlist is full').withCode('wishlist_full');
    await this.db.insert(wishlistItems).values({ customerId, productId }).onConflictDoNothing();
  }

  async removeWish(customerId: string, productId: string): Promise<void> {
    await this.db
      .delete(wishlistItems)
      .where(and(eq(wishlistItems.customerId, customerId), eq(wishlistItems.productId, productId)));
  }

  // ------------------------------------------------------------------- addresses
  addresses(customerId: string) {
    return this.db
      .select()
      .from(customerAddresses)
      .where(eq(customerAddresses.customerId, customerId))
      .orderBy(desc(customerAddresses.isDefault), asc(customerAddresses.createdAt));
  }

  async saveAddress(
    customerId: string,
    id: string | null,
    input: {
      label: string;
      address: Address;
      company: { company: string; nip: string } | null;
      isDefault: boolean;
    },
  ) {
    return this.db.transaction(async (tx) => {
      if (!id) {
        const [{ n } = { n: 0 }] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(customerAddresses)
          .where(eq(customerAddresses.customerId, customerId));
        if (n >= MAX_ADDRESSES)
          throw ProblemException.unprocessable(`At most ${MAX_ADDRESSES} addresses`).withCode(
            'address_limit',
          );
      }
      if (input.isDefault)
        await tx
          .update(customerAddresses)
          .set({ isDefault: false })
          .where(eq(customerAddresses.customerId, customerId));
      if (id) {
        const updated = await tx
          .update(customerAddresses)
          .set(input)
          .where(and(eq(customerAddresses.id, id), eq(customerAddresses.customerId, customerId)))
          .returning();
        if (updated.length === 0)
          throw ProblemException.notFound('Address not found').withCode('address_not_found');
        return updated[0];
      }
      const [row] = await tx
        .insert(customerAddresses)
        .values({ ...input, customerId })
        .returning();
      return row;
    });
  }

  async deleteAddress(customerId: string, id: string): Promise<void> {
    await this.db
      .delete(customerAddresses)
      .where(and(eq(customerAddresses.id, id), eq(customerAddresses.customerId, customerId)));
  }

  // --------------------------------------------------------------------- profile
  async setProfile(
    customerId: string,
    input: { name: string | null; marketingConsent: boolean },
  ): Promise<void> {
    await this.db.update(customers).set(input).where(eq(customers.id, customerId));
  }

  /** GDPR Art. 15/20: everything we hold about the signed-in customer, machine readable. */
  async exportData(customerId: string) {
    const [customer] = await this.db
      .select()
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    if (!customer)
      throw ProblemException.notFound('Account not found').withCode('account_not_found');
    const orderRows = await this.db
      .select()
      .from(orders)
      .where(eq(orders.customerId, customerId))
      .orderBy(desc(orders.createdAt))
      .limit(1000);
    const ids = orderRows.map((o) => o.id);
    const [lines, wds, cls, addr, wish, alerts, devices, keys, tix] = await Promise.all([
      ids.length ? this.db.select().from(orderLines).where(inArray(orderLines.orderId, ids)) : [],
      ids.length ? this.db.select().from(withdrawals).where(inArray(withdrawals.orderId, ids)) : [],
      ids.length
        ? this.db
            .select({
              id: claims.id,
              orderId: claims.orderId,
              kind: claims.kind,
              description: claims.description,
              status: claims.status,
              resolution: claims.resolution,
              createdAt: claims.createdAt,
            })
            .from(claims)
            .where(inArray(claims.orderId, ids))
        : [],
      this.addresses(customerId),
      this.wishlist(customerId, 'pl'),
      this.db.select().from(stockAlerts).where(eq(stockAlerts.email, customer.email)),
      this.db
        .select({
          createdAt: sessions.createdAt,
          lastSeenAt: sessions.lastSeenAt,
          userAgent: sessions.userAgent,
          revokedAt: sessions.revokedAt,
        })
        .from(sessions)
        .where(and(eq(sessions.subjectType, 'customer'), eq(sessions.subjectId, customerId))),
      this.db
        .select({ name: passkeys.name, createdAt: passkeys.createdAt })
        .from(passkeys)
        .where(eq(passkeys.customerId, customerId)),
      this.db.select().from(tickets).where(eq(tickets.email, customer.email)),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      customer,
      orders: orderRows.map((o) => ({
        ...o,
        lookupTokenHash: undefined,
        lines: lines.filter((l) => l.orderId === o.id),
      })),
      withdrawals: wds,
      claims: cls,
      addresses: addr,
      wishlist: wish,
      stockAlerts: alerts,
      sessions: devices,
      passkeys: keys,
      tickets: tix,
    };
  }

  /**
   * GDPR Art. 17. The account, addresses, wishlist, passkeys, sessions and alerts are deleted.
   * Orders and invoices stay (accounting retention, 5 years - docs/compliance.md) but are no
   * longer linked to an account.
   */
  async deleteAccount(customerId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [c] = await tx
        .select({ email: customers.email })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      if (!c) return;
      await tx
        .delete(sessions)
        .where(and(eq(sessions.subjectType, 'customer'), eq(sessions.subjectId, customerId)));
      await tx.delete(stockAlerts).where(eq(stockAlerts.email, c.email));
      await tx.delete(customers).where(eq(customers.id, customerId));
    });
  }

  // ---------------------------------------------------------------- stock alerts
  /** Back-in-stock / drop waitlist sign-up. Returns the waitlist position (1-based). */
  async subscribeStock(input: {
    email: string;
    productId: string;
    variantId?: string | undefined;
    kind: 'back_in_stock' | 'drop';
    locale: 'pl' | 'en';
    customerId: string | null;
  }): Promise<{ position: number }> {
    const email = input.email.toLowerCase();
    const [p] = await this.db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.id, input.productId), eq(products.status, 'active')))
      .limit(1);
    if (!p) throw ProblemException.notFound('Product not found').withCode('product_not_found');
    if (input.variantId) {
      const [v] = await this.db
        .select({ id: variants.id })
        .from(variants)
        .where(and(eq(variants.id, input.variantId), eq(variants.productId, p.id)))
        .limit(1);
      if (!v) throw ProblemException.notFound('Variant not found').withCode('variant_unavailable');
    }
    await this.db
      .insert(stockAlerts)
      .values({
        email,
        productId: p.id,
        variantId: input.variantId ?? null,
        kind: input.kind,
        locale: input.locale,
        customerId: input.customerId,
      })
      .onConflictDoNothing();
    // Position computed in SQL: timestamps have microsecond precision (JS Date only ms).
    const [{ n } = { n: 1 }] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(stockAlerts)
      .where(
        and(
          eq(stockAlerts.productId, p.id),
          eq(stockAlerts.kind, input.kind),
          isNull(stockAlerts.notifiedAt),
          sql`${stockAlerts.createdAt} <= (select a.created_at from stock_alerts a where a.email = ${email} and a.product_id = ${p.id} and a.kind = ${input.kind} and a.notified_at is null limit 1)`,
        ),
      );
    return { position: n };
  }

  // --------------------------------------------------------------------- reorder
  /** Puts every still-sellable item of a past order into the cart (one click). */
  async reorder(orderId: string, cartId: string): Promise<{ added: number; skipped: string[] }> {
    const lines = await this.db
      .select({
        variantId: orderLines.variantId,
        quantity: orderLines.quantity,
        sku: orderLines.sku,
      })
      .from(orderLines)
      .where(eq(orderLines.orderId, orderId));
    let added = 0;
    const skipped: string[] = [];
    for (const l of lines) {
      try {
        await this.shop.setLine(cartId, l.variantId, l.quantity, 'add');
        added += 1;
      } catch {
        skipped.push(l.sku);
      }
    }
    return { added, skipped };
  }
}
