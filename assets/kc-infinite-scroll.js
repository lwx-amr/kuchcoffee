/**
 * Infinite scroll for paginated lists (collections, search, blog).
 *
 * Markup contract:
 *   <div data-infinite="{unique id}">
 *     <div data-infinite-items> ...cards... </div>
 *     <div data-infinite-pager>
 *       <a href="{{ paginate.next.url }}" data-infinite-next>Load more</a>
 *     </div>
 *   </div>
 *
 * When the pager scrolls near the viewport the next page is fetched, its cards
 * are appended, and the pager is swapped for the next page's pager (or removed
 * on the last page). Without JS, or if a fetch fails, the link still works.
 */
(function () {
  'use strict';

  var PRELOAD_MARGIN = '600px 0px';

  function parse(html) {
    return new DOMParser().parseFromString(html, 'text/html');
  }

  function initList(root) {
    if (root.dataset.infiniteReady) return;
    root.dataset.infiniteReady = 'true';

    var id = root.getAttribute('data-infinite');
    var items = root.querySelector('[data-infinite-items]');
    if (!items) return;

    var loading = false;
    var observer = null;

    function currentPager() {
      return root.querySelector('[data-infinite-pager]');
    }

    function setLoading(pager, isLoading) {
      if (!pager) return;
      pager.classList.toggle('is-loading', isLoading);
      pager.setAttribute('aria-busy', isLoading ? 'true' : 'false');
    }

    function fail(pager) {
      // Fall back to the plain link so the customer can still continue.
      loading = false;
      setLoading(pager, false);
      if (pager) pager.classList.remove('is-auto');
      if (observer) observer.disconnect();
    }

    function loadNext() {
      var pager = currentPager();
      var link = pager && pager.querySelector('[data-infinite-next]');
      if (loading || !link) return;

      loading = true;
      setLoading(pager, true);

      fetch(link.href, { credentials: 'same-origin', headers: { Accept: 'text/html' } })
        .then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.text();
        })
        .then(function (html) {
          var doc = parse(html);
          var nextRoot = doc.querySelector('[data-infinite="' + id + '"]');
          var nextItems = nextRoot && nextRoot.querySelector('[data-infinite-items]');
          if (!nextItems) throw new Error('Next page has no list');

          var fragment = document.createDocumentFragment();
          Array.prototype.slice.call(nextItems.children).forEach(function (child) {
            fragment.appendChild(document.importNode(child, true));
          });
          items.appendChild(fragment);

          var nextPager = nextRoot.querySelector('[data-infinite-pager]');
          if (nextPager && nextPager.querySelector('[data-infinite-next]')) {
            var imported = document.importNode(nextPager, true);
            imported.classList.add('is-auto');
            pager.replaceWith(imported);
            watch(imported);
          } else {
            pager.remove();
            if (observer) observer.disconnect();
          }

          // Let other scripts (favourite hearts) pick up the new cards.
          document.dispatchEvent(new CustomEvent('kc:favourites:change'));
          document.dispatchEvent(new CustomEvent('kc:infinite:loaded', { detail: { id: id } }));
          loading = false;
        })
        .catch(function (error) {
          console.error('[kc-infinite-scroll]', error);
          fail(pager);
        });
    }

    function watch(pager) {
      if (!pager) return;
      if (observer) observer.disconnect();
      observer = new IntersectionObserver(function (entries) {
        if (entries.some(function (entry) { return entry.isIntersecting; })) loadNext();
      }, { rootMargin: PRELOAD_MARGIN });
      observer.observe(pager);
    }

    var pager = currentPager();
    if (!pager || !pager.querySelector('[data-infinite-next]')) return;

    if (!('IntersectionObserver' in window) || !('fetch' in window)) return;

    pager.classList.add('is-auto');
    watch(pager);
  }

  function init() {
    document.querySelectorAll('[data-infinite]').forEach(initList);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Theme editor: re-init when a section is re-rendered.
  document.addEventListener('shopify:section:load', init);
})();
