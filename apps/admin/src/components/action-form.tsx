'use client';

import { toast } from '@3dmini/ui';
import { type ReactNode, useActionState, useEffect, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { type ActionState, initialActionState } from '../lib/action-state';

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

export function SubmitButton({
  children,
  variant = 'primary',
  size = 'md',
}: {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger';
  size?: 'sm' | 'md';
}) {
  const { pending } = useFormStatus();
  const styles = {
    primary: 'bg-accent text-accent-ink hover:opacity-90',
    secondary: 'border border-line bg-surface text-ink hover:bg-tile',
    danger: 'border border-line bg-surface text-danger hover:bg-tile',
  }[variant];
  return (
    <button
      type="submit"
      disabled={pending}
      className={`rounded-pill inline-flex items-center justify-center gap-2 font-medium transition-opacity disabled:opacity-50 ${
        size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-5 text-sm'
      } ${styles}`}
    >
      {pending ? '…' : children}
    </button>
  );
}

/**
 * Form bound to a Server Action. Every result is announced as a toast (success / error with the
 * number of invalid fields); field errors from the API stay listed under the form.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  className,
  resetOnSuccess = false,
  inline = false,
  confirmMessage,
  submitVariant = 'primary',
}: {
  action: Action;
  children: ReactNode;
  submitLabel?: string;
  className?: string;
  resetOnSuccess?: boolean;
  inline?: boolean;
  /** Asks before submitting (destructive actions). */
  confirmMessage?: string;
  submitVariant?: 'primary' | 'secondary' | 'danger';
}) {
  const [state, formAction] = useActionState(action, initialActionState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // useActionState returns a new object per submission; the initial state has no message.
    if (state === initialActionState || !state.message) return;
    if (state.ok) {
      toast.success(state.message);
      if (resetOnSuccess) formRef.current?.reset();
    } else {
      const count = state.errors?.length ?? 0;
      toast.error(state.message, {
        description: count ? `Pola do poprawy: ${count} (lista pod formularzem).` : undefined,
      });
    }
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={(e) => {
        if (confirmMessage && !window.confirm(confirmMessage)) e.preventDefault();
      }}
      className={className ?? (inline ? 'flex flex-wrap items-end gap-2' : 'grid gap-5')}
    >
      {children}
      <div className={inline ? 'flex items-center gap-2' : 'flex flex-wrap items-center gap-3'}>
        {submitLabel ? (
          <SubmitButton size={inline ? 'sm' : 'md'} variant={submitVariant}>
            {submitLabel}
          </SubmitButton>
        ) : null}
      </div>
      {state.errors?.length ? (
        <ul className="text-danger grid gap-1 text-xs">
          {state.errors.map((e) => (
            <li key={`${e.path}-${e.message}`}>
              <span className="font-mono">{e.path}</span>: {e.message}
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}
