'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { type ActionState, fail, str, toActionState } from '../../lib/action-state';
import { adminSend } from '../../lib/api';

export async function createPage(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await adminSend<{ id: string }>('POST', '/pages', { key: str(fd, 'key') });
  if (!result.ok || !result.data) return toActionState(result, '');
  redirect(`/pages/${result.data.id}?created=1`);
}

export async function saveDraft(
  pageId: string,
  locale: 'pl' | 'en',
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  let blocks: unknown;
  try {
    blocks = JSON.parse(str(fd, 'blocks') || '[]');
  } catch {
    return fail('Niepoprawne bloki.');
  }
  const result = await adminSend('PUT', `/pages/${pageId}/draft/${locale}`, { blocks });
  if (!result.ok) return toActionState(result, '');
  if (str(fd, 'intent') === 'publish') {
    const published = await adminSend('POST', `/pages/${pageId}/publish/${locale}`);
    revalidatePath(`/pages/${pageId}`);
    return toActionState(published, 'Opublikowano - zmiany są już w sklepie.');
  }
  revalidatePath(`/pages/${pageId}`);
  return { ok: true, message: 'Zapisano szkic (niewidoczny w sklepie do publikacji).' };
}

export async function restoreVersion(
  pageId: string,
  versionId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const result = await adminSend('POST', `/pages/${pageId}/restore/${versionId}`);
  revalidatePath(`/pages/${pageId}`);
  return toActionState(result, 'Przywrócono wersję jako szkic.');
}
