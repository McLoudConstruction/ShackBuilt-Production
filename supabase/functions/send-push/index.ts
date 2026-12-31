import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// Called two ways: every minute by the database (x-cron-secret), or by a signed-in member
// to get the public key ({"action":"key"}) or send themselves a test ({"action":"test"}).
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const read = () => db.from('push_config').select('vapid_public, vapid_private, cron_secret').eq('id', 1).single()
  let { data: config, error } = await read()
  if (error || !config) return reply({ error: 'Push is not set up in the database.' }, 500)

  const cron = req.headers.get('x-cron-secret') === config.cron_secret
  let email = ''
  if (!cron) {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? ''
    const { data: { user } } = await db.auth.getUser(token)
    if (!user?.email || !user.email_confirmed_at) return reply({ error: 'Sign in again.' }, 401)
    email = user.email.toLowerCase()
    const member = await db.from('members').select('email').eq('email', email).maybeSingle()
    if (!member.data) return reply({ error: 'Not on the team list.' }, 403)
  }

  if (!config.vapid_public) {
    const keys = webpush.generateVAPIDKeys()
    // Only fills an empty row, so two first calls can't end up with different keys.
    await db.from('push_config').update({ vapid_public: keys.publicKey, vapid_private: keys.privateKey }).eq('id', 1).is('vapid_public', null)
    config = (await read()).data!
  }
  webpush.setVapidDetails(Deno.env.get('SUPABASE_URL')!, config.vapid_public!, config.vapid_private!)

  async function send(to: string, message: object) {
    const subs = await db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('member_email', to)
    if (subs.error) return { sent: 0, retry: true }
    let sent = 0, retry = false
    for (const s of subs.data) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), { TTL: 86400, timeout: 10000 })
        sent++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        console.error('push failed', code ?? (e as Error).message)
        // The device unsubscribed or was wiped.
        if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
        else retry = true
      }
    }
    return { sent, retry: retry && !sent }
  }

  if (!cron) {
    const { action } = await req.json().catch(() => ({ action: '' }))
    if (action === 'key') return reply({ key: config.vapid_public })
    if (action === 'test') return reply(await send(email, { title: 'Shack Built', body: 'Notifications are working.' }))
    return reply({ error: 'Unknown action.' }, 400)
  }

  // Wait a minute so quick edits (assign, then pick a date) become one notice.
  const due = await db.from('notifications').select('id').is('pushed_at', null).is('read_at', null)
    .lt('created_at', new Date(Date.now() - 60_000).toISOString())
    .gt('created_at', new Date(Date.now() - 86_400_000).toISOString()).order('created_at').limit(50)
  if (due.error) return reply({ error: due.error.message }, 500)

  let sent = 0
  for (const { id } of due.data) {
    // Claim the row first so two overlapping runs can't send it twice.
    const claim = await db.from('notifications').update({ pushed_at: new Date().toISOString() })
      .eq('id', id).is('pushed_at', null).select('recipient, kind, title, body').maybeSingle()
    const n = claim.data
    if (!n) continue
    const result = await send(n.recipient, {
      title: `${n.kind === 'assigned' ? 'Assigned to you' : n.kind === 'completed' ? 'List finished' : n.kind === 'moved' ? 'Rescheduled' : 'Date changed'}: ${n.title}`, body: n.body, tag: id,
    })
    sent += result.sent
    if (result.retry) await db.from('notifications').update({ pushed_at: null }).eq('id', id)
  }
  return reply({ sent })
})
