'use client';

import { Popover } from 'radix-ui';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../cn.js';
import { FormValue, fieldTriggerClass, popoverPanelClass } from './select.js';

export interface DatePickerLabels {
  placeholder: string;
  previousMonth: string;
  nextMonth: string;
  time: string;
  today: string;
  clear: string;
  done: string;
}

const LABELS: Record<'pl' | 'en', DatePickerLabels> = {
  pl: {
    placeholder: 'Wybierz datę',
    previousMonth: 'Poprzedni miesiąc',
    nextMonth: 'Następny miesiąc',
    time: 'Godzina',
    today: 'Dziś',
    clear: 'Wyczyść',
    done: 'Gotowe',
  },
  en: {
    placeholder: 'Pick a date',
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    time: 'Time',
    today: 'Today',
    clear: 'Clear',
    done: 'Done',
  },
};

interface Parts {
  y: number;
  m: number; // 1-12
  d: number;
  time: string; // HH:mm
}

const pad = (n: number) => String(n).padStart(2, '0');
const VALUE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/;

function parse(value: string | undefined): Parts | null {
  const m = value ? VALUE_RE.exec(value) : null;
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), time: m[4] ?? '00:00' };
}

function serialize(p: Parts, withTime: boolean): string {
  const date = `${String(p.y)}-${pad(p.m)}-${pad(p.d)}`;
  return withTime ? `${date}T${p.time}` : date;
}

