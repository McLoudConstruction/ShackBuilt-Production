import { useRef, useState } from 'react'
import { db } from './db'

/** The code in an invite link. It sits after #, so it's never sent to the web server. */
export const inviteCode = () => new URLSearchParams(location.hash.slice(1)).get('invite')
export const inviteLink = (code: string) => `${location.origin}/#invite=${encodeURIComponent(code)}`

/** What an invited person sees: choose a password, then they're in. */
export function AcceptInvite({ code }: { code: string }) {
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const verified = useRef(false)
  const leave = () => { history.replaceState(null, '', '/'); location.reload() }
  return <form className="signin" onSubmit={async e => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    if (f.get('password') !== f.get('again')) return setMsg("The two passwords don't match.")
    setBusy(true); setMsg('')
    // Used only on submit, so a mail scanner opening the link doesn't spend it.
    if (!verified.current) {
      const { error } = await db.auth.verifyOtp({ token_hash: code, type: 'invite' })
      if (error) { setBusy(false); return setMsg(`This link didn't work. Ask for a new one. (${error.code ?? error.status}: ${error.message})`) }
      verified.current = true
    }
    const { error } = await db.auth.updateUser({ password: String(f.get('password')) })
    if (error) { setBusy(false); return setMsg(error.message) }
    leave()
  }}>
    <img src="/logo.png" alt="Shack Built" />
    <p>You're invited. Choose a password to finish.</p>
    <label className="field"><span>Password</span><input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
    <label className="field"><span>Repeat it</span><input name="again" type="password" autoComplete="new-password" minLength={8} required /></label>
    <button className="primary" disabled={busy}>Create my login</button>
    <button type="button" className="link" onClick={leave}>I already have a login</button>
    <p role="alert">{msg}</p>
  </form>
}
