'use server';

import { parseMoneyInput, slugify, warsawLocalToIso } from '@3dmini/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { type ActionState, bool, fail, int, str, toActionState } from '../../lib/action-state';
import { adminSend, adminUpstream } from '../../lib/api';

function productInput(fd: FormData) {
  const name = (locale: string) => str(fd, `${locale}.name`);
  // One entry per chosen step (tags input); duplicates and blanks are dropped.
  const postProcessing = [
    ...new Set(
      fd
        .getAll('craft.postProcessing')
        .map((v) => (typeof v === 'string' ? v.trim() : ''))
        .filter(Boolean),
    ),
  ].slice(0, 10);
  const layer = int(fd, 'craft.layerHeightMicrons', 0);
  // Atmosphere override (ADR-0029): nothing set = follow the category preset.
  const atmPreset = str(fd, 'atmosphere.preset');
  const atmColor = str(fd, 'atmosphere.color').toUpperCase();
  const atmStrength = Math.min(100, Math.max(0, int(fd, 'atmosphere.strength', 35))) / 100;
  const atmosphere =
    atmPreset || atmColor || atmStrength !== 0.35
      ? { preset: atmPreset || null, color: atmColor || null, strength: atmStrength }
      : null;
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
    atmosphere,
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
          series: str(fd, `${l}.series`),
        },
      ]),
    ),
  };
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Non-empty files from a multi/single file input. */
function files(fd: FormData, key: string): File[] {
  return fd.getAll(key).filter((v): v is File => v instanceof File && v.size > 0);
}

/** Same multipart contract as the media tab: the api validates and re-encodes every file. */
async function uploadMedia(productId: string, kind: 'poster' | 'image' | 'glb', file: File) {
  if (file.size > MAX_FILE_BYTES) return false;
  const body = new FormData();
  body.append('kind', kind);
  body.append('file', file, file.name);
  const res = await adminUpstream(`/v1/admin/products/${productId}/media`, {
    method: 'POST',
    body,
  });
  return res.ok;
}

/**
 * New product in one step: the product, optionally its first variant (price + opening stock)
 * and its photos / 3D model. Inputs are checked before anything is written; a failed upload
 * does not undo the product - the media tab shows what is missing.
 */
export async function createProduct(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const sku = str(fd, 'variant.sku').toUpperCase();
  const rawPrice = str(fd, 'variant.price');
  const price = rawPrice ? parseMoneyInput(rawPrice) : null;
  if (rawPrice && price === null) return fail('Niepoprawna cena: użyj formatu 49,90.');
  if ((rawPrice || str(fd, 'variant.stock')) && !sku)
    return fail('Podaj SKU pierwszego wariantu (albo zostaw sekcję wariantu pustą).');
  const poster = files(fd, 'media.poster')[0];
  const gallery = files(fd, 'media.images').slice(0, 12);
  const model = files(fd, 'media.glb')[0];
  const tooBig = [poster, model, ...gallery].find((f) => f && f.size > MAX_FILE_BYTES);
  if (tooBig) return fail(`Plik ${tooBig.name} jest większy niż 25 MB.`);
  if (model && !model.name.toLowerCase().endsWith('.glb'))
    return fail('Model 3D musi być plikiem .glb (glTF 2.0).');

  const result = await adminSend<{ id: string }>('POST', '/products', productInput(fd));
  if (!result.ok || !result.data) return toActionState(result, '');
  const id = result.data.id;
  const problems: string[] = [];

  if (sku) {
    const variant = await adminSend<{ id: string }>('POST', `/products/${id}/variants`, {
      sku,
      scaleMm: int(fd, 'variant.scaleMm', 32),
      finish: str(fd, 'variant.finish') || 'unpainted',
      taxClass: 'standard',
      position: 0,
    });
    const variantId = variant.ok ? variant.data?.id : undefined;
    if (!variantId) problems.push('variant');
    else {
      if (price !== null) {
        const prices = await adminSend('PUT', `/variants/${variantId}/prices`, {
          PLN: { amountMinor: price, compareAtMinor: null },
          EUR: null,
          USD: null,
        });
        if (!prices.ok) problems.push('price');
      }
      const stock = int(fd, 'variant.stock', 0);
      if (stock > 0) {
        const adj = await adminSend('POST', `/variants/${variantId}/stock-adjustments`, {
          delta: stock,
          reason: 'received',
          note: 'Stan początkowy przy tworzeniu produktu',
        });
        if (!adj.ok) problems.push('stock');
      }
    }
  }

  const uploads: (readonly [Parameters<typeof uploadMedia>[1], File])[] = [
    ...(poster ? [['poster', poster] as const] : []),
    ...gallery.map((f) => ['image', f] as const),
    ...(model ? [['glb', model] as const] : []),
  ];
  let failedUploads = 0;
  for (const [kind, file] of uploads) if (!(await uploadMedia(id, kind, file))) failedUploads++;
  if (failedUploads) problems.push(`media:${failedUploads}`);

  revalidatePath('/products');
  const query = new URLSearchParams({ created: '1' });
  if (problems.length) query.set('warn', problems.join(','));
  if (failedUploads) query.set('tab', 'media');
  redirect(`/products/${id}?${query.toString()}`);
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
    message:
      'Usuwać można tylko szkice - produkt został zarchiwizowany (zamówienia i historia cen zostają).',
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
