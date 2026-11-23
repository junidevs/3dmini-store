import { PROBLEM_BASE, type ProblemCode, codeForStatus } from '@3dmini/contracts';
import { HttpResponse } from 'msw';

const TITLES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  413: 'Payload Too Large',
  422: 'Unprocessable',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

/** problem+json exactly as the api's ProblemFilter sends it (code, no-store, Retry-After). */
export function problem(
  status: number,
  opts: {
    code?: ProblemCode;
    detail?: string;
    errors?: { path: string; message: string }[];
    retryAfter?: number;
    instance?: string;
  } = {},
): HttpResponse<string> {
  const code = opts.code ?? codeForStatus(status);
  const body = {
    type: `${PROBLEM_BASE}${code.replaceAll('_', '-')}`,
    title: code === 'validation' ? 'Invalid request' : (TITLES[status] ?? 'Error'),
    status,
    code,
    ...(opts.detail ? { detail: opts.detail } : {}),
    ...(opts.errors ? { errors: opts.errors } : {}),
    ...(opts.retryAfter ? { retryAfter: opts.retryAfter } : {}),
    ...(opts.instance ? { instance: opts.instance } : {}),
  };
  const headers: Record<string, string> = {
    'content-type': 'application/problem+json',
    'cache-control': 'no-store',
  };
  if (opts.retryAfter) headers['retry-after'] = String(opts.retryAfter);
  return new HttpResponse(JSON.stringify(body), { status, headers });
}
