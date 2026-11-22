import { loadEnv } from './env.js';
import { startWorker } from './run.js';

await startWorker(loadEnv());
