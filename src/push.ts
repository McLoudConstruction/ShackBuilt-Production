import { db } from './db'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const needsInstall = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches

const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null
const call = async (action: 'key' | 'test') => {
  const { data, error } = await db.functions.invoke('send-push', { body: { action } })
  if (error) throw new Error("Couldn't reach the notification server. Try again shortly.")
  return data
}
const save = async (sub: PushSubscription) => {
  const { keys } = sub.toJSON()
  const { error } = await db.rpc('save_push_subscription', { p_endpoint: sub.endpoint, p_p256dh: keys!.p256dh, p_auth: keys!.auth })
  if (error) throw new Error(error.message)
}

/** True when this device is on for the signed-in person. */
export async function pushOn() {
  const sub = pushSupported() && Notification.permission === 'granted' ? await current() : null
  if (!sub) return false
  const { data } = await db.from('push_subscriptions').select('endpoint').eq('endpoint', sub.endpoint).maybeSingle()
  return !!data
}

export async function enablePush() {
  // Ask first: iPhones only allow this straight from a tap.
  if (await Notification.requestPermission() !== 'granted') throw new Error("Notifications are blocked. Allow them in this device's settings.")
  await navigator.serviceWorker.register('/sw.js')
  const reg = await navigator.serviceWorker.ready
  const { key } = await call('key')
  const old = await reg.pushManager.getSubscription()
  if (old) await old.unsubscribe()
  await save(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }))
}

export async function disablePush() {
  const sub = pushSupported() ? await current() : null
  if (!sub) return
  await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

export async function testPush() {
  const { sent } = await call('test')
  if (!sent) throw new Error("The test didn't send. Turn notifications off and on, then try again.")
}

/** So a shared device stops showing the last person's notices. */
export async function signOut() {
  try { await Promise.race([disablePush(), new Promise(done => setTimeout(done, 3000))]) } catch { /* sign out regardless */ }
  await db.auth.signOut()
}
