import { useContext, useEffect, useRef, useState } from 'react'
import { db, run, type Data, type ChecklistItem, type Checklist, type ChecklistPhoto } from './db'
import { CHECKLIST_KINDS, displayName, fmt, today } from './logic'
import { Add, DateField, Field, Me, shrink, Team } from './ui'

const BUCKET = 'checklist-photos'

export type Focus = { listId: string; itemId: string }

/** Uploads photos to one item. Returns how many failed. */
async function addPhotos(itemId: string, files: File[], after: boolean) {
  let failed = 0
  for (const f of files) {
    try {
      const path = `${itemId}/${crypto.randomUUID()}.jpg`
      const { error } = await db.storage.from(BUCKET).upload(path, await shrink(f), { contentType: 'image/jpeg' })
      if (error) throw error
      if (!await run(db.from('checklist_photos').insert({ item_id: itemId, path, after }))) { await db.storage.from(BUCKET).remove([path]); failed++ }
    } catch { failed++ }
  }
  return failed
}

/** Files go first: once the rows are gone, nobody is allowed to reach them. */
async function removeWithFiles(photos: ChecklistPhoto[], remove: () => PromiseLike<{ error: { message: string } | null }>) {
  if (photos.length) await run(db.storage.from(BUCKET).remove(photos.map(p => p.path)))
  await run(remove())
}

function PhotoInput({ label, onFiles }: { label: string; onFiles: (files: File[]) => Promise<number> }) {
  const [status, setStatus] = useState('')
  return <div>
    <label className="upload">{label}<input type="file" accept="image/*" multiple onChange={async e => {
      const files = Array.from(e.target.files ?? [])
      e.target.value = ''
      if (!files.length) return
      setStatus('Uploading…')
      const failed = await onFiles(files)
      setStatus(failed ? `${failed} photo(s) didn't upload. Try again.` : '')
    }} /></label>
    {status && <p role="status" className="muted">{status}</p>}
  </div>
}

function Thumbs({ label, photos, urls }: { label: string; photos: ChecklistPhoto[]; urls: Record<string, string> }) {
  if (!photos.length) return null
  return <div className="wide"><small>{label}</small><div className="photos">{photos.map(p => <figure key={p.id}>
    {urls[p.path] && <a href={urls[p.path]} target="_blank" rel="noreferrer"><img src={urls[p.path]} alt={`${label} photo`} loading="lazy" /></a>}
    <button className="danger" onClick={() => confirm('Delete this photo?') && removeWithFiles([p], () => db.from('checklist_photos').delete().eq('id', p.id))}>Delete</button>
  </figure>)}</div></div>
}

function Item({ item, photos, urls, start, waiting }: { item: ChecklistItem; photos: ChecklistPhoto[]; urls: Record<string, string>; start: boolean; /** Assigned on a list only its author can see. */ waiting: boolean }) {
  const [open, setOpen] = useState(start)
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => { if (start) row.current?.scrollIntoView({ block: 'center' }) }, [])
  const { members } = useContext(Team)
  const set = (patch: Partial<ChecklistItem>) => run(db.from('checklist_items').update(patch).eq('id', item.id))
  const person = members.find(m => m.email === item.assigned_to)
  const before = photos.filter(p => !p.after), after = photos.filter(p => p.after)
  const late = !item.done_at && !!item.due_date && item.due_date < today()
  const name = item.title || 'Untitled item'
  return <div className="task" ref={row}>
    <div className="line">
      <input type="checkbox" checked={!!item.done_at} aria-label={`Done: ${name}`} onChange={e => set({ done_at: e.target.checked ? new Date().toISOString() : null })} />
      {!!before.length && urls[before[0].path] && <img className="thumb" src={urls[before[0].path]} alt="" />}
      <span className={item.done_at ? 'done' : ''}>{name}
        <small> {[person && displayName(person), item.subcontractor].filter(Boolean).join(' · ')}</small>
        {item.due_date && <small className={late ? 'late' : ''}> · Due {fmt(item.due_date)}</small>}
      </span>
      <button className="link" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Details'}</button>
    </div>
    {item.done_at && !after.length && <PhotoInput label="Add after photo" onFiles={f => addPhotos(item.id, f, true)} />}
    {open && <div className="grid">
      <Field label="Item" value={item.title} onSave={title => set({ title })} />
      <label className="field"><span>Assigned to</span><select value={item.assigned_to ?? ''} onChange={e => set({ assigned_to: e.target.value || null })}>
        <option value="">No one</option>{members.map(m => <option key={m.email} value={m.email}>{displayName(m)}</option>)}</select></label>
      {waiting && <p className="muted wide">They'll see it and be notified when this list is shared with the team.</p>}
      <Field label="Subcontractor" value={item.subcontractor} list="subcontractors" onLeave onSave={subcontractor => set({ subcontractor: subcontractor.trim() })} />
      <DateField label="Due date" value={item.due_date} onSave={due_date => set({ due_date })} />
      <Field area label="Notes" value={item.note} onSave={note => set({ note })} />
      <Thumbs label="Before" photos={before} urls={urls} />
      <PhotoInput label="Add photo" onFiles={f => addPhotos(item.id, f, false)} />
      <Thumbs label="After" photos={after} urls={urls} />
      <PhotoInput label="Add after photo" onFiles={f => addPhotos(item.id, f, true)} />
      <button className="danger wide" onClick={() => confirm(`Delete "${name}"?`) && removeWithFiles(photos, () => db.from('checklist_items').delete().eq('id', item.id))}>Delete item</button>
    </div>}
  </div>
}

