import { createClient } from 'npm:@supabase/supabase-js@2'
import { openJobs, organizationId, pave, plan, vendors } from './sync.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// Called hourly by the database (x-cron-secret) or by an admin's Sync button. Only reads from JobTread.
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const config = await db.from('push_config').select('cron_secret').eq('id', 1).single()
  if (config.error) return reply({ error: 'The database is not set up.' }, 500)
  if (req.headers.get('x-cron-secret') !== config.data.cron_secret) {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? ''
    const { data: { user } } = await db.auth.getUser(token)
    if (!user?.email || !user.email_confirmed_at) return reply({ error: 'Sign in again.' }, 401)
    const caller = await db.from('members').select('role').eq('email', user.email.toLowerCase()).maybeSingle()
    if (caller.data?.role !== 'admin') return reply({ error: 'Only admins can sync JobTread.' }, 403)
  }

  const key = Deno.env.get('JOBTREAD_GRANT_KEY')
  if (!key) return reply({ error: "JobTread isn't connected yet. Add the JOBTREAD_GRANT_KEY secret in Supabase." })

  try {
    const send = pave(key)
    const org = await organizationId(send, Deno.env.get('JOBTREAD_ORG_ID'))
    const remote = await openJobs(send, org)
    const local = await db.from('jobs').select('id, name, status, jobtread_id, jobtread_closed')
    if (local.error) throw new Error(local.error.message)
    const change = plan(remote, local.data, new Date().toISOString())
    if (change.inserts.length) {
      const { error } = await db.from('jobs').insert(change.inserts)
      if (error) throw new Error(error.message)
    }
    for (const u of change.updates) {
      const { error } = await db.from('jobs').update(u.patch).eq('id', u.id)
      if (error) throw new Error(error.message)
    }
    // Jobs are saved first, so a problem reading vendors doesn't hold them up.
    const list = await vendors(send, org)
    // As with jobs, an empty reply is left alone.
    if (list.length) {
      const saved = await db.from('vendors').upsert(list)
      if (saved.error) throw new Error(saved.error.message)
      const gone = await db.from('vendors').delete().not('jobtread_id', 'in', `(${list.map(v => `"${v.jobtread_id}"`).join(',')})`)
      if (gone.error) throw new Error(gone.error.message)
    }
    return reply({ open: remote.length, added: change.added, linked: change.linked, closed: change.closed, vendors: list.length })
  } catch (e) {
    console.error('jobtread sync failed', (e as Error).message)
    return reply({ error: (e as Error).message })
  }
})
