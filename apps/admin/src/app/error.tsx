'use client';

import { toast } from '@3dmini/ui';
import { useEffect } from 'react';

/**
 * Route error boundary for the admin: a page could not load its data (api down, 5xx, timeout).
 * Navigation stays usable; the owner gets the reason, a retry and the error reference for logs.
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    toast.error('Nie udało się wczytać strony', {
      id: `admin-route-${error.digest ?? 'x'}`,
      description: 'Sprawdź, czy kontener api działa, i spróbuj ponownie.',
    });
  }, [error.digest]);
  return (
    <section role="alert" className="grid max-w-xl gap-4 py-16">
      <h1 className="text-2xl font-medium tracking-tight">Nie udało się wczytać strony</h1>
      <p className="text-ink-muted text-sm">
        Panel nie dostał danych z API. Najczęściej to chwilowy restart kontenera api albo
        przekroczony czas odpowiedzi. Spróbuj ponownie; jeśli błąd wraca, sprawdź{' '}
        <code className="font-mono text-xs">docker compose logs api</code>.
      </p>
      {error.digest ? (
        <p className="text-ink-muted font-mono text-xs">Referencja: {error.digest}</p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            reset();
          }}
          className="bg-accent text-accent-ink rounded-pill h-10 px-5 text-sm font-medium"
        >
          Spróbuj ponownie
        </button>
        <a
          href="/"
          className="border-line bg-surface rounded-pill inline-flex h-10 items-center border px-5 text-sm"
        >
          Pulpit
        </a>
      </div>
    </section>
  );
}
