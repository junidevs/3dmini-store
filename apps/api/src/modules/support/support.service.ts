import { addBusinessDays } from '@3dmini/contracts';
import { type DbHandle, orders, publishEvent, ticketMessages, tickets } from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DB } from '../../database/database.module.js';

/** Support tickets (S8): contact form -> ticket with a 1-business-day SLA. */
@Injectable()
export class SupportService {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  async create(input: {
    email: string;
    name?: string | undefined;
    topic: string;
    subject: string;
    message: string;
    orderNumber?: string | undefined;
  }) {
    let orderId: string | null = null;
    if (input.orderNumber) {
      const [o] = await this.handle.db
        .select({ id: orders.id, email: orders.email })
        .from(orders)
        .where(eq(orders.number, input.orderNumber))
        .limit(1);
      if (o && o.email === input.email.toLowerCase()) orderId = o.id;
    }
    return this.handle.db.transaction(async (tx) => {
      const [t] = await tx
        .insert(tickets)
        .values({
          email: input.email.toLowerCase(),
          name: input.name ?? null,
          topic: input.topic,
          subject: input.subject,
          orderId,
          slaDueAt: addBusinessDays(new Date(), 1),
        })
        .returning({ id: tickets.id, number: tickets.number });
      if (!t) throw new Error('ticket insert failed');
      await tx.insert(ticketMessages).values({
        ticketId: t.id,
        author: 'customer',
        authorName: input.name ?? null,
        body: input.message,
      });
      await publishEvent(tx, 'support.ticket_created', t.id, { ticketId: t.id });
      return t;
    });
  }
}
