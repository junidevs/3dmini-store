import type { LoggerOptions } from 'pino';

/** Paths redacted from every log line (threat model T19, ADR-0019). */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["cf-access-jwt-assertion"]',
  'req.headers["idempotency-key"]',
  'res.headers["set-cookie"]',
  '*.email',
  '*.phone',
  '*.password',
  '*.token',
  '*.address',
  '*.firstName',
  '*.lastName',
  '*.nip',
];

export interface LoggerOptionsInput {
  service: string;
  level?: string;
  pretty?: boolean;
}

export function loggerOptions({
  service,
  level = 'info',
  pretty = false,
}: LoggerOptionsInput): LoggerOptions {
  return {
    level,
    base: { service },
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    timestamp: () => `,"time":"${new Date().toISOString()}"`,
    ...(pretty ? { transport: { target: 'pino-pretty', options: { singleLine: true } } } : {}),
  };
}
