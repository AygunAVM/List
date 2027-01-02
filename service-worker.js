// ═══════════════════════════════════════════════════════════
//  AYGÜN AVM — Service Worker  (Auto-versioning edition)
// ═══════════════════════════════════════════════════════════

const CACHE_VERSION = 'V14.16-20261230-0833'; 
const STATIC_CACHE  = 'aygun-static-' + CACHE_VERSION;
const APP_FILES = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './sevkiyat.js',
  './sevkiyat-veri.js',
  './sevkiyat-kamera.js',
  './sevkiyat-belge.js',
  './sevkiyat-stil.js',
  './sevkiyat-magaza.js',
  './sevkiyat-talep.js',
  './sevkiyat-servis.js',
  './gonderim.js',
  './prim.js',
  './prim-personel.js',
  './prim-admin.js',
  './analiz.js',
  './performans.js',
  './teklifler.js',
  './manifest.json',
  './version.json',
  './logo.png'
];

// Bu hostname'ler için respondWith HİÇ çağrılmaz
const BYPASS_HOSTS = [
  'firestore.googleapis.com',
  'firebase.googleapis.com',
  'firebaseio.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'googleapis.com',
  'gstatic.com',
];

// ── Install ────────────────────────────────────────────────
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(STATIC_CACHE).then(c => Promise.all(APP_FILES.map(f => c.add(f).catch(err => console.warn('SW önbellek atlandı:', f, err && err.message)))))   // V14.10: tek dosya 404 olsa bile diğerleri önbelleğe alınır
  );
});

// ── Activate: Tüm eski cache'leri sil ─────────────────────
self.addEventListener('activate', e => {
  e.waitUntil(
    Promise.all([
      caches.keys().then(keys =>
        Promise.all(keys.filter(k => k !== STATIC_CACHE).map(k => caches.delete(k)))
      ),
      self.clients.claim()
    ])
  );
});

// Güvenli cache yazma — response body tüketilmeden önce clone al
function safeCachePut(cacheName, request, response) {
  if (!response || response.status !== 200 || response.type === 'opaque') return Promise.resolve();
  if (/version\.json$/.test(new URL(request.url).pathname)) return Promise.resolve();   // V14.10: version.json?t=… her seferinde yeni anahtar olarak birikiyordu; çevrimdışı gerekmez
  const cloned = response.clone(); // orijinal dönmeden ÖNCE clone
  return caches.open(cacheName).then(c => c.put(request, cloned)).catch(() => {});
}

// ── Fetch ──────────────────────────────────────────────────
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // 0. BYPASS — Firebase/Google streaming: respondWith çağırma
  if (BYPASS_HOSTS.some(h => url.hostname.includes(h))) return;

  // 1. GET dışı — geç
  if (e.request.method !== 'GET') return;

  // 2. http/https dışı — geç
  if (!url.protocol.startsWith('http')) return;

  // 3. /data/ JSON — her zaman ağdan (fiyat/stok değişkendir)
  if (url.pathname.includes('/data/')) {
    e.respondWith(
      // V11.21: 'no-cache' = her seferinde sunucuya sor ama değişmediyse 304 (gövde inmez); eskiden 'no-store' her seferinde tam indiriyordu
      fetch(e.request, { cache: 'no-cache' })
        .then(resp => { e.waitUntil(safeCachePut(STATIC_CACHE, e.request, resp)); return resp; })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // 4. app.js / style.css / index.html / version.json — network-first
  if (
    url.pathname.endsWith('app.js') ||
    /\/(sevkiyat|prim|gonderim|analiz|performans|teklifler)[a-z-]*\.js$/.test(url.pathname) || // V12.88: tüm uygulama modülleri ağ öncelikli
    url.pathname.endsWith('style.css') ||
    url.pathname.endsWith('index.html') ||
    url.pathname.endsWith('version.json') ||
    url.pathname.endsWith('/')
  ) {
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' })
        .then(resp => { e.waitUntil(safeCachePut(STATIC_CACHE, e.request, resp)); return resp; })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // 5. Statik dosyalar (logo, ikonlar vb.) — cache-first
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;
      return fetch(e.request).then(resp => {
        e.waitUntil(safeCachePut(STATIC_CACHE, e.request, resp));
        return resp;
      });
    })
  );
});

// ── Mesaj ──────────────────────────────────────────────────
self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
  if (e.data === 'CLEAR_CACHE') {
    caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k))));
  }
});
