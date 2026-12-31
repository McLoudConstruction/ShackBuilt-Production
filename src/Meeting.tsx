import { useContext, useState } from 'react'
import { db, run, type Data, type Ev, type Meeting as M, type Snapshot } from './db'
import { Attendees } from './Attendees'
import { ImportMeeting } from './Import'
import { addDays, agenda, fmt, shown, today, week, withNicknames } from './logic'
import { AddTodo } from './Schedule'
import { asText, makePdf } from './pdf'
import { Add, DateField, addTask, Field, TaskRow, Team } from './ui'

function Past({ m, s }: { m: M; s: Snapshot }) {
  return <>
    <section><p>{m.attendees || 'No attendees recorded'}</p></section>
    {s.jobs.map(j => <section key={j.id}><h3>{j.name}</h3>
      {j.blockers && <p>{j.blockers}</p>}
      {[...j.done, ...j.next, ...j.todos ?? []].map(t => <p key={t.id}>{t.done_at ? '☑' : '☐'} {t.under && `${t.under}: `}{t.title}<small> {[t.assignee, t.who, t.scheduled_date && fmt(t.scheduled_date)].filter(Boolean).join(' · ')}</small></p>)}
      {j.meetingNotes && <p className="muted">{j.meetingNotes}</p>}</section>)}
    {!!s.events.length && <section><h3>Kickoffs and handovers</h3>{s.events.map(e => <p key={e.id}>{[e.job, e.pm, e.event_date, e.details].filter(Boolean).join(' · ')}</p>)}</section>}
    <section><h3>Action items and notes</h3><p className="pre">{m.notes || 'None'}</p></section>
  </>
}

function Events({ data, m, section, title, dateLabel }: { data: Data; m: M; section: Ev['section']; title: string; dateLabel: string }) {
  const set = (id: string, patch: Partial<Ev>) => run(db.from('events').update(patch).eq('id', id))
  const { members } = useContext(Team)
  return <section><h2>{title}</h2><p className="muted">{week(addDays(m.meeting_date, 7))}</p>
    {data.events.filter(e => e.meeting_id === m.id && e.section === section).map(e => <div className="grid row" key={e.id}>
      <Field label="Job" value={e.job} list="jobnames" onSave={job => set(e.id, { job })} />
      <Field label="PM" value={shown(members, e.pm)} onSave={pm => set(e.id, { pm })} />
      <DateField label={dateLabel} value={e.event_date} onSave={event_date => set(e.id, { event_date })} />
      <Field area label={section === 'kick' ? 'What needs to be ready' : 'Type, attendees, open items'} value={e.details} onSave={details => set(e.id, { details })} />
      <Field area label="Meeting notes" value={e.notes} onSave={notes => set(e.id, { notes })} />
      <button className="danger" onClick={() => confirm('Remove this entry?') && run(db.from('events').delete().eq('id', e.id))}>Remove</button>
    </div>)}
    <Add placeholder="Job name" onAdd={job => run(db.from('events').insert({ meeting_id: m.id, section, job }))} />
  </section>
}

