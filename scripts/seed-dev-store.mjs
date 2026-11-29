// Seeds a (development) store with the KuchCoffee catalog via the Shopify CLI.
//
// Prerequisite (once):
//   shopify store auth --store <store>.myshopify.com --scopes read_products,write_products,read_publications,write_publications,read_online_store_pages,write_online_store_pages,read_online_store_navigation,write_online_store_navigation
//
// Usage:
//   node scripts/seed-dev-store.mjs <store>.myshopify.com
//
// Safe to re-run: products are upserted by handle, and existing collections,
// pages and menus are left as they are.

import fs from 'node:fs';
import { assertNoUserErrors, assertStoreDomain, createClient } from './lib/shopify-gql.mjs';

const store = process.argv[2];
assertStoreDomain(store, 'node scripts/seed-dev-store.mjs <store>.myshopify.com');
const { gql, close } = createClient(store);

const CSV_FILES = ['docs/kuchcoffee-products-import.csv', 'docs/kuchcoffee-flavored-coffee-import.csv'];
const BADGE_TAGS = ['Best Seller', 'New', 'Popular', 'Most Popular', 'Best Value'];

const COLLECTIONS = [
  { title: 'Best Selling', handle: 'best-selling', column: 'TAG', condition: 'best-selling' },
  { title: 'Espresso Beans', handle: 'espresso-beans', column: 'TYPE', condition: 'Espresso Beans' },
  { title: 'Single Origin', handle: 'single-origin', column: 'TYPE', condition: 'Single Origin' },
  { title: 'Turkish Coffee', handle: 'turkish-coffee', column: 'TYPE', condition: 'Turkish Coffee' },
  { title: 'Flavored Coffee', handle: 'flavored-coffee', column: 'TYPE', condition: 'Flavored Coffee' },
  { title: 'Equipment', handle: 'equipment', column: 'TYPE', condition: 'Equipment' },
  { title: 'Bundles', handle: 'bundles', column: 'TYPE', condition: 'Package' },
];

const PAGES = [
  { title: 'Our Story', handle: 'about', templateSuffix: 'about' },
  { title: 'Categories', handle: 'categories', templateSuffix: 'categories' },
  { title: 'Favourites', handle: 'favourites', templateSuffix: 'favourites' },
];

const SHOP_LINKS = ['best-selling', 'espresso-beans', 'single-origin', 'turkish-coffee', 'flavored-coffee', 'equipment', 'bundles'];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [headers, ...body] = rows.filter((r) => r.some(Boolean));
  return body.map((r) => Object.fromEntries(headers.map((h, idx) => [h, r[idx] ?? ''])));
}

function groupProducts(rows) {
  const byHandle = new Map();
  for (const row of rows) {
    const list = byHandle.get(row.Handle) ?? [];
    byHandle.set(row.Handle, [...list, row]);
  }
  return [...byHandle.values()].map(buildProductInput);
}

function buildProductInput(rows) {
  const first = rows.find((r) => r.Title) ?? rows[0];
  const optionNames = [1, 2, 3].map((n) => first[`Option${n} Name`]).filter(Boolean);
  const variantRows = rows.filter((r) => r['Variant Price']);
  const tags = first.Tags.split(',').map((t) => t.trim()).filter(Boolean);
  const badge = BADGE_TAGS.find((b) => tags.includes(b));
  const images = [...new Set(rows.map((r) => r['Image Src']).filter(Boolean))];

  const hasOptions = optionNames.length > 0 && optionNames[0] !== 'Title';
  const productOptions = hasOptions
    ? optionNames.map((name, idx) => ({
        name,
        values: [...new Set(variantRows.map((r) => r[`Option${idx + 1} Value`]))].map((value) => ({ name: value })),
      }))
    : [{ name: 'Title', values: [{ name: 'Default Title' }] }];

  const variants = variantRows.map((r) => ({
    optionValues: hasOptions
      ? optionNames.map((name, idx) => ({ optionName: name, name: r[`Option${idx + 1} Value`] }))
      : [{ optionName: 'Title', name: 'Default Title' }],
    price: r['Variant Price'],
    ...(r['Variant Compare At Price'] ? { compareAtPrice: r['Variant Compare At Price'] } : {}),
    ...(r['Variant SKU'] ? { sku: r['Variant SKU'] } : {}),
    inventoryPolicy: 'CONTINUE',
    inventoryItem: { tracked: false },
  }));

  return {
    handle: first.Handle,
    title: first.Title,
    descriptionHtml: first['Body (HTML)'],
    vendor: first.Vendor,
    productType: first.Type,
    tags,
    status: 'ACTIVE',
    productOptions,
    variants,
    files: images.map((src) => ({ originalSource: src, contentType: 'IMAGE' })),
    ...(badge ? { metafields: [{ namespace: 'custom', key: 'badge', type: 'single_line_text_field', value: badge }] } : {}),
  };
}

