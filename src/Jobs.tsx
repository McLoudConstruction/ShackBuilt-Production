import { useContext, useEffect, useRef, useState } from 'react'
import { db, run, type Data, type Job, type Photo, type Task } from './db'
import { finished, grouped, stage, shown, byDate, colorOf, contactName, contactNames, fmt, lastDay, peopleOn, today } from './logic'
import { Forms } from './Forms'
import { AddTodo, DayView, ListView, DESKTOP, useMedia } from './Schedule'
import { Add, addTask, DateField, Field, JobNote, shrink, TaskRow, Team } from './ui'

function Photos({ jobId, photos }: { jobId: string; photos: Photo[] }) {
  const { admin } = useContext(Team)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [status, setStatus] = useState('')
  const key = photos.map(p => p.path).join('|')
  useEffect(() => {
    if (!key) return
    db.storage.from('job-photos').createSignedUrls(key.split('|'), 3600).then(({ data }) =>
      setUrls(Object.fromEntries((data ?? []).map(d => [d.path ?? '', d.signedUrl ?? '']))))
  }, [key])
  async function upload(files: FileList) {
    let failed = 0
    for (const [i, f] of Array.from(files).entries()) {
      setStatus(`Uploading ${i + 1} of ${files.length}…`)
      try {
        const path = `${jobId}/${crypto.randomUUID()}.jpg`
        const { error } = await db.storage.from('job-photos').upload(path, await shrink(f), { contentType: 'image/jpeg' })
        if (error) throw error
        if (!await run(db.from('photos').insert({ job_id: jobId, path }))) { await db.storage.from('job-photos').remove([path]); failed++ }
      } catch { failed++ }
    }
    setStatus(failed ? `${failed} photo(s) didn't upload. Try again, or use JPEG or PNG.` : '')
  }
  return <section><h3>Photos</h3>
    <label className="upload">Add photos<input type="file" accept="image/*" multiple onChange={e => { if (e.target.files?.length) upload(e.target.files); }} /></label>
    <p role="status" className="muted">{status}</p>
    <div className="photos">{photos.map(p => <figure key={p.id}>
      {urls[p.path] && <a href={urls[p.path]} target="_blank" rel="noreferrer"><img src={urls[p.path]} alt={p.caption || 'Job photo'} loading="lazy" /></a>}
      <Field label="Caption" value={p.caption} onSave={caption => run(db.from('photos').update({ caption }).eq('id', p.id))} />
      {admin && <button className="danger" onClick={async () => { if (confirm('Delete this photo?') && await run(db.from('photos').delete().eq('id', p.id))) await db.storage.from('job-photos').remove([p.path]) }}>Delete</button>}
    </figure>)}</div>
  </section>
}

/** Fields JobTread owns: a change here would be overwritten by the next sync. */
function Synced({ label, value }: { label: string; value: string }) {
  return <label className="field"><span>{label} (from JobTread)</span><input value={value} readOnly /></label>
}

function SyncButton() {
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  return <>
    <button className="sync" aria-label="Sync from JobTread" title="Sync from JobTread" aria-busy={busy} disabled={busy} onClick={async () => {
      setBusy(true); setMsg('Syncing…')
      const { data, error } = await db.functions.invoke('jobtread-sync', { body: {} })
      setBusy(false)
      if (error || data?.error) return setMsg(data?.error ?? "Couldn't reach JobTread sync. Try again.")
      setMsg(`${data.open} open in JobTread: ${data.added} added, ${data.linked} matched, ${data.closed} completed, ${data.vendors} vendors.`)
      window.dispatchEvent(new Event('db-change'))
    }}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-15.5-6.2L3 8M3 3v5h5M3 12a9 9 0 0 0 15.5 6.2L21 16M21 21v-5h-5" /></svg></button>
    {msg && <p role="status" className="muted syncmsg">{msg}</p>}
  </>
}

