const CACHE_NAME = 'smoking-tracker-pwa-v5';
const ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // 1件欠けても（アイコン未配置など）全体が失敗しないよう個別に追加
      Promise.all(ASSETS.map((url) => cache.add(url).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// 方針:
//  - 画面(HTML)・manifest : キャッシュ優先 + 裏で更新（次回起動で反映）
//  - アイコン等の画像     : キャッシュ優先のみ（通信しない＝起動が軽い）
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isDoc = req.mode === 'navigate' ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/manifest.json') ||
    url.pathname.endsWith('/');

  event.respondWith((async () => {
    // caches.match 1回で照合（caches.open → cache.match の2段階を省略）
    const cached = await caches.match(req, { cacheName: CACHE_NAME, ignoreSearch: true });

    if (cached) {
      if (isDoc) {
        // 裏で更新（応答はすぐ返す）
        event.waitUntil(
          fetch(req).then(async (res) => {
            if (res && res.status === 200 && res.type === 'basic') {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(req, res.clone());
            }
          }).catch(() => {})
        );
      }
      return cached;
    }

    // キャッシュに無い場合のみネットワークへ
    try {
      const res = await fetch(req);
      if (res && res.status === 200 && res.type === 'basic') {
        const cache = await caches.open(CACHE_NAME);
        cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    } catch (e) {
      if (req.mode === 'navigate') {
        const fallback = await caches.match('./index.html', { cacheName: CACHE_NAME });
        if (fallback) return fallback;
      }
      return Response.error();
    }
  })());
});
