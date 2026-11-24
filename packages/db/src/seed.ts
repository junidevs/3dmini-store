import {
  type Block,
  type CraftSpecs,
  FORGE_THEME,
  SETTING_KEYS,
  settingsRegistry,
} from '@3dmini/contracts';
import { randomUUID } from 'node:crypto';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import type { Database } from './client.js';
import { createPlaceholderGlb } from './placeholder-model.js';
import * as s from './schema/index.js';

/**
 * Demo store seed (MASTER_PROMPT <placeholder_content>). Idempotent: reference data is inserted
 * with ON CONFLICT DO NOTHING (admin edits are never overwritten) and demo content is created
 * only when the catalog is empty. Every content row is marked is_placeholder = true.
 */

const LOREM_PL =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Treść demonstracyjna - zostanie zastąpiona w panelu administracyjnym.';
const LOREM_EN =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Demo copy - replaced later in the admin panel.';

const EU_EUR_COUNTRIES = [
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
] as const;

const FLAGS: { key: string; enabled: boolean; description: string }[] = [
  {
    key: 'checkout.enabled',
    enabled: true,
    description: 'Kill switch: checkout (all new orders).',
  },
  { key: 'payments.cod.enabled', enabled: true, description: 'Kill switch: cash on delivery.' },
  { key: 'viewer3d.enabled', enabled: true, description: 'Kill switch: 3D viewer (S2).' },
  {
    key: 'maintenance.mode',
    enabled: false,
    description: 'Maintenance banner and read-only mode.',
  },
];

interface CategorySeed {
  slug: string;
  pl: { name: string; slug: string };
  en: { name: string; slug: string };
  themeKey?: string;
}

const CATEGORIES: CategorySeed[] = [
  {
    slug: 'medieval',
    pl: { name: 'Średniowiecze', slug: 'sredniowiecze' },
    en: { name: 'Medieval', slug: 'medieval' },
  },
  {
    slug: 'fantasy',
    pl: { name: 'Fantasy', slug: 'fantasy' },
    en: { name: 'Fantasy', slug: 'fantasy' },
  },
  {
    slug: 'sci-fi',
    pl: { name: 'Sci-fi', slug: 'sci-fi' },
    en: { name: 'Sci-fi', slug: 'sci-fi' },
  },
  {
    slug: 'limited-drops',
    pl: { name: 'Limitowane dropy', slug: 'limitowane-dropy' },
    en: { name: 'Limited drops', slug: 'limited-drops' },
    themeKey: 'forge',
  },
];

type Scale = 28 | 32 | 54 | 75;

interface ProductSeed {
  slug: string;
  category: string;
  type: 'single' | 'kit' | 'bundle' | 'base' | 'spare_part' | 'limited';
  availability?: 'in_stock' | 'made_to_order' | 'preorder';
  pl: { name: string; slug: string };
  en: { name: string; slug: string };
  parts?: number;
  scales: Scale[];
  painted?: boolean;
  editionSize?: number;
  stock: number;
}

