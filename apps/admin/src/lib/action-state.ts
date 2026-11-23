import type { SendResult } from './api';

/** Result shape of every admin Server Action (rendered by <ActionForm>). */
export interface ActionState {
  ok: boolean;
  message: string;
  errors?: { path: string; message: string }[];
}

export const initialActionState: ActionState = { ok: false, message: '' };

const STATUS_PL: Record<number, string> = {
  400: 'Popraw zaznaczone pola.',
  401: 'Brak dostępu - zaloguj się ponownie.',
  403: 'Twoja rola nie pozwala na tę zmianę.',
  404: 'Nie znaleziono - odśwież stronę.',
  409: 'Konflikt danych.',
  413: 'Plik jest za duży.',
  422: 'Dane nie spełniają reguł platformy.',
};

export function toActionState(result: SendResult<unknown>, success: string): ActionState {
  if (result.ok) return { ok: true, message: success };
  const base = STATUS_PL[result.status] ?? 'Nie udało się zapisać zmian.';
  const detail = result.problem.detail ? ` ${result.problem.detail}` : '';
  return {
    ok: false,
    message: `${base}${detail}`,
    ...(result.problem.errors ? { errors: result.problem.errors } : {}),
  };
}

export function fail(message: string): ActionState {
  return { ok: false, message };
}

/** FormData helpers (all values arrive as strings). */
export const str = (fd: FormData, key: string): string => {
  const v = fd.get(key);
  return typeof v === 'string' ? v.trim() : '';
};
export const int = (fd: FormData, key: string, fallback = 0): number => {
  const n = Number.parseInt(str(fd, key), 10);
  return Number.isFinite(n) ? n : fallback;
};
export const bool = (fd: FormData, key: string): boolean =>
  fd.get(key) === 'on' || fd.get(key) === 'true';
