import { useState } from 'react'
import { db, run, type Data, type Job, type Task } from './db'
import { addDays, byDate, today } from './logic'
import { DateField, MemberSelect, TaskRow } from './ui'

/** An Assignment (admin only, needs a job) or a task (anyone, job or general), optionally assigned and dated. */
export function AddTodo({ jobs, jobId, kind = 'todo' }: { jobs: Job[]; jobId?: string; kind?: 'todo' | 'check' }) {
  const label = kind === 'todo' ? 'Assignment' : 'Task'
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [job, setJob] = useState(jobId ?? '')
  const [who, setWho] = useState<string | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!open) return <button className="todo" onClick={() => setOpen(true)}>+ {kind === 'todo' ? 'New Assignment' : 'Add Task'}</button>
  return <form className="grid todo" onSubmit={async e => {
    e.preventDefault()
    if (!title.trim() || !job || busy) return
    setBusy(true)
    const ok = await run(db.from('tasks').insert({ kind: kind === 'check' && job !== 'general' ? 'weekly' : kind, job_id: job === 'general' ? null : job, title: title.trim(), assigned_to: who, scheduled_date: date }))
    setBusy(false)
    if (ok) { setTitle(''); setOpen(false) }
  }}>
    <label className="field wide"><span>{label}</span><input value={title} onChange={e => setTitle(e.target.value)} required autoFocus /></label>
    {!jobId && <label className="field"><span>Job</span><select value={job} onChange={e => setJob(e.target.value)} required>
      <option value="">Choose a job</option>
      {kind === 'check' && <option value="general">General (no job)</option>}
      {jobs.filter(j => j.status !== 'complete').map(j => <option key={j.id} value={j.id}>{j.name || 'Untitled job'}</option>)}
    </select></label>}
    <MemberSelect label="Assigned to" value={who} onChange={setWho} />
    <DateField label="Scheduled" value={date} onSave={setDate} />
    <button className="primary" disabled={busy}>Add {label}</button>
    <button type="button" onClick={() => setOpen(false)}>Cancel</button>
  </form>
}

export function Schedule({ data, email }: { data: Data; email: string }) {
  const me = data.members.find(m => m.email === email)
  const [who, setWho] = useState(email)
  const jobName = (t: Task) => data.jobs.find(j => j.id === t.job_id)?.name ?? 'General'
  // Open items that are Assignments, or anything someone has assigned or dated.
  const items = data.tasks
    .filter(t => !t.done_at && (t.kind === 'todo' || t.assigned_to || t.scheduled_date))
    .filter(t => !who || t.assigned_to === who).sort(byDate)
  const now = today(), sunday = addDays(now, (7 - new Date(now + 'T12:00:00Z').getUTCDay()) % 7)
  const groups: [string, (d: string | null) => boolean][] = [
    ['Overdue', d => !!d && d < now],
    ['Today', d => d === now],
    ['Rest of this week', d => !!d && d > now && d <= sunday],
    ['Later', d => !!d && d > sunday],
    ['Not scheduled', d => !d],
  ]
  return <>
    <header><h1>Schedule</h1>
      <label className="field"><span>Show</span><select value={who} onChange={e => setWho(e.target.value)}>
        <option value={email}>My items</option><option value="">Everyone</option>
        {data.members.filter(m => m.email !== email).map(m => <option key={m.email} value={m.email}>{m.name || m.email}</option>)}
      </select></label>
    </header>
    {me?.role === 'admin' && <section><AddTodo jobs={data.jobs} /></section>}
    {!items.length && <p className="muted">Nothing scheduled or assigned.</p>}
    {groups.map(([title, match]) => {
      const list = items.filter(t => match(t.scheduled_date))
      return !!list.length && <section key={title}><h3 className={title === 'Overdue' ? 'late' : ''}>{title}</h3>
        {list.map(t => <TaskRow key={t.id} t={t} jobName={jobName(t)} />)}</section>
    })}
  </>
}
