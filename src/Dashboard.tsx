import { db, run, type Data, type Notice } from './db'
import { fmt, isOn, kickingOff, noticeLabel, shown, stage, today } from './logic'
import { Checklists, type Focus } from './Checklists'
import { AddTodo } from './Schedule'
import { TaskRow } from './ui'

export function Dashboard({ data, email, openJob, openMeeting, openTasks, openList, openNotice, focus, seq }: { data: Data; email: string; openList: (listId: string, itemId: string) => void; openNotice: (n: Notice) => void; focus: Focus | null; seq: number; openJob: (id: string) => void; openMeeting: () => void; openTasks: () => void }) {
  const openCount = data.tasks.filter(t => t.kind !== 'todo' && !t.done_at).length
  const active = data.jobs.filter(j => stage(j) === 'active')
  const soon = kickingOff(data)
  const jobName = (id: string | null) => id ? data.jobs.find(j => j.id === id)?.name || 'Untitled job' : 'General'
  // One list from both places, each marked with where it came from.
  const mine = [
    ...data.tasks.filter(t => isOn(t, email) && !t.done_at).map(task => ({ date: task.scheduled_date, time: task.start_time ?? '', task, item: undefined })),
    ...data.checklist_items.filter(i => i.assigned_to === email && !i.done_at).map(item => ({ date: item.due_date, time: '', task: undefined, item })),
  ].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.time.localeCompare(b.time))
  const unread = data.notifications.filter(n => !n.read_at)
  const read = (ids: string[]) => run(db.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids))
  return <div className="dash">
    <div className="quick">
      <button className="primary" onClick={openMeeting}>Start Meeting</button>
      <AddTodo kind="check" jobs={data.jobs} />
    </div>
    {!!unread.length && <section className="news"><h2>New for you</h2>
      {unread.map(n => <div className="item" key={n.id}>
        <span><strong>{noticeLabel(n.kind)}:</strong> {n.title}<br /><small>{n.body}</small></span>
        {n.list_id && <button className="link" onClick={() => openNotice(n)}>Open</button>}
        <button className="link" onClick={() => read([n.id])}>Got it</button>
      </div>)}
      {unread.length > 1 && <button onClick={() => read(unread.map(n => n.id))}>Mark all read</button>}
    </section>}
    <section className="mywork"><h2>My work</h2>
      {!mine.length && <p className="muted">Nothing assigned to you.</p>}
      {mine.map(({ task, item }) => {
        if (task) return <TaskRow key={task.id} t={task} summary tag={task.kind === 'todo' ? 'Assignment' : 'Task'} jobName={jobName(task.job_id)} />
        const list = data.checklists.find(l => l.id === item.list_id)
        if (!list) return null
        const name = item.title || 'Untitled item'
        return <div className="task" key={item.id}>
          <div className="line">
            <input type="checkbox" checked={false} aria-label={`Done: ${name}`} onChange={() => run(db.from('checklist_items').update({ done_at: new Date().toISOString() }).eq('id', item.id))} />
            <button type="button" className="jump" onClick={() => openList(list.id, item.id)}>
              <span><em className="tag">Checklist</em>{name}</span>
              <small>{jobName(list.job_id)} · {list.title}{item.due_date && <span className={item.due_date < today() ? 'late' : ''}> · Due {fmt(item.due_date)}</span>}</small>
            </button>
          </div>
        </div>
      })}
      <button className="link" onClick={openTasks}>All tasks ({openCount} open) ›</button>
    </section>
    <div className="side">
    <Checklists key={seq} data={data} jobId={null} email={email} focus={focus} />
    <section><h2>Active projects <small>{active.length}</small></h2>
      {!active.length && <p className="muted">No active projects.</p>}
      {active.map(j => <button key={j.id} className="item" onClick={() => openJob(j.id)}>
        <span><strong>{j.name || 'Untitled job'}</strong><br /><small>{[j.pm && `PM: ${shown(data.members, j.pm)}`, j.target_date && `Finish: ${fmt(j.target_date)}`].filter(Boolean).join(' · ')}</small></span><span>›</span>
      </button>)}
    </section>
    <section><h2>Kicking off soon <small>next 30 days</small></h2>
      {!soon.length && <p className="muted">None. Set a kickoff date on a job to see it here.</p>}
      {soon.map(({ job, date }) => <button key={job.id} className="item" onClick={() => openJob(job.id)}>
        <span><strong>{job.name || 'Untitled job'}</strong><br /><small>{job.pm && `PM: ${shown(data.members, job.pm)}`}</small></span>
        <span className={date < today() ? 'late' : ''}>{fmt(date)}</span>
      </button>)}
    </section>
    </div>
  </div>
}
