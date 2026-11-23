'use client';

import { HELP_PROBLEMS, type HelpProblem, resolveHelp } from '@3dmini/contracts';
import { Button } from '@3dmini/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { type AppLocale, hrefFor } from '../i18n/routing';
import { track } from './analytics';
import type { OrderDto } from './order-view';

/**
 * Order help wizard (MASTER_PROMPT <support>, Steam-style): pick the problem, get the automatic
 * resolution (tracking, cancel, withdrawal, claim, spare part, invoice); only then a ticket.
 */
export function OrderHelp({
  order,
  onAction,
  invoiceHref,
}: {
  order: OrderDto;
  onAction: (action: 'withdraw' | 'claim' | 'cancel') => void;
  invoiceHref: string;
}) {
  const t = useTranslations('order');
  const locale = useLocale() as AppLocale;
  const [problem, setProblem] = useState<HelpProblem | null>(null);
  const result = problem
    ? resolveHelp(problem, {
        can: order.can,
        lines: order.lines,
        shipments: order.shipments.map((s) => ({ trackingNumber: s.trackingNumber ?? '' })),
        shipping: order.shipping,
      })
    : null;
  const contact = `${hrefFor(locale, 'help')}?order=${encodeURIComponent(order.number)}#kontakt`;
  return (
    <section aria-labelledby="wizard-h" className="border-line grid gap-4 rounded-lg border p-5">
      <h3 id="wizard-h" className="font-medium">
        {t('wizardTitle')}
      </h3>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('wizardTitle')}>
        {HELP_PROBLEMS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={problem === p}
            onClick={() => {
              setProblem(p);
            }}
            className={`rounded-pill h-9 border px-4 text-sm transition-colors ${
              problem === p ? 'bg-ink text-bg border-ink' : 'border-line hover:bg-tile'
            }`}
          >
            {t(`wizard.${p}`)}
          </button>
        ))}
      </div>
      {result ? (
        <div className="bg-surface grid gap-3 rounded-md p-4 text-sm" aria-live="polite">
          {result.kind === 'tracking' ? (
            <p>
              {t('wizardTracking')}{' '}
              <span className="font-mono">{result.trackingNumbers.join(', ')}</span>
            </p>
          ) : null}
          {result.kind === 'eta' ? (
            <p>{t('wizardEta', { from: result.etaFrom ?? '—', to: result.etaTo ?? '—' })}</p>
          ) : null}
          {result.kind === 'cancel' ? (
            <div className="flex flex-wrap items-center gap-3">
              <p>{t('wizardCancel')}</p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  onAction('cancel');
                }}
              >
                {t('cancel')}
              </Button>
            </div>
          ) : null}
          {result.kind === 'withdraw' ? (
            <div className="flex flex-wrap items-center gap-3">
              <p>{t('wizardWithdraw')}</p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  track('withdrawal_started', { from: 'wizard' });
                  onAction('withdraw');
                }}
              >
                {t('withdrawButton')}
              </Button>
            </div>
          ) : null}
          {result.kind === 'claim' || result.kind === 'spare_part' ? (
            <div className="flex flex-wrap items-center gap-3">
              <p>{result.kind === 'claim' ? t('wizardClaim') : t('wizardSpare')}</p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  track('claim_started', { from: 'wizard', kind: result.kind });
                  onAction('claim');
                }}
              >
                {t('claim')}
              </Button>
            </div>
          ) : null}
          {result.kind === 'invoice' ? (
            <p>
              <a
                href={invoiceHref}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                {t('invoice')}
              </a>
            </p>
          ) : null}
          {result.kind === 'ticket' ? (
            <p>
              {t(`wizardTicket.${result.reason}`)}{' '}
              <a href={contact} className="underline underline-offset-4">
                {t('contact')}
              </a>
            </p>
          ) : (
            <p className="text-ink-muted text-xs">
              <button
                type="button"
                className="underline underline-offset-4"
                onClick={() => {
                  track('help_wizard_resolved', { problem, resolution: result.kind });
                }}
              >
                {t('wizardSolved')}
              </button>{' '}
              ·{' '}
              <a href={contact} className="underline underline-offset-4">
                {t('wizardStill')}
              </a>
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
