'use server';

import { THEME_TOKENS, slugify, warsawLocalToIso } from '@3dmini/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { type ActionState, bool, int, str, toActionState } from '../../lib/action-state';
import { adminSend } from '../../lib/api';

function categoryInput(fd: FormData) {
  const themeEnabled = bool(fd, 'theme.enabled');
  const theme = themeEnabled
    ? Object.fromEntries(THEME_TOKENS.map((t) => [t, str(fd, `theme.${t}`).toUpperCase()]))
    : null;
  const name = (l: string) => str(fd, `${l}.name`);
  return {
    key: str(fd, 'key') || slugify(name('en') || name('pl')),
    position: int(fd, 'position', 0),
    themeKey: str(fd, 'themeKey') || null,
    theme,
    atmosphere: str(fd, 'atmosphere') || null,
    publishAt: warsawLocalToIso(str(fd, 'publishAt')),
    unpublishAt: warsawLocalToIso(str(fd, 'unpublishAt')),
    isPlaceholder: bool(fd, 'isPlaceholder'),
    translations: Object.fromEntries(
      (['pl', 'en'] as const).map((l) => [
        l,
        {
          name: name(l),
          slug: str(fd, `${l}.slug`) || slugify(name(l)),
          description: str(fd, `${l}.description`),
        },
      ]),
    ),
  };
}

export async function createCategory(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await adminSend<{ id: string }>('POST', '/categories', categoryInput(fd));
  if (!result.ok || !result.data) return toActionState(result, '');
  redirect(`/categories/${result.data.id}?created=1`);
}

export async function updateCategory(
  id: string,
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const result = await adminSend('PUT', `/categories/${id}`, categoryInput(fd));
  revalidatePath(`/categories/${id}`);
  return toActionState(result, 'Zapisano kategorię.');
}

export async function deleteCategory(id: string, _prev: ActionState): Promise<ActionState> {
  const result = await adminSend('DELETE', `/categories/${id}`);
  if (!result.ok) return toActionState(result, '');
  redirect('/categories?deleted=1');
}
