import { Worker } from 'node:worker_threads';
import type { OptimiseOptions, OptimiseResult } from './optimise.thread.js';

export type { OptimiseOptions, OptimiseResult } from './optimise.thread.js';

/** 3D budgets (ADR-0012, ADR-0031): desktop "high" and phone / SD "low" variants. */
export const MODEL_BUDGET: Omit<OptimiseOptions, 'assetId'> = {
  high: { triangles: 300_000, textureSize: 2048, maxBytes: 12 * 1024 * 1024 },
  low: { triangles: 60_000, textureSize: 1024, maxBytes: 3 * 1024 * 1024 },
  maxSourceTriangles: 8_000_000,
};

export class ModelOptimiseError extends Error {
  constructor(
    message: string,
    /** true = the model itself is unusable; false = transient (timeout, memory) - retry. */
    readonly rejected: boolean,
  ) {
    super(message);
    this.name = 'ModelOptimiseError';
  }
}

// Dist runs the compiled .js; tests run the .ts source (Node strips types natively).
const THREAD_URL = new URL(
  import.meta.url.endsWith('.ts') ? './optimise.thread.ts' : './optimise.thread.js',
  import.meta.url,
);

/**
 * Runs the optimisation in a worker thread with a heap cap and a hard timeout, so a hostile or
 * huge model can neither block the event loop (outbox relay, schedules) nor exhaust memory.
 */
export function optimiseInThread(
  source: Uint8Array,
  options: OptimiseOptions,
  limits: { maxOldGenerationSizeMb: number; timeoutMs: number },
): Promise<OptimiseResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(THREAD_URL, {
      workerData: { source, options },
      resourceLimits: { maxOldGenerationSizeMb: limits.maxOldGenerationSizeMb },
    });
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
      void worker.terminate();
    };
    const timer = setTimeout(() => {
      finish(() => {
        reject(new ModelOptimiseError('optimisation timed out', false));
      });
    }, limits.timeoutMs);
    worker.once(
      'message',
      (
        message:
          { ok: true; result: OptimiseResult } | { ok: false; rejected: boolean; error: string },
      ) => {
        finish(() => {
          if (message.ok) resolve(message.result);
          else reject(new ModelOptimiseError(message.error, message.rejected));
        });
      },
    );
    worker.once('error', (error: Error) => {
      // ERR_WORKER_OUT_OF_MEMORY and friends: the source is too heavy for this machine.
      const oom = (error as { code?: string }).code === 'ERR_WORKER_OUT_OF_MEMORY';
      finish(() => {
        reject(new ModelOptimiseError(oom ? 'out of memory' : error.message, oom));
      });
    });
    worker.once('exit', (code) => {
      finish(() => {
        reject(new ModelOptimiseError(`optimiser exited with code ${String(code)}`, false));
      });
    });
  });
}
