// Makes Arabic the base store content and keeps English as a translation.
//
// Run AFTER, in Shopify admin: Settings → Languages → add Arabic → Change default language to Arabic
// (English stays published as a second language).
//
// Prerequisite (once):
//   shopify store auth --store <store>.myshopify.com --scopes read_products,write_products,read_online_store_pages,write_online_store_pages,read_online_store_navigation,write_online_store_navigation,read_translations,write_translations,read_locales
//
// Usage:
//   node scripts/apply-arabic-content.mjs <store>.myshopify.com [--dry-run]
//
// Reads docs/translations/ar-store-content.json. Refuses to run while any [AR] placeholder
// remains. Safe to re-run: base content is set to the Arabic values and English
// translations are (re)registered against the current content digests.

import fs from 'node:fs';
import { assertNoUserErrors, assertStoreDomain, createClient } from './lib/shopify-gql.mjs';
import { VALUE_MATCHED_TYPES, buildValueMap, englishTranslations, findPlaceholders, retitleMenuItems } from './lib/arabic-content.mjs';

const CONTENT_FILE = 'docs/translations/ar-store-content.json';
const USAGE = 'node scripts/apply-arabic-content.mjs <store>.myshopify.com [--dry-run]';

const store = process.argv[2];
const dryRun = process.argv.includes('--dry-run');
assertStoreDomain(store, USAGE);

function loadContent() {
  const content = JSON.parse(fs.readFileSync(CONTENT_FILE, 'utf8'));
  const missing = findPlaceholders(content);
  if (missing.length) {
    const preview = missing.slice(0, 15).map((p) => `  - ${p}`).join('\n');
    throw new Error(`${missing.length} Arabic placeholder(s) still in ${CONTENT_FILE}:\n${preview}${missing.length > 15 ? '\n  ...' : ''}`);
  }
  return content;
}

function assertArabicIsDefault(gql) {
  const locales = gql('{ shopLocales { locale primary published } }').shopLocales;
  const primary = locales.find((l) => l.primary);
  const english = locales.find((l) => l.locale === 'en');
  if (primary?.locale !== 'ar') {
    throw new Error(`Default language is "${primary?.locale}". In admin: Settings → Languages → Change default to Arabic, then re-run.`);
  }
  if (!english?.published) {
    throw new Error('English is not published as a second language. Publish it in Settings → Languages, then re-run.');
  }
}

const MENU_ITEM_FIELDS = 'id title type url resourceId tags';
const MENUS_QUERY = `{ menus(first: 50) { nodes { id handle title items { ${MENU_ITEM_FIELDS} items { ${MENU_ITEM_FIELDS} items { ${MENU_ITEM_FIELDS} } } } } } }`;

function updateProducts(gql, content) {
  const englishById = {};
  for (const p of content.products) {
    const live = gql(
      `query($h: String!) { productByIdentifier(identifier: { handle: $h }) {
        id options { id name optionValues { id name } }
        badge: metafield(namespace: "custom", key: "badge") { id }
      } }`,
      { h: p.handle },
    ).productByIdentifier;
    if (!live) {
      console.warn(`  product  ${p.handle} not found, skipped`);
      continue;
    }
    englishById[live.id] = { title: p.title.en, body_html: p.description_html.en };
    if (dryRun) {
      console.log(`  product  ${p.handle} → ${p.title.ar}`);
      continue;
    }
    const updated = gql(
      `mutation($product: ProductUpdateInput!) { productUpdate(product: $product) { product { id } userErrors { field message } } }`,
      { product: { id: live.id, title: p.title.ar, descriptionHtml: p.description_html.ar } },
    );
    assertNoUserErrors(`productUpdate ${p.handle}`, updated.productUpdate);

    if (p.badge?.ar) {
      const set = gql(
        `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { metafields { id } userErrors { field message } } }`,
        { m: [{ ownerId: live.id, namespace: 'custom', key: 'badge', type: 'single_line_text_field', value: p.badge.ar }] },
      );
      assertNoUserErrors(`badge ${p.handle}`, set.metafieldsSet);
    }

    for (const option of live.options) {
      const file = content.options[option.name] ?? Object.values(content.options).find((o) => o.name.ar === option.name);
      if (!file) continue;
      const values = option.optionValues
        .map((v) => {
          const entry = file.values[v.name] ?? Object.values(file.values).find((x) => x.ar === v.name);
          return entry && entry.ar !== v.name ? { id: v.id, name: entry.ar } : null;
        })
        .filter(Boolean);
      if (option.name === file.name.ar && values.length === 0) continue;
      const res = gql(
        `mutation($productId: ID!, $option: OptionUpdateInput!, $values: [OptionValueUpdateInput!]) {
          productOptionUpdate(productId: $productId, option: $option, optionValuesToUpdate: $values) { userErrors { field message } }
        }`,
        { productId: live.id, option: { id: option.id, name: file.name.ar }, values },
      );
      assertNoUserErrors(`productOptionUpdate ${p.handle}/${option.name}`, res.productOptionUpdate);
    }
    console.log(`  product  ${p.handle}`);
  }
  return englishById;
}