const PRODUCTS: ProductSeed[] = [
  {
    slug: 'order-knight',
    category: 'medieval',
    type: 'single',
    pl: { name: 'Rycerz zakonny', slug: 'rycerz-zakonny' },
    en: { name: 'Knight of the Order', slug: 'knight-of-the-order' },
    scales: [28, 32, 54],
    painted: true,
    stock: 24,
  },
  {
    slug: 'longbow-archer',
    category: 'medieval',
    type: 'single',
    pl: { name: 'Łucznik z długim łukiem', slug: 'lucznik-z-dlugim-lukiem' },
    en: { name: 'Longbow archer', slug: 'longbow-archer' },
    scales: [28, 32],
    painted: true,
    stock: 30,
  },
  {
    slug: 'mounted-knight',
    category: 'medieval',
    type: 'kit',
    parts: 7,
    pl: { name: 'Rycerz konny - zestaw', slug: 'rycerz-konny-zestaw' },
    en: { name: 'Mounted knight kit', slug: 'mounted-knight-kit' },
    scales: [32, 54],
    stock: 8,
  },
  {
    slug: 'cobblestone-base',
    category: 'medieval',
    type: 'base',
    pl: { name: 'Podstawka - bruk', slug: 'podstawka-bruk' },
    en: { name: 'Cobblestone base', slug: 'cobblestone-base' },
    scales: [28, 32],
    stock: 120,
  },
  {
    slug: 'storm-mage',
    category: 'fantasy',
    type: 'single',
    pl: { name: 'Mag burzy', slug: 'mag-burzy' },
    en: { name: 'Storm mage', slug: 'storm-mage' },
    scales: [28, 32, 75],
    painted: true,
    stock: 18,
  },
  {
    slug: 'rock-dragon',
    category: 'fantasy',
    type: 'kit',
    availability: 'made_to_order',
    parts: 12,
    pl: { name: 'Smok skalny', slug: 'smok-skalny' },
    en: { name: 'Rock dragon', slug: 'rock-dragon' },
    scales: [54, 75],
    stock: 0,
  },
  {
    slug: 'dwarf-squad',
    category: 'fantasy',
    type: 'bundle',
    parts: 5,
    pl: { name: 'Oddział krasnoludów', slug: 'oddzial-krasnoludow' },
    en: { name: 'Dwarf squad', slug: 'dwarf-squad' },
    scales: [28, 32],
    stock: 10,
  },
  {
    slug: 'mech-pilot',
    category: 'sci-fi',
    type: 'single',
    pl: { name: 'Pilot mecha', slug: 'pilot-mecha' },
    en: { name: 'Mech pilot', slug: 'mech-pilot' },
    scales: [32, 54],
    painted: true,
    stock: 14,
  },
  {
    slug: 'orbital-scout',
    category: 'sci-fi',
    type: 'single',
    availability: 'preorder',
    pl: { name: 'Zwiadowca orbitalny', slug: 'zwiadowca-orbitalny' },
    en: { name: 'Orbital scout', slug: 'orbital-scout' },
    scales: [32],
    stock: 0,
  },
  {
    slug: 'abyss-captain',
    category: 'limited-drops',
    type: 'limited',
    editionSize: 150,
    pl: { name: 'Kapitan Otchłani', slug: 'kapitan-otchlani' },
    en: { name: 'Captain of the Abyss', slug: 'captain-of-the-abyss' },
    scales: [54],
    painted: true,
    stock: 5,
  },
];

/** Demo gross prices in minor units per scale (PLN, EUR). Painted adds a fixed surcharge. */
const BASE_PRICE: Record<Scale, { PLN: number; EUR: number }> = {
  28: { PLN: 4900, EUR: 1190 },
  32: { PLN: 5900, EUR: 1390 },
  54: { PLN: 12900, EUR: 2990 },
  75: { PLN: 18900, EUR: 4390 },
};
const PAINTED_SURCHARGE = { PLN: 15000, EUR: 3490 };
const TYPE_MULTIPLIER: Record<ProductSeed['type'], number> = {
  single: 1,
  kit: 3,
  bundle: 4,
  base: 0.3,
  spare_part: 0.2,
  limited: 2,
};

const CRAFT: CraftSpecs = {
  printer: '[placeholder] MSLA 12K',
  resin: '[placeholder] ABS-like grey',
  layerHeightMicrons: 30,
  postProcessing: ['IPA wash', 'UV cure 2 min', 'Support removal', 'QA under magnifier'],
};

export const placeholderUrl = (w: number, h: number, label: string): string =>
  `/media/placeholder/${w}x${h}/${encodeURIComponent(label)}.svg`;

export interface SeedResult {
  createdContent: boolean;
  categories: number;
  products: number;
}

