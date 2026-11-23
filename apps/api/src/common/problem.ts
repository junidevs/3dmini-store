import { PROBLEM_BASE, type Problem, type ProblemCode, codeForStatus } from '@3dmini/contracts';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { pgErrorCode } from './db-errors.js';

const TITLES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  406: 'Not Acceptable',
  408: 'Request Timeout',
  409: 'Conflict',
  410: 'Gone',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
};

const titleFor = (status: number): string =>
  TITLES[status] ?? (status >= 500 ? 'Error' : 'Bad Request');

/** Exception carrying an RFC 9457 body (+ a stable `code` clients translate). */
export class ProblemException extends HttpException {
  constructor(public readonly problem: Problem) {
    super(problem, problem.status);
  }

  /** Refines the generic code with a domain code, e.g. `.withCode('out_of_stock')`. */
  withCode(code: ProblemCode): this {
    this.problem.code = code;
    return this;
  }

  static of(status: number, detail?: string, code?: ProblemCode): ProblemException {
    return new ProblemException({
      type: `${PROBLEM_BASE}${(code ?? codeForStatus(status)).replaceAll('_', '-')}`,
      title: titleFor(status),
      status,
      code: code ?? codeForStatus(status),
      ...(detail ? { detail } : {}),
    });
  }

  static notFound(detail: string): ProblemException {
    return ProblemException.of(404, detail);
  }

  static conflict(detail: string): ProblemException {
    return ProblemException.of(409, detail);
  }

  static unauthorized(detail: string): ProblemException {
    return ProblemException.of(401, detail);
  }

  static forbidden(detail = 'Insufficient role'): ProblemException {
    return ProblemException.of(403, detail);
  }

  static tooLarge(detail = 'The request or file is too large'): ProblemException {
    return ProblemException.of(413, detail);
  }

  static rateLimited(retryAfterSeconds: number): ProblemException {
    const e = ProblemException.of(429, 'Too many requests - try again shortly.');
    e.problem.retryAfter = Math.max(1, Math.ceil(retryAfterSeconds));
    return e;
  }

  static unavailable(detail: string, retryAfterSeconds?: number): ProblemException {
    const e = ProblemException.of(503, detail);
    if (retryAfterSeconds) e.problem.retryAfter = Math.ceil(retryAfterSeconds);
    return e;
  }

  static unprocessable(
    detail: string,
    errors?: { path: string; message: string }[],
  ): ProblemException {
    const e = ProblemException.of(422, detail);
    if (errors) e.problem.errors = errors;
    return e;
  }

  static validation(errors: { path: string; message: string }[]): ProblemException {
    const e = ProblemException.of(400, 'Some fields are invalid', 'validation');
    e.problem.title = 'Invalid request';
    e.problem.errors = errors.slice(0, 50);
    return e;
  }
}

/** Fastify/plugin errors expose an HTTP status in `statusCode` (body limit, JSON parse, ...). */
function fastifyStatus(exception: unknown): number | undefined {
  const status = (exception as { statusCode?: unknown }).statusCode;
  return typeof status === 'number' && status >= 400 && status < 600 ? status : undefined;
}

/** PostgreSQL errors that escaped a repository are still answered with a meaningful status. */
function fromDatabase(exception: unknown): ProblemException | undefined {
  switch (pgErrorCode(exception) ?? '') {
    case '23505':
      return ProblemException.of(409, 'A record with this value already exists', 'duplicate');
    case '23503':
      return ProblemException.of(409, 'The record is referenced by other records', 'referenced');
    case '23514':
    case '23502':
      return ProblemException.of(422, 'The data violates a business rule', 'rule_violation');
    case '22P02':
    case '22003':
    case '22001':
      return ProblemException.of(400, 'A value has an invalid format or is out of range');
    case '40001':
    case '40P01':
      return ProblemException.of(
        409,
        'The record was changed at the same time - try again',
        'concurrent_update',
      );
    case '57014':
      return ProblemException.unavailable('The operation timed out - try again', 5);
    default:
      return undefined;
  }
}

/** Every error leaves the API as application/problem+json; internals are never leaked. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const reply = ctx.getResponse<FastifyReply>();
    const request = ctx.getRequest<FastifyRequest>();
    let problem: Problem;
    if (exception instanceof ProblemException) {
      problem = exception.problem;
    } else if (exception instanceof HttpException) {
      problem = ProblemException.of(exception.getStatus()).problem;
    } else if (fastifyStatus(exception) !== undefined) {
      const status = fastifyStatus(exception) ?? 500;
      problem = ProblemException.of(status).problem;
      if (status >= 500)
        this.logger.error(exception instanceof Error ? exception.stack : JSON.stringify(exception));
    } else {
      const mapped = fromDatabase(exception);
      if (mapped) {
        this.logger.warn(`${request.method} ${request.url}: ${mapped.problem.code ?? ''}`);
        problem = mapped.problem;
      } else {
        this.logger.error(exception instanceof Error ? exception.stack : String(exception));
        problem = ProblemException.of(500, 'Unexpected error - it has been logged').problem;
      }
    }
    if (problem.status >= 500 && problem.status !== 503)
      problem = { ...problem, detail: 'Unexpected error - it has been logged' };
    const headers: Record<string, string> = {
      'content-type': 'application/problem+json',
      'cache-control': 'no-store',
    };
    if (problem.retryAfter) headers['retry-after'] = String(problem.retryAfter);
    void reply
      .status(problem.status)
      .headers(headers)
      .send({
        code: codeForStatus(problem.status),
        ...problem,
        instance: request.url.split('?')[0],
      });
  }
}
