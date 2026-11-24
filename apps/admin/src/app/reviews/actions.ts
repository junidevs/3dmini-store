'use server';

import { revalidatePath } from 'next/cache';
import { type ActionState, str, toActionState } from '../../lib/action-state';
import { adminSend } from '../../lib/api';

export async function moderateReview(
  id: string,
  status: 'published' | 'rejected',
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const result = await adminSend('POST', `/reviews/${id}/moderate`, {
    status,
    reply: str(fd, 'reply'),
    note: str(fd, 'note'),
  });
  revalidatePath('/reviews');
  return toActionState(
    result,
    status === 'published' ? 'Opublikowano opinię.' : 'Opinia nie zostanie opublikowana.',
  );
}
