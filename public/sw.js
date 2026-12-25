// Shows push notifications and opens the app when one is tapped. No offline caching.
self.addEventListener('push', e => {
  let m = {}
  try { m = e.data.json() } catch {}
  e.waitUntil(self.registration.showNotification(m.title || 'Shack Built', { body: m.body || '', tag: m.tag, icon: '/icon-192.png' }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil(clients.matchAll({ type: 'window' }).then(open => open[0] ? open[0].focus() : clients.openWindow('/')))
})
