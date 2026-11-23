'use client';

import { ANALYTICS_EVENTS, ATTRIBUTION_KEYS, type AnalyticsEvent } from '@3dmini/contracts';
import { useEffect } from 'react';

/**
 * Consent-gated analytics (MASTER_PROMPT <seo_and_analytics>): consent manager first, then
 * GA4 with Consent Mode v2 (default denied, updated to granted only after "accept all") and
 * PostHog EU through its public capture API (no SDK, no session replay without consent).
 * Nothing loads when the keys are not configured (local development) or consent is missing.
 */
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __analytics?: { posthogKey?: string; posthogHost?: string; enabled: boolean };
  }
}

const DISTINCT_KEY = 'ph_distinct';

function consentGiven(): boolean {
  return /(?:^|;\s*)consent=all(?:;|$)/.test(document.cookie);
}

function distinctId(): string {
  try {
    let id = sessionStorage.getItem(DISTINCT_KEY);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(DISTINCT_KEY, id);
    }
    return id;
  } catch {
    return 'anonymous';
  }
}

/** Typed analytics event; a no-op until consent is given and a provider is configured. */
export function track(event: AnalyticsEvent, props: Record<string, unknown> = {}): void {
  if (typeof window === 'undefined' || !ANALYTICS_EVENTS.includes(event)) return;
  const cfg = window.__analytics;
  if (!cfg?.enabled || !consentGiven()) return;
  window.gtag?.('event', event, props);
  if (cfg.posthogKey && cfg.posthogHost) {
    void fetch(`${cfg.posthogHost.replace(/\/$/, '')}/capture/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        api_key: cfg.posthogKey,
        event,
        distinct_id: distinctId(),
        properties: { ...props, $current_url: window.location.pathname },
      }),
    }).catch(() => undefined);
  }
}

/** UTM and click ids from the landing URL, kept for this tab and sent with the order. */
export function readAttribution(): Record<string, string> | undefined {
  try {
    const raw = sessionStorage.getItem('attribution');
    return raw ? (JSON.parse(raw) as Record<string, string>) : undefined;
  } catch {
    return undefined;
  }
}

function captureAttribution(): void {
  try {
    if (sessionStorage.getItem('attribution')) return;
    const params = new URLSearchParams(window.location.search);
    const found: Record<string, string> = {};
    for (const k of ATTRIBUTION_KEYS) {
      const v = params.get(k);
      if (v) found[k] = v.slice(0, 200);
    }
    if (Object.keys(found).length === 0 && !document.referrer) return;
    found.landing = window.location.pathname.slice(0, 300);
    if (document.referrer && !document.referrer.startsWith(window.location.origin))
      found.referrer = document.referrer.slice(0, 300);
    sessionStorage.setItem('attribution', JSON.stringify(found));
  } catch {
    // storage blocked - attribution is optional
  }
}

function loadGa4(id: string, nonce: string | undefined): void {
  if (document.getElementById('ga4')) return;
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  });
  window.gtag('consent', 'update', { analytics_storage: 'granted' });
  window.gtag('js', new Date());
  window.gtag('config', id, { anonymize_ip: true });
  const s = document.createElement('script');
  s.id = 'ga4';
  s.async = true;
  if (nonce) s.nonce = nonce;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(s);
}

export function Analytics({
  ga4Id,
  posthogKey,
  posthogHost,
  nonce,
}: {
  ga4Id?: string | undefined;
  posthogKey?: string | undefined;
  posthogHost?: string | undefined;
  nonce?: string | undefined;
}) {
  useEffect(() => {
    captureAttribution();
    const start = () => {
      const enabled = Boolean(ga4Id ?? posthogKey);
      window.__analytics = { enabled, posthogKey, posthogHost };
      if (!enabled || !consentGiven()) return;
      if (ga4Id) loadGa4(ga4Id, nonce);
    };
    start();
    window.addEventListener('consent-change', start);
    return () => {
      window.removeEventListener('consent-change', start);
    };
  }, [ga4Id, posthogKey, posthogHost, nonce]);
  return null;
}
