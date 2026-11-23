'use client';

import { ANALYTICS_EVENTS, ATTRIBUTION_KEYS, type AnalyticsEvent } from '@3dmini/contracts';
import { useEffect } from 'react';

/**
 * Consent-gated analytics (MASTER_PROMPT <seo_and_analytics>): consent manager first, then
 * Google tags with Consent Mode v2 (defaults denied; analytics_storage granted only after the
 * analytics consent, ad_* stay denied - the banner has no marketing category) and PostHog EU
 * through its public capture API (no SDK, no session replay).
 * Google: either Google Tag Manager (`GTM_CONTAINER_ID`, configure GA4/Ads tags in the
 * container) or GA4 directly (`GA4_MEASUREMENT_ID`); with both set only GTM loads, so page
 * views are not counted twice. Events go to `dataLayer` (GTM) or `gtag('event')` (GA4).
 * Nothing loads when the keys are not configured (local development) or consent is missing.
 */
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __analytics?: {
      posthogKey?: string | undefined;
      posthogHost?: string | undefined;
      gtm: boolean;
      enabled: boolean;
    };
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
  if (cfg.gtm) window.dataLayer?.push({ event, ...props });
  else window.gtag?.('event', event, props);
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

/** Consent Mode v2 defaults: must be in dataLayer before any Google tag runs. */
function consentDefaults(): void {
  if (window.gtag) return;
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag() {
    // gtag.js and GTM expect the Arguments object, not an array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer?.push(arguments);
  };
  window.gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    wait_for_update: 500,
  });
}

function loadScript(id: string, src: string, nonce: string | undefined): void {
  if (document.getElementById(id)) return;
  const s = document.createElement('script');
  s.id = id;
  s.async = true;
  if (nonce) s.nonce = nonce;
  s.src = src;
  document.head.appendChild(s);
}

function loadGtm(id: string, nonce: string | undefined): void {
  if (document.getElementById('gtm')) return;
  window.dataLayer?.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  loadScript('gtm', `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`, nonce);
}

function loadGa4(id: string, nonce: string | undefined): void {
  if (document.getElementById('ga4')) return;
  window.gtag?.('js', new Date());
  window.gtag?.('config', id, { anonymize_ip: true });
  loadScript('ga4', `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`, nonce);
}

export function Analytics({
  gtmId,
  ga4Id,
  posthogKey,
  posthogHost,
  nonce,
}: {
  gtmId?: string | undefined;
  ga4Id?: string | undefined;
  posthogKey?: string | undefined;
  posthogHost?: string | undefined;
  nonce?: string | undefined;
}) {
  useEffect(() => {
    captureAttribution();
    const google = Boolean(gtmId ?? ga4Id);
    const start = () => {
      const enabled = Boolean(google || posthogKey);
      window.__analytics = { enabled, gtm: Boolean(gtmId), posthogKey, posthogHost };
      if (!enabled) return;
      if (google) consentDefaults();
      if (!consentGiven()) {
        // Withdrawal: Google tags already on the page stop storing analytics cookies.
        window.gtag?.('consent', 'update', { analytics_storage: 'denied' });
        return;
      }
      window.gtag?.('consent', 'update', { analytics_storage: 'granted' });
      if (gtmId) loadGtm(gtmId, nonce);
      else if (ga4Id) loadGa4(ga4Id, nonce);
    };
    start();
    window.addEventListener('consent-change', start);
    return () => {
      window.removeEventListener('consent-change', start);
    };
  }, [gtmId, ga4Id, posthogKey, posthogHost, nonce]);
  return null;
}
