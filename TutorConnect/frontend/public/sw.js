// Chỉ lưu trang báo mất kết nối công khai; không lưu dữ liệu học hay màn hình tài khoản.
const offlineCache = 'tutorconnect-offline-v492';
const offlinePage = '/offline.html';
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(offlineCache);
      await cache.addAll(
        [offlinePage, '/theme-init.js'].map(
          (path) => new Request(path, { cache: 'reload', credentials: 'omit' }),
        ),
      );
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith('tutorconnect-offline-') && name !== offlineCache)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method === 'GET' &&
    request.destination === 'script' &&
    url.origin === self.location.origin &&
    url.pathname === '/theme-init.js'
  ) {
    event.respondWith(
      fetch(request).catch(async () =>
        (await caches.open(offlineCache))
          .match('/theme-init.js')
          .then((response) => response || Response.error()),
      ),
    );
    return;
  }
  if (
    request.method !== 'GET' ||
    request.mode !== 'navigate' ||
    url.origin !== self.location.origin ||
    /^\/(?:api|admin-api)(?:\/|$)/i.test(url.pathname)
  )
    return;
  event.respondWith(
    (async () => {
      try {
        // Bỏ qua cả HTTP cache để không hiển thị trang trước khi mất kết nối.
        return await fetch(request, { cache: 'no-store' });
      } catch {
        const cache = await caches.open(offlineCache);
        return (
          (await cache.match(offlinePage)) ||
          new Response('LearnBridge đang ngoại tuyến.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      }
    })(),
  );
});
