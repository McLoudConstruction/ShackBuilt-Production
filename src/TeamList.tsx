import { useState } from 'react'
import { db, run, type Member } from './db'
import { inviteLink } from './Invite'
import { colorOf, COLORS, displayName, hasEmail, placeholderEmail } from './logic'
import { Field } from './ui'

const clean = (v: FormDataEntryValue | string | null) => String(v ?? '').trim().toLowerCase()

type Note = { link?: string; msg?: string }

// The invite note is kept by the list, because saving an email replaces this row.
function Person({ m, members, self, note, setNote }: { m: Member; members: Member[]; self: boolean; note: Note; setNote: (email: string, note: Note) => void }) {
  const [email, setEmail] = useState(hasEmail(m) ? m.email : '')
  const { link, msg } = note
  const setMsg = (msg: string) => setNote(m.email, { link, msg })
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const nicked = adding || !!m.nickname
  const set = (patch: Partial<Member>) => run(db.from('members').update(patch).eq('email', m.email))
  const next = clean(email)
  const changed = !!next && next !== m.email

  async function invite() {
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
    const { data, error } = await db.functions.invoke('add-member', { body: { email: next } })
    setBusy(false)
    setNote(next, error || !data?.token ? { msg: data?.error ?? "Couldn't make the invite. Try again." } : { link: inviteLink(data.token) })
    if (changed) window.dispatchEvent(new Event('db-change'))
  }

  return <div className="grid row">
    <p>{hasEmail(m) ? m.email : <span className="muted">No email yet</span>}</p>
    <Field label="Name" value={m.name} onSave={name => name.trim() && set({ name: name.trim() })} />
    <label className="check"><input type="checkbox" checked={nicked} onChange={e => { setAdding(e.target.checked); if (!e.target.checked && m.nickname) set({ nickname: '' }) }} />Add nickname</label>
    {nicked && <Field label="Nickname" value={m.nickname ?? ''} onSave={nickname => set({ nickname: nickname.trim() })} />}
    <label className="field"><span>Role</span><select value={m.role} disabled={self} onChange={e => set({ role: e.target.value as Member['role'] })}>
      <option value="member">Member</option><option value="admin">Admin</option></select></label>
    <label className="field"><span>Calendar color <i className="dot" style={{ background: colorOf(members, m.email) }} /></span><select value={m.color ?? ''} onChange={e => set({ color: e.target.value })}>
      <option value="">Automatic</option>{Object.entries(COLORS).map(([name, hex]) => <option key={hex} value={hex}>{name}</option>)}</select></label>
    <label className="check"><input type="checkbox" checked={!!m.checklist_alerts} onChange={e => set({ checklist_alerts: e.target.checked })} />Gets checklist alerts (items checked off, lists completed)</label>
    {!self && <>
      <label className="field"><span>Email</span><input type="email" autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <button disabled={busy || !next} onClick={invite}>{busy ? 'Working…' : changed ? 'Save email and invite' : 'Invite'}</button>
    </>}
    {link && <div className="wide">
      <p>Send this link to {displayName(m)}. It works once and expires, so make a new one if needed.</p>
      <p className="muted pre">{link}</p>
      {!!navigator.share && <button onClick={() => navigator.share({ text: 'Set up your Shack Built login', url: link }).catch(() => {})}>Share link</button>}{' '}
      <button onClick={() => navigator.clipboard.writeText(link).then(() => setMsg('Copied.'), () => setMsg("Couldn't copy. Press and hold the link instead."))}>Copy link</button>
    </div>}
    {msg && <p role="status" className="wide">{msg}</p>}
    {!self && <button className="danger" onClick={() => confirm(`Remove ${displayName(m)} from the team? They'll come off their assignments.`) && run(db.from('members').delete().eq('email', m.email))}>Remove</button>}
  </div>
}

export function TeamList({ members, email }: { members: Member[]; email: string }) {
  const [result, setResult] = useState('')
  const [nick, setNick] = useState(false)
  const [notes, setNotes] = useState<Record<string, Note>>({})
  const setNote = (address: string, note: Note) => setNotes(all => ({ ...all, [address]: note }))
  return <section><h2>Team</h2>
    {[...members].sort((a, b) => displayName(a).localeCompare(displayName(b))).map(m => <Person key={m.email} m={m} members={members} self={m.email === email} note={notes[m.email] ?? {}} setNote={setNote} />)}
    <h3>Add a person</h3>
    <form className="grid" onSubmit={async e => {
      e.preventDefault()
      const form = e.currentTarget, f = new FormData(form)
      const name = String(f.get('name')).trim(), nickname = String(f.get('nickname') ?? '').trim(), address = clean(f.get('email'))
      if (!name) return
      if (address && members.some(m => m.email === address)) return setResult('Someone already has that email.')
      const used = members.map(m => colorOf(members, m.email))
      const color = Object.values(COLORS).find(c => !used.includes(c)) ?? ''
      setResult('')
      if (await run(db.from('members').insert({ name, nickname, email: address || placeholderEmail(crypto.randomUUID()), role: f.get('role'), color }))) {
        form.reset(); setNick(false); setResult(address ? `Added. Tap Invite next to ${name} when you're ready.` : 'Added. Add their email whenever you want to invite them.')
      }
    }}>
      <label className="field"><span>Name</span><input name="name" required /></label>
      <label className="check"><input type="checkbox" checked={nick} onChange={e => setNick(e.target.checked)} />Add nickname</label>
      {nick && <label className="field"><span>Nickname</span><input name="nickname" /></label>}
      <label className="field"><span>Email (optional)</span><input name="email" type="email" autoComplete="off" /></label>
      <label className="field"><span>Role</span><select name="role"><option value="member">Member</option><option value="admin">Admin</option></select></label>
      <button className="primary wide">Add to team</button>
    </form>
    <p role="status">{result}</p>
  </section>
}
