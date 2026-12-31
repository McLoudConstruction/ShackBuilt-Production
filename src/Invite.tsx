import { useEffect, useRef, useState } from 'react'
import { db } from './db'
import { PasswordInput, PasswordMatch } from './PasswordInput'

export type LinkType = 'invite' | 'recovery'
export type LinkCode = { token: string; type: LinkType }

/** The code in an invite or reset link. It sits after #, so it's never sent to the web server. */
export const inviteCode = (): LinkCode | null => {
  const hash = new URLSearchParams(location.hash.slice(1))
  const invite = hash.get('invite'), reset = hash.get('reset')
  return invite ? { token: invite, type: 'invite' } : reset ? { token: reset, type: 'recovery' } : null
}
export const inviteLink = (code: string, type: LinkType = 'invite') => `${location.origin}/#${type === 'recovery' ? 'reset' : 'invite'}=${encodeURIComponent(code)}`

/** Opening an invite or reset link signs the person in, and marks that they still need a password. */
export function AcceptInvite({ code, done }: { code: LinkCode; done: () => void }) {
  const [msg, setMsg] = useState('')
  const started = useRef(false) // the code works once, so only try it once
  const leave = () => { history.replaceState(null, '', '/'); done() }
  useEffect(() => {
    if (started.current) return
    started.current = true
    ;(async () => {
      const { error } = await db.auth.verifyOtp({ token_hash: code.token, type: code.type })
      if (error) return setMsg(`This link didn't work. Ask for a new one. (${error.code ?? error.status}: ${error.message})`)
      const marked = await db.auth.updateUser({ data: { needs_password: true } })
      if (marked.error) return setMsg(marked.error.message)
      leave()
    })()
  }, [])
  return <div className="signin">
    <img src="/logo.png" alt="Shack Built" />
    <p role="status">{msg || 'Signing you in…'}</p>
    {msg && <button type="button" className="link" onClick={leave}>I already have a login</button>}
  </div>
}

/** Stands in front of the app until a person who came by link has chosen a password. */
export function CreatePassword({ email }: { email: string }) {
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  return <form className="signin" onSubmit={async e => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    if (f.get('password') !== f.get('again')) return setMsg("The two passwords don't match.")
    setBusy(true); setMsg('')
    const { error } = await db.auth.updateUser({ password: String(f.get('password')), data: { needs_password: false } })
    if (error) { setBusy(false); setMsg(error.message) }
  }}>
    <img src="/logo.png" alt="Shack Built" />
    <p>You're in. Create a password for {email} so you can sign in next time.</p>
    <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
    <label className="field"><span>Password</span><PasswordInput name="password" autoComplete="new-password" minLength={8} required /></label>
    <label className="field"><span>Repeat it</span><PasswordInput name="again" autoComplete="new-password" minLength={8} required /></label>
    <PasswordMatch />
    <button className="primary" disabled={busy}>Save password</button>
    <p role="alert">{msg}</p>
  </form>
}
