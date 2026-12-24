// The resident web app was retired. Installed copies fetch this worker on their next visit, clear their
// offline cache and unregister, so they stop opening the old app. Keep this file while such installs may exist.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('alisto-resident:')) await caches.delete(key)
    await self.registration.unregister()
  })())
})