const dayKey = (y: number, m: number, d: number) => `${String(y)}-${pad(m)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Moves a date by whole days (UTC arithmetic: no DST surprises for wall-clock dates). */
function shift(p: { y: number; m: number; d: number }, days: number) {
  const t = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

function todayParts(): Parts {
  const now = new Date();
  return {
    y: now.getFullYear(),
    m: now.getMonth() + 1,
    d: now.getDate(),
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}

function CalendarIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
      <rect x="3.5" y="5" width="17" height="15" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function Arrow({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d={dir === 'left' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface DatePickerProps {
  /** Form field name; submits `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm` (like native inputs). */
  name?: string;
  id?: string;
  /** `date` or `datetime` (local wall-clock time, same format as `datetime-local`). */
  mode?: 'date' | 'datetime';
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Earliest / latest selectable day, `YYYY-MM-DD`. */
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  locale?: 'pl' | 'en';
  labels?: Partial<DatePickerLabels>;
  className?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-describedby'?: string;
}

/**
 * Date / date-time picker styled with the design tokens: a month grid (Monday first, arrow keys,
 * PageUp/PageDown for months) and a 24 h time field. Replaces native date inputs, whose popups
 * ignore the app theme.
 */
export function DatePicker({
  name,
  id,
  mode = 'date',
  value,
  defaultValue,
  onValueChange,
  min,
  max,
  required,
  disabled,
  locale = 'pl',
  labels: labelOverrides,
  className,
  ...aria
}: DatePickerProps) {
  const labels = { ...LABELS[locale], ...labelOverrides };
  const withTime = mode === 'datetime';
  const [inner, setInner] = useState(defaultValue ?? '');
  const current = value ?? inner;
  const selected = parse(current);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => selected ?? todayParts());
  const [focus, setFocus] = useState(() => selected ?? todayParts());
  const gridRef = useRef<HTMLDivElement>(null);
  const tag = locale === 'pl' ? 'pl-PL' : 'en-GB';

  const commit = (next: string) => {
    if (value === undefined) setInner(next);
    onValueChange?.(next);
  };

  const monthTitle = useMemo(
    () =>
      new Intl.DateTimeFormat(tag, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        new Date(Date.UTC(view.y, view.m - 1, 1)),
      ),
    [tag, view.y, view.m],
  );
  const weekdays = useMemo(() => {
    const f = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: 'UTC' });
    // 2024-01-01 is a Monday.
    return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2024, 0, 1 + i))));
  }, [tag]);
  const dayLabel = useMemo(
    () => new Intl.DateTimeFormat(tag, { dateStyle: 'full', timeZone: 'UTC' }),
    [tag],
  );
  const display = useMemo(() => {
    if (!selected) return '';
    const date = new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(Date.UTC(selected.y, selected.m - 1, selected.d)),
    );
    return withTime ? `${date}, ${selected.time}` : date;
  }, [selected, tag, withTime]);

  const outOfRange = (key: string) => (min ? key < min : false) || (max ? key > max : false);

  // Monday-first 6x7 grid around the viewed month.
  const cells = useMemo(() => {
    const first = new Date(Date.UTC(view.y, view.m - 1, 1)).getUTCDay();
    const lead = (first + 6) % 7;
    const start = shift({ y: view.y, m: view.m, d: 1 }, -lead);
    return Array.from({ length: 42 }, (_, i) => shift(start, i));
  }, [view.y, view.m]);

  // Keep keyboard focus on the active day while navigating.
  useEffect(() => {
    if (!open) return;
    const key = dayKey(focus.y, focus.m, focus.d);
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${key}"]`)?.focus();
  }, [focus, open]);

  const moveFocus = (next: { y: number; m: number; d: number }) => {
    setFocus({ ...next, time: focus.time });
    if (next.y !== view.y || next.m !== view.m) setView({ ...next, time: view.time });
  };

  const onGridKey = (e: KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    if (e.key in steps) {
      e.preventDefault();
      moveFocus(shift(focus, steps[e.key] ?? 0));
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      const delta = e.key === 'PageUp' ? -1 : 1;
      const m0 = focus.m - 1 + delta;
      const y = focus.y + Math.floor(m0 / 12);
      const m = (((m0 % 12) + 12) % 12) + 1;
      moveFocus({ y, m, d: Math.min(focus.d, daysIn(y, m)) });
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const weekday = (new Date(Date.UTC(focus.y, focus.m - 1, focus.d)).getUTCDay() + 6) % 7;
      moveFocus(shift(focus, e.key === 'Home' ? -weekday : 6 - weekday));
    }
  };

  const pick = (day: { y: number; m: number; d: number }) => {
    const time = selected?.time ?? (withTime ? '12:00' : '00:00');
    commit(serialize({ ...day, time }, withTime));
    if (!withTime) setOpen(false);
  };

  const today = todayParts();
  const todayKey = dayKey(today.y, today.m, today.d);
  const selectedKey = selected ? dayKey(selected.y, selected.m, selected.d) : '';

  return (
    <>
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          if (next) {
            const base = selected ?? todayParts();
            setView(base);
            setFocus(base);
          }
          setOpen(next);
        }}
      >
        <Popover.Trigger
          type="button"
          id={id}
          disabled={disabled}
          aria-required={required || undefined}
          className={cn(fieldTriggerClass, className)}
          {...aria}
        >
          <span className={cn('min-w-0 truncate', !display && 'text-ink-muted')}>
            {display || labels.placeholder}
          </span>
          <span className="text-ink-muted">
            <CalendarIcon />
          </span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={4}
            collisionPadding={8}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
            }}
            className={cn(popoverPanelClass, 'w-[18.5rem] p-3')}
          >
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                aria-label={labels.previousMonth}
                className="hover:bg-tile grid size-8 place-items-center rounded-full"
                onClick={() => {
                  const m0 = view.m - 2;
                  setView({
                    ...view,
                    y: view.y + Math.floor(m0 / 12),
                    m: (((m0 % 12) + 12) % 12) + 1,
                  });
                }}
              >
                <Arrow dir="left" />
              </button>
              <p className="text-sm font-medium capitalize" aria-live="polite">
                {monthTitle}
              </p>
              <button
                type="button"
                aria-label={labels.nextMonth}
                className="hover:bg-tile grid size-8 place-items-center rounded-full"
                onClick={() => {
                  const m0 = view.m;
                  setView({ ...view, y: view.y + Math.floor(m0 / 12), m: (m0 % 12) + 1 });
                }}
              >
                <Arrow dir="right" />
              </button>
            </div>
            <div
              ref={gridRef}
              role="grid"
              aria-label={monthTitle}
              onKeyDown={onGridKey}
              className="grid grid-cols-7 gap-0.5 text-center"
            >
              {weekdays.map((w) => (
                <span
                  key={w}
                  role="columnheader"
                  className="text-ink-muted py-1 text-[11px] font-medium uppercase"
                >
                  {w.replace('.', '')}
                </span>
              ))}
              {cells.map((c) => {
                const key = dayKey(c.y, c.m, c.d);
                const inMonth = c.m === view.m;
                const isSelected = key === selectedKey;
                const isFocus = key === dayKey(focus.y, focus.m, focus.d);
                const blocked = outOfRange(key);
                return (
                  <button
                    key={key}
                    type="button"
                    role="gridcell"
                    data-day={key}
                    tabIndex={isFocus ? 0 : -1}
                    disabled={blocked}
                    aria-selected={isSelected}
                    aria-label={dayLabel.format(new Date(Date.UTC(c.y, c.m - 1, c.d)))}
                    aria-current={key === todayKey ? 'date' : undefined}
                    onClick={() => {
                      pick(c);
                    }}
                    className={cn(
                      'tabular focus-visible:ring-focus relative grid h-9 place-items-center rounded-full text-sm outline-none focus-visible:ring-2',
                      inMonth ? 'text-ink' : 'text-ink-muted/60',
                      isSelected ? 'bg-accent text-accent-ink font-medium' : 'hover:bg-tile',
                      key === todayKey &&
                        !isSelected &&
                        'font-semibold underline underline-offset-4',
                      blocked && 'cursor-not-allowed line-through opacity-40',
                    )}
                  >
                    {c.d}
                  </button>
                );
              })}
            </div>
            {withTime ? (
              <label className="border-line mt-3 flex items-center justify-between gap-3 border-t pt-3 text-sm">
                <span className="text-ink-muted text-xs font-medium">{labels.time}</span>
                <input
                  type="time"
                  value={selected?.time ?? ''}
                  disabled={!selected}
                  onChange={(e) => {
                    if (selected && /^\d{2}:\d{2}$/.test(e.target.value))
                      commit(serialize({ ...selected, time: e.target.value }, true));
                  }}
                  className="border-line bg-bg text-ink focus:border-ink tabular h-9 w-28 rounded-sm border px-2 text-sm outline-none disabled:opacity-50 [&::-webkit-calendar-picker-indicator]:hidden"
                />
              </label>
            ) : null}
            <div className="border-line mt-3 flex items-center justify-between gap-2 border-t pt-3">
              <div className="flex gap-1">
                <button
                  type="button"
                  className="hover:bg-tile rounded-pill h-8 px-3 text-xs font-medium"
                  onClick={() => {
                    const now = todayParts();
                    commit(serialize({ ...now, time: selected?.time ?? now.time }, withTime));
                    setView(now);
                    setFocus(now);
                    if (!withTime) setOpen(false);
                  }}
                >
                  {labels.today}
                </button>
                {required ? null : (
                  <button
                    type="button"
                    className="text-ink-muted hover:bg-tile rounded-pill h-8 px-3 text-xs font-medium"
                    onClick={() => {
                      commit('');
                      setOpen(false);
                    }}
                  >
                    {labels.clear}
                  </button>
                )}
              </div>
              <Popover.Close className="bg-accent text-accent-ink rounded-pill h-8 px-4 text-xs font-medium hover:opacity-90">
                {labels.done}
              </Popover.Close>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {name ? (
        <FormValue name={name} value={current} required={required} disabled={disabled} />
      ) : null}
    </>
  );
}
