// ============================================================
//  Baquet PWA — Service Worker v3
//  Network-first para garantir atualizações imediatas
// ============================================================

const CACHE_NAME = 'baquet-v3';
const ASSETS = [
  '/',
  '/index.html',
  '/style.css',
  '/app.js',
  '/logo.jpg',
  '/icon-512.png',
  '/manifest.json'
];

// Instala e pré-cacheia os assets do app
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  // Força o novo SW a assumir imediatamente
  self.skipWaiting();
});

// Limpa caches antigos e assume controle
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first para TUDO — sempre busca o novo, usa cache só se offline
self.addEventListener('fetch', (event) => {
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Salva cópia no cache para uso offline
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
