'use client';

import type { AnalyticsEvent } from '@3dmini/contracts';
import { useEffect } from 'react';
import { track } from './analytics';

/** Fires one analytics event when a server-rendered page mounts (consent-gated). */
export function TrackView({
  event,
  props,
}: {
  event: AnalyticsEvent;
  props?: Record<string, unknown>;
}) {
  const key = JSON.stringify(props ?? {});
  useEffect(() => {
    track(event, JSON.parse(key) as Record<string, unknown>);
  }, [event, key]);
  return null;
}
