'use client';

import { useSyncExternalStore } from 'react';

const noop = () => () => undefined;

/** Browser-only value without a setState-in-effect round trip (server renders `fallback`). */
export function useClientValue<T>(read: () => T, fallback: T): T {
  return useSyncExternalStore(noop, read, () => fallback);
}

function everySecond(cb: () => void) {
  const id = window.setInterval(cb, 1000);
  return () => {
    window.clearInterval(id);
  };
}

/** Current time in ms, ticking every second on the client; null during server render. */
export function useNow(): number | null {
  return useSyncExternalStore(
    everySecond,
    () => Math.floor(Date.now() / 1000) * 1000,
    () => null,
  );
}
