import { useState } from 'react'
import { db, run, type Data, type Job } from './db'
import { carryOver, closedAt, fillBlanks, matchJob, toSnapshot, type Imported, type Item } from './importLogic'
import { addDays } from './logic'
import { parseSheet, readPieces } from './importParse'

function Text({ label, value, onChange, area, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; area?: boolean; type?: string }) {
  return <label className={area ? 'field wide' : 'field'}><span>{label}</span>
    {area ? <textarea rows={2} value={value} onChange={e => onChange(e.target.value)} /> : <input type={type} value={value} onChange={e => onChange(e.target.value)} />}
  </label>
}

function Items({ title, items, onChange }: { title: string; items: Item[]; onChange: (v: Item[]) => void }) {
  const set = (i: number, patch: Partial<Item>) => onChange(items.map((x, n) => n === i ? { ...x, ...patch } : x))
  return <><h3>{title}</h3>
    {items.map((x, i) => <div className="grid row" key={i}>
      <Text label="Item" value={x.title} onChange={title => set(i, { title })} />
      <Text label="Subcontractor" value={x.subcontractor} onChange={subcontractor => set(i, { subcontractor })} />
      <Text label="Assigned" value={x.who} onChange={who => set(i, { who })} />
      <Text area label="Notes" value={x.note} onChange={note => set(i, { note })} />
      <label className="check"><input type="checkbox" checked={x.done} onChange={e => set(i, { done: e.target.checked })} />Done</label>
      <button className="danger" onClick={() => onChange(items.filter((_, n) => n !== i))}>Remove</button>
    </div>)}
    <button className="link" onClick={() => onChange([...items, { title: '', subcontractor: '', who: '', note: '', done: false }])}>+ Add line</button>
  </>
}

