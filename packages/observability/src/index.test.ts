import { Writable } from 'node:stream';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { loggerOptions } from './index.js';

describe('logger redaction', () => {
  it('never writes PII or secrets', () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    const log = pino(loggerOptions({ service: 'test' }), stream);
    log.info(
      {
        customer: { email: 'a@b.pl', phone: '+48123' },
        req: { headers: { cookie: '__Host-sid=x', authorization: 'Bearer y' } },
      },
      'hello',
    );
    const out = lines.join('');
    expect(out).not.toContain('a@b.pl');
    expect(out).not.toContain('__Host-sid');
    expect(out).not.toContain('Bearer y');
    expect(out).toContain('[redacted]');
  });
});