const kindName = (kind: string) => CHECKLIST_KINDS[kind] ?? kind

function KindSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <label className="field"><span>Type of checklist</span><select value={value} onChange={e => onChange(e.target.value)}>
    {Object.entries(CHECKLIST_KINDS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
}

function List({ list, data, email, back, start }: { list: Checklist; data: Data; email: string; back: () => void; start: string }) {
  const { admin } = useContext(Team)
  const [added, setAdded] = useState(start)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const items = data.checklist_items.filter(i => i.list_id === list.id)
  const ids = new Set(items.map(i => i.id))
  const photos = data.checklist_photos.filter(p => ids.has(p.item_id))
  const key = photos.map(p => p.path).join('|')
  useEffect(() => {
    if (!key) return
    db.storage.from(BUCKET).createSignedUrls(key.split('|'), 3600).then(({ data }) =>
      setUrls(Object.fromEntries((data ?? []).map(d => [d.path ?? '', d.signedUrl ?? '']))))
  }, [key])
  const mine = list.created_by === email
  const set = (patch: Partial<Checklist>) => run(db.from('checklists').update(patch).eq('id', list.id))
  const insert = async (title: string, id: string = crypto.randomUUID()) => await run(db.from('checklist_items').insert({ id, list_id: list.id, title }))
  return <section>
    <button className="link" onClick={back}>← All checklists</button>
    <Field label="List name" value={list.title} onSave={title => title.trim() && set({ title: title.trim() })} />
    <KindSelect value={list.kind} onChange={kind => set({ kind })} />
    {mine ? <div className="tabs" role="group" aria-label="Who can see this list">
      {([[false, 'Just me'], [true, 'Team']] as const).map(([shared, label]) => <button key={label} className={list.shared === shared ? 'primary' : ''} aria-pressed={list.shared === shared} onClick={() => set({ shared })}>{label}</button>)}
    </div> : <p className="muted">Shared with the team</p>}
    {items.map(i => <Item key={i.id} item={i} start={i.id === added} waiting={!list.shared && !!i.assigned_to && i.assigned_to !== email} urls={urls} photos={photos.filter(p => p.item_id === i.id)} />)}
    <Add placeholder="Add an item" button="Add item" onAdd={title => insert(title)} />
    <PhotoInput label="New item from photo" onFiles={async files => {
      const id = crypto.randomUUID()
      setAdded(id) // opens the new item so it can be named
      return await insert('', id) ? addPhotos(id, files, false) : files.length
    }} />
    {(mine || admin) && <button className="danger" onClick={() => confirm(`Delete "${list.title}" and all its items?`) &&
      removeWithFiles(photos, () => db.from('checklists').delete().eq('id', list.id)).then(back)}>Delete list</button>}
  </section>
}

/** A job's checklists, or with no job, the general ones. */
export function Checklists({ data, jobId, email, focus }: { data: Data; jobId: string | null; email: string; /** Opens here, from My work or a notification. */ focus?: Focus | null }) {
  const [listId, setListId] = useState(focus?.listId ?? '')
  const [itemId, setItemId] = useState(focus?.itemId ?? '')
  const [kind, setKind] = useState('punch')
  const [shared, setShared] = useState(true)
  const me = useContext(Me)
  const lists = data.checklists.filter(l => l.job_id === jobId)
  const open = lists.find(l => l.id === listId)
  if (open) return <List key={open.id} list={open} data={data} email={email} start={itemId} back={() => { setListId(''); setItemId('') }} />
  const author = (l: Checklist) => {
    if (l.created_by === email) return me.name
    const m = data.members.find(m => m.email === l.created_by)
    return m ? displayName(m) : l.created_by.split('@')[0]
  }
  return <section><h3>{jobId ? 'Checklists' : 'General checklists'}</h3>
    {!lists.length && <p className="muted">No checklists yet.</p>}
    {lists.map(l => {
      const items = data.checklist_items.filter(i => i.list_id === l.id)
      return <button key={l.id} className="item" onClick={() => setListId(l.id)}>
        <span>{l.title}<br /><small>{kindName(l.kind)} · {author(l)}</small></span>
        <small>{l.shared ? 'Team' : 'Just me'} · {items.filter(i => !i.done_at).length} open of {items.length}</small>
      </button>
    })}
    <KindSelect value={kind} onChange={setKind} />
    <Add placeholder="Name (optional)" optional button="Create list" onAdd={async name => {
      const id = crypto.randomUUID()
      const ok = await run(db.from('checklists').insert({ id, job_id: jobId, kind, title: name || kindName(kind), shared }))
      if (ok) { setListId(id); setShared(true) } // every new list starts out shared
      return ok
    }} />
    <label className="check"><input type="checkbox" checked={shared} onChange={e => setShared(e.target.checked)} />Share the new list with the team</label>
  </section>
}
