// Service worker: офлайн-работа. Кэшируются оболочка приложения, рецепты, база цен и фото блюд.
// Пользовательские данные хранятся в localStorage и при обновлении версии не затрагиваются.
const VERSION = 'fp-1.5.1';
const CACHE = `foodplanner-${VERSION}`;
// Фото живут в отдельном кэше и не скачиваются заново при каждом обновлении приложения.
const PHOTOS = 'foodplanner-photos-v1';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js',
  'js/core/constants.js', 'js/core/filters.js', 'js/core/loader.js', 'js/core/planner.js', 'js/core/pricing.js',
  'js/core/recipes.js', 'js/core/shopping.js', 'js/core/store.js', 'js/core/nutrition.js', 'js/core/priceupdate.js', 'js/core/missing.js',
  'js/ui/util.js', 'js/ui/morph.js', 'js/ui/components.js', 'js/ui/forms.js', 'js/ui/home.js', 'js/ui/wizard.js', 'js/ui/plan.js',
  'js/ui/recipes.js', 'js/ui/taste.js', 'js/ui/shopping.js', 'js/ui/pantry.js', 'js/ui/settings.js', 'js/ui/missing.js',
  'data/ingredients.json', 'data/recipes/index.json', 'data/stores.json', 'data/photos/manifest.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon-maskable-512.png',
  'data/stores/lenta.png', 'data/stores/diksi.png', 'data/stores/magnit.png', 'data/stores/perekrestok.png',
];

const OPTIONAL = ['data/prices.json', 'data/prices-meta.json'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache: 'reload' — мимо HTTP-кэша браузера, чтобы новая версия не собрала старые файлы.
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    // файлы рецептов перечислены в index.json — кэшируем и их
    try {
      const idx = await (await fetch('data/recipes/index.json', { cache: 'no-cache' })).json();
      await cache.addAll(idx.files.map((f) => new Request('data/recipes/' + f, { cache: 'reload' })));
    } catch (_) { /* рецепты докэшируются при первом запросе */ }
    // База цен необязательна: в опубликованной версии её может не быть (публикация цен — только с разрешения источника).
    for (const f of OPTIONAL) {
      try { const res = await fetch(f, { cache: 'reload' }); if (res.ok) await cache.put(f, res); } catch (_) { /* нет файла — не страшно */ }
    }
  })());
});

/** Докачивает в кэш все фото из манифеста (миниатюры первыми). Уже скачанные пропускаются. */
async function cachePhotos() {
  try {
    const man = await (await fetch('data/photos/manifest.json', { cache: 'no-cache' })).json();
    const items = Object.values(man.photos || {});
    const urls = [...items.map((p) => p.thumb), ...items.map((p) => p.src)].filter(Boolean);
    const cache = await caches.open(PHOTOS);
    const keep = new Set(urls.map((u) => new URL(u, self.registration.scope).href));
    for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
    for (const u of urls) {
      if (await cache.match(u)) continue;
      try { const res = await fetch(u); if (res.ok) await cache.put(u, res); } catch (_) { return; }
    }
  } catch (_) { /* без сети — докачаем позже */ }
}

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('foodplanner-') && k !== CACHE && k !== PHOTOS) await caches.delete(k);
    await self.clients.claim();
    cachePhotos();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
  if (e.data === 'cachePhotos') e.waitUntil(cachePhotos());
});

// Сначала сеть (чтобы получать исправления), при отсутствии сети — кэш.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Фото не меняются (новое фото — новое имя файла): сначала кэш, потом сеть.
  if (url.pathname.includes('/data/photos/') && !url.pathname.endsWith('.json')) {
    e.respondWith((async () => {
      const cache = await caches.open(PHOTOS);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try { const res = await fetch(req); if (res.ok) cache.put(stripSearch(req), res.clone()); return res; } catch (_) { return Response.error(); }
    })());
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(stripSearch(req), res.clone());
      return res;
    } catch (_) {
      const hit = await cache.match(stripSearch(req)) || await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
      return Response.error();
    }
  })());
});

function stripSearch(req) {
  const u = new URL(req.url);
  u.search = '';
  return new Request(u.href);
}
