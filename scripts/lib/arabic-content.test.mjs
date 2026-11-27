import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPlaceholders, buildValueMap, englishTranslations, retitleMenuItems } from './arabic-content.mjs';

const content = {
  _instructions: ['[AR] ignored'],
  products: [
    { handle: 'hams', title: { en: 'Hams', ar: 'حمص' }, description_html: { en: '<p>Soft</p>', ar: '<p>ناعم</p>' }, badge: { en: 'New', ar: 'جديد' } },
  ],
  options: { Roast: { name: { en: 'Roast', ar: 'التحميص' }, values: { Light: { en: 'Light', ar: 'فاتح' } } } },
  collections: [],
  pages: [],
  menus: [
    {
      handle: 'kc-shop',
      title: { en: 'Shop', ar: 'المتجر' },
      items: [{ url: '/collections/a', title: { en: 'Beans', ar: 'حبوب' }, items: [{ title: { en: 'Dark', ar: 'غامق' } }] }],
    },
  ],
};

test('findPlaceholders returns nothing for a fully translated file', () => {
  assert.deepEqual(findPlaceholders(content), []);
});

test('findPlaceholders reports paths of remaining [AR] values, ignoring en and instructions', () => {
  const draft = structuredClone(content);
  draft.products[0].title.ar = '[AR] Hams';
  draft.products[0].title.en = '[AR] should be ignored';
  draft.options.Roast.values.Light.ar = '  [AR] Light';
  assert.deepEqual(findPlaceholders(draft), ['products[0].title.ar', 'options.Roast.values.Light.ar']);
});

test('buildValueMap maps arabic values to english per resource type', () => {
  const map = buildValueMap(content);
  assert.equal(map.get('MENU|المتجر'), 'Shop');
  assert.equal(map.get('LINK|حبوب'), 'Beans');
  assert.equal(map.get('LINK|غامق'), 'Dark');
  assert.equal(map.get('PRODUCT_OPTION|التحميص'), 'Roast');
  assert.equal(map.get('PRODUCT_OPTION_VALUE|فاتح'), 'Light');
  assert.equal(map.get('METAFIELD|جديد'), 'New');
  assert.equal(map.has('PRODUCT|حمص'), false);
});

test('englishTranslations uses value map and skips unknown or identical values', () => {
  const valueMap = buildValueMap(content);
  const result = englishTranslations({
    type: 'PRODUCT_OPTION_VALUE',
    translatableContent: [
      { key: 'name', value: 'فاتح', digest: 'd1' },
      { key: 'name', value: 'غير معروف', digest: 'd2' },
    ],
    valueMap,
  });
  assert.deepEqual(result, [{ key: 'name', value: 'Light', locale: 'en', translatableContentDigest: 'd1' }]);
});

test('englishTranslations uses byKey for id-matched resources and skips identical values', () => {
  const result = englishTranslations({
    type: 'PRODUCT',
    translatableContent: [
      { key: 'title', value: 'حمص', digest: 't' },
      { key: 'body_html', value: '<p>ناعم</p>', digest: 'b' },
      { key: 'handle', value: 'hams', digest: 'h' },
    ],
    byKey: { title: 'Hams', body_html: '<p>Soft</p>', handle: 'hams' },
    valueMap: new Map(),
  });
  assert.deepEqual(result.map((t) => [t.key, t.value]), [['title', 'Hams'], ['body_html', '<p>Soft</p>']]);
});

test('retitleMenuItems swaps titles and keeps link fields', () => {
  const live = [{ id: 'i1', title: 'Beans', type: 'COLLECTION', resourceId: 'c1', url: '/collections/a', tags: [], items: [{ id: 'i2', title: 'Dark', type: 'HTTP', url: '/x', items: [] }] }];
  const out = retitleMenuItems(live, content.menus[0].items, 'kc-shop');
  assert.equal(out[0].title, 'حبوب');
  assert.equal(out[0].resourceId, 'c1');
  assert.equal(out[0].items[0].title, 'غامق');
  assert.equal(out[0].items[0].url, '/x');
});

test('retitleMenuItems is safe to re-run once titles are already arabic', () => {
  const live = [{ id: 'i1', title: 'حبوب', type: 'COLLECTION', resourceId: 'c1', items: [{ id: 'i2', title: 'غامق', type: 'HTTP', url: '/x' }] }];
  assert.equal(retitleMenuItems(live, content.menus[0].items, 'kc-shop')[0].title, 'حبوب');
});

test('retitleMenuItems refuses when the live menu changed', () => {
  const live = [{ id: 'i1', title: 'Something else', type: 'HTTP', url: '/y', items: [] }];
  assert.throws(() => retitleMenuItems(live, content.menus[0].items, 'kc-shop'), /does not match/);
  assert.throws(() => retitleMenuItems([], content.menus[0].items, 'kc-shop'), /has 0 items/);
});
