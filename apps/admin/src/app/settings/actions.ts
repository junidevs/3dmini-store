'use server';

import { revalidatePath } from 'next/cache';
import { type ActionState, bool, fail, str, toActionState } from '../../lib/action-state';
import { adminSend } from '../../lib/api';

export async function updateSetting(
  key: string,
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const kind = str(fd, 'kind');
  const raw = str(fd, 'value');
  let value: unknown = raw;
  if (kind === 'number') {
    if (!/^-?\d+$/.test(raw)) return fail('Podaj liczbę całkowitą.');
    value = Number(raw);
  } else if (kind === 'json') {
    try {
      value = JSON.parse(raw);
    } catch {
      return fail('Niepoprawny JSON.');
    }
  }
  const result = await adminSend('PUT', `/settings/${key}`, { value });
  revalidatePath('/settings');
  return toActionState(result, 'Zapisano - działa od razu we wszystkich procesach.');
}

export async function setFlag(key: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await adminSend('PUT', `/flags/${key}`, { enabled: bool(fd, 'enabled') });
  revalidatePath('/flags');
  return toActionState(result, 'Zapisano.');
}

export async function updateMarket(
  code: string,
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const epr = str(fd, 'eprRegistrationId');
  const result = await adminSend('PUT', `/markets/${code}`, {
    enabled: bool(fd, 'enabled'),
    eprRegistrationId: epr || null,
  });
  revalidatePath('/markets');
  return toActionState(result, 'Zapisano rynek.');
}
