/* Service Worker — تسوية عهدة الخلاطة
   استراتيجية Cache-First: يحفظ ملفات البرنامج والمكتبات محلياً ليعمل بدون إنترنت بعد أول فتح. */
const CACHE = 'mixer-custody-v2';

const LOCAL_ASSETS = ['./', './index.html', './manifest.json'];

const CDN_ASSETS = [
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  'https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&family=Inter:wght@400;500;600;700&display=swap'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // الملفات المحلية أساسية
    await Promise.all(LOCAL_ASSETS.map(u => cache.add(new Request(u, { cache: 'reload' })).catch(() => null)));
    // ملفات CDN: فشل أي واحد لا يوقف التثبيت
    await Promise.all(CDN_ASSETS.map(async u => {
      try {
        const res = await fetch(new Request(u, { mode: 'no-cors' }));
        await cache.put(u, res);
      } catch (e) { /* يُحفظ لاحقاً عند أول استخدام بالإنترنت */ }
    }));
    // ملفات الخط التي يشير إليها ملف CSS الخاص بجوجل
    try {
      const cssRes = await fetch(CDN_ASSETS[3], { mode: 'cors' });
      if (cssRes && cssRes.ok) {
        await cache.put(CDN_ASSETS[3], cssRes.clone());
        const txt = await cssRes.text();
        const urls = [...txt.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]);
        await Promise.all(urls.map(async u => {
          try { await cache.put(u, await fetch(u, { mode: 'cors' })); } catch (e) {}
        }));
      }
    } catch (e) {}
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit) {
      // تحديث صامت في الخلفية للملفات المحلية عند توفر الإنترنت
      if (url.origin === location.origin && navigator.onLine) {
        fetch(req).then(r => { if (r && r.ok) cache.put(req, r.clone()); }).catch(() => {});
      }
      return hit;
    }
    try {
      const res = await fetch(req);
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
      return res;
    } catch (e) {
      if (req.mode === 'navigate') {
        const fallback = await cache.match('./index.html');
        if (fallback) return fallback;
      }
      return new Response('', { status: 503, statusText: 'Offline' });
    }
  })());
});