function onlineStorePublicationId() {
  const data = gql('{ publications(first: 20) { nodes { id name } } }');
  const pub = data.publications.nodes.find((p) => p.name === 'Online Store');
  if (!pub) throw new Error('Online Store sales channel not found on this store');
  return pub.id;
}

function publish(id, publicationId) {
  const data = gql(
    `mutation($id: ID!, $input: [PublicationInput!]!) {
      publishablePublish(id: $id, input: $input) { userErrors { field message } }
    }`,
    { id, input: [{ publicationId }] },
  );
  assertNoUserErrors(`publish ${id}`, data.publishablePublish);
}

function seedProducts(publicationId) {
  const rows = CSV_FILES.flatMap((f) => parseCsv(fs.readFileSync(f, 'utf8')));
  const products = groupProducts(rows);
  for (const { handle, ...input } of products) {
    const data = gql(
      `mutation($input: ProductSetInput!, $identifier: ProductSetIdentifiers) {
        productSet(synchronous: true, input: $input, identifier: $identifier) {
          product { id handle }
          userErrors { field message }
        }
      }`,
      { input: { ...input, handle }, identifier: { handle } },
    );
    assertNoUserErrors(`productSet ${handle}`, data.productSet);
    publish(data.productSet.product.id, publicationId);
    console.log(`  product  ${handle} (${input.variants.length} variants)`);
  }
}

function seedCollections(publicationId) {
  for (const c of COLLECTIONS) {
    const existing = gql('query($h: String!) { collectionByHandle(handle: $h) { id } }', { h: c.handle }).collectionByHandle;
    let id = existing?.id;
    if (!id) {
      const data = gql(
        `mutation($input: CollectionInput!) {
          collectionCreate(input: $input) { collection { id } userErrors { field message } }
        }`,
        {
          input: {
            title: c.title,
            handle: c.handle,
            ruleSet: { appliedDisjunctively: false, rules: [{ column: c.column, relation: 'EQUALS', condition: c.condition }] },
          },
        },
      );
      assertNoUserErrors(`collectionCreate ${c.handle}`, data.collectionCreate);
      id = data.collectionCreate.collection.id;
    }
    publish(id, publicationId);
    console.log(`  collection  ${c.handle}${existing ? ' (existing)' : ''}`);
  }
}

function seedPages() {
  const existing = gql('{ pages(first: 50) { nodes { handle } } }').pages.nodes.map((p) => p.handle);
  for (const p of PAGES) {
    if (existing.includes(p.handle)) {
      console.log(`  page  ${p.handle} (existing)`);
      continue;
    }
    const data = gql(
      `mutation($page: PageCreateInput!) { pageCreate(page: $page) { page { id } userErrors { field message } } }`,
      { page: { ...p, isPublished: true } },
    );
    assertNoUserErrors(`pageCreate ${p.handle}`, data.pageCreate);
    console.log(`  page  ${p.handle}`);
  }
}

function collectionIds() {
  return Object.fromEntries(
    SHOP_LINKS.map((h) => [h, gql('query($h: String!) { collectionByHandle(handle: $h) { id title } }', { h }).collectionByHandle]),
  );
}

function seedMenus() {
  const cols = collectionIds();
  const aboutPage = gql('{ pages(first: 50) { nodes { id handle } } }').pages.nodes.find((p) => p.handle === 'about');
  const shopItems = SHOP_LINKS.map((h) => ({ title: cols[h].title, type: 'COLLECTION', resourceId: cols[h].id }));
  const menus = [
    { handle: 'kc-shop', title: 'Shop', items: shopItems },
    {
      handle: 'kc-company',
      title: 'Company',
      items: aboutPage ? [{ title: 'Our Story', type: 'PAGE', resourceId: aboutPage.id }] : [],
    },
  ];
  const existing = gql('{ menus(first: 50) { nodes { handle } } }').menus.nodes.map((m) => m.handle);
  for (const m of menus) {
    if (existing.includes(m.handle)) {
      console.log(`  menu  ${m.handle} (existing)`);
      continue;
    }
    const data = gql(
      `mutation($title: String!, $handle: String!, $items: [MenuItemCreateInput!]!) {
        menuCreate(title: $title, handle: $handle, items: $items) { menu { id } userErrors { field message } }
      }`,
      m,
    );
    assertNoUserErrors(`menuCreate ${m.handle}`, data.menuCreate);
    console.log(`  menu  ${m.handle}`);
  }
}

try {
  const publicationId = onlineStorePublicationId();
  console.log('Products');
  seedProducts(publicationId);
  console.log('Collections');
  seedCollections(publicationId);
  console.log('Pages');
  seedPages();
  console.log('Menus');
  seedMenus();
  console.log('Done.');
} catch (err) {
  console.error(`Seeding failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  close();
}
