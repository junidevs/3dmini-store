'use client';

import { Popover } from 'radix-ui';
import { type KeyboardEvent, useId, useMemo, useRef, useState } from 'react';
import { cn } from '../cn.js';
import { popoverPanelClass } from './select.js';

export interface TagsInputLabels {
  placeholder: string;
  add: (value: string) => string;
  remove: (value: string) => string;
  noSuggestions: string;
  limit: (max: number) => string;
}

const LABELS: Record<'pl' | 'en', TagsInputLabels> = {
  pl: {
    placeholder: 'Wybierz z listy albo wpisz własny…',
    add: (v) => `Dodaj „${v}”`,
    remove: (v) => `Usuń ${v}`,
    noSuggestions: 'Brak podpowiedzi - wpisz własną wartość i naciśnij Enter.',
    limit: (max) => `Maksymalnie ${String(max)} pozycji.`,
  },
  en: {
    placeholder: 'Pick from the list or type your own…',
    add: (v) => `Add “${v}”`,
    remove: (v) => `Remove ${v}`,
    noSuggestions: 'No suggestions - type a value and press Enter.',
    limit: (max) => `Up to ${String(max)} items.`,
  },
};

export interface TagsInputProps {
  /** Every value is submitted as its own `name` entry (read with `FormData#getAll`). */
  name: string;
  id?: string;
  defaultValue?: string[];
  value?: string[];
  onValueChange?: (value: string[]) => void;
  /** Values offered in the dropdown; anything else can be typed and added. */
  suggestions?: string[];
  max?: number;
  maxLength?: number;
  disabled?: boolean;
  locale?: 'pl' | 'en';
  labels?: Partial<TagsInputLabels>;
  className?: string;
  'aria-label'?: string;
}

const norm = (s: string) => s.trim().toLocaleLowerCase();

/**
 * Multi-value combobox: pick from suggestions or type a custom value (Enter / comma adds,
 * Backspace on an empty field removes the last chip, arrows move through the list).
 */
export function TagsInput({
  name,
  id,
  defaultValue,
  value,
  onValueChange,
  suggestions = [],
  max = 10,
  maxLength = 120,
  disabled,
  locale = 'pl',
  labels: labelOverrides,
  className,
  ...aria
}: TagsInputProps) {
  const labels = useMemo(
    () => ({ ...LABELS[locale], ...labelOverrides }),
    [locale, labelOverrides],
  );
  const [inner, setInner] = useState<string[]>(defaultValue ?? []);
  const tags = value ?? inner;
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const full = tags.length >= max;

  const commit = (next: string[]) => {
    if (value === undefined) setInner(next);
    onValueChange?.(next);
  };

  const options = useMemo(() => {
    const chosen = new Set(tags.map(norm));
    const q = norm(text);
    const matches = [...new Set(suggestions)]
      .filter((s) => !chosen.has(norm(s)))
      .filter((s) => !q || norm(s).includes(q));
    const typed = text.trim().slice(0, maxLength);
    const exact = matches.some((s) => norm(s) === q) || chosen.has(q);
    return [
      ...matches.map((s) => ({ value: s, label: s, custom: false })),
      ...(typed && !exact ? [{ value: typed, label: labels.add(typed), custom: true }] : []),
    ];
  }, [tags, text, suggestions, maxLength, labels]);

  const add = (raw: string) => {
    const v = raw.trim().slice(0, maxLength);
    if (!v || full || tags.some((t) => norm(t) === norm(v))) return;
    // Focus stays in the text field: list items cancel their mousedown.
    commit([...tags, v]);
    setText('');
    setActive(0);
  };
  const remove = (index: number) => {
    commit(tags.filter((_, i) => i !== index));
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const n = options.length || 1;
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
    } else if (e.key === 'Enter' || e.key === ',') {
      // Enter never submits the surrounding form from here.
      e.preventDefault();
      const option = open ? options[active] : undefined;
      add(option?.value ?? text);
    } else if (e.key === 'Backspace' && !text && tags.length) {
      remove(tags.length - 1);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const activeId = open && options[active] ? `${listId}-${String(active)}` : undefined;

  return (
    <Popover.Root open={open && !full && !disabled} onOpenChange={setOpen}>
      <Popover.Anchor asChild>
        <div
          className={cn(
            'border-line bg-bg focus-within:border-ink hover:border-ink-muted flex min-h-10 w-full min-w-0 flex-wrap items-center gap-1.5 rounded-sm border px-2 py-1.5 text-sm transition-colors',
            disabled && 'pointer-events-none opacity-50',
            className,
          )}
          onClick={() => {
            inputRef.current?.focus();
          }}
        >
          {tags.map((t, i) => (
            <span
              key={t}
              className="bg-tile text-ink rounded-pill inline-flex max-w-full items-center gap-1 py-0.5 pr-1 pl-2.5 text-xs font-medium"
            >
              <span className="truncate">{t}</span>
              <button
                type="button"
                aria-label={labels.remove(t)}
                className="text-ink-muted hover:text-ink hover:bg-line grid size-5 place-items-center rounded-full"
                onClick={(e) => {
                  e.stopPropagation();
                  remove(i);
                  inputRef.current?.focus();
                }}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.4" />
                </svg>
              </button>
              <input type="hidden" name={name} value={t} disabled={disabled} />
            </span>
          ))}
          <input
            ref={inputRef}
            id={id}
            role="combobox"
            aria-expanded={open && !full}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            value={text}
            disabled={disabled || full}
            maxLength={maxLength}
            placeholder={full ? labels.limit(max) : tags.length ? '' : labels.placeholder}
            onChange={(e) => {
              setText(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onFocus={() => {
              setOpen(true);
            }}
            onKeyDown={onKey}
            className="placeholder:text-ink-muted/70 h-7 min-w-[8rem] flex-1 bg-transparent px-1 outline-none"
            {...aria}
          />
        </div>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
          }}
          onInteractOutside={(e) => {
            // Clicks on the field itself keep the list open.
            if (e.target instanceof Node && inputRef.current?.parentElement?.contains(e.target))
              e.preventDefault();
          }}
          className={cn(
            popoverPanelClass,
            'max-h-72 w-[var(--radix-popover-trigger-width)] min-w-[14rem] overflow-y-auto p-1',
          )}
        >
          <ul id={listId} role="listbox" aria-label={aria['aria-label']}>
            {options.length === 0 ? (
              <li className="text-ink-muted px-3 py-2 text-xs">{labels.noSuggestions}</li>
            ) : (
              options.map((o, i) => (
                <li
                  key={`${o.custom ? 'custom' : 'opt'}-${o.value}`}
                  id={`${listId}-${String(i)}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                  }}
                  onMouseEnter={() => {
                    setActive(i);
                  }}
                  onClick={() => {
                    add(o.value);
                  }}
                  className={cn(
                    'relative flex cursor-pointer items-center rounded-sm py-2 pr-3 pl-8 text-sm select-none',
                    i === active && 'bg-tile',
                    o.custom && 'font-medium',
                  )}
                >
                  {o.custom ? (
                    <span className="absolute left-2.5 text-base leading-none" aria-hidden>
                      +
                    </span>
                  ) : null}
                  {o.label}
                </li>
              ))
            )}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
