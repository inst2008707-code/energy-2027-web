const CACHE_NAME = 'energy-2027-v6-3';
const CDN_CACHE = 'energy-2027-cdn-v6-3';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/app.js',
  '/logo.png',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.json'
];

const CDN_ASSETS = [
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css'
];

self.addEventListener('install', event => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS)).catch(() => {}),
      caches.open(CDN_CACHE).then(cache =>
        Promise.all(CDN_ASSETS.map(url =>
          fetch(url, { mode: 'cors' })
            .then(resp => { if (resp && resp.ok) return cache.put(url, resp); })
            .catch(() => {})
        ))
      ).catch(() => {})
    ])
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== CACHE_NAME && k !== CDN_CACHE)
          .map(k => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = event.request.url;

  // 1. Navigation requests -> serve network if fast/online, otherwise cached index.html cleanly (true offline launch)
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then(networkResp => {
          if (networkResp && networkResp.status === 200) {
            const copy = networkResp.clone();
            caches.open(CACHE_NAME).then(c => c.put('/index.html', copy)).catch(() => {});
          }
          return networkResp;
        })
        .catch(() => caches.match('/index.html').then(r => r || caches.match('/')))
    );
    return;
  }

  // 2. Same-origin app assets -> stale-while-revalidate
  if (url.startsWith(self.location.origin)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match(event.request).then(cachedResponse => {
          const networkFetch = fetch(event.request)
            .then(networkResponse => {
              if (networkResponse && networkResponse.status === 200) {
                cache.put(event.request, networkResponse.clone());
              }
              return networkResponse;
            })
            .catch(() => cachedResponse);
          return cachedResponse || networkFetch;
        })
      )
    );
    return;
  }

  // 3. Static CDN libraries (PDF.js, FontAwesome, Fonts) -> cache-first for offline PDF & icons
  if (
    url.includes('cdnjs.cloudflare.com/ajax/libs/pdf.js') ||
    url.includes('cdnjs.cloudflare.com/ajax/libs/font-awesome') ||
    url.includes('fonts.googleapis.com') ||
    url.includes('fonts.gstatic.com')
  ) {
    event.respondWith(
      caches.open(CDN_CACHE).then(cache =>
        cache.match(event.request).then(cached => {
          if (cached) return cached;
          return fetch(event.request).then(resp => {
            if (resp && (resp.status === 200 || resp.type === 'opaque')) {
              cache.put(event.request, resp.clone()).catch(() => {});
            }
            return resp;
          }).catch(() => cached);
        })
      )
    );
  }
});
