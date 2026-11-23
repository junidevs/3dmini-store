import { type DbHandle, customers, passkeys, webauthnChallenges } from '@3dmini/db';
import { Inject, Injectable } from '@nestjs/common';
import {
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { ProblemException } from '../../common/problem.js';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { DB } from '../../database/database.module.js';
import { AuthService } from './auth.service.js';

const CHALLENGE_TTL_MIN = 5;
const MAX_PASSKEYS = 10;

/**
 * Customer passkeys (ADR-0007, @simplewebauthn). Challenges are single use, stored server-side
 * for 5 minutes and bound to a purpose. Only public keys are stored. Sign-in uses discoverable
 * credentials, so no e-mail is needed (and no account enumeration is possible).
 */
@Injectable()
export class PasskeysService {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  private get origin(): string {
    return new URL(this.env.APP_URL).origin;
  }

  private get rpId(): string {
    return this.env.WEBAUTHN_RP_ID ?? new URL(this.env.APP_URL).hostname;
  }

  private async storeChallenge(
    challenge: string,
    purpose: 'register' | 'login',
    customerId: string | null,
  ): Promise<string> {
    const [row] = await this.handle.db
      .insert(webauthnChallenges)
      .values({
        challenge,
        purpose,
        customerId,
        expiresAt: sql`now() + make_interval(mins => ${CHALLENGE_TTL_MIN})`,
      })
      .returning({ id: webauthnChallenges.id });
    if (!row) throw new Error('challenge insert failed');
    return row.id;
  }

  private async consumeChallenge(id: string, purpose: 'register' | 'login') {
    const [row] = await this.handle.db
      .update(webauthnChallenges)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(webauthnChallenges.id, id),
          eq(webauthnChallenges.purpose, purpose),
          isNull(webauthnChallenges.usedAt),
          gt(webauthnChallenges.expiresAt, sql`now()`),
        ),
      )
      .returning();
    if (!row)
      throw ProblemException.unprocessable('Passkey request expired - try again').withCode(
        'passkey_expired',
      );
    return row;
  }

  async registrationOptions(customer: { id: string; email: string; name: string | null }) {
    const existing = await this.list(customer.id);
    if (existing.length >= MAX_PASSKEYS)
      throw ProblemException.unprocessable(`At most ${MAX_PASSKEYS} passkeys per account`).withCode(
        'passkey_limit',
      );
    const options = await generateRegistrationOptions({
      rpName: 'Sklep',
      rpID: this.rpId,
      userName: customer.email,
      userDisplayName: customer.name ?? customer.email,
      userID: new TextEncoder().encode(customer.id),
      attestationType: 'none',
      excludeCredentials: existing.map((p) => ({ id: p.id })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    });
    const challengeId = await this.storeChallenge(options.challenge, 'register', customer.id);
    return { challengeId, options };
  }

  async register(
    customerId: string,
    challengeId: string,
    response: RegistrationResponseJSON,
    name: string,
  ): Promise<void> {
    const challenge = await this.consumeChallenge(challengeId, 'register');
    if (challenge.customerId !== customerId) throw ProblemException.forbidden('Wrong session');
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: this.origin,
        expectedRPID: this.rpId,
        requireUserVerification: false,
      });
    } catch {
      throw ProblemException.unprocessable('Passkey could not be verified').withCode(
        'passkey_failed',
      );
    }
    if (!verification.verified)
      throw ProblemException.unprocessable('Passkey not verified').withCode('passkey_failed');
    const info = verification.registrationInfo;
    await this.handle.db
      .insert(passkeys)
      .values({
        id: info.credential.id,
        customerId,
        publicKey: Buffer.from(info.credential.publicKey).toString('base64url'),
        counter: info.credential.counter,
        transports: info.credential.transports ?? [],
        deviceType: info.credentialDeviceType,
        backedUp: info.credentialBackedUp,
        name: name.slice(0, 60),
      })
      .onConflictDoNothing();
  }

  async loginOptions() {
    const options = await generateAuthenticationOptions({
      rpID: this.rpId,
      userVerification: 'preferred',
    });
    const challengeId = await this.storeChallenge(options.challenge, 'login', null);
    return { challengeId, options };
  }

  async login(
    challengeId: string,
    response: AuthenticationResponseJSON,
    meta: { userAgent?: string | undefined; ip: string },
  ) {
    const challenge = await this.consumeChallenge(challengeId, 'login');
    const [credential] = await this.handle.db
      .select()
      .from(passkeys)
      .where(eq(passkeys.id, response.id))
      .limit(1);
    if (!credential)
      throw ProblemException.unprocessable('Unknown passkey').withCode('passkey_unknown');
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: this.origin,
        expectedRPID: this.rpId,
        requireUserVerification: false,
        credential: {
          id: credential.id,
          publicKey: new Uint8Array(Buffer.from(credential.publicKey, 'base64url')),
          counter: credential.counter,
          transports: credential.transports,
        },
      });
    } catch {
      throw ProblemException.unprocessable('Passkey could not be verified').withCode(
        'passkey_failed',
      );
    }
    if (!verification.verified)
      throw ProblemException.unprocessable('Passkey not verified').withCode('passkey_failed');
    return this.handle.db.transaction(async (tx) => {
      await tx
        .update(passkeys)
        .set({ counter: verification.authenticationInfo.newCounter, lastUsedAt: new Date() })
        .where(eq(passkeys.id, credential.id));
      const [c] = await tx
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.id, credential.customerId))
        .limit(1);
      if (!c)
        throw ProblemException.unprocessable('Account no longer exists').withCode(
          'account_not_found',
        );
      return this.auth.openSession(tx, c.id, meta, 'passkey');
    });
  }

  list(customerId: string) {
    return this.handle.db
      .select({
        id: passkeys.id,
        name: passkeys.name,
        deviceType: passkeys.deviceType,
        backedUp: passkeys.backedUp,
        createdAt: passkeys.createdAt,
        lastUsedAt: passkeys.lastUsedAt,
      })
      .from(passkeys)
      .where(eq(passkeys.customerId, customerId));
  }

  async remove(customerId: string, id: string): Promise<void> {
    await this.handle.db
      .delete(passkeys)
      .where(and(eq(passkeys.id, id), eq(passkeys.customerId, customerId)));
  }
}
