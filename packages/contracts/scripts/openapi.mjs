// Generates docs/api/openapi.json from the Zod contracts (OpenAPI 3.1 uses JSON Schema 2020-12,
// which is what z.toJSONSchema emits). Run: pnpm openapi
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import * as c from '../dist/index.js';

const schemas = {
  Money: c.moneySchema,
  Problem: c.problemSchema,
  Market: c.marketSchema,
  Category: c.categoryDtoSchema,
  ProductListItem: c.productListItemDtoSchema,
  ProductDetail: c.productDetailDtoSchema,
  Page: c.pageDtoSchema,
  Block: c.blockSchema,
};

const components = Object.fromEntries(
  Object.entries(schemas).map(([name, schema]) => [
    name,
    z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }),
  ]),
);

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ content: { 'application/json': { schema } } });
const problem = {
  description: 'Problem details',
  content: { 'application/problem+json': { schema: ref('Problem') } },
};
const locale = { name: 'locale', in: 'query', schema: { type: 'string', enum: ['pl', 'en'] } };
const country = {
  name: 'country',
  in: 'query',
  schema: { type: 'string', pattern: '^[A-Za-z]{2}$' },
};
const slug = {
  name: 'slug',
  in: 'path',
  required: true,
  schema: { type: 'string', maxLength: 120 },
};

const doc = {
  openapi: '3.1.0',
  info: {
    title: '3dmini API',
    version: '0.1.0',
    description: 'Generated from packages/contracts. Do not edit.',
  },
  servers: [{ url: '/api/v1' }],
  paths: {
    '/health/live': { get: { tags: ['health'], responses: { 200: { description: 'Alive' } } } },
    '/health/ready': {
      get: { tags: ['health'], responses: { 200: { description: 'Ready' }, 503: problem } },
    },
    '/markets': {
      get: {
        tags: ['market'],
        responses: {
          200: { description: 'Enabled markets', ...json({ type: 'array', items: ref('Market') }) },
        },
      },
    },
    '/settings/public': {
      get: {
        tags: ['market'],
        responses: { 200: { description: 'Public settings', ...json({ type: 'object' }) } },
      },
    },
    '/categories': {
      get: {
        tags: ['catalog'],
        parameters: [locale],
        responses: {
          200: { description: 'Categories', ...json({ type: 'array', items: ref('Category') }) },
        },
      },
    },
    '/categories/{slug}': {
      get: {
        tags: ['catalog'],
        parameters: [locale, slug],
        responses: { 200: { description: 'Category', ...json(ref('Category')) }, 404: problem },
      },
    },
    '/products': {
      get: {
        tags: ['catalog'],
        parameters: [
          locale,
          country,
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
          { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0 } },
        ],
        responses: {
          200: {
            description: 'Products',
            ...json({
              type: 'object',
              properties: {
                items: { type: 'array', items: ref('ProductListItem') },
                total: { type: 'integer' },
                limit: { type: 'integer' },
                offset: { type: 'integer' },
              },
            }),
          },
          400: problem,
        },
      },
    },
    '/products/{slug}': {
      get: {
        tags: ['catalog'],
        parameters: [locale, country, slug],
        responses: { 200: { description: 'Product', ...json(ref('ProductDetail')) }, 404: problem },
      },
    },
    '/pages/{key}': {
      get: {
        tags: ['pages'],
        parameters: [locale, { ...slug, name: 'key' }],
        responses: { 200: { description: 'Page', ...json(ref('Page')) }, 404: problem },
      },
    },
  },
  components: { schemas: components },
};

const out = fileURLToPath(new URL('../../../docs/api/openapi.json', import.meta.url));
writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
console.log(`Wrote ${out}`);
