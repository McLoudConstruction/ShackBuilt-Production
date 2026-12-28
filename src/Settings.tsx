import { useState } from 'react'
import { db, run, type Member } from './db'
import { COLORS, colorOf } from './logic'
import { signOut } from './push'
import { PushSettings } from './PushSettings'
import { Field } from './ui'

export function Settings({ members, email }: { members: Member[]; email: string }) {
  const me = members.find(m => m.email === email)
  const admin = me?.role === 'admin'
  const [msg, setMsg] = useState('')
  const [result, setResult] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<'account' | 'notifications' | 'team'>('account')
  const tabs = [['account', 'Account'], ['notifications', 'Notifications'], ...(admin ? [['team', 'Team'] as const] : [])] as const
  return <>
    <nav className="subnav">{tabs.map(([t, label]) => <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>{label}</button>)}</nav>
    {tab === 'account' && <>
    <section><h2>Your account</h2>
      <p>{me?.name || 'No name yet'}<br /><span className="muted">{email} · {admin ? 'Admin' : 'Member'}</span></p>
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
        <label className="field"><span>New password</span><input name="next" type="password" autoComplete="new-password" minLength={8} required /></label>
        <label className="field"><span>Repeat it</span><input name="again" type="password" autoComplete="new-password" minLength={8} required /></label>
        <button className="primary wide">Change password</button>
      </form>
      <p role="status" className="muted">{msg}</p>
    </section>
    </>}
    {tab === 'notifications' && <PushSettings />}
    {tab === 'team' && admin && <section><h2>Team</h2>
      {members.map(m => <div className="grid row" key={m.email}>
        <p>{m.email}</p>
        <Field label="Name" value={m.name} onSave={name => run(db.from('members').update({ name }).eq('email', m.email))} />
        <label className="field"><span>Role</span><select value={m.role} disabled={m.email === email} onChange={e => run(db.from('members').update({ role: e.target.value }).eq('email', m.email))}>
          <option value="member">Member</option><option value="admin">Admin</option></select></label>
        <label className="field"><span>Calendar color <i className="dot" style={{ background: colorOf(members, m.email) }} /></span><select value={m.color ?? ''} onChange={e => run(db.from('members').update({ color: e.target.value }).eq('email', m.email))}>
          <option value="">Automatic</option>{Object.entries(COLORS).map(([name, hex]) => <option key={hex} value={hex}>{name}</option>)}</select></label>
        {m.email !== email && <button className="danger" onClick={() => confirm(`Remove ${m.email} from the team?`) && run(db.from('members').delete().eq('email', m.email))}>Remove</button>}
      </div>)}
      <h3>Add a person</h3>
      <form className="grid" onSubmit={async e => {
        e.preventDefault()
        const form = e.currentTarget
        setBusy(true); setResult('')
        const { data, error } = await db.functions.invoke('add-member', { body: Object.fromEntries(new FormData(form)) })
        setBusy(false)
        if (error || data?.error) return setResult(data?.error ?? "Couldn't add them. Try again.")
        form.reset(); setResult('Added.'); window.dispatchEvent(new Event('db-change'))
      }}>
        <label className="field"><span>Name</span><input name="name" required /></label>
        <label className="field"><span>Email</span><input name="email" type="email" autoComplete="off" required /></label>
        <label className="field"><span>Role</span><select name="role"><option value="member">Member</option><option value="admin">Admin</option></select></label>
        <label className="field"><span>Temporary password</span><input name="password" type="password" autoComplete="new-password" minLength={8} /></label>
        <button className="primary wide" disabled={busy}>{busy ? 'Adding…' : 'Add to team'}</button>
      </form>
      <p role="status">{result}</p>
      <p className="muted">Leave the password blank for someone who only needs to be on the attendance list. Otherwise give them the password and have them change it here after signing in.</p>
    </section>}
  </>
}
