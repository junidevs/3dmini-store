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

/**
 * Anonymous view counter for the admin "Trends" view: one POST per page view, no cookies,
 * no storage, no identifiers - so it needs no consent. The api ignores bots and rate-limits.
 */
export function ViewPing({ slug }: { slug: string }) {
  useEffect(() => {
    void fetch(`/api/products/${encodeURIComponent(slug)}/view`, {
      method: 'POST',
      keepalive: true,
    }).catch(() => undefined);
  }, [slug]);
  return null;
}
