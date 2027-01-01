// service worker: التطبيق يفتح من الكاش من غير نت
// القاعدة: كل مسار بيرجّع Response فعلي — مفيش أي حالة بيرجّع null
const CACHE_PREFIX = 'abbasi-app-';
const CACHE = `${CACHE_PREFIX}v6-25f5080c`;
// بيتحط بعد البيلد: ملفات الحزمة نفسها (أسماءها بتتغيّر مع كل بناء)
const BUILD_ASSETS = ["/assets/AgeingPage-Hzbdk-Fw.js","/assets/CustomersPage-BwMS7sgJ.js","/assets/JardPage-CKrDoxdL.js","/assets/OrdersPage-DLPc5ImI.js","/assets/OrphanStockPage-CUi8nCJd.js","/assets/PriceEditPage-CYKIeOqW.js","/assets/PriceFixPage-DKpIkC98.js","/assets/Prices-Buc0wU7b.js","/assets/PurchasesPage-DTp6K021.js","/assets/RepsPage-Gg4NPJoB.js","/assets/SalesPage-DFoOxxAk.js","/assets/StatementPage-BTYqsA7U.js","/assets/StockEntryPage-Dy7wAxmN.js","/assets/StockPage-D6kO2HrC.js","/assets/StockProfit-C961v2_Q.js","/assets/StockValuePage-CljlgaG0.js","/assets/SuppliersPage-ViW3HGDc.js","/assets/app-icon-180-bY_g_bJF.png","/assets/app-icon-192-524923U9.png","/assets/app-icon-32-CghjsoaC.png","/assets/cairo-arabic-CJWMIGCx.woff2","/assets/index-CG2UnNHV.js","/assets/index-yN0uW2SV.css","/assets/legacy-baseline-DhJnodcl.js","/assets/logo-B4QS5ORA.webp","/assets/logoData-CHe0-1l-.js","/assets/seed-public-DKNA3hzt.js","/icons/icon-180.png","/icons/icon-192.png","/icons/icon-32.png","/icons/icon-512.png","/icons/icon-maskable-512.png"];
const SHELL = [
  '/',
  '/index.html',
  '/200.html',
  '/manifest.webmanifest',
  '/boot-logo.webp',
  '/icons/icon-180.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
];

// بنحفظ كل ملف لوحده: لو واحد فشل، الباقي بيتحفظ عادي
const keep = async (cache, url) => {
  try {
    const response = await fetch(url, { cache: 'reload' });
    if (response && response.ok) await cache.put(url, response.clone());
  } catch (error) {
    /* ملف مش متاح دلوقتي: بنكمل الباقي */
  }
};

const offlinePage = () =>
  new Response(
    '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>العباسي</title><body style="font-family:system-ui;padding:24px;text-align:center"><h1>التطبيق لسه ماحمّلش النسخة اللي بتشتغل من غير نت</h1><p>افتح الصفحة مرة واحدة والنت شغال، وبعدها هتشتغل من غير نت.</p></body></html>',
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all([...SHELL, ...BUILD_ASSETS].map((url) => keep(cache, url)));
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

// بنجيب من النت الأول (عشان التحديثات)، ولو النت وقع بنرجّع النسخة المحفوظة
const fromNetworkFirst = async (request) => {
  const cache = await caches.open(CACHE);
  try {
    const network = await Promise.race([
      fetch(request),
      new Promise((resolve) => setTimeout(() => resolve(null), 3500)),
    ]);
    if (network && network.ok) {
      cache.put(request, network.clone()).catch(() => {});
      if (request.mode === 'navigate') cache.put('/index.html', network.clone()).catch(() => {});
      return network;
    }
    if (network) return network;
  } catch (error) {
    /* النت وقع: بنكمل على الكاش */
  }
  const hit =
    (await cache.match(request, { ignoreSearch: true })) ||
    (await cache.match('/index.html')) ||
    (await cache.match('/')) ||
    (await cache.match('/200.html'));
  return hit || offlinePage();
};

const cacheFirst = async (request) => {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  try {
    const network = await fetch(request);
    if (network && network.status === 200 && network.type === 'basic') {
      cache.put(request, network.clone()).catch(() => {});
    }
    return network || offlinePage();
  } catch (error) {
    const fallback = (await cache.match('/index.html')) || (await cache.match('/'));
    if (fallback) return fallback;
    return new Response('', { status: 504, statusText: 'offline' });
  }
};

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((request.mode === 'navigate' ? fromNetworkFirst(request) : cacheFirst(request)).catch(() => offlinePage()));
});