export async function seedDemo(
  db: Database,
  log: (msg: string) => void = () => undefined,
): Promise<SeedResult> {
  return db.transaction(async (tx) => {
    // Reference data: never overwrites admin edits.
    await tx
      .insert(s.markets)
      .values([
        { countryCode: 'PL', currency: 'PLN', enabled: true },
        ...EU_EUR_COUNTRIES.map((countryCode) => ({
          countryCode,
          currency: 'EUR',
          enabled: false,
        })),
        { countryCode: 'US', currency: 'USD', enabled: false },
      ])
      .onConflictDoNothing();
    await tx
      .insert(s.vatRates)
      .values({ countryCode: 'PL', taxClass: 'standard', rateBp: 2300, validFrom: '2011-01-01' })
      .onConflictDoNothing();
    await tx
      .insert(s.platformSettings)
      .values(SETTING_KEYS.map((key) => ({ key, value: settingsRegistry[key].default })))
      .onConflictDoNothing();
    await tx.insert(s.featureFlags).values(FLAGS).onConflictDoNothing();
    await tx
      .insert(s.staffUsers)
      .values({ email: 'seed@admin', displayName: 'Seed admin (local mocks)', role: 'owner' })
      .onConflictDoNothing();

    await seedOpsReference(tx);

    const existing = await tx.select({ id: s.categories.id }).from(s.categories).limit(1);
    if (existing.length > 0) {
      log('Catalog already seeded - reference data refreshed, content left untouched.');
      return { createdContent: false, categories: 0, products: 0 };
    }

    const categoryIds = new Map<string, string>();
    // Same defaults as migration 0006 for databases seeded before it.
    const SEED_ATMOSPHERE: Record<string, string> = {
      medieval: 'medieval-fire',
      fantasy: 'arcane-magic',
      'limited-drops': 'dark-fantasy-mist',
    };
    for (const [position, c] of CATEGORIES.entries()) {
      const [row] = await tx
        .insert(s.categories)
        .values({
          slug: c.slug,
          position,
          themeKey: c.themeKey ?? null,
          atmospherePreset: SEED_ATMOSPHERE[c.slug] ?? 'neutral-studio',
          isPlaceholder: true,
        })
        .returning({ id: s.categories.id });
      if (!row) throw new Error('category insert failed');
      categoryIds.set(c.slug, row.id);
      await tx.insert(s.categoryTranslations).values([
        {
          categoryId: row.id,
          locale: 'pl',
          name: c.pl.name,
          slug: c.pl.slug,
          description: LOREM_PL,
        },
        {
          categoryId: row.id,
          locale: 'en',
          name: c.en.name,
          slug: c.en.slug,
          description: LOREM_EN,
        },
      ]);
      if (c.themeKey === 'forge') {
        await tx.insert(s.categoryThemes).values({ categoryId: row.id, tokens: FORGE_THEME });
      }
    }

    for (const [position, p] of PRODUCTS.entries()) {
      const categoryId = categoryIds.get(p.category);
      if (!categoryId) throw new Error(`unknown category ${p.category}`);
      const [product] = await tx
        .insert(s.products)
        .values({
          slug: p.slug,
          categoryId,
          productType: p.type,
          availability: p.availability ?? 'in_stock',
          partCount: p.parts ?? 1,
          assemblyRequired: (p.parts ?? 1) > 1,
          editionSize: p.editionSize ?? null,
          craftSpecs: CRAFT,
          position,
          isPlaceholder: true,
        })
        .returning({ id: s.products.id });
      if (!product) throw new Error('product insert failed');
      await tx.insert(s.productTranslations).values([
        {
          productId: product.id,
          locale: 'pl',
          name: p.pl.name,
          slug: p.pl.slug,
          description: LOREM_PL,
        },
        {
          productId: product.id,
          locale: 'en',
          name: p.en.name,
          slug: p.en.slug,
          description: LOREM_EN,
        },
      ]);

      const media = await tx
        .insert(s.mediaAssets)
        .values([
          {
            kind: 'poster',
            url: placeholderUrl(1600, 2000, `${p.en.name} - poster`),
            width: 1600,
            height: 2000,
            altPl: `${p.pl.name} - zdjęcie poglądowe`,
            altEn: `${p.en.name} - placeholder photo`,
            isPlaceholder: true,
          },
          {
            kind: 'image',
            url: placeholderUrl(1600, 2000, `${p.en.name} - detail`),
            width: 1600,
            height: 2000,
            altPl: `${p.pl.name} - detal`,
            altEn: `${p.en.name} - detail`,
            isPlaceholder: true,
          },
          {
            kind: 'image',
            url: placeholderUrl(1600, 2000, `${p.en.name} - scale`),
            width: 1600,
            height: 2000,
            altPl: `${p.pl.name} - skala`,
            altEn: `${p.en.name} - scale`,
            isPlaceholder: true,
          },
        ])
        .returning({ id: s.mediaAssets.id });
      await tx
        .insert(s.productMedia)
        .values(media.map((m, i) => ({ productId: product.id, mediaId: m.id, position: i })));

      const finishes: ('unpainted' | 'painted')[] = p.painted
        ? ['unpainted', 'painted']
        : ['unpainted'];
      let vPos = 0;
      for (const scale of p.scales) {
        for (const finish of finishes) {
          const sku = `${p.slug}-${scale}-${finish === 'painted' ? 'P' : 'U'}`.toUpperCase();
          const [variant] = await tx
            .insert(s.variants)
            .values({ productId: product.id, sku, scaleMm: scale, finish, position: vPos++ })
            .returning({ id: s.variants.id });
          if (!variant) throw new Error('variant insert failed');
          for (const currency of ['PLN', 'EUR'] as const) {
            const base = Math.round(BASE_PRICE[scale][currency] * TYPE_MULTIPLIER[p.type]);
            const amount = base + (finish === 'painted' ? PAINTED_SURCHARGE[currency] : 0);
            const onSale = p.slug === 'longbow-archer' && finish === 'unpainted';
            const current = onSale ? Math.round(amount * 0.8) : amount;
            await tx.insert(s.variantPrices).values({
              variantId: variant.id,
              currency,
              amountMinor: current,
              compareAtMinor: onSale ? amount : null,
            });
            // Omnibus history: the regular price 40 days ago, then the sale price.
            const history = [
              {
                variantId: variant.id,
                currency,
                amountMinor: amount,
                validFrom: new Date(Date.now() - 40 * 86_400_000),
              },
            ];
            if (onSale)
              history.push({
                variantId: variant.id,
                currency,
                amountMinor: current,
                validFrom: new Date(Date.now() - 2 * 86_400_000),
              });
            await tx.insert(s.priceHistory).values(history);
          }
          await tx.insert(s.inventoryLevels).values({
            variantId: variant.id,
            onHand: finish === 'painted' ? Math.min(p.stock, 3) : p.stock,
            reserved: 0,
          });
        }
      }
    }

    await seedPages(tx);
    await tx.insert(s.auditLogs).values({
      actorType: 'system',
      action: 'seed.demo',
      entity: 'store',
      diff: { products: PRODUCTS.length },
    });

    log(`Seeded ${CATEGORIES.length} categories and ${PRODUCTS.length} products (placeholders).`);
    return { createdContent: true, categories: CATEGORIES.length, products: PRODUCTS.length };
  });
}

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

