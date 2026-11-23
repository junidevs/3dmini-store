'use server';

import { parseMoneyInput, slugify, warsawLocalToIso } from '@3dmini/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { type ActionState, bool, fail, int, str, toActionState } from '../../lib/action-state';
import { adminSend } from '../../lib/api';

function productInput(fd: FormData) {
  const name = (locale: string) => str(fd, `${locale}.name`);
  const postProcessing = str(fd, 'craft.postProcessing')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  const layer = int(fd, 'craft.layerHeightMicrons', 0);
  const edition = int(fd, 'editionSize', 0);
  return {
    key: str(fd, 'key') || slugify(name('en') || name('pl')),
    categoryId: str(fd, 'categoryId'),
    productType: str(fd, 'productType'),
    availability: str(fd, 'availability'),
    status: str(fd, 'status') || 'draft',
    partCount: int(fd, 'partCount', 1),
    assemblyRequired: bool(fd, 'assemblyRequired'),
    editionSize: edition > 0 ? edition : null,
    craftSpecs: {
      ...(str(fd, 'craft.printer') ? { printer: str(fd, 'craft.printer') } : {}),
      ...(str(fd, 'craft.resin') ? { resin: str(fd, 'craft.resin') } : {}),
      ...(layer > 0 ? { layerHeightMicrons: layer } : {}),
      ...(postProcessing.length ? { postProcessing } : {}),
    },
    position: int(fd, 'position', 0),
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

export async function createProduct(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await adminSend<{ id: string }>('POST', '/products', productInput(fd));
  if (!result.ok || !result.data) return toActionState(result, '');
  redirect(`/products/${result.data.id}?created=1`);
}

export async function updateProduct(
  id: string,
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const result = await adminSend('PUT', `/products/${id}`, productInput(fd));
  revalidatePath(`/products/${id}`);
  return toActionState(result, 'Zapisano produkt.');
}

export async function deleteProduct(id: string, _prev: ActionState): Promise<ActionState> {
  const result = await adminSend<{ result: string }>('DELETE', `/products/${id}`);
  if (!result.ok) return toActionState(result, '');
  if (result.data?.result === 'deleted') redirect('/products?deleted=1');
  revalidatePath(`/products/${id}`);
  return {
    ok: true,
    message: 'Produkt był już sprzedawany, więc został zarchiwizowany (historia zostaje).',
  };
}

function variantInput(fd: FormData) {
  return {
    sku: str(fd, 'sku').toUpperCase(),
    scaleMm: int(fd, 'scaleMm', 32),
    finish: str(fd, 'finish'),
    taxClass: str(fd, 'taxClass') || 'standard',
    position: int(fd, 'position', 0),
  };
}

export async function createVariant(
  productId: string,
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const result = await adminSend('POST', `/products/${productId}/variants`, variantInput(fd));
  revalidatePath(`/products/${productId}`);
  return toActionState(result, 'Dodano wariant - ustaw ceny i stan magazynowy.');
}

export async function updateVariant(
  productId: string,
  variantId: string,
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const result = await adminSend('PUT', `/variants/${variantId}`, variantInput(fd));
  revalidatePath(`/products/${productId}`);
  return toActionState(result, 'Zapisano wariant.');
}

export async function deleteVariant(
  productId: string,
  variantId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const result = await adminSend('DELETE', `/variants/${variantId}`);
  revalidatePath(`/products/${productId}`);
  return toActionState(result, 'Usunięto wariant.');
}

export async function setPrices(
  productId: string,
  variantId: string,
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const body: Record<string, { amountMinor: number; compareAtMinor: number | null } | null> = {};
  for (const currency of ['PLN', 'EUR', 'USD'] as const) {
    const rawAmount = str(fd, `${currency}.amount`);
    const amount = parseMoneyInput(rawAmount);
    const compareAt = parseMoneyInput(str(fd, `${currency}.compareAt`));
    if (rawAmount === '') {
      body[currency] = null;
      continue;
    }
    if (amount === null) return fail(`Niepoprawna kwota ${currency}: użyj formatu 49,90`);
    body[currency] = { amountMinor: amount, compareAtMinor: compareAt };
  }
  const result = await adminSend('PUT', `/variants/${variantId}/prices`, body);
  revalidatePath(`/products/${productId}`);
  return toActionState(result, 'Zapisano ceny (historia Omnibus zaktualizowana).');
}

export async function adjustStock(
  productId: string,
  variantId: string,
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const note = str(fd, 'note');
  const result = await adminSend('POST', `/variants/${variantId}/stock-adjustments`, {
    delta: int(fd, 'delta', 0),
    reason: str(fd, 'reason'),
    ...(note ? { note } : {}),
  });
  revalidatePath(`/products/${productId}`);
  revalidatePath('/stock');
  return toActionState(result, 'Zmieniono stan magazynowy.');
}

export async function updateMedia(
  productId: string,
  mediaId: string,
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState> {
  const result = await adminSend('PUT', `/products/${productId}/media/${mediaId}`, {
    altPl: str(fd, 'altPl'),
    altEn: str(fd, 'altEn'),
    position: int(fd, 'position', 0),
    kind: str(fd, 'kind'),
  });
  revalidatePath(`/products/${productId}`);
  return toActionState(result, 'Zapisano.');
}

export async function deleteMedia(
  productId: string,
  mediaId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const result = await adminSend('DELETE', `/products/${productId}/media/${mediaId}`);
  revalidatePath(`/products/${productId}`);
  return toActionState(result, 'Usunięto plik.');
}
