// Naikkan nomor versi setiap kali index.html diubah agar HP memuat versi terbaru
const CACHE_NAME = 'absensi-cache-v2';
const urlsToCache = [
  './',
  './index.html',
  './manifest.json',
  'https://cdn.tailwindcss.com',
  'https://cdn.jsdelivr.net/npm/sweetalert2@11',
  'https://unpkg.com/dexie@latest/dist/dexie.js',
  'https://unpkg.com/html5-qrcode',
  'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js',
  'https://actions.google.com/sounds/v1/alarms/beep_short.ogg'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.all(urlsToCache.map(u => cache.add(u).catch(() => null)))
    )
  );
});

// Hapus cache versi lama
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const halamanSendiri = url.origin === self.location.origin &&
    (event.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/'));

  if (halamanSendiri) {
    // Halaman aplikasi: ambil dari internet dulu (agar selalu terbaru), pakai cache bila offline
    event.respondWith(
      fetch(event.request)
        .then(resp => {
          const salinan = resp.clone();
          caches.open(CACHE_NAME).then(c => c.put(event.request, salinan));
          return resp;
        })
        .catch(() => caches.match(event.request).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(response => response || fetch(event.request))
  );
});
