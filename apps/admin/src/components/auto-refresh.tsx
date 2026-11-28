'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Re-fetches the Server Component while a background job runs (e.g. 3D optimisation). */
export function AutoRefresh({ everyMs, maxTimes = 60 }: { everyMs: number; maxTimes?: number }) {
  const router = useRouter();
  useEffect(() => {
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      if (count > maxTimes || document.visibilityState !== 'visible') return;
      router.refresh();
    }, everyMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [router, everyMs, maxTimes]);
  return null;
}
