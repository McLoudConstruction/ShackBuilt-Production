import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// Lets an admin add a teammate and, optionally, create their login. Never changes an existing password.
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? ''
  const { data: { user } } = await db.auth.getUser(token)
  if (!user?.email || !user.email_confirmed_at) return reply({ error: 'Sign in again.' }, 401)
  const caller = await db.from('members').select('role').eq('email', user.email.toLowerCase()).maybeSingle()
  if (caller.data?.role !== 'admin') return reply({ error: 'Only admins can add people.' }, 403)

  const body = await req.json().catch(() => ({}))
  const email = String(body.email ?? '').trim().toLowerCase()
  const name = String(body.name ?? '').trim()
  const role = body.role === 'admin' ? 'admin' : 'member'
  const password = String(body.password ?? '')
  if (!/^\S+@\S+\.\S+$/.test(email)) return reply({ error: 'Enter a valid email.' })
  if (password && password.length < 8) return reply({ error: 'The password needs at least 8 characters.' })

  const existing = await db.from('members').select('email').eq('email', email).maybeSingle()
  if (existing.error) return reply({ error: existing.error.message })
  if (existing.data && !password) return reply({ error: 'That person is already on the team.' })

  if (password) {
    const { error } = await db.auth.admin.createUser({ email, password, email_confirm: true })
    if (error) return reply({ error: error.message })
  }
  if (!existing.data) {
    const { error } = await db.from('members').insert({ email, name, role })
    if (error) return reply({ error: error.message })
  }
  return reply({ ok: true })
})
