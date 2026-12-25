import { createClient } from 'npm:@supabase/supabase-js@2'

// Emails unread, unsent notifications. Run on a schedule (see docs/notifications.md).
// Does nothing until CRON_SECRET, RESEND_API_KEY and NOTIFY_FROM are set.
Deno.serve(async req => {
  const secret = Deno.env.get('CRON_SECRET')
  if (!secret || req.headers.get('x-cron-secret') !== secret) return new Response('Forbidden', { status: 403 })
  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('NOTIFY_FROM'), app = Deno.env.get('APP_URL') ?? ''
  if (!key || !from) return Response.json({ skipped: 'Email is not configured.' })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  // Wait two minutes so quick edits (assign, then pick a date) become one email.
  const due = await db.from('notifications').select('id').is('emailed_at', null).is('read_at', null)
    .lt('created_at', new Date(Date.now() - 120_000).toISOString()).order('created_at').limit(50)
  if (due.error) return Response.json({ error: due.error.message }, { status: 500 })

  let sent = 0, failed = 0
  for (const { id } of due.data) {
    // Claim the row first so two overlapping runs can't send it twice.
    const claim = await db.from('notifications').update({ emailed_at: new Date().toISOString() })
      .eq('id', id).is('emailed_at', null).select('recipient, kind, title, body').maybeSingle()
    if (!claim.data) continue
    const n = claim.data
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from, to: n.recipient,
        subject: `${n.kind === 'assigned' ? 'Assigned to you' : 'Date changed'}: ${n.title}`,
        text: [n.title, n.body, app].filter(Boolean).join('\n'),
      }),
    }).catch(() => null)
    if (res?.ok) sent++
    else { failed++; await db.from('notifications').update({ emailed_at: null }).eq('id', id) }
  }
  return Response.json({ sent, failed })
})
