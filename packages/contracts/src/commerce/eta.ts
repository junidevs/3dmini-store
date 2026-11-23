/**
 * Delivery ETA engine (MASTER_PROMPT <shipping_and_delivery>): lead time in business days +
 * daily cut-off + carrier transit days, skipping weekends and Polish public holidays.
 * Dates are calendar dates in Europe/Warsaw (YYYY-MM-DD).
 */
function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Polish statutory public holidays (incl. Wigilia 24.12 - free since 2025). */
export function polishHolidays(year: number): Set<string> {
  const easter = easterSunday(year);
  const fixed = [
    '01-01',
    '01-06',
    '05-01',
    '05-03',
    '08-15',
    '11-01',
    '11-11',
    '12-24',
    '12-25',
    '12-26',
  ];
  return new Set([
    ...fixed.map((md) => `${year}-${md}`),
    iso(easter),
    iso(addDays(easter, 1)), // Easter Monday
    iso(addDays(easter, 49)), // Pentecost Sunday
    iso(addDays(easter, 60)), // Corpus Christi
  ]);
}

export function isBusinessDay(date: Date, extraHolidays: readonly string[] = []): boolean {
  const dow = date.getUTCDay();
  if (dow === 0 || dow === 6) return false;
  const key = iso(date);
  return !polishHolidays(date.getUTCFullYear()).has(key) && !extraHolidays.includes(key);
}

export function addBusinessDays(
  start: Date,
  days: number,
  extraHolidays: readonly string[] = [],
): Date {
  let d = start;
  let left = days;
  while (left > 0) {
    d = addDays(d, 1);
    if (isBusinessDay(d, extraHolidays)) left -= 1;
  }
  return d;
}

export interface EtaInput {
  /** Current instant. */
  now: Date;
  /** "HH:MM" Europe/Warsaw. */
  cutoff: string;
  leadTimeDays: number;
  transitMinDays: number;
  transitMaxDays: number;
  extraHolidays?: readonly string[];
}

function warsawParts(now: Date): { date: Date; minutes: number } {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return {
    date: new Date(Date.UTC(get('year'), get('month') - 1, get('day'))),
    minutes: get('hour') * 60 + get('minute'),
  };
}

/** Returns the delivery window [from, to] as YYYY-MM-DD. */
export function estimateDelivery(input: EtaInput): { from: string; to: string; dispatch: string } {
  const extra = input.extraHolidays ?? [];
  const { date, minutes } = warsawParts(input.now);
  const [h, m] = input.cutoff.split(':').map(Number);
  const cutoff = (h ?? 13) * 60 + (m ?? 0);
  // Processing starts today if it is a business day before cut-off, otherwise the next one.
  let start = date;
  if (!isBusinessDay(start, extra) || minutes >= cutoff) start = addBusinessDays(start, 1, extra);
  const dispatch =
    input.leadTimeDays > 0 ? addBusinessDays(start, input.leadTimeDays - 1, extra) : start;
  return {
    dispatch: iso(dispatch),
    from: iso(addBusinessDays(dispatch, input.transitMinDays, extra)),
    to: iso(addBusinessDays(dispatch, input.transitMaxDays, extra)),
  };
}