async function createPage(
  tx: Tx,
  key: string,
  blocks: { pl: Block[]; en: Block[] },
): Promise<void> {
  const [page] = await tx.insert(s.pages).values({ key }).returning({ id: s.pages.id });
  if (!page) throw new Error('page insert failed');
  const now = new Date();
  await tx.insert(s.pageVersions).values([
    {
      pageId: page.id,
      locale: 'pl',
      version: 1,
      status: 'published',
      blocks: blocks.pl,
      isPlaceholder: true,
      publishedAt: now,
    },
    {
      pageId: page.id,
      locale: 'en',
      version: 1,
      status: 'published',
      blocks: blocks.en,
      isPlaceholder: true,
      publishedAt: now,
    },
  ]);
}

/**
 * Back-office reference data (ADR-0026) and pages added after the first release. Runs on every
 * seed but only fills empty tables / missing pages, so admin edits are never overwritten.
 */
async function seedOpsReference(tx: Tx): Promise<void> {
  const [printer] = await tx.select({ id: s.printers.id }).from(s.printers).limit(1);
  if (!printer)
    await tx.insert(s.printers).values([
      {
        name: 'Drukarka A (demo)',
        model: '[XXXXX] model MSLA',
        technology: 'msla',
        resolutionUm: 22,
      },
      {
        name: 'Drukarka B (demo)',
        model: '[XXXXX] model MSLA',
        technology: 'msla',
        resolutionUm: 35,
      },
    ]);
  const [resin] = await tx.select({ id: s.resins.id }).from(s.resins).limit(1);
  if (!resin)
    await tx.insert(s.resins).values([
      {
        brand: 'Demo',
        name: 'Szara standard',
        color: 'szary',
        kind: 'standard',
        pricePerLiterMinor: 12900,
        stockMl: 3000,
        lowStockMl: 500,
      },
      {
        brand: 'Demo',
        name: 'ABS-like',
        color: 'beżowy',
        kind: 'abs_like',
        pricePerLiterMinor: 17900,
        stockMl: 800,
        lowStockMl: 500,
      },
    ]);
  const [pack] = await tx.select({ id: s.packagingItems.id }).from(s.packagingItems).limit(1);
  if (!pack)
    await tx.insert(s.packagingItems).values([
      { name: 'Pudełko kartonowe S', material: 'paper', weightGrams: 85, supplier: '[XXXXX]' },
      { name: 'Wypełniacz papierowy', material: 'paper', weightGrams: 20, supplier: '[XXXXX]' },
      { name: 'Woreczek strunowy', material: 'plastic', weightGrams: 3, supplier: '[XXXXX]' },
      { name: 'Taśma papierowa', material: 'paper', weightGrams: 4, supplier: '[XXXXX]' },
    ]);
  const [reply] = await tx.select({ id: s.cannedReplies.id }).from(s.cannedReplies).limit(1);
  if (!reply)
    await tx.insert(s.cannedReplies).values([
      {
        title: 'Status zamówienia',
        body: [
          'Dzień dobry,',
          '',
          'dziękujemy za wiadomość. Zamówienie jest w realizacji - aktualny status i numer przesyłki są zawsze na stronie zamówienia.',
          '',
          'Pozdrawiamy',
        ].join('\n'),
      },
      {
        title: 'Wysyłamy brakującą część',
        body: [
          'Dzień dobry,',
          '',
          'przepraszamy za kłopot. Wyślemy brakującą część w ciągu 3 dni roboczych - nie trzeba niczego odsyłać.',
          '',
          'Pozdrawiamy',
        ].join('\n'),
      },
    ]);
  const [a11y] = await tx
    .select({ id: s.pages.id })
    .from(s.pages)
    .where(eq(s.pages.key, 'legal:accessibility'))
    .limit(1);
  if (!a11y)
    await createPage(tx, 'legal:accessibility', {
      pl: [
        {
          type: 'story',
          title: 'Deklaracja dostępności - DRAFT',
          paragraphs: [
            'Sklep projektujemy zgodnie z WCAG 2.2 na poziomie AA (Europejski akt o dostępności). Kontrast, obsługa z klawiatury i opisy alternatywne są sprawdzane automatycznie przy każdej zmianie.',
            'Model 3D ma opis tekstowy, a cały sklep działa bez przeglądarki 3D. Problemy z dostępnością zgłoś przez formularz kontaktowy - odpowiemy w ciągu 7 dni. [XXXXX] data ostatniego przeglądu.',
          ],
        },
      ],
      en: [
        {
          type: 'story',
          title: 'Accessibility statement - DRAFT',
          paragraphs: [
            'We build the shop to WCAG 2.2 level AA (European Accessibility Act). Contrast, keyboard use and text alternatives are checked automatically on every change.',
            'The 3D model has a text description and the whole shop works without the 3D viewer. Report accessibility problems through the contact form - we reply within 7 days. [XXXXX] last review date.',
          ],
        },
      ],
    });
}

