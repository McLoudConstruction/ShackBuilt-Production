import { useState } from 'react'
import type { Data } from './db'
import { byDate } from './logic'
import { AddTodo } from './Schedule'
import { TaskRow } from './ui'

/** Every task, the shop's first, then by job. */
export function Tasks({ data, back, focus }: { data: Data; back: () => void; /** A task to open, from a notification. */ focus: string }) {
  const [showDone, setShowDone] = useState(false)
  const groups = [{ id: null, name: 'Shop' }, ...data.jobs.filter(j => j.status !== 'complete')]
    .map(g => ({ ...g, items: data.tasks.filter(t => !t.parent_id && t.job_id === g.id && (showDone || !t.done_at || t.id === focus)).sort(byDate) }))
    .filter(g => g.items.length)
  return <>
    <button className="link" onClick={back}>← Dashboard</button>
    <header><h1>All Tasks</h1><label className="check"><input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />Show done</label><AddTodo jobs={data.jobs} /></header>
    {!groups.length && <p className="muted">No tasks to show.</p>}
    {groups.map(g => <section key={g.id ?? 'shop'}><h3>{g.name || 'Untitled job'}</h3>{g.items.map(t => <TaskRow key={t.id} t={t} start={t.id === focus} />)}</section>)}
  </>
}
