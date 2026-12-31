import { useState } from 'react'
import { db, run, type Member } from './db'
import { inviteLink } from './Invite'
import { byPosition, POSITIONS, colorOf, COLORS, displayName, hasEmail, placeholderEmail } from './logic'
import { Field } from './ui'

const clean = (v: FormDataEntryValue | string | null) => String(v ?? '').trim().toLowerCase()

type Note = { link?: string; msg?: string }

// The invite note is kept by the list, because saving an email replaces this row.
function Person({ m, members, self, note, setNote, open, toggle }: { m: Member; members: Member[]; self: boolean; note: Note; setNote: (email: string, note: Note) => void; open: boolean; toggle: () => void }) {
  const [email, setEmail] = useState(hasEmail(m) ? m.email : '')
  const { link, msg } = note
  const setMsg = (msg: string) => setNote(m.email, { link, msg })
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<Member>) => run(db.from('members').update(patch).eq('email', m.email))
  const next = clean(email)
  const changed = !!next && next !== m.email

  async function invite(reset = false) {
    setNote(m.email, {})
    if (!/^\S+@\S+\.\S+$/.test(next)) return setMsg('Enter a valid email.')
    if (changed && members.some(x => x.email === next)) return setMsg('Someone already has that email.')
    if (changed && hasEmail(m) && !confirm(`Change ${displayName(m)}'s email to ${next}? They'll sign in with the new one.`)) return
    setBusy(true)
    // Saving the email moves this row, so the invite is asked for first-to-last in one go.
    if (changed) {
      const { error } = await db.from('members').update({ email: next }).eq('email', m.email)
      if (error) { setBusy(false); return setMsg(error.message) }
    }
    const { data, error } = await db.functions.invoke('add-member', { body: { email: next, reset } })
    setBusy(false)
    setNote(next, error || !data?.token ? { msg: data?.error ?? "Couldn't make the link. Try again." }
      // An older function ignores `reset` and sends no type; its code is an invite.
      : { link: inviteLink(data.token, data.type) })
    if (changed) window.dispatchEvent(new Event('db-change'))
  }

  return <div className="person">
    <button type="button" className="who-row" aria-expanded={open} onClick={toggle}>
      <i className="dot" style={{ background: colorOf(members, m.email) }} />
      <span><strong>{m.name || displayName(m)}{m.nickname && <small> “{m.nickname}”</small>}</strong>
        <small>{[m.position, hasEmail(m) ? m.email : 'No email yet'].filter(Boolean).join(' · ')}</small></span>
      {m.role === 'admin' && <em className="tag">Admin</em>}
      <b aria-hidden="true">{open ? '▾' : '›'}</b>
    </button>
    {open && <div className="pair">
    <Field label="Name" value={m.name} onSave={name => name.trim() && set({ name: name.trim() })} />
    <Field label="Nickname (optional)" value={m.nickname ?? ''} onSave={nickname => set({ nickname: nickname.trim() })} />
    <label className="field"><span>Position</span><select value={m.position ?? ''} onChange={e => set({ position: e.target.value })}>
      <option value="">Not set</option>{POSITIONS.map(p => <option key={p}>{p}</option>)}</select></label>
    <label className="field"><span>App access</span><select value={m.role} disabled={self} onChange={e => set({ role: e.target.value as Member['role'] })}>
      <option value="member">Member</option><option value="admin">Admin</option></select></label>
    <label className="field"><span>Calendar color</span><select value={m.color ?? ''} onChange={e => set({ color: e.target.value })}>
      <option value="">Automatic</option>{Object.entries(COLORS).map(([name, hex]) => <option key={hex} value={hex}>{name}</option>)}</select></label>
    {!self && <div className="wide invite">
      <label className="field"><span>Email</span><input type="email" autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <button disabled={busy || !next} onClick={() => invite()}>{busy ? 'Working…' : changed ? 'Save and invite' : 'Invite'}</button>
      {!changed && hasEmail(m) && <button type="button" disabled={busy} onClick={() => invite(true)}>Reset password</button>}
    </div>}
    <p className="muted wide">PMs and Senior PMs get alerts when tasks are rescheduled or checked off.</p>
    {link && <div className="wide">
      <p>Send this link to {displayName(m)}. It works once and expires, so make a new one if needed.</p>
      <p className="muted pre">{link}</p>
      {!!navigator.share && <button onClick={() => navigator.share({ text: 'Set up your Shack Built login', url: link }).catch(() => {})}>Share link</button>}{' '}
      <button onClick={() => navigator.clipboard.writeText(link).then(() => setMsg('Copied.'), () => setMsg("Couldn't copy. Press and hold the link instead."))}>Copy link</button>
    </div>}
    {msg && <p role="status" className="wide">{msg}</p>}
    {!self && <button className="danger" onClick={() => confirm(`Remove ${displayName(m)} from the team? They'll come off their tasks.`) && run(db.from('members').delete().eq('email', m.email))}>Remove from team</button>}
    </div>}
  </div>
}

export function TeamList({ members, email }: { members: Member[]; email: string }) {
  const [result, setResult] = useState('')
  const [notes, setNotes] = useState<Record<string, Note>>({})
  const [open, setOpen] = useState('')
  const [adding, setAdding] = useState(false)
  // A new invite link or message keeps its row open, even when saving an email replaced the row.
  const setNote = (address: string, note: Note) => { setNotes(all => ({ ...all, [address]: note })); if (note.link || note.msg) setOpen(address) }
  return <section><div className="heading"><h2>Team</h2><button type="button" aria-expanded={adding} onClick={() => { setAdding(!adding); setResult('') }}>{adding ? 'Close' : '+ Add person'}</button></div>
    {adding && <form className="pair addperson" onSubmit={async e => {
      e.preventDefault()
      const form = e.currentTarget, f = new FormData(form)
      const name = String(f.get('name')).trim(), nickname = String(f.get('nickname') ?? '').trim(), address = clean(f.get('email'))
      if (!name) return
      if (address && members.some(m => m.email === address)) return setResult('Someone already has that email.')
      const used = members.map(m => colorOf(members, m.email))
      const color = Object.values(COLORS).find(c => !used.includes(c)) ?? ''
      setResult('')
      if (await run(db.from('members').insert({ name, nickname, email: address || placeholderEmail(crypto.randomUUID()), role: f.get('role'), position: f.get('position'), color }))) {
        form.reset(); setAdding(false); setResult(address ? `Added. Tap Invite next to ${name} when you're ready.` : 'Added. Add their email whenever you want to invite them.')
      }
    }}>
      <label className="field"><span>Name</span><input name="name" required /></label>
      <label className="field"><span>Nickname (optional)</span><input name="nickname" /></label>
      <label className="field"><span>Email (optional)</span><input name="email" type="email" autoComplete="off" /></label>
      <label className="field"><span>Position</span><select name="position"><option value="">Not set</option>{POSITIONS.map(p => <option key={p}>{p}</option>)}</select></label>
      <label className="field"><span>App access</span><select name="role"><option value="member">Member</option><option value="admin">Admin</option></select></label>
      <button className="primary wide">Add to team</button>
    </form>}
    <p role="status">{result}</p>
    {[...members].sort(byPosition).map(m => <Person key={m.email} m={m} members={members} self={m.email === email} note={notes[m.email] ?? {}} setNote={setNote} open={open === m.email} toggle={() => setOpen(open === m.email ? '' : m.email)} />)}
  </section>
}
