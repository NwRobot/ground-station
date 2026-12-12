// Light Orbit service worker: keeps the app shell available offline; station API calls always go to the network.
const CACHE = 'light-orbit-v8';
const SHELL = ['./', 'index.html', 'orbit.js', 'jsQR.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'fonts/Oswald-Bold.ttf', 'fonts/SpaceGrotesk-Medium.ttf', 'fonts/SpaceGrotesk-Bold.ttf', 'icons/logo-30a-96.png', 'icons/icon-qr-scan.svg',
  'icons/seal-power-on.svg', 'icons/seal-power-off.svg', 'icons/seal-sync-live.svg', ...['color', 'white', 'playlist', 'screen', 'sound', 'studio'].map(m => 'icons/icon-mode-' + m + '.svg')];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.includes('/api/') || url.origin !== location.origin) return;
  // network first (fresh UI after updates), cache as fallback
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request)));
});
