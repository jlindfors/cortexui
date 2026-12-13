// CortexUI service worker. It makes CortexUI installable as an app and shows a friendly page when the
// server can't be reached. It never caches notes, files or API answers: CortexUI always reads live data.
const CACHE = 'cortexui-shell-2';
const SHELL = ['offline.html', 'offline.js', 'icons/icon-192.png', 'icons/favicon-32.png'];
const SHELL_PATHS = SHELL.map(s => new URL(s, self.registration.scope).pathname);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => (k.startsWith('grove-') || k.startsWith('cortexui-')) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (r.mode === 'navigate') {
    // Pages always come from the server (signed out, it sends the sign-in page); only when it is unreachable do we
    // show the offline page.
    e.respondWith(fetch(r).then(res => {
      if (res.status !== 401) return res;
      return Response.redirect(new URL('login', self.registration.scope).href, 302);
    }, () => caches.match('offline.html')));
    return;
  }
  const p = new URL(r.url).pathname;
  if (SHELL_PATHS.includes(p)) e.respondWith(fetch(r).catch(() => caches.match(r)));
});
