import type {
  CategoryDto,
  PageDto,
  ProductDetailDto,
  ProductListItemDto,
  ReviewList,
} from '@3dmini/contracts';
import cartSample from './fixtures/cartSample.json' with { type: 'json' };
import categories from './fixtures/categories.json' with { type: 'json' };
import checkoutOptions from './fixtures/checkoutOptions.json' with { type: 'json' };
import checkoutSample from './fixtures/checkoutSample.json' with { type: 'json' };
import markets from './fixtures/markets.json' with { type: 'json' };
import orderSample from './fixtures/orderSample.json' with { type: 'json' };
import pages from './fixtures/pages.json' with { type: 'json' };
import productDetails from './fixtures/productDetails.json' with { type: 'json' };
import products from './fixtures/products.json' with { type: 'json' };
import reviews from './fixtures/reviews.json' with { type: 'json' };
import searchIndex from './fixtures/searchIndex.json' with { type: 'json' };
import settings from './fixtures/settings.json' with { type: 'json' };
import summarySample from './fixtures/summarySample.json' with { type: 'json' };

/**
 * Responses recorded from a real stack by `node scripts/record-mocks.mjs` (re-run after API
 * changes; `fixtures.test.ts` validates every file against the Zod contracts).
 */
export type MockLocale = 'pl' | 'en';

export interface CheckoutOptionsFixture {
  currency: string;
  countryCode: string;
  checkoutEnabled: boolean;
  shipping: {
    id: string;
    carrier: string;
    label: { pl: string; en: string };
    pickupPoint: boolean;
    priceMinor: number;
    codAllowed: boolean;
    eta: { dispatch: string; from: string; to: string };
  }[];
  pickupPoints: { id: string; carrier: string; name: string; address: string; city: string }[];
  payment: { card: boolean; blik: boolean; p24: boolean; cod: boolean; codFeeMinor: number };
}

export const fixtures = {
  /** Published reviews per product id (only products that have some). */
  reviews: reviews as Record<string, ReviewList>,
  settings: settings as Record<string, unknown>,
  markets: markets as { countryCode: string; currency: string; enabled: boolean }[],
  categories: categories as Record<MockLocale, CategoryDto[]>,
  products: products as unknown as Record<MockLocale, ProductListItemDto[]>,
  productDetails: productDetails as unknown as Record<MockLocale, ProductDetailDto[]>,
  pages: pages as unknown as Record<MockLocale, PageDto[]>,
  searchIndex: searchIndex as Record<MockLocale, { documents: unknown[]; currency: string }>,
  checkoutOptions: checkoutOptions as CheckoutOptionsFixture,
  cartSample,
  summarySample,
  checkoutSample,
  orderSample: orderSample as Omit<typeof orderSample, 'couponCode'> & {
    couponCode: string | null;
  },
};
