'use client';

import { useEffect, useState } from 'react';

function parts(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d > 0 ? `${d}d ` : ''}${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** Live countdown; the server renders the initial value so there is no layout shift. */
export function Countdown({ endsAt, initialNow }: { endsAt: string; initialNow: number }) {
  const end = Date.parse(endsAt);
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(id);
    };
  }, []);
  return (
    <time
      dateTime={endsAt}
      className="tabular font-mono text-2xl font-semibold"
      suppressHydrationWarning
    >
      {parts(end - now)}
    </time>
  );
}