/** Read-only once details are entered; every field stays visible and Edit unlocks them. */
function JobDetails({ job, set }: { job: Job; set: (patch: Partial<Job>) => void }) {
  // Synced fields and the default status don't count: a fresh job should open ready to fill in.
  const filled = [job.pm, job.kickoff_date, job.target_date, job.info, job.blockers, job.contact_name, job.contact_name_2, ...(job.jobtread_id ? [] : [job.client, job.address])].some(Boolean)
  // Decided on opening, so the form never collapses while someone is typing.
  const [editing, setEditing] = useState(!filled)
  const [adding, setAdding] = useState(false)
  const { members } = useContext(Team)
  const lines = [
    ['Job name', job.name],
    ['Contact Name', contactNames(job)],
    ['Address', job.address],
    ['PM', shown(members, job.pm)],
    ['Status', stage(job)[0].toUpperCase() + stage(job).slice(1)],
    ['Kickoff date', job.kickoff_date && fmt(job.kickoff_date)],
    ['Target finish', job.target_date && fmt(job.target_date)],
    ['Good to know', job.info],
    ['Status and blockers', job.blockers],
  ]
  return <section>
    <div className="heading"><h3>Job details</h3><button onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</button></div>
    {editing ? <div className="grid">
      {job.jobtread_id ? <Synced label="Job name" value={job.name} /> : <Field label="Job name" value={job.name} onSave={name => set({ name })} />}
      <Field label="Contact Name" value={contactName(job)} onSave={contact_name => set({ contact_name })} />
      {job.contact_name_2 || adding
        ? <Field label="Second Contact Name" value={job.contact_name_2 ?? ''} onSave={contact_name_2 => set({ contact_name_2 })} />
        : <button type="button" className="link add-contact" onClick={() => setAdding(true)}>+ Add another contact</button>}
      {job.jobtread_id ? <Synced label="Address" value={job.address} /> : <Field label="Address" value={job.address} onSave={address => set({ address })} />}
      <Field label="PM" value={shown(members, job.pm)} onSave={pm => set({ pm })} />
      <label className="field"><span>Status</span><select value={job.status} onChange={e => set({ status: e.target.value as Job['status'] })}>
        <option value="upcoming">Upcoming</option><option value="active">Active</option><option value="complete">Complete</option></select></label>
      <DateField label="Kickoff date" value={job.kickoff_date} onSave={kickoff_date => set({ kickoff_date })} />
      <DateField label="Target finish" value={job.target_date} onSave={target_date => set({ target_date })} />
      <Field area label="Good to know on this job" value={job.info} onSave={info => set({ info })} />
      <Field area label="Status and blockers" value={job.blockers} onSave={blockers => set({ blockers })} />
    </div>
     : <div className="summary">{lines.map(([label, value]) => <p key={label}><strong>{label}:</strong> {value || '—'}</p>)}</div>}
      {job.address && <a href={`https://maps.google.com/?q=${encodeURIComponent(job.address)}`} target="_blank" rel="noreferrer">Open in Maps</a>}
  </section>
}

// Label and icon path for each tab.
const JOB_TABS = {
  tasks: ['Tasks', 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01'],
  schedule: ['Schedule', 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'],
  details: ['Info', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01'],
  photos: ['Photos', 'M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z'],
  forms: ['Forms', 'M6 3h9l4 4v14H6zM15 3v4h4M9 13l2 2 4-4'],
}

/** The job's address; tapping it offers a choice of map app. */
function MapAddress({ address }: { address: string }) {
  const q = encodeURIComponent(address)
  return <details className="address" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }}>
    <summary>{address} <span aria-hidden="true">▾</span></summary>
    <div>{[['Apple Maps', `https://maps.apple.com/?q=${q}`], ['Google Maps', `https://www.google.com/maps/search/?api=1&query=${q}`]].map(([name, href]) =>
      <a key={name} href={href} target="_blank" rel="noreferrer" onClick={e => { e.currentTarget.closest('details')!.open = false }}>{name}</a>)}</div>
  </details>
}

/** Everything to do on a job, in one list. */
function JobTasks({ jobId, tasks, focus }: { jobId: string; tasks: Task[]; focus: string }) {
  const [showDone, setShowDone] = useState(() => tasks.some(t => t.id === focus && !!t.done_at))
  const groups = grouped(tasks)
  return <section>
    <Add placeholder="Type a task, then press Add" onAdd={addTask(jobId)} />
    {!groups.length && <p className="muted">Nothing on this job yet.</p>}
    {groups.map(g => g.name === 'Done' ? <div key={g.name}>
      <button type="button" className="link" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>{showDone ? '▾' : '▸'} Done ({g.list.length})</button>
      {showDone && g.list.map(t => <TaskRow key={t.id} t={t} start={t.id === focus} />)}
    </div> : <div key={g.name}>
      <h3 className={g.name === 'Late' ? 'late' : ''}>{g.name}</h3>
      {g.list.map(t => <TaskRow key={t.id} t={t} start={t.id === focus} />)}
    </div>)}
  </section>
}

export function JobDetail({ data, job, focus, clearFocus, back, backLabel = 'All jobs' }: { data: Data; job: Job; /** A task to open, from a notification. */ focus: string; clearFocus: () => void; back: () => void; backLabel?: string }) {
  const set = (patch: Partial<Job>) => run(db.from('jobs').update(patch).eq('id', job.id))
  const tasks = data.tasks.filter(t => t.job_id === job.id)
  const photos = data.photos.filter(p => p.job_id === job.id)
  const [tab, setTab] = useState<keyof typeof JOB_TABS>('tasks')
  const [day, setDay] = useState(today)
  const [view, setView] = useState<'day' | 'list'>('day')
  const [showDone, setShowDone] = useState(false)
  const desktop = useMedia(DESKTOP) // room for the day and the list side by side
  const dayView = <DayView items={[...tasks].sort(byDate)} day={day} setDay={setDay} jobName={() => job.name || 'Untitled job'} />
  // Dated tasks first, in date order; undated ones follow.
  const list = <ListView items={tasks.filter(t => showDone || !finished(t)).sort(byDate)} empty="Nothing to show for this job." />
  return <>
    <button className="link" onClick={back}>← {backLabel}</button>
    <div className="jobname"><h2>{job.name || 'Untitled job'}</h2>
      {job.address.trim() && <MapAddress key={job.id} address={job.address.trim()} />}
      {job.jobtread_id && <p className="muted">{['JobTread', job.jobtread_number && `#${job.jobtread_number}`, job.jobtread_closed && 'closed there'].filter(Boolean).join(' · ')}</p>}
    </div>
    <JobNote key={job.id} job={job} set={set} />
    <nav className="subnav">{(Object.keys(JOB_TABS) as (keyof typeof JOB_TABS)[]).map(t => <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => { setTab(t); clearFocus() }}>
      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={JOB_TABS[t][1]} /></svg>{JOB_TABS[t][0]}</button>)}</nav>
    {tab === 'details' && <>
      <JobDetails job={job} set={set} />
    </>}
    {tab === 'tasks' && <JobTasks jobId={job.id} tasks={tasks} focus={focus} />}
    {tab === 'schedule' && <>
      <div className="tabs">
        {!desktop && (['day', 'list'] as const).map(v => <button key={v} className={view === v ? 'primary' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'day' ? 'Day' : 'List'}</button>)}
        {(desktop || view === 'list') && <label className="check"><input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />Show completed</label>}
        <AddTodo jobs={data.jobs} jobId={job.id} on={desktop || view === 'day' ? day : null} />
      </div>
      {desktop ? <div className="daysplit jobsplit"><div>{dayView}</div><div>{list}</div></div> : view === 'day' ? dayView : list}
    </>}
    {tab === 'photos' && <Photos jobId={job.id} photos={photos} />}
    {tab === 'forms' && <Forms job={job} />}
  </>
}

