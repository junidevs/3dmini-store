import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ApiEnv } from '../config/env.js';
import { ProblemException } from './problem.js';

// ----------------------------------------------------------------------- crypto helpers
export const sha256 = (v: string): string => createHash('sha256').update(v).digest('hex');
export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');
export function hmac(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url');
}
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// ----------------------------------------------------------------------------- cookies
export type CookieName = 'cart' | 'sid';

/** Production uses __Host- cookies (Secure, Path=/, no Domain); local http uses plain names. */
export function cookieName(env: ApiEnv, name: CookieName): string {
  return env.COOKIE_SECURE === 'true' ? `__Host-${name}` : name;
}

export function readCookie(env: ApiEnv, req: FastifyRequest, name: CookieName): string | undefined {
  return (req.cookies as Record<string, string | undefined> | undefined)?.[cookieName(env, name)];
}

export function setCookie(
  env: ApiEnv,
  reply: FastifyReply,
  name: CookieName,
  value: string,
  maxAgeSeconds: number,
): void {
  void reply.setCookie(cookieName(env, name), value, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE === 'true',
    maxAge: maxAgeSeconds,
  });
}

export function clearCookie(env: ApiEnv, reply: FastifyReply, name: CookieName): void {
  void reply.clearCookie(cookieName(env, name), { path: '/' });
}

export function clientIp(req: FastifyRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : undefined;
  return first ?? req.ip;
}

// -------------------------------------------------------------------------- rate limit
/**
 * App-level token bucket per IP and route class (MASTER_PROMPT abuse protection). In-memory:
 * one api process per VPS; Cloudflare's rate rule is the first line.
 */
export const RATE_LIMIT = 'rate-limit';
export const RateLimit = (bucket: string, perMinute: number) =>
  SetMetadata(RATE_LIMIT, { bucket, perMinute });

const buckets = new Map<string, { tokens: number; at: number }>();

export function takeToken(key: string, perMinute: number, now = Date.now()): boolean {
  const b = buckets.get(key) ?? { tokens: perMinute, at: now };
  const refill = ((now - b.at) / 60_000) * perMinute;
  b.tokens = Math.min(perMinute, b.tokens + refill);
  b.at = now;
  if (b.tokens < 1) {
    buckets.set(key, b);
    return false;
  }
  b.tokens -= 1;
  buckets.set(key, b);
  if (buckets.size > 50_000) buckets.clear();
  return true;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const rule = this.reflector.get<{ bucket: string; perMinute: number } | undefined>(
      RATE_LIMIT,
      context.getHandler(),
    );
    if (!rule) return true;
    const req = context.switchToHttp().getRequest<FastifyRequest>();
    if (!takeToken(`${rule.bucket}:${clientIp(req)}`, rule.perMinute)) {
      throw new ProblemException({
        type: 'https://errors.3dmini.invalid/rate-limited',
        title: 'Too Many Requests',
        status: 429,
        detail: 'Too many requests - try again in a minute.',
      });
    }
    return true;
  }
}

/** Cloudflare Turnstile (MASTER_PROMPT: sign-in, reserve, checkout, claims, contact). */
export async function verifyTurnstile(
  env: ApiEnv,
  token: string | undefined,
  ip: string,
): Promise<boolean> {
  if (!env.TURNSTILE_SECRET_KEY) return env.APP_ENV !== 'production';
  if (!token) return false;
  const body = new URLSearchParams({
    secret: env.TURNSTILE_SECRET_KEY,
    response: token,
    remoteip: ip,
  });
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!res?.ok) return false;
  const data = (await res.json()) as { success?: boolean };
  return data.success === true;
}
