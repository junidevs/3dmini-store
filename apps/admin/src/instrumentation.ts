/** Next.js startup hook: validates the server env at boot (ADR-0031). */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  await import('./env');
}
