import { MOCK_COUPON, createHandlers, fixtures } from '@3dmini/mocks';
import { startMockServer } from '@3dmini/mocks/node';
import { Toaster } from '@3dmini/ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, describe, expect, it } from 'vitest';
import pl from '../../messages/pl.json' with { type: 'json' };
import { AddToCart, type VariantOption } from './cart';
import { Providers } from './providers';

// The browser calls same-origin /api/*; MSW answers like the real api behind the proxy.
const BASE = 'http://localhost:3000/api';
const server = startMockServer({ baseUrl: BASE, sharedCart: true });
afterAll(() => {
  server.close();
});

const product = fixtures.productDetails.pl.find((p) =>
  p.variants.some((v) => v.price && v.available > 0),
)!;
const variants: VariantOption[] = product.variants.map((v) => ({
  id: v.id,
  scaleMm: v.scaleMm,
  finish: v.finish,
  priceMinor: v.price?.current.amountMinor ?? null,
  compareAtMinor: v.price?.compareAt?.amountMinor ?? null,
  available: v.available,
}));

function renderShop() {
  return render(
    <Providers locale="pl" messages={pl}>
      <AddToCart
        variants={variants}
        currency="PLN"
        availability={product.availability}
        limitedCap={null}
        labels={{ painted: 'Malowana', unpainted: 'Surowa', add: 'Dodaj do koszyka' }}
      />
      <Toaster />
    </Providers>,
  );
}

const toast = async (text: string | RegExp) =>
  within(await screen.findByRole('region', { name: /Notifications/i })).findByText(text);

describe('cart notifications (MSW)', () => {
  it('confirms adding to the cart with a success toast', async () => {
    renderShop();
    await userEvent.click(screen.getByRole('button', { name: 'Dodaj do koszyka' }));
    expect(await toast('Dodano do koszyka')).toBeTruthy();
  });

  it('shows the translated reason when the coupon is rejected and when it applies', async () => {
    renderShop();
    await userEvent.click(screen.getByRole('button', { name: 'Dodaj do koszyka' }));
    const input = await screen.findByPlaceholderText(pl.cart.coupon);
    await userEvent.type(input, 'NOPE123');
    await userEvent.click(screen.getByRole('button', { name: pl.cart.apply }));
    expect(await toast(pl.errors.codes.coupon_invalid)).toBeTruthy();
    await userEvent.clear(input);
    await userEvent.type(input, MOCK_COUPON.code);
    await userEvent.click(screen.getByRole('button', { name: pl.cart.apply }));
    expect(await toast(pl.notify.couponApplied)).toBeTruthy();
  });

  it('explains a server failure without leaking technical details', async () => {
    server.use(...createHandlers({ baseUrl: BASE, sharedCart: true, scenario: 'server-error' }));
    try {
      renderShop();
      await userEvent.click(screen.getByRole('button', { name: 'Dodaj do koszyka' }));
      expect(await toast(pl.errors.status['500'])).toBeTruthy();
    } finally {
      server.resetHandlers();
    }
  });
});