/** Upload an old meeting PDF, check what was read from it, then save it to history. */
export function ImportMeeting({ data, onClose }: { data: Data; onClose: (savedId?: string) => void }) {
  const [m, setM] = useState<Imported | null>(null)
  const [jobIds, setJobIds] = useState<string[]>([])
  const [update, setUpdate] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  async function read(file: File) {
    if (file.size > 10_000_000) return setMsg('That PDF is over 10 MB.')
    setBusy(true); setMsg('Reading the PDF…')
    try {
      const found = parseSheet(await readPieces(await file.arrayBuffer()))
      if (!found) return setMsg("That isn't a production meeting PDF from this sheet. Scans and photos can't be read.")
      setM(found)
      setJobIds(found.jobs.map(j => matchJob(data.jobs, j.name) || (j.name ? 'new' : '')))
      // Updating current jobs is for the latest meeting, so old work doesn't come back.
      setUpdate(!data.meetings.some(x => x.closed_at && x.meeting_date > found.meeting_date))
      setMsg('')
    } catch { setMsg("Couldn't read that file.") } finally { setBusy(false) }
  }

  const sameDay = m && data.meetings.find(x => x.meeting_date === m.meeting_date)
  async function save() {
    if (!m?.meeting_date || busy) return
    if (sameDay && !confirm(`Replace the ${sameDay.closed_at ? 'saved' : 'open'} meeting for ${m.meeting_date} with this PDF?`)) return
    setBusy(true); setMsg('Saving…')
    const fail = () => { setBusy(false); setMsg("That didn't save. Check your connection and try again.") }
    const ids = jobIds.map(v => v === 'new' ? '' : v)
    const choices = [...jobIds]
    if (update) for (const [i, j] of m.jobs.entries()) {
      if (choices[i] === 'new') {
        const id = crypto.randomUUID()
        const row = { id, name: j.name.trim(), status: 'active' as Job['status'], ...fillBlanks({ pm: '', target_date: null, blockers: '' } as Job, j) }
        if (!await run(db.from('jobs').insert(row))) return fail()
        // Remembered, so trying again doesn't create the job twice.
        ids[i] = choices[i] = id; setJobIds([...choices])
      } else if (ids[i]) {
        const job = data.jobs.find(x => x.id === ids[i])
        const patch = job ? fillBlanks(job, j) : {}
        if (Object.keys(patch).length && !await run(db.from('jobs').update(patch).eq('id', ids[i]))) return fail()
      }
    }
    const id = sameDay?.id ?? crypto.randomUUID()
    const row = {
      meeting_date: m.meeting_date, // A blank on the PDF doesn't erase what the app already had.
      lead: m.lead || sameDay?.lead || '', attendees: m.attendees.map(s => s.trim()).filter(Boolean).join(', ') || sameDay?.attendees || '', notes: m.notes || sameDay?.notes || '', job_notes: {},
      closed_at: closedAt(m.meeting_date), snapshot: toSnapshot(m, ids, id, () => crypto.randomUUID()),
    }
    if (!await run(sameDay ? db.from('meetings').update(row).eq('id', id) : db.from('meetings').insert({ id, ...row }))) return fail()
    const rows = update ? carryOver(m, ids, data) : []
    if (rows.length && !await run(db.from('tasks').insert(rows))) alert("The meeting was saved, but the open items weren't added to the jobs.")
    // Keeps a meeting open for the following week.
    if (!data.meetings.some(x => !x.closed_at && x.id !== id)) await run(db.from('meetings').insert({ meeting_date: addDays(m.meeting_date, 7) }))
    setBusy(false)
    onClose(id)
  }

  if (!m) return <section><h2>Import a past meeting</h2>
    <p className="muted">Choose a production meeting PDF. You can check and fix everything before it's saved.</p>
    <label className="upload">Choose PDF<input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) read(f) }} /></label>
    <button className="link" onClick={() => onClose()}>Cancel</button>
    <p role="status">{msg}</p>
  </section>

  const set = (patch: Partial<Imported>) => setM({ ...m, ...patch })
  const setJob = (i: number, patch: Partial<Imported['jobs'][number]>) => set({ jobs: m.jobs.map((j, n) => n === i ? { ...j, ...patch } : j) })
  const setEvent = (i: number, patch: Partial<Imported['events'][number]>) => set({ events: m.events.map((e, n) => n === i ? { ...e, ...patch } : e) })
  const carried = carryOver(m, jobIds.map((v, i) => v === 'new' ? `new${i}` : v), data).length
  const created = jobIds.filter(v => v === 'new').length
  return <>
    <section><h2>Check the import</h2><p className="muted">Compare with your PDF. Nothing is saved yet.</p>
      <div className="grid">
        <Text type="date" label="Meeting date" value={m.meeting_date} onChange={meeting_date => set({ meeting_date })} />
        <Text label="Attendees" value={m.attendees.join(', ')} onChange={v => set({ attendees: v.split(',').map(s => s.trimStart()) })} />
      </div>
      {!m.meeting_date && <p className="late">No date was found. Enter the meeting date.</p>}
      {sameDay && <p className="late">There's already a {sameDay.closed_at ? 'saved' : 'open'} meeting on this date. Saving replaces it with this PDF.</p>}
    </section>
    {m.jobs.map((j, i) => <section key={i} className="job">
      <div className="grid">
        <Text label="Job name on the PDF" value={j.name} onChange={name => setJob(i, { name })} />
        <label className="field"><span>Matches job</span><select value={jobIds[i]} onChange={e => setJobIds(jobIds.map((v, n) => n === i ? e.target.value : v))}>
          <option value="new">Create a new job</option>
          <option value="">History only</option>
          {data.jobs.map(x => <option key={x.id} value={x.id}>{x.name || 'Untitled job'}</option>)}
        </select></label>
        <Text label="PM" value={j.pm} onChange={pm => setJob(i, { pm })} />
        <Text type="date" label="Target finish" value={j.target_date} onChange={target_date => setJob(i, { target_date })} />
        <Text area label="Status and blockers" value={j.blockers} onChange={blockers => setJob(i, { blockers })} />
        <Text area label="Meeting notes" value={j.notes} onChange={notes => setJob(i, { notes })} />
      </div>
      <Items title="Completed that week" items={j.completed} onChange={completed => setJob(i, { completed })} />
      <Items title="To complete next week" items={j.upcoming} onChange={upcoming => setJob(i, { upcoming })} />
    </section>)}
    {!!m.events.length && <section><h2>Kickoffs and handovers</h2>
      {m.events.map((e, i) => <div className="grid row" key={i}>
        <label className="field"><span>Type</span><select value={e.section} onChange={x => setEvent(i, { section: x.target.value as 'kick' | 'meet' })}><option value="kick">Kickoff</option><option value="meet">Meeting</option></select></label>
        <Text label="Job" value={e.job} onChange={job => setEvent(i, { job })} />
        <Text label="PM" value={e.pm} onChange={pm => setEvent(i, { pm })} />
        <Text type="date" label="Date" value={e.date} onChange={date => setEvent(i, { date })} />
        <Text area label="Details" value={e.details} onChange={details => setEvent(i, { details })} />
        <Text area label="Notes" value={e.notes} onChange={notes => setEvent(i, { notes })} />
        <button className="danger" onClick={() => set({ events: m.events.filter((_, n) => n !== i) })}>Remove</button>
      </div>)}
    </section>}
    <section><h2>Action items and notes</h2><Text area label="Notes" value={m.notes} onChange={notes => set({ notes })} /></section>
    <section>
      <label className="check"><input type="checkbox" checked={update} onChange={e => setUpdate(e.target.checked)} />Also update current jobs</label>
      <p className="muted">{update
        ? `Creates ${created} new ${created === 1 ? 'job' : 'jobs'}, adds ${carried} open ${carried === 1 ? 'item' : 'items'} as Assignments, and fills blank PM, finish date and status. Nothing already entered is replaced.`
        : 'Saves to meeting history only. Current jobs stay as they are.'}</p>
    </section>
    <div className="actions">
      <button className="primary" disabled={busy || !m.meeting_date} onClick={save}>{sameDay ? 'Replace meeting' : 'Save to meeting history'}</button>
      <button disabled={busy} onClick={() => confirm('Discard this import?') && onClose()}>Cancel</button>
      <span role="status">{msg}</span>
    </div>
  </>
}