function updateCollections(gql, content) {
  const englishById = {};
  for (const c of content.collections) {
    const live = gql('query($h: String!) { collectionByIdentifier(identifier: { handle: $h }) { id } }', { h: c.handle }).collectionByIdentifier;
    if (!live) {
      console.warn(`  collection  ${c.handle} not found, skipped`);
      continue;
    }
    englishById[live.id] = { title: c.title.en, body_html: c.description_html.en };
    if (!dryRun) {
      const res = gql(
        `mutation($input: CollectionInput!) { collectionUpdate(input: $input) { collection { id } userErrors { field message } } }`,
        { input: { id: live.id, title: c.title.ar, descriptionHtml: c.description_html.ar } },
      );
      assertNoUserErrors(`collectionUpdate ${c.handle}`, res.collectionUpdate);
    }
    console.log(`  collection  ${c.handle}`);
  }
  return englishById;
}

function updatePages(gql, content) {
  const englishById = {};
  const live = gql('{ pages(first: 50) { nodes { id handle } } }').pages.nodes;
  for (const p of content.pages) {
    const page = live.find((x) => x.handle === p.handle);
    if (!page) {
      console.warn(`  page  ${p.handle} not found, skipped`);
      continue;
    }
    englishById[page.id] = { title: p.title.en, body_html: p.body_html.en };
    if (!dryRun) {
      const res = gql(
        `mutation($id: ID!, $page: PageUpdateInput!) { pageUpdate(id: $id, page: $page) { page { id } userErrors { field message } } }`,
        { id: page.id, page: { title: p.title.ar, body: p.body_html.ar } },
      );
      assertNoUserErrors(`pageUpdate ${p.handle}`, res.pageUpdate);
    }
    console.log(`  page  ${p.handle}`);
  }
  return englishById;
}

function updateMenus(gql, content) {
  const live = gql(MENUS_QUERY).menus.nodes;
  for (const m of content.menus) {
    const menu = live.find((x) => x.handle === m.handle);
    if (!menu) {
      console.warn(`  menu  ${m.handle} not found, skipped`);
      continue;
    }
    const items = retitleMenuItems(menu.items, m.items, m.handle);
    if (!dryRun) {
      const res = gql(
        `mutation($id: ID!, $title: String!, $handle: String!, $items: [MenuItemUpdateInput!]!) {
          menuUpdate(id: $id, title: $title, handle: $handle, items: $items) { menu { id } userErrors { field message } }
        }`,
        { id: menu.id, title: m.title.ar, handle: menu.handle, items },
      );
      assertNoUserErrors(`menuUpdate ${m.handle}`, res.menuUpdate);
    }
    console.log(`  menu  ${m.handle}`);
  }
}

function registerTranslations(gql, resourceId, translations, label) {
  if (translations.length === 0) return 0;
  const res = gql(
    `mutation($id: ID!, $t: [TranslationInput!]!) { translationsRegister(resourceId: $id, translations: $t) { userErrors { field message } } }`,
    { id: resourceId, t: translations },
  );
  assertNoUserErrors(`translationsRegister ${label}`, res.translationsRegister);
  return translations.length;
}

function registerByIds(gql, englishById) {
  let count = 0;
  for (const [id, byKey] of Object.entries(englishById)) {
    const resource = gql('query($id: ID!) { translatableResource(resourceId: $id) { translatableContent { key value digest } } }', { id }).translatableResource;
    const translations = englishTranslations({ type: 'BY_ID', translatableContent: resource?.translatableContent ?? [], byKey, valueMap: new Map() });
    count += registerTranslations(gql, id, translations, id);
  }
  return count;
}

function registerByValue(gql, valueMap) {
  let count = 0;
  for (const type of VALUE_MATCHED_TYPES) {
    let after = null;
    do {
      const page = gql(
        `query($type: TranslatableResourceType!, $after: String) {
          translatableResources(resourceType: $type, first: 100, after: $after) {
            nodes { resourceId translatableContent { key value digest } }
            pageInfo { hasNextPage endCursor }
          }
        }`,
        { type, after },
      ).translatableResources;
      for (const node of page.nodes) {
        const translations = englishTranslations({ type, translatableContent: node.translatableContent, valueMap });
        count += registerTranslations(gql, node.resourceId, translations, `${type} ${node.resourceId}`);
      }
      after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    } while (after);
  }
  return count;
}

const { gql, close } = createClient(store);
try {
  const content = loadContent();
  assertArabicIsDefault(gql);
  if (dryRun) console.log('Dry run: nothing will be changed.');

  console.log('Arabic base content');
  const englishById = {
    ...updateProducts(gql, content),
    ...updateCollections(gql, content),
    ...updatePages(gql, content),
  };
  updateMenus(gql, content);

  if (!dryRun) {
    console.log('English translations');
    const byId = registerByIds(gql, englishById);
    const byValue = registerByValue(gql, buildValueMap(content));
    console.log(`  registered ${byId + byValue} translations`);
  }
  console.log('Done.');
} catch (err) {
  console.error(`Failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  close();
}
