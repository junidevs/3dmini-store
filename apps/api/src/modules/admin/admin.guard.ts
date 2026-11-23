import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { type JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from 'jose';
import { API_ENV, type ApiEnv } from '../../config/env.js';

export interface StaffIdentity {
  email: string;
  authMode: 'dev' | 'cloudflare-access';
}

export type AdminRequest = FastifyRequest & { staff?: StaffIdentity };

/**
 * Admin API guard (ADR-0007). Until passkey + TOTP staff auth lands (S5/S10) the admin is
 * protected by Cloudflare Access: every request must carry a valid Access JWT for our
 * application audience. `dev` mode (local mocks only, ADR-0024) acts as the seeded staff user
 * ADMIN_DEV_EMAIL and is refused by env validation when APP_ENV=production.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  private readonly jwks: JWTVerifyGetKey | undefined;

  constructor(@Inject(API_ENV) private readonly env: ApiEnv) {
    if (env.ADMIN_AUTH_MODE === 'cloudflare-access' && env.CF_ACCESS_TEAM_DOMAIN) {
      this.jwks = createRemoteJWKSet(
        new URL(`https://${env.CF_ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`),
      );
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    if (this.env.ADMIN_AUTH_MODE === 'dev') {
      request.staff = { email: this.env.ADMIN_DEV_EMAIL, authMode: 'dev' };
      return true;
    }
    const token = request.headers['cf-access-jwt-assertion'];
    if (typeof token !== 'string' || !this.jwks) throw new UnauthorizedException();
    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        issuer: `https://${this.env.CF_ACCESS_TEAM_DOMAIN ?? ''}`,
        audience: this.env.CF_ACCESS_AUD ?? '',
      });
      if (typeof payload.email !== 'string') throw new UnauthorizedException();
      request.staff = { email: payload.email.toLowerCase(), authMode: 'cloudflare-access' };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
