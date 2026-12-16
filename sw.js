// Matchkin service worker: makes the app installable and quick to reopen.
// Only same-origin files are cached. Supabase (accounts, messages, posts)
// and map tiles always go to the network, so nothing personal is cached here.
const CACHE = 'matchkin-v3'
const SHELL = ['./', './index.html', './manifest.webmanifest', './favicon.svg', './icon-192.png', './icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return
  // pages: network first, so a new release shows straight away; offline falls back to the cached app
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); return res })
      .catch(() => caches.match('./index.html')))
    return
  }
  // hashed build files never change: cache first
  if (url.pathname.includes('/assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) } return res })))
    return
  }
  // everything else (icons, manifest): cached copy now, refreshed in the background
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) } return res }).catch(() => hit)
    return hit || net
  }))
})

// A notification sent while Matchkin is closed (see supabase/functions/push).
self.addEventListener('push', (e) => {
  let n = {}
  try { n = e.data ? e.data.json() : {} } catch { n = { body: e.data?.text() } }
  e.waitUntil(self.registration.showNotification(n.title || 'Matchkin', {
    body: n.body || '', tag: n.tag || undefined, icon: './icon-192.png', badge: './icon-192.png', data: { path: n.path || 'feed' },
  }))
})

// A tap on a Matchkin notification: bring the app forward on the right page.
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const path = e.notification.data?.path || 'feed'
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list[0]
    if (open) { open.postMessage({ type: 'open', path }); return open.focus() }
    const [page, ...rest] = path.split('/'), arg = rest.join('/')
    const hash = '#' + page + (arg ? '-' + arg.replace(/[^a-z0-9-]/g, (c) => 'Z' + c.charCodeAt(0).toString(16).padStart(2, '0')) : '')
    return self.clients.openWindow('./' + hash)
  }))
})
