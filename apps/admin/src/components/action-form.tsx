'use client';

import { toast } from '@3dmini/ui';
import {
  Fragment,
  type ReactNode,
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
} from 'react';
import { useFormStatus } from 'react-dom';
import { type ActionState, initialActionState } from '../lib/action-state';

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;
type Counted = ActionState & { okCount: number };
const initialCounted: Counted = { ...initialActionState, okCount: 0 };

/** Pending flag of the enclosing ActionForm (it submits manually, so useFormStatus stays idle). */
const PendingContext = createContext(false);

export function SubmitButton({
  children,
  variant = 'primary',
  size = 'md',
}: {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger';
  size?: 'sm' | 'md';
}) {
  const formPending = useContext(PendingContext);
  const { pending: nativePending } = useFormStatus();
  const pending = formPending || nativePending;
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
  // `okCount` counts successful submissions: with `resetOnSuccess` it keys the fields, so they
  // remount empty (custom select / date / tags controls included).
  const [state, formAction, pending] = useActionState(
    async (prev: Counted, data: FormData): Promise<Counted> => {
      const result = await action(prev, data);
      return { ...result, okCount: prev.okCount + (result.ok ? 1 : 0) };
    },
    initialCounted,
  );
  useEffect(() => {
    // useActionState returns a new object per submission; the initial state has no message.
    if (state === initialCounted || !state.message) return;
    if (state.ok) {
      toast.success(state.message);
    } else {
      const count = state.errors?.length ?? 0;
      toast.error(state.message, {
        description: count ? `Pola do poprawy: ${count} (lista pod formularzem).` : undefined,
      });
    }
  }, [state]);
  return (
    <form
      // Submitted by hand instead of `action={formAction}`: React resets an action form after
      // every submission, which put custom selects back to their old values and wiped the
      // user's input after a validation error.
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (confirmMessage && !window.confirm(confirmMessage)) return;
        const submitter = e.nativeEvent.submitter;
        const data = new FormData(e.currentTarget, submitter);
        startTransition(() => {
          formAction(data);
        });
      }}
      className={className ?? (inline ? 'flex flex-wrap items-end gap-2' : 'grid gap-5')}
    >
      <PendingContext.Provider value={pending}>
        <Fragment key={resetOnSuccess ? state.okCount : 0}>{children}</Fragment>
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
      </PendingContext.Provider>
    </form>
  );
}
