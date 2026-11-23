'use client';

import { Select as SelectPrimitive } from 'radix-ui';
import { Children, Fragment, type ReactNode, isValidElement, useMemo, useState } from 'react';
import { cn } from '../cn.js';
import { runtimeNonce } from './nonce.js';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/** Shared trigger look for every form control that opens a popover (select, date, tags). */
export const fieldTriggerClass =
  'border-line bg-bg text-ink flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-sm border px-3 text-left text-sm outline-none transition-colors hover:border-ink-muted focus-visible:border-ink data-[state=open]:border-ink disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger';

/** Shared floating panel look (select list, calendar, suggestions). */
export const popoverPanelClass =
  'border-line bg-surface text-ink z-50 rounded-md border shadow-[0_12px_32px_-12px_rgb(0_0_0/0.25)] outline-none';

// Radix items cannot use the empty string, which our forms use for "none".
const EMPTY = '__empty__';

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

/** Reads `<option>` children (also inside fragments / optgroups) so call sites stay plain JSX. */
function optionsFrom(children: ReactNode, out: SelectOption[] = []): SelectOption[] {
  Children.forEach(children, (child) => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return;
    if (child.type === Fragment || child.type === 'optgroup') {
      optionsFrom(child.props.children, out);
      return;
    }
    if (child.type !== 'option') return;
    const p = child.props as { value?: string | number; disabled?: boolean; children?: ReactNode };
    const label = textOf(p.children);
    const value = p.value === undefined ? label : String(p.value);
    // Radix shows every item with the selected value; the first duplicate wins.
    if (out.some((o) => o.value === value)) return;
    out.push({
      value,
      label,
      ...(p.disabled ? { disabled: true } : {}),
    });
  });
  return out;
}

function Chevron() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
      <path
        d="m6 9 6 6 6-6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M20 6 9 17l-5-5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The submitted value of a custom control. A required field uses a visually hidden text input
 * (hidden inputs skip constraint validation), so the browser still blocks an empty submit.
 */
export function FormValue({
  name,
  value,
  required,
  disabled,
}: {
  name: string;
  value: string;
  required?: boolean | undefined;
  disabled?: boolean | undefined;
}) {
  if (!required) return <input type="hidden" name={name} value={value} disabled={disabled} />;
  return (
    <input
      name={name}
      value={value}
      required
      disabled={disabled}
      tabIndex={-1}
      aria-hidden
      onChange={() => undefined}
      className="pointer-events-none absolute h-px w-px opacity-0"
    />
  );
}

export interface SelectProps {
  /** Form field name; the value is submitted through a hidden input. */
  name?: string;
  id?: string;
  value?: string;
  defaultValue?: string | number;
  onValueChange?: (value: string) => void;
  /** `<option value>` children, or `options`. */
  children?: ReactNode;
  options?: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-describedby'?: string;
}

/**
 * Styled select (Radix) with the same API as a native `<select>` holding `<option>` children:
 * `name` + `defaultValue` for Server Action forms, `value` + `onValueChange` when controlled.
 * The list uses the design tokens in light and dark mode instead of the OS dropdown.
 */
export function Select({
  name,
  id,
  value,
  defaultValue,
  onValueChange,
  children,
  options,
  placeholder,
  disabled,
  required,
  className,
  ...aria
}: SelectProps) {
  const items = useMemo(() => options ?? optionsFrom(children), [options, children]);
  const [inner, setInner] = useState(() =>
    defaultValue === undefined ? (items[0]?.value ?? '') : String(defaultValue),
  );
  const current = value ?? inner;
  const hasEmpty = items.some((o) => o.value === '');
  const radixValue = current === '' ? (hasEmpty ? EMPTY : '') : current;
  return (
    <>
      <SelectPrimitive.Root
        value={radixValue}
        onValueChange={(v) => {
          const next = v === EMPTY ? '' : v;
          if (value === undefined) setInner(next);
          onValueChange?.(next);
        }}
        {...(disabled ? { disabled } : {})}
      >
        <SelectPrimitive.Trigger
          id={id}
          aria-required={required || undefined}
          className={cn(fieldTriggerClass, 'data-[placeholder]:text-ink-muted', className)}
          {...aria}
        >
          <span className="min-w-0 truncate">
            <SelectPrimitive.Value placeholder={placeholder ?? '—'} />
          </span>
          <SelectPrimitive.Icon className="text-ink-muted">
            <Chevron />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={4}
            collisionPadding={8}
            className={cn(
              popoverPanelClass,
              'max-h-[min(22rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden',
            )}
          >
            <SelectPrimitive.Viewport nonce={runtimeNonce()} className="p-1">
              {items.map((o) => (
                <SelectPrimitive.Item
                  key={o.value || EMPTY}
                  value={o.value || EMPTY}
                  {...(o.disabled ? { disabled: true } : {})}
                  className="data-[highlighted]:bg-tile data-[state=checked]:text-ink relative flex cursor-pointer items-center rounded-sm py-2 pr-3 pl-8 text-sm outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50"
                >
                  <SelectPrimitive.ItemIndicator className="absolute left-2.5 inline-flex">
                    <CheckIcon />
                  </SelectPrimitive.ItemIndicator>
                  <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
      {name ? (
        <FormValue name={name} value={current} required={required} disabled={disabled} />
      ) : null}
    </>
  );
}
