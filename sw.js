// 程式：先連網、離線才用快取。辨識引擎檔案大且不常變：先用快取。模型由 js/ocr.js 自行快取。
const APP = 'kakeibo-app-v10', OCR = 'kakeibo-ocr-v1';
const SHELL = ['./', 'style.css', 'js/app.js', 'js/i18n.js', 'js/money.js', 'js/helper.js', 'js/store.js', 'js/ocr.js', 'js/install.js', 'js/parse.js', 'manifest.webmanifest', 'icon-48.png', ...['ask', 'happy', 'think', 'worry', 'over', 'ready'].map(n => `art/${n}.webp`)];
self.addEventListener('install', e => { e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kakeibo-') && k !== APP && k !== OCR).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/vendor/models/') || u.pathname.includes('/tests/')) return;
  const keep = async (name, r) => { if (r.ok) (await caches.open(name)).put(e.request, r.clone()); return r; };
  if (u.pathname.includes('/vendor/ocr/')) e.respondWith(caches.match(e.request).then(h => h || fetch(e.request).then(r => keep(OCR, r))));
  else e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => keep(APP, r)).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match('./') : Response.error())));
});
