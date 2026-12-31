import { useState } from 'react'
import { db, type Member } from './db'
import { displayName } from './logic'
import { signOut } from './push'
import { PushSettings } from './PushSettings'
import { TeamList } from './TeamList'
import { PasswordInput, PasswordMatch } from './PasswordInput'

export function Settings({ members, email }: { members: Member[]; email: string }) {
  const me = members.find(m => m.email === email)
  const admin = me?.role === 'admin'
  const [msg, setMsg] = useState('')
  const [tab, setTab] = useState<'account' | 'notifications' | 'team'>('account')
  const tabs = [['account', 'Account'], ['notifications', 'Notifications'], ...(admin ? [['team', 'Team'] as const] : [])] as const
  return <div className="settings">
    <nav className="subnav">{tabs.map(([t, label]) => <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>{label}</button>)}</nav>
    {tab === 'account' && <>
    <section><h2>Your account</h2>
      <p>{me ? displayName(me) : 'No name yet'}<br /><span className="muted">{email} · {admin ? 'Admin' : 'Member'}</span></p>
      {!admin && <p className="muted">Ask an admin to change your name.</p>}
      <button onClick={() => signOut()}>Sign out</button>
    </section>
    <section><h2>Change password</h2>
      <form className="grid" onSubmit={async e => {
        e.preventDefault()
        const form = e.currentTarget, f = new FormData(form)
        if (f.get('next') !== f.get('again')) return setMsg("The two passwords don't match.")
        const { error } = await db.auth.updateUser({ password: String(f.get('next')) })
        setMsg(error ? error.message : 'Password changed.')
        if (!error) form.reset()
      }}>
        <label className="field"><span>New password</span><PasswordInput name="next" autoComplete="new-password" minLength={8} required /></label>
        <label className="field"><span>Repeat it</span><PasswordInput name="again" autoComplete="new-password" minLength={8} required /></label>
        <PasswordMatch first="next" />
        <button className="primary wide">Change password</button>
      </form>
      <p role="status" className="muted">{msg}</p>
    </section>
    </>}
    {tab === 'notifications' && <PushSettings />}
    {tab === 'team' && admin && <TeamList members={members} email={email} />}
  </div>
}
