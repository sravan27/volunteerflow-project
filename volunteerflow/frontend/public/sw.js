const CACHE_NAME = 'volunteerflow-v4';
const STATIC_ASSETS = ['/offline.html'];

self.addEventListener('install', evt => {
  evt.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', evt => {
  evt.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', evt => {
  const { request } = evt;
  const url = new URL(request.url);

  // Only handle http(s) requests — skip chrome-extension://, data:, etc.
  if (!url.protocol.startsWith('http')) return;
  // Skip non-GET requests for caching (POST etc. are not cacheable)
  if (request.method !== 'GET') return;
  // Skip cross-origin requests entirely — letting the browser fetch them
  // directly keeps img-src / font-src CSP semantics intact (SW-mediated
  // fetches re-evaluate as connect-src, which breaks third-party SDKs
  // like Square Web Payments).
  if (url.origin !== self.location.origin) return;

  // Network-first for API calls
  if (url.pathname.startsWith('/api/')) {
    evt.respondWith(
      fetch(request).catch(() => new Response(JSON.stringify({ error: 'offline' }), {
        headers: { 'Content-Type': 'application/json' },
      }))
    );
    return;
  }

  // Navigation requests (HTML pages) must always be network-first.
  // Serving stale HTML causes build-ID mismatch: the cached page references
  // static assets from an old deployment that no longer exist (manifest 404s).
  if (request.mode === 'navigate' || request.destination === 'document') {
    evt.respondWith(
      fetch(request).catch(() => caches.match('/offline.html').then(r => r || new Response('Offline', { status: 503 })))
    );
    return;
  }

  // Cache-first for immutable Next.js static assets (they have content-hash names)
  if (url.pathname.startsWith('/_next/static/')) {
    evt.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(resp => {
        if (resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
        }
        return resp;
      }))
    );
    return;
  }

  // Cache-first for images and fonts
  if (request.destination === 'image' || request.destination === 'font') {
    evt.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(resp => {
        if (resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
        }
        return resp;
      }))
    );
    return;
  }
});

// Background sync for offline check-ins
self.addEventListener('sync', evt => {
  if (evt.tag === 'sync-checkins') {
    evt.waitUntil(syncOfflineCheckins());
  }
});

async function syncOfflineCheckins() {
  try {
    const db = await openDB();
    const tx = db.transaction('checkins', 'readonly');
    const checkins = await getAllFromStore(tx, 'checkins');
    for (const checkin of checkins) {
      try {
        const resp = await fetch('/api/events/checkin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${checkin.token}` },
          body: JSON.stringify({ event_id: checkin.eventId, volunteer_id: checkin.volunteerId }),
        });
        if (resp.ok) {
          const delTx = db.transaction('checkins', 'readwrite');
          await deleteFromStore(delTx, 'checkins', checkin.id);
        }
      } catch {}
    }
  } catch {}
}

// IndexedDB helpers (no idb library in SW)
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('volunteerflow', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('checkins')) {
        req.result.createObjectStore('checkins', { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function getAllFromStore(tx, storeName) {
  return new Promise((resolve, reject) => {
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function deleteFromStore(tx, storeName, key) {
  return new Promise((resolve, reject) => {
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// Push notifications
self.addEventListener('push', evt => {
  if (!evt.data) return;
  let payload;
  try { payload = evt.data.json(); } catch { payload = { title: 'VolunteerFlow', body: evt.data.text() }; }
  evt.waitUntil(
    self.registration.showNotification(payload.title || 'VolunteerFlow', {
      body: payload.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: payload.url ? { url: payload.url } : undefined,
      tag: payload.tag || 'vf-notification',
    })
  );
});

self.addEventListener('notificationclick', evt => {
  evt.notification.close();
  if (evt.notification.data?.url) {
    evt.waitUntil(clients.openWindow(evt.notification.data.url));
  }
});
