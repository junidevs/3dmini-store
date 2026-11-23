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
  409: 'Konflikt danych - ktoś zmienił je w międzyczasie albo wartość jest już zajęta.',
  413: 'Plik jest za duży.',
  415: 'Nieobsługiwany format pliku.',
  422: 'Dane nie spełniają reguł platformy.',
  429: 'Za dużo prób - odczekaj chwilę.',
  502: 'API nie odpowiada - sprawdź, czy kontener api działa.',
  503: 'Usługa chwilowo niedostępna - spróbuj za chwilę.',
  504: 'API odpowiada zbyt wolno - spróbuj ponownie.',
};

/** Polish headline for a failed API call (+ the API's technical detail for the owner). */
export function problemMessagePl(status: number, detail?: string): string {
  const base =
    STATUS_PL[status] ??
    (status >= 500 ? 'Błąd serwera - szczegóły są w logach api.' : 'Nie udało się zapisać zmian.');
  return detail ? `${base} ${detail}` : base;
}

export function toActionState(result: SendResult<unknown>, success: string): ActionState {
  if (result.ok) return { ok: true, message: success };
  return {
    ok: false,
    message: problemMessagePl(result.status, result.problem.detail),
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
