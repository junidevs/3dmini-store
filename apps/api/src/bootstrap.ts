import 'reflect-metadata';
import fastifyCookie from '@fastify/cookie';
import fastifyHelmet from '@fastify/helmet';
import fastifyMultipart from '@fastify/multipart';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { ProblemException, ProblemFilter } from './common/problem.js';
import type { ApiEnv } from './config/env.js';

/** Hard input limits (docs/architecture/nfr-and-budgets.md). */
const BODY_LIMIT_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const CSV_BODY_LIMIT_BYTES = 2 * 1024 * 1024;

export async function createApp(env: ApiEnv): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    bodyLimit: BODY_LIMIT_BYTES,
    requestTimeout: REQUEST_TIMEOUT_MS,
    // Only reachable from web/admin on the private Docker network (no public port).
    trustProxy: true,
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.forRoot(env), adapter, {
    bufferLogs: true,
    // Raw body is kept for webhook signature verification (Stripe).
    rawBody: true,
  });
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('v1');
  app.enableShutdownHooks();
  app.useGlobalFilters(new ProblemFilter());
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) =>
        ProblemException.validation(
          issues.map((issue) => ({
            path: (issue.path ?? [])
              .map((p) => String(typeof p === 'object' ? p.key : p))
              .join('.'),
            message: issue.message,
          })),
        ),
    }),
  );
  await app.register(fastifyHelmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  });
  await app.register(fastifyCookie);
  // CSV imports (admin only): text/csv bodies get their own 2 MB limit instead of 64 kB.
  app
    .getHttpAdapter()
    .getInstance()
    .addContentTypeParser(
      'text/csv',
      { parseAs: 'string', bodyLimit: CSV_BODY_LIMIT_BYTES },
      (_req, body, done) => {
        done(null, body);
      },
    );
  // Uploads only (admin media): one file per request, size-capped, few small fields.
  await app.register(fastifyMultipart, {
    limits: { fileSize: env.UPLOAD_MAX_BYTES, files: 1, fields: 5, fieldSize: 200, parts: 6 },
  });
  return app;
}
