'use client';

import { Button } from '@3dmini/ui';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { api } from '../lib/client-api';
import { type ErrorTranslator, describeError } from '../lib/notify';
import { Field, Notice, Select, TextArea, formText } from './fields';

const TOPICS = ['order', 'shipping', 'product', 'payment', 'other'] as const;

/** Contact form -> support ticket (S9). The confirmation e-mail carries the ticket number. */
export function ContactForm({ orderNumber }: { orderNumber: string | null }) {
  const t = useTranslations('help');
  const te = useTranslations('errors') as unknown as ErrorTranslator;
  const tn = useTranslations('notify');
  const m = useMutation({
    mutationFn: (body: unknown) =>
      api<{ number: string }>('/support/tickets', { method: 'POST', body }),
    meta: { success: tn('ticketSent') },
  });
  const fields = m.isError ? describeError(m.error, te).fields : {};
  if (m.isSuccess) return <Notice tone="success">{t('sent')}</Notice>;
  return (
    <form
      className="grid max-w-2xl gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const v = (k: string) => formText(f, k);
        m.mutate({
          email: v('email'),
          name: v('name') || undefined,
          topic: v('topic'),
          subject: v('subject'),
          message: v('message'),
          orderNumber: v('orderNumber') || undefined,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('name')} name="name" autoComplete="name" />
        <Field
          label="E-mail"
          name="email"
          type="email"
          required
          autoComplete="email"
          error={fields.email}
        />
        <Select label={t('topic')} name="topic" defaultValue={orderNumber ? 'order' : 'product'}>
          {TOPICS.map((k) => (
            <option key={k} value={k}>
              {t(`topics.${k}`)}
            </option>
          ))}
        </Select>
        <Field label={t('orderNumber')} name="orderNumber" defaultValue={orderNumber ?? ''} />
      </div>
      <Field
        label={t('subject')}
        name="subject"
        required
        minLength={3}
        maxLength={160}
        error={fields.subject}
      />
      <TextArea
        label={t('message')}
        name="message"
        required
        minLength={10}
        maxLength={5000}
        error={fields.message}
      />
      <Button type="submit" disabled={m.isPending} className="justify-self-start">
        {t('send')}
      </Button>
    </form>
  );
}
