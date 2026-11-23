import type { StaffRole } from '@3dmini/contracts';
import { type DbHandle, staffUsers } from '@3dmini/db';
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { type JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from 'jose';
import { ProblemException } from '../../common/problem.js';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { DB } from '../../database/database.module.js';

export interface StaffIdentity {
  id: string;
  email: string;
  role: StaffRole;
  authMode: 'dev' | 'cloudflare-access';
}

export type AdminRequest = FastifyRequest & { staff?: StaffIdentity };

/** Roles allowed on a handler or controller; `owner` is always allowed. */
export const Roles = Reflector.createDecorator<StaffRole[]>();

/** Returns the staff identity set by AdminGuard (handlers behind the guard only). */
export function staffOf(request: AdminRequest): StaffIdentity {
  if (!request.staff) throw new UnauthorizedException();
  return request.staff;
}

/**
 * Admin API guard (ADR-0007, ADR-0024). Identity: Cloudflare Access JWT (production) or the
 * seeded dev user ADMIN_DEV_EMAIL (local mocks; refused when APP_ENV=production). The identity
 * must be an active row in staff_users, and its role must be allowed by @Roles (RBAC).
 */
@Injectable()
export class AdminGuard implements CanActivate {
  private readonly jwks: JWTVerifyGetKey | undefined;

  constructor(
    @Inject(API_ENV) private readonly env: ApiEnv,
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {
    if (env.ADMIN_AUTH_MODE === 'cloudflare-access' && env.CF_ACCESS_TEAM_DOMAIN) {
      this.jwks = createRemoteJWKSet(
        new URL(`https://${env.CF_ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`),
      );
    }
  }

  private async emailFromRequest(request: AdminRequest): Promise<string> {
    if (this.env.ADMIN_AUTH_MODE === 'dev') return this.env.ADMIN_DEV_EMAIL.toLowerCase();
    const token = request.headers['cf-access-jwt-assertion'];
    if (typeof token !== 'string' || !this.jwks) throw new UnauthorizedException();
    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        issuer: `https://${this.env.CF_ACCESS_TEAM_DOMAIN ?? ''}`,
        audience: this.env.CF_ACCESS_AUD ?? '',
      });
      if (typeof payload.email !== 'string') throw new UnauthorizedException();
      return payload.email.toLowerCase();
    } catch {
      throw new UnauthorizedException();
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const email = await this.emailFromRequest(request);
    const [staff] = await this.handle.db
      .select()
      .from(staffUsers)
      .where(eq(staffUsers.email, email))
      .limit(1);
    if (!staff?.active) throw ProblemException.forbidden('Not an active staff member');
    request.staff = {
      id: staff.id,
      email: staff.email,
      role: staff.role as StaffRole,
      authMode: this.env.ADMIN_AUTH_MODE,
    };
    // Reflector types the metadata as always present; at runtime it is undefined when unset.
    const allowed = this.reflector.getAllAndOverride(Roles, [
      context.getHandler(),
      context.getClass(),
    ]) as StaffRole[] | undefined;
    if (
      allowed !== undefined &&
      staff.role !== 'owner' &&
      !allowed.includes(staff.role as StaffRole)
    ) {
      throw ProblemException.forbidden();
    }
    return true;
  }
}