export function Meeting({ data, openJob }: { data: Data; openJob: (id: string) => void }) {
  const [pick, setPick] = useState('')
  const [msg, setMsg] = useState('')
  const [importing, setImporting] = useState(false)
  const { admin } = useContext(Team)
  const open = data.meetings.filter(m => !m.closed_at).pop()
  const m = data.meetings.find(x => x.id === pick) ?? open ?? data.meetings[data.meetings.length - 1]
  const lastDate = data.meetings[data.meetings.length - 1]?.meeting_date
  const start = () => run(db.from('meetings').insert({ meeting_date: lastDate && addDays(lastDate, 7) > today() ? addDays(lastDate, 7) : today() }))
  if (importing) return <ImportMeeting data={data} onClose={id => { setImporting(false); if (id) setPick(id); scrollTo(0, 0) }} />
  const importButton = admin && <button onClick={() => { setImporting(true); scrollTo(0, 0) }}>Import a past meeting PDF</button>
  if (!m) return <section><p>No meetings yet.</p><button className="primary" onClick={start}>Start this week's meeting</button> {importButton}</section>
  const s = m.closed_at && m.snapshot ? m.snapshot : agenda(data, m)
  const set = (patch: Partial<M>) => run(db.from('meetings').update(patch).eq('id', m.id))
  const printed = withNicknames(data.members, m, s)
  return <>
    <header><h1>Production Meeting</h1>
      <label className="field"><span>Meeting</span><select value={m.id} onChange={e => setPick(e.target.value)}>
        {[...data.meetings].reverse().map(x => <option key={x.id} value={x.id}>{x.meeting_date}{x.closed_at ? '' : ' (open)'}</option>)}</select></label>
    </header>
    {m.closed_at ? <Past m={printed.meeting} s={printed.snapshot} /> : <div key={m.id}>
      <section><div className="grid">
        <Attendees members={data.members} value={m.attendees} onSave={attendees => set({ attendees })} />
      </div></section>
      <h2>Jobs <small>{week(m.meeting_date)}</small></h2>
      {!s.jobs.length && <p className="muted">No active jobs. Add them on the Jobs tab.</p>}
      {s.jobs.map(j => <section key={j.id} className="job">
        <button className="title" onClick={() => openJob(j.id)}>{j.name || 'Untitled job'} ›</button>
        <p className="muted">{[j.pm && `PM: ${shown(data.members, j.pm)}`, j.target_date && `Finish: ${j.target_date}`].filter(Boolean).join(' · ')}</p>
        <Field area label="Status and blockers" value={j.blockers} onSave={blockers => run(db.from('jobs').update({ blockers }).eq('id', j.id))} />
        <h3>Completed this week</h3>{j.done.map(t => <TaskRow key={t.id} t={t} />)}
        <h3>To complete next week</h3>{j.next.map(t => <TaskRow key={t.id} t={t} plan />)}
        <Add placeholder="Add a line item" onAdd={addTask('weekly', j.id)} />
        <h3>Assignments</h3>{j.todos?.filter(t => !t.parent_id).map(t => <TaskRow key={t.id} t={t} />)}
        {!j.todos?.length && <p className="muted">None for this job.</p>}
        {admin && <AddTodo jobs={data.jobs} jobId={j.id} />}
        <Field area label="Meeting notes" value={j.meetingNotes} onSave={note => run(db.rpc('set_job_note', { meeting: m.id, job: j.id, note }))} />
      </section>)}
      <Events data={data} m={m} section="kick" title="Kicking off next week" dateLabel="Kickoff date" />
      <Events data={data} m={m} section="meet" title="Kickoff and handover meetings" dateLabel="Meeting date" />
      <section><h2>Action items and notes</h2><Field area label="Notes" value={m.notes} onSave={notes => set({ notes })} /></section>
    </div>}
    <div className="actions">
      <button className="primary" onClick={() => makePdf(printed.meeting, printed.snapshot).catch(() => setMsg("The PDF didn't generate. Try again."))}>Download printable PDF</button>
      <button onClick={() => navigator.clipboard.writeText(asText(printed.meeting, printed.snapshot)).then(() => setMsg('Copied.'), () => setMsg("Couldn't copy here."))}>Copy as text</button>
      {!m.closed_at && <button onClick={async () => {
        if (!confirm('Close this meeting? It is saved to history and next week starts.')) return
        // Re-read the row so notes saved a moment ago are included.
        const { data: fresh } = await db.from('meetings').select('*').eq('id', m.id).single()
        if (await set({ closed_at: new Date().toISOString(), snapshot: agenda(data, (fresh as M) ?? m) })) { setPick(''); await start() }
      }}>Close meeting and start next week</button>}
      {m.closed_at && !open && <button onClick={start}>Start next meeting</button>}
      {importButton}
      {admin && m.closed_at && s.imported && <button className="danger" onClick={async () => {
        if (confirm(`Delete the imported ${m.meeting_date} meeting? Items already added to jobs stay.`) && await run(db.from('meetings').delete().eq('id', m.id))) setPick('')
      }}>Delete imported meeting</button>}
      <span role="status">{msg}</span>
    </div>
  </>
}
