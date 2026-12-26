import { db, run, type Data } from './db'
import { AddTodo } from './Schedule'
import { TaskRow } from './ui'

/** Everyone's tasks, general ones first, then by job. */
export function Tasks({ data, back }: { data: Data; back: () => void }) {
  const groups = [{ id: null, name: 'General' }, ...data.jobs.filter(j => j.status !== 'complete')]
    .map(g => ({ ...g, items: data.tasks.filter(t => t.kind !== 'todo' && t.job_id === g.id && (!t.done_at || !g.id)) }))
    .filter(g => g.items.length)
  return <>
    <button className="link" onClick={back}>← Dashboard</button>
    <header><h1>All Tasks</h1><AddTodo kind="check" jobs={data.jobs} /></header>
    {!groups.length && <p className="muted">No tasks yet.</p>}
    {groups.map(g => <section key={g.id ?? 'general'}><h3>{g.name || 'Untitled job'}</h3>{g.items.map(t => <TaskRow key={t.id} t={t} />)}</section>)}
    {data.tasks.some(t => t.kind === 'check' && !t.job_id && t.done_at) && <button onClick={() => confirm('Uncheck every general task?') && run(db.from('tasks').update({ done_at: null }).eq('kind', 'check').is('job_id', null))}>Uncheck all general</button>}
  </>
}