async function seedPages(tx: Tx): Promise<void> {
  const dropEnds = new Date(Date.now() + 7 * 86_400_000).toISOString();
  await createPage(tx, 'home', {
    pl: [
      {
        type: 'hero',
        eyebrow: 'Nowa kolekcja',
        title: 'Miniatury, które zasługują na gablotę.',
        body: LOREM_PL,
        cta: { label: 'Zobacz kolekcję', href: '/kategoria/sredniowiecze' },
      },
      { type: 'product-grid', title: 'Nowości', query: { limit: 8, sort: 'newest' } },
      {
        type: 'countdown',
        title: 'Kapitan Otchłani - limitowany drop kończy się za',
        endsAt: dropEnds,
      },
      { type: 'story', title: 'Jak powstają nasze figurki', paragraphs: [LOREM_PL, LOREM_PL] },
      {
        type: 'faq',
        title: 'Najczęstsze pytania',
        items: [
          { q: 'Jakie skale oferujecie?', a: '28, 32, 54 i 75 mm. ' + LOREM_PL },
          {
            q: 'Czy figurki są pomalowane?',
            a: 'Dostępne w wersji surowej i malowanej. ' + LOREM_PL,
          },
        ],
      },
    ],
    en: [
      {
        type: 'hero',
        eyebrow: 'New collection',
        title: 'Miniatures that deserve a display case.',
        body: LOREM_EN,
        cta: { label: 'Browse the collection', href: '/en/category/medieval' },
      },
      { type: 'product-grid', title: 'New arrivals', query: { limit: 8, sort: 'newest' } },
      { type: 'countdown', title: 'Captain of the Abyss - limited drop ends in', endsAt: dropEnds },
      { type: 'story', title: 'How our miniatures are made', paragraphs: [LOREM_EN, LOREM_EN] },
      {
        type: 'faq',
        title: 'FAQ',
        items: [
          { q: 'Which scales do you offer?', a: '28, 32, 54 and 75 mm. ' + LOREM_EN },
          { q: 'Are the miniatures painted?', a: 'Available raw or painted. ' + LOREM_EN },
        ],
      },
    ],
  });
  for (const c of CATEGORIES) {
    await createPage(tx, `category:${c.slug}`, {
      pl: [
        { type: 'hero', eyebrow: 'Kategoria', title: c.pl.name, body: LOREM_PL },
        { type: 'product-grid', query: { categorySlug: c.slug, limit: 24, sort: 'position' } },
      ],
      en: [
        { type: 'hero', eyebrow: 'Category', title: c.en.name, body: LOREM_EN },
        { type: 'product-grid', query: { categorySlug: c.slug, limit: 24, sort: 'position' } },
      ],
    });
  }
  await createPage(tx, 'legal:terms', {
    pl: [
      {
        type: 'story',
        title: 'Regulamin - DRAFT, to nie jest tekst prawny',
        paragraphs: [LOREM_PL],
      },
    ],
    en: [{ type: 'story', title: 'Terms - DRAFT, not legal text', paragraphs: [LOREM_EN] }],
  });
  const legal: [string, string, string][] = [
    ['privacy', 'Polityka prywatności - DRAFT', 'Privacy policy - DRAFT'],
    ['withdrawal', 'Prawo odstąpienia od umowy - DRAFT', 'Right of withdrawal - DRAFT'],
    ['shipping', 'Dostawa i płatności - DRAFT', 'Shipping and payments - DRAFT'],
    ['imprint', 'Dane sprzedawcy - [XXXXX]', 'Seller details - [XXXXX]'],
  ];
  for (const [slug, pl, en] of legal) {
    await createPage(tx, `legal:${slug}`, {
      pl: [{ type: 'story', title: pl, paragraphs: [LOREM_PL, LOREM_PL] }],
      en: [{ type: 'story', title: en, paragraphs: [LOREM_EN, LOREM_EN] }],
    });
  }
  await createPage(tx, 'help:faq', {
    pl: [
      {
        type: 'faq',
        title: 'Najczęstsze pytania',
        items: [
          {
            q: 'Ile trwa realizacja?',
            a:
              'Produkty z magazynu wysyłamy w 1-2 dni robocze, malowane i drukowane na zamówienie zgodnie z terminem podanym w kasie. ' +
              LOREM_PL,
          },
          {
            q: 'Jak odstąpić od umowy?',
            a:
              'Otwórz zamówienie i kliknij "Odstąp od umowy tutaj". Masz 14 dni od dostawy. ' +
              LOREM_PL,
          },
          {
            q: 'Figurka przyszła uszkodzona - co robić?',
            a:
              'W zamówieniu wybierz "Zgłoś uszkodzenie", wygeneruj kod i dołącz zdjęcia. ' +
              LOREM_PL,
          },
          {
            q: 'Czy figurki są zabawkami?',
            a: 'Nie. To modele kolekcjonerskie dla osób 14+, zawierają małe elementy. ' + LOREM_PL,
          },
        ],
      },
    ],
    en: [
      {
        type: 'faq',
        title: 'Frequently asked questions',
        items: [
          {
            q: 'How long does fulfilment take?',
            a:
              'In-stock items ship in 1-2 business days; painted and made-to-order items follow the date shown at checkout. ' +
              LOREM_EN,
          },
          {
            q: 'How do I withdraw from the contract?',
            a:
              'Open the order and click "Withdraw from the contract here". You have 14 days from delivery. ' +
              LOREM_EN,
          },
          {
            q: 'My miniature arrived damaged - what now?',
            a:
              'In the order choose "Report damage", generate a code and attach photos. ' + LOREM_EN,
          },
          {
            q: 'Are the miniatures toys?',
            a: 'No. They are collector models for ages 14+, with small parts. ' + LOREM_EN,
          },
        ],
      },
    ],
  });
}

