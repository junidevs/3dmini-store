import { type Currency, formatMoney } from '@3dmini/contracts';

/**
 * Transactional email templates (PL/EN). Plain, accessible HTML + text alternative; no tracking
 * pixels; every order email links to the order page with the withdrawal button
 * (MASTER_PROMPT <returns_and_claims>).
 */
export type Locale = 'pl' | 'en';

export interface Email {
  subject: string;
  html: string;
  text: string;
}

const esc = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

function layout(
  brand: string,
  title: string,
  paragraphs: string[],
  cta?: { label: string; url: string },
  footer?: string,
): Email {
  const html = `<!doctype html><html><body style="margin:0;background:#fafaf9;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#0a0a0a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border:1px solid #e7e5e4;border-radius:16px" cellpadding="0" cellspacing="0"><tr><td style="padding:32px">
<p style="margin:0 0 24px;font-weight:600;letter-spacing:-0.01em">${esc(brand)}</p>
<h1 style="margin:0 0 16px;font-size:22px;font-weight:500;letter-spacing:-0.02em">${esc(title)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 12px;line-height:1.55;color:#3f3e3b">${p}</p>`).join('')}
${cta ? `<p style="margin:24px 0 0"><a href="${esc(cta.url)}" style="display:inline-block;background:#0a0a0a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:500">${esc(cta.label)}</a></p>` : ''}
</td></tr></table>
<p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#5f5e5a;line-height:1.5">${footer ?? ''}</p>
</td></tr></table></body></html>`;
  const strip = (s: string) => s.replace(/<[^>]+>/g, '');
  const text = [
    title,
    '',
    ...paragraphs.map(strip),
    ...(cta ? ['', `${cta.label}: ${cta.url}`] : []),
    '',
    strip(footer ?? ''),
  ].join('\n');
  return { subject: title, html, text };
}

const T = {
  pl: {
    footer: (orderUrl: string) =>
      `Możesz odstąpić od umowy w ciągu 14 dni od doręczenia - <a href="${esc(orderUrl)}">Odstąp od umowy tutaj</a>. Pytania? Odpowiedz na tę wiadomość lub napisz przez formularz kontaktowy.`,
    viewOrder: 'Zobacz zamówienie',
  },
  en: {
    footer: (orderUrl: string) =>
      `You can withdraw from the contract within 14 days of delivery - <a href="${esc(orderUrl)}">Withdraw from contract here</a>. Questions? Reply to this email or use the contact form.`,
    viewOrder: 'View order',
  },
} as const;

export interface OrderEmailData {
  brand: string;
  locale: Locale;
  number: string;
  orderUrl: string;
  totalMinor: number;
  currency: Currency;
  etaFrom: string | null;
  etaTo: string | null;
  lines: { name: string; quantity: number; scaleMm: number }[];
  paymentMethod: string;
}

const money = (d: OrderEmailData) =>
  formatMoney(
    { amountMinor: d.totalMinor, currency: d.currency },
    d.locale === 'pl' ? 'pl-PL' : 'en-IE',
  );
const items = (d: OrderEmailData) =>
  d.lines.map((l) => `${l.quantity} × ${esc(l.name)} (${l.scaleMm} mm)`).join('<br>');

export const emails = {
  orderPlaced(d: OrderEmailData): Email {
    const pl = d.locale === 'pl';
    const cod = d.paymentMethod === 'cod';
    return layout(
      d.brand,
      pl ? `Dziękujemy za zamówienie ${d.number}` : `Thank you for your order ${d.number}`,
      [
        items(d),
        `${pl ? 'Razem' : 'Total'}: <strong>${money(d)}</strong>${cod ? (pl ? ' - płatność przy odbiorze' : ' - cash on delivery') : ''}`,
        d.etaFrom
          ? `${pl ? 'Przewidywana dostawa' : 'Estimated delivery'}: ${d.etaFrom} - ${d.etaTo ?? ''}`
          : '',
        cod
          ? pl
            ? 'Zaczynamy realizację.'
            : 'We are starting to prepare your order.'
          : pl
            ? 'Czekamy na potwierdzenie płatności.'
            : 'We are waiting for the payment confirmation.',
      ].filter(Boolean),
      { label: T[d.locale].viewOrder, url: d.orderUrl },
      T[d.locale].footer(d.orderUrl),
    );
  },
  paymentReceived(d: OrderEmailData): Email {
    const pl = d.locale === 'pl';
    return layout(
      d.brand,
      pl ? `Płatność za ${d.number} przyjęta` : `Payment for ${d.number} received`,
      [
        pl
          ? `Otrzymaliśmy ${money(d)}. Faktura jest dostępna na stronie zamówienia.`
          : `We received ${money(d)}. The invoice is available on the order page.`,
        items(d),
      ],
      { label: T[d.locale].viewOrder, url: d.orderUrl },
      T[d.locale].footer(d.orderUrl),
    );
  },
  paymentFailed(d: OrderEmailData): Email {
    const pl = d.locale === 'pl';
    return layout(
      d.brand,
      pl ? `Płatność za ${d.number} nie powiodła się` : `Payment for ${d.number} failed`,
      [
        pl
          ? 'Twoje produkty są jeszcze zarezerwowane. Możesz spróbować ponownie inną metodą.'
          : 'Your items are still reserved. You can try again with another method.',
      ],
      { label: pl ? 'Zapłać ponownie' : 'Pay again', url: d.orderUrl },
    );
  },
  cancelled(d: OrderEmailData): Email {
    const pl = d.locale === 'pl';
    return layout(
      d.brand,
      pl ? `Zamówienie ${d.number} zostało anulowane` : `Order ${d.number} was cancelled`,
      [
        pl
          ? 'Jeśli zamówienie było opłacone, zwrot środków wraca na oryginalną metodę płatności.'
          : 'If the order was paid, the refund goes back to the original payment method.',
      ],
      { label: T[d.locale].viewOrder, url: d.orderUrl },
    );
  },
  shipped(d: OrderEmailData, tracking: string, carrier: string): Email {
    const pl = d.locale === 'pl';
    return layout(
      d.brand,
      pl ? `Zamówienie ${d.number} jest w drodze` : `Order ${d.number} is on its way`,
      [
        items(d),
        `${pl ? 'Przewoźnik' : 'Carrier'}: ${esc(carrier.toUpperCase())} · ${pl ? 'numer przesyłki' : 'tracking number'}: <strong>${esc(tracking)}</strong>`,
      ],
      { label: T[d.locale].viewOrder, url: d.orderUrl },
      T[d.locale].footer(d.orderUrl),
    );
  },
  delivered(d: OrderEmailData): Email {
    const pl = d.locale === 'pl';
    return layout(
      d.brand,
      pl ? `Zamówienie ${d.number} dostarczone` : `Order ${d.number} delivered`,
      [
        pl
          ? 'Mamy nadzieję, że figurki dotarły bezpiecznie. Jeśli coś jest nie tak, zgłoś to na stronie zamówienia - wyślemy brakującą część.'
          : 'We hope the miniatures arrived safely. If anything is wrong, report it on the order page - we will send the missing part.',
      ],
      { label: T[d.locale].viewOrder, url: d.orderUrl },
      T[d.locale].footer(d.orderUrl),
    );
  },
  withdrawalAck(d: OrderEmailData, at: Date, statement: { name: string; items: string[] }): Email {
    const pl = d.locale === 'pl';
    const when = at.toLocaleString(pl ? 'pl-PL' : 'en-GB', { timeZone: 'Europe/Warsaw' });
    return layout(
      d.brand,
      pl
        ? `Potwierdzenie odstąpienia od umowy - ${d.number}`
        : `Withdrawal confirmation - ${d.number}`,
      [
        pl
          ? `Otrzymaliśmy Twoje oświadczenie o odstąpieniu od umowy złożone ${when}.`
          : `We received your statement of withdrawal from the contract submitted on ${when}.`,
        `${pl ? 'Imię i nazwisko' : 'Name'}: ${esc(statement.name)}`,
        `${pl ? 'Produkty' : 'Items'}:<br>${statement.items.map(esc).join('<br>')}`,
        pl
          ? 'Zwrot środków nastąpi w ciągu 14 dni, na oryginalną metodę płatności, łącznie z kosztem standardowej dostawy. Możemy wstrzymać zwrot do czasu otrzymania towaru lub dowodu jego odesłania.'
          : 'The refund will be made within 14 days to the original payment method, including standard delivery. We may withhold it until we receive the goods or proof of sending.',
      ],
      { label: T[d.locale].viewOrder, url: d.orderUrl },
    );
  },
  refund(d: OrderEmailData, amountMinor: number): Email {
    const pl = d.locale === 'pl';
    const amount = formatMoney({ amountMinor, currency: d.currency }, pl ? 'pl-PL' : 'en-IE');
    return layout(
      d.brand,
      pl ? `Zwrot ${amount} - ${d.number}` : `Refund ${amount} - ${d.number}`,
      [
        pl
          ? 'Zwrot został zlecony na oryginalną metodę płatności.'
          : 'The refund was issued to the original payment method.',
      ],
      { label: T[d.locale].viewOrder, url: d.orderUrl },
    );
  },
  claimReceived(d: OrderEmailData): Email {
    const pl = d.locale === 'pl';
    return layout(
      d.brand,
      pl ? `Zgłoszenie reklamacyjne - ${d.number}` : `Claim received - ${d.number}`,
      [
        pl
          ? 'Dziękujemy. Zgłoszenie rozpatruje człowiek - odpowiemy w ciągu 1-2 dni roboczych.'
          : 'Thank you. A person reviews every claim - we will reply within 1-2 business days.',
      ],
      { label: T[d.locale].viewOrder, url: d.orderUrl },
    );
  },
  ticketReceived(brand: string, locale: Locale, number: number, subject: string): Email {
    const pl = locale === 'pl';
    return layout(
      brand,
      pl ? `Zgłoszenie #${number}: ${subject}` : `Ticket #${number}: ${subject}`,
      [
        pl
          ? 'Otrzymaliśmy wiadomość. Odpowiadamy w ciągu 1 dnia roboczego.'
          : 'We received your message. We reply within 1 business day.',
      ],
    );
  },
  ticketReply(
    brand: string,
    _locale: Locale,
    number: number,
    subject: string,
    body: string,
  ): Email {
    return layout(brand, `Re: #${number} ${subject}`, [esc(body).replace(/\n/g, '<br>')]);
  },
  magicLink(brand: string, locale: Locale, url: string): Email {
    const pl = locale === 'pl';
    return layout(
      brand,
      pl ? 'Zaloguj się do konta' : 'Sign in to your account',
      [
        pl
          ? 'Link jest ważny 15 minut i działa jeden raz. Jeśli to nie Ty, zignoruj tę wiadomość.'
          : 'The link is valid for 15 minutes and works once. If this was not you, ignore this email.',
      ],
      { label: pl ? 'Zaloguj się' : 'Sign in', url },
    );
  },
  backInStock(
    brand: string,
    locale: Locale,
    product: string,
    url: string,
    kind: 'back_in_stock' | 'drop',
  ): Email {
    const pl = locale === 'pl';
    const drop = kind === 'drop';
    return layout(
      brand,
      drop
        ? pl
          ? `Drop otwarty: ${product}`
          : `Drop is live: ${product}`
        : pl
          ? `${product} znowu dostępny`
          : `${product} is back in stock`,
      [
        drop
          ? pl
            ? 'Zapisałeś się na listę oczekujących. Sprzedaż właśnie ruszyła - liczba sztuk jest ograniczona.'
            : 'You joined the waitlist. Sales just opened - quantities are limited.'
          : pl
            ? 'Produkt, na który czekałeś, jest znowu na stanie. Rezerwujemy sztuki dopiero przy zamówieniu.'
            : 'The item you were waiting for is back. Units are reserved only when you order.',
        pl
          ? 'To jednorazowe powiadomienie - nie zapisujemy Cię do newslettera.'
          : 'This is a one-off notification - you are not subscribed to a newsletter.',
      ],
      { label: pl ? 'Zobacz produkt' : 'View product', url },
    );
  },
  loginAlert(
    brand: string,
    locale: Locale,
    device: string,
    method: string,
    accountUrl: string,
  ): Email {
    const pl = locale === 'pl';
    return layout(
      brand,
      pl ? 'Nowe logowanie do konta' : 'New sign-in to your account',
      [
        pl
          ? `Zalogowano się na nowym urządzeniu (${method === 'passkey' ? 'klucz dostępu' : 'link e-mail'}).`
          : `Someone signed in on a new device (${method === 'passkey' ? 'passkey' : 'email link'}).`,
        `${pl ? 'Urządzenie' : 'Device'}: ${esc(device.slice(0, 160))}`,
        pl
          ? 'Jeśli to nie Ty, wyloguj to urządzenie na stronie konta.'
          : 'If this was not you, sign that device out on the account page.',
      ],
      { label: pl ? 'Zarządzaj urządzeniami' : 'Manage devices', url: accountUrl },
    );
  },
  staffReport(brand: string, title: string, lines: string[], url: string): Email {
    return layout(brand, title, lines.map(esc), { label: 'Otwórz panel', url });
  },
};
