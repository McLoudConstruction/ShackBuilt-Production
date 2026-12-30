// Shows push notifications and opens the app when one is tapped. No offline caching.
self.addEventListener('push', e => {
  let m = {}
  try { m = e.data.json() } catch {}
  e.waitUntil(self.registration.showNotification(m.title || 'Shack Built', { body: m.body || '', tag: m.tag, icon: '/icon-192.png' }))
})
// The tag is the notification's id, so the app can open what it is about.
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const notice = e.notification.tag
  e.waitUntil(clients.matchAll({ type: 'window' }).then(open => {
    if (!open[0]) return clients.openWindow(notice ? `/?n=${encodeURIComponent(notice)}` : '/')
    open[0].postMessage({ notice })
    return open[0].focus()
  }))
})