/** Used by tests and the admin launch checklist. */
export async function countPlaceholders(
  db: Database,
): Promise<{ products: number; categories: number }> {
  const products = await db.$count(s.products, eq(s.products.isPlaceholder, true));
  const categories = await db.$count(s.categories, eq(s.categories.isPlaceholder, true));
  return { products, categories };
}

const CATEGORY_PAINT: Record<string, string> = {
  medieval: '#8C2D19',
  fantasy: '#2E5C8A',
  'sci-fi': '#4A5D23',
  'limited-drops': '#5B2A86',
};

/**
 * Gives every placeholder product a procedural GLB model (S2) stored in the local StoragePort
 * directory, so the 3D viewer works out of the box. Idempotent: products that already have a
 * model are skipped; the files are regenerated if the volume was wiped.
 */
export async function seedPlaceholderModels(
  db: Database,
  mediaDir: string,
  log: (msg: string) => void = () => undefined,
): Promise<number> {
  const rows = await db
    .select({ id: s.products.id, slug: s.products.slug, category: s.categories.slug })
    .from(s.products)
    .innerJoin(s.categories, eq(s.categories.id, s.products.categoryId))
    .where(eq(s.products.isPlaceholder, true));
  let created = 0;
  for (const row of rows) {
    const existing = await db
      .select({ key: s.mediaAssets.storageKey })
      .from(s.productMedia)
      .innerJoin(s.mediaAssets, eq(s.mediaAssets.id, s.productMedia.mediaId))
      .where(and(eq(s.productMedia.productId, row.id), eq(s.mediaAssets.kind, 'glb')))
      .limit(1);
    const scales = await db
      .select({ scale: s.variants.scaleMm })
      .from(s.variants)
      .where(eq(s.variants.productId, row.id));
    const heightMm = Math.min(...scales.map((v) => v.scale), 75);
    const render = () =>
      createPlaceholderGlb({
        seed: row.slug,
        heightMm,
        color: CATEGORY_PAINT[row.category] ?? '#6B6B6B',
      });
    const existingKey = existing[0]?.key;
    if (existingKey) {
      const path = join(mediaDir, existingKey);
      const present = await access(path).then(
        () => true,
        () => false,
      );
      if (!present) {
        await mkdir(join(path, '..'), { recursive: true });
        await writeFile(path, await render());
      }
      continue;
    }
    const key = `products/${row.id}/${randomUUID()}.glb`;
    const glb = await render();
    await mkdir(join(mediaDir, 'products', row.id), { recursive: true });
    await writeFile(join(mediaDir, key), glb);
    await db.transaction(async (tx) => {
      const [asset] = await tx
        .insert(s.mediaAssets)
        .values({
          kind: 'glb',
          url: `/api/media/${key}`,
          width: 0,
          height: 0,
          altPl: 'Model 3D (placeholder)',
          altEn: '3D model (placeholder)',
          storageKey: key,
          mime: 'model/gltf-binary',
          bytes: glb.length,
          isPlaceholder: true,
        })
        .returning({ id: s.mediaAssets.id });
      if (asset)
        await tx
          .insert(s.productMedia)
          .values({ productId: row.id, mediaId: asset.id, position: 100 });
    });
    created += 1;
  }
  if (created > 0) log(`Generated ${created} placeholder 3D models.`);
  return created;
}
