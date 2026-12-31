import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// Gives an admin a one-time invite or password-reset code for someone already on the team list.
// Sends nothing; a password only changes when the person opens the link and picks a new one.
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? ''
  const { data: { user } } = await db.auth.getUser(token)
  if (!user?.email || !user.email_confirmed_at) return reply({ error: 'Sign in again.' }, 401)
  const caller = await db.from('members').select('role').eq('email', user.email.toLowerCase()).maybeSingle()
  if (caller.data?.role !== 'admin') return reply({ error: 'Only admins can invite people.' }, 403)

  const body = await req.json().catch(() => ({}))
  const email = String(body.email ?? '').trim().toLowerCase()
  const member = await db.from('members').select('email').eq('email', email).maybeSingle()
  if (member.error) return reply({ error: member.error.message })
  if (!member.data || email.endsWith('@no-email.invalid')) return reply({ error: 'Add their email first.' })

  const type = body.reset ? 'recovery' : 'invite'
  const { data, error } = await db.auth.admin.generateLink({ type, email })
  if (error) return reply({ error: /already/i.test(error.message) ? 'They already have a login. Tap Reset password if they cannot sign in.' : error.message })
  return reply({ token: data.properties.hashed_token, type })
})
