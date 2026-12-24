import { useState } from 'react'
import { db, run, type Member } from './db'
import { Field } from './ui'

export function Settings({ members, email }: { members: Member[]; email: string }) {
  const me = members.find(m => m.email === email)
  const admin = me?.role === 'admin'
  const [msg, setMsg] = useState('')
  const [added, setAdded] = useState('')
  return <>
    <section><h2>Your account</h2>
      <p>{me?.name || 'No name yet'}<br /><span className="muted">{email} · {admin ? 'Admin' : 'Member'}</span></p>
      {!admin && <p className="muted">Ask an admin to change your name.</p>}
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
    {admin && <section><h2>Team</h2>
      {members.map(m => <div className="grid row" key={m.email}>
        <p>{m.email}</p>
        <Field label="Name" value={m.name} onSave={name => run(db.from('members').update({ name }).eq('email', m.email))} />
        <label className="field"><span>Role</span><select value={m.role} disabled={m.email === email} onChange={e => run(db.from('members').update({ role: e.target.value }).eq('email', m.email))}>
          <option value="member">Member</option><option value="admin">Admin</option></select></label>
        {m.email !== email && <button className="danger" onClick={() => confirm(`Remove ${m.email} from the team?`) && run(db.from('members').delete().eq('email', m.email))}>Remove</button>}
      </div>)}
      <form className="add" onSubmit={async e => {
        e.preventDefault()
        const v = added.trim().toLowerCase()
        if (v && await run(db.from('members').insert({ email: v }))) setAdded('')
      }}>
        <input type="email" value={added} onChange={e => setAdded(e.target.value)} placeholder="Email to add" aria-label="Email to add" required /><button>Add</button>
      </form>
      <p className="muted">New people also need a login: Supabase → Authentication → Users → Add user.</p>
    </section>}
  </>
}
