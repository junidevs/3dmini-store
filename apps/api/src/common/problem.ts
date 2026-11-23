import { PROBLEM_BASE, type Problem } from '@3dmini/contracts';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** Exception carrying an RFC 9457 body. */
export class ProblemException extends HttpException {
  constructor(public readonly problem: Problem) {
    super(problem, problem.status);
  }

  static notFound(detail: string): ProblemException {
    return new ProblemException({
      type: `${PROBLEM_BASE}not-found`,
      title: 'Not Found',
      status: 404,
      detail,
    });
  }

  static conflict(detail: string): ProblemException {
    return new ProblemException({
      type: `${PROBLEM_BASE}conflict`,
      title: 'Conflict',
      status: 409,
      detail,
    });
  }

  static unauthorized(detail: string): ProblemException {
    return new ProblemException({
      type: `${PROBLEM_BASE}unauthorized`,
      title: 'Unauthorized',
      status: 401,
      detail,
    });
  }

  static forbidden(detail = 'Insufficient role'): ProblemException {
    return new ProblemException({
      type: `${PROBLEM_BASE}forbidden`,
      title: 'Forbidden',
      status: 403,
      detail,
    });
  }

  static unprocessable(
    detail: string,
    errors?: { path: string; message: string }[],
  ): ProblemException {
    return new ProblemException({
      type: `${PROBLEM_BASE}unprocessable`,
      title: 'Unprocessable',
      status: 422,
      detail,
      ...(errors ? { errors } : {}),
    });
  }

  static validation(errors: { path: string; message: string }[]): ProblemException {
    return new ProblemException({
      type: `${PROBLEM_BASE}validation`,
      title: 'Invalid request',
      status: 400,
      errors: errors.slice(0, 50),
    });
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
      const status = exception.getStatus();
      problem = {
        type: `${PROBLEM_BASE}http-${status}`,
        title: HttpStatus[status]?.replaceAll('_', ' ') ?? 'Error',
        status,
      };
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
      problem = { type: `${PROBLEM_BASE}internal`, title: 'Internal Server Error', status: 500 };
    }
    void reply
      .status(problem.status)
      .header('content-type', 'application/problem+json')
      .send({ ...problem, instance: request.url.split('?')[0] });
  }
}
