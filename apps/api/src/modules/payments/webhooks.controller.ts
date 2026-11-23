import { Controller, HttpCode, Inject, Post, type RawBodyRequest, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ProblemException } from '../../common/problem.js';
import { PaymentsService } from './payments.service.js';

/**
 * Stripe webhooks: raw-body signature check, then exactly-once application (event id stored in
 * processed_webhook_events in the same transaction). Re-deliveries answer 200 "duplicate".
 */
@Controller('webhooks')
export class WebhooksController {
  constructor(@Inject(PaymentsService) private readonly payments: PaymentsService) {}

  @Post('stripe')
  @HttpCode(200)
  async stripe(@Req() req: RawBodyRequest<FastifyRequest>) {
    const raw = req.rawBody;
    if (!raw) throw ProblemException.unprocessable('Missing body');
    const sig = req.headers['stripe-signature'];
    const event = this.payments.verifyWebhook(raw, typeof sig === 'string' ? sig : undefined);
    return { received: true, result: await this.payments.apply(event) };
  }
}
