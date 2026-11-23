/**
 * Form input helpers shared by the admin (no floats for money, explicit time zone for dates).
 */

/** "49,90" / "49.9" / "1 299" -> 4990 / 4990 / 129900 minor units; null when empty or invalid. */
export function parseMoneyInput(value: string | null | undefined): number | null {
  const v = (value ?? '').replace(/[\s ]/g, '').replace(',', '.');
  if (v === '') return null;
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(v);
  if (!m) return null;
  const whole = Number(m[1]);
  const frac = Number((m[2] ?? '').padEnd(2, '0'));
  return whole * 100 + frac;
}

/** 4990 -> "49,90" (for input default values). */
export function formatMoneyInput(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return '';
  const abs = Math.abs(minor);
  return `${minor < 0 ? '-' : ''}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

const TZ = 'Europe/Warsaw';

function offsetMinutes(utcMillis: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(utcMillis));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((asUtc - utcMillis) / 60000);
}

/** <input type="datetime-local"> value interpreted in Europe/Warsaw -> ISO 8601 with offset. */
export function warsawLocalToIso(value: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value ?? '');
  if (!m) return null;
  const naive = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  let utc = naive - offsetMinutes(naive) * 60000;
  utc = naive - offsetMinutes(utc) * 60000;
  return new Date(utc).toISOString();
}

/** ISO timestamp -> datetime-local value in Europe/Warsaw. */
export function isoToWarsawLocal(value: string | Date | null | undefined): string {
  if (!value) return '';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() + offsetMinutes(date.getTime()) * 60000);
  return local.toISOString().slice(0, 16);
}

/** "Rycerz Zakonny ąę" -> "rycerz-zakonny-ae" (Polish diacritics folded). */
export function slugify(text: string): string {
  const map: Record<string, string> = {
    ą: 'a',
    ć: 'c',
    ę: 'e',
    ł: 'l',
    ń: 'n',
    ó: 'o',
    ś: 's',
    ź: 'z',
    ż: 'z',
  };
  return text
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => map[c] ?? c)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}
