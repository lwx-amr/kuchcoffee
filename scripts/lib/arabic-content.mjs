// Pure helpers for scripts/apply-arabic-content.mjs (no network, unit-tested).

export const PLACEHOLDER = '[AR]';

// Resource types whose English value is looked up by its (new, Arabic) base value.
// Products, collections and pages are matched by id instead (their HTML may be normalized).
export const VALUE_MATCHED_TYPES = ['MENU', 'LINK', 'PRODUCT_OPTION', 'PRODUCT_OPTION_VALUE', 'METAFIELD'];

// Returns JSON paths ("products[0].title.ar") of every "ar" value still holding a placeholder.
export function findPlaceholders(node, path = '') {
  if (typeof node === 'string') return node.trimStart().startsWith(PLACEHOLDER) ? [path] : [];
  if (Array.isArray(node)) return node.flatMap((item, i) => findPlaceholders(item, `${path}[${i}]`));
  if (node && typeof node === 'object') {
    return Object.entries(node)
      .filter(([key]) => key !== '_instructions' && key !== 'en')
      .flatMap(([key, value]) => findPlaceholders(value, path ? `${path}.${key}` : key));
  }
  return [];
}

function pairs(field) {
  return field && field.ar ? [[field.ar, field.en]] : [];
}

function menuItemPairs(items = []) {
  return items.flatMap((item) => [...pairs(item.title), ...menuItemPairs(item.items)]);
}

// Map of "TYPE|arabic value" -> english value, for VALUE_MATCHED_TYPES.
export function buildValueMap(content) {
  const entries = [
    ...content.menus.flatMap((m) => pairs(m.title).map(([ar, en]) => [`MENU|${ar}`, en])),
    ...content.menus.flatMap((m) => menuItemPairs(m.items).map(([ar, en]) => [`LINK|${ar}`, en])),
    ...Object.values(content.options).flatMap((o) => pairs(o.name).map(([ar, en]) => [`PRODUCT_OPTION|${ar}`, en])),
    ...Object.values(content.options).flatMap((o) =>
      Object.values(o.values).map((v) => [`PRODUCT_OPTION_VALUE|${v.ar}`, v.en]),
    ),
    ...content.products.flatMap((p) => pairs(p.badge).map(([ar, en]) => [`METAFIELD|${ar}`, en])),
  ];
  return new Map(entries.filter(([key, en]) => en && !key.endsWith('|')));
}

// English translation inputs for one translatable resource.
// `byKey` maps content keys (title, body_html, ...) to English for id-matched resources.
export function englishTranslations({ type, translatableContent, byKey = null, valueMap }) {
  return translatableContent
    .map((c) => {
      const en = byKey ? byKey[c.key] : valueMap.get(`${type}|${c.value}`);
      if (!en || en === c.value) return null;
      return { key: c.key, value: en, locale: 'en', translatableContentDigest: c.digest };
    })
    .filter(Boolean);
}

// Menu items rebuilt with Arabic titles, keeping every other field. Throws if the
// live menu no longer matches the file (so we never retitle the wrong link).
export function retitleMenuItems(liveItems, fileItems, menuHandle) {
  if (liveItems.length !== fileItems.length) {
    throw new Error(`Menu ${menuHandle}: has ${liveItems.length} items, file has ${fileItems.length}. Regenerate the content file.`);
  }
  return liveItems.map((live, i) => {
    const file = fileItems[i];
    if (live.title !== file.title.en && live.title !== file.title.ar) {
      throw new Error(`Menu ${menuHandle} item ${i}: live title "${live.title}" does not match "${file.title.en}".`);
    }
    return {
      id: live.id,
      title: file.title.ar,
      type: live.type,
      ...(live.resourceId ? { resourceId: live.resourceId } : {}),
      ...(live.url ? { url: live.url } : {}),
      tags: live.tags ?? [],
      items: retitleMenuItems(live.items ?? [], file.items ?? [], menuHandle),
    };
  });
}