const ROW = 34 // pixels, matches .assignments>span in style.css

/** A job's open assignments inside its card (iPad and larger): as many as fit, then a count of the rest. */
function CardAssignments({ items }: { items: Task[] }) {
  const { members } = useContext(Team)
  const box = useRef<HTMLSpanElement>(null)
  const [fit, setFit] = useState(0)
  useEffect(() => {
    const size = new ResizeObserver(([e]) => setFit(Math.floor(e.contentRect.height / ROW)))
    size.observe(box.current!)
    return () => size.disconnect()
  }, [])
  const show = items.length > fit ? Math.max(0, fit - 1) : items.length
  return <span className="assignments" ref={box}>
    {items.slice(0, show).map(t => {
      const person = peopleOn(members, t)[0], late = !!lastDay(t) && lastDay(t) < today()
      return <span key={t.id}>
        <i style={{ background: person ? colorOf(members, person.email) : 'var(--line)' }} />
        <b>{t.title}</b>
        <small className={late ? 'late' : ''}>{t.scheduled_date ? fmt(t.scheduled_date) : 'No date'}</small>
      </span>
    })}
    {fit > 0 && items.length > show && <span className="muted">+{items.length - show} more</span>}
    {!items.length && <span className="muted">No open tasks</span>}
  </span>
}

export function JobList({ data, open }: { data: Data; open: (id: string) => void }) {
  const [status, setStatus] = useState<Job['status']>('active')
  const jobs = data.jobs.filter(j => stage(j) === status)
  const { admin } = useContext(Team)
  return <>
    <div className="tabs jobtabs">{(['active', 'upcoming', 'complete'] as const).map(s => <button key={s} className={s === status ? 'primary' : ''} onClick={() => setStatus(s)}>{s[0].toUpperCase() + s.slice(1)} ({data.jobs.filter(j => stage(j) === s).length})</button>)}{admin && <SyncButton />}</div>
    <Add placeholder="New job name" onAdd={name => run(db.from('jobs').insert({ name, status }))} />
    {!jobs.length && <p className="muted">No {status} jobs.</p>}
    <div className="cards jobcards">{jobs.map(j => <button key={j.id} className="card" onClick={() => open(j.id)}>
      <strong>{j.name}</strong>
      <span className="muted">{[contactNames(j), j.pm && `PM: ${shown(data.members, j.pm)}`, j.status !== 'complete' && j.kickoff_date && j.kickoff_date >= today() && `Kickoff: ${fmt(j.kickoff_date)}`, j.target_date && `Finish: ${fmt(j.target_date)}`, `${data.tasks.filter(t => t.job_id === j.id && !t.done_at && !t.parent_id).length} open`].filter(Boolean).join(' · ')}</span>
      <CardAssignments items={data.tasks.filter(t => t.job_id === j.id && !t.parent_id && !t.done_at).sort(byDate)} />
    </button>)}</div>
  </>
}
