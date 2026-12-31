import { useContext, useState } from 'react'
import { db, run, type Data, type Notice, type Task } from './db'
import { addDays, byDate, byDay, fmt, isOn, kickingOff, lastDay, noticeLabel, shown, stage, today } from './logic'
import { AddTodo } from './Schedule'
import { TaskRow, Team } from './ui'

export function Dashboard({ data, email, openJob, openMeeting, openTasks, openNotice }: { data: Data; email: string; openNotice: (n: Notice) => void; openJob: (id: string) => void; openMeeting: () => void; openTasks: () => void }) {
  const { admin } = useContext(Team)
  const [all, setAll] = useState<boolean | null>(null) // null until picked: admins start on everyone, others on their own
  const everyone = all ?? admin
  const [allLate, setAllLate] = useState(false)
  const top = data.tasks.filter(t => !t.parent_id)
  const openCount = top.filter(t => !t.done_at).length
  const tasks = top.filter(t => everyone || isOn(t, email))
  const active = data.jobs.filter(j => stage(j) === 'active')
  const soon = kickingOff(data)
  const jobName = (id: string | null) => id ? data.jobs.find(j => j.id === id)?.name || 'Untitled job' : 'Shop'
  const now = today()
  const days = byDay(tasks)
  const on = (day: string) => days.find(d => d.day === day)?.list ?? []
  const late = tasks.filter(t => !t.done_at && lastDay(t) && lastDay(t) < now).sort(byDate)
  const undated = tasks.filter(t => !t.done_at && !t.scheduled_date)
  const week = [2, 3, 4, 5, 6].map(n => addDays(now, n)).filter(d => on(d).length)
  const row = (t: Task, time?: string) => <TaskRow key={t.id} t={t} jobName={jobName(t.job_id)} time={time} />
  const day = (title: string, date: string, empty: string) => <section><h2>{title} <small>{fmt(date)}</small></h2>
    {on(date).map(x => row(x.item, x.time || 'No time set'))}
    {!on(date).length && <p className="muted">{empty}</p>}
  </section>
  const unread = data.notifications.filter(n => !n.read_at)
  const read = (ids: string[]) => run(db.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids))
  return <div className="dash">
    <div className="quick">
      <button className="primary" onClick={openMeeting}>Start Meeting</button>
      <AddTodo jobs={data.jobs} />
      <div className="tabs scope">
        {[['Everyone', true], ['Just me', false]].map(([label, v]) => <button key={String(label)} className={everyone === v ? 'primary' : ''} aria-pressed={everyone === v} onClick={() => setAll(v as boolean)}>{label}</button>)}
      </div>
    </div>
    {!!unread.length && <section className="news"><h2>New for you</h2>
      {unread.map(n => <div className="item" key={n.id}>
        <span><strong>{noticeLabel(n.kind)}:</strong> {n.title}<br /><small>{n.body}</small></span>
        {(n.task_id || n.job_id) && <button className="link" onClick={() => openNotice(n)}>Open</button>}
        <button className="link" onClick={() => read([n.id])}>Got it</button>
      </div>)}
      {unread.length > 1 && <button onClick={() => read(unread.map(n => n.id))}>Mark all read</button>}
    </section>}
    <div>
      {day('Today', now, 'Nothing scheduled today.')}
      {day('Tomorrow', addDays(now, 1), 'Nothing scheduled tomorrow.')}
      {!!week.length && <section><h2>Rest of the week</h2>
        {week.map(d => <div key={d}><h3>{fmt(d)}</h3>{on(d).map(x => row(x.item, x.time || 'No time set'))}</div>)}
      </section>}
    </div>
    <div className="side">
    {!!late.length && <section><h2 className="late">Late <small>{late.length}</small></h2>
      {(allLate ? late : late.slice(0, 5)).map(t => row(t))}
      {late.length > 5 && <button className="link" onClick={() => setAllLate(!allLate)}>{allLate ? 'Show fewer' : `Show all ${late.length}`}</button>}
    </section>}
    <section><h2>Needs a date <small>{undated.length}</small></h2>
      {undated.slice(0, 5).map(t => row(t))}
      {!undated.length && <p className="muted">Everything has a date.</p>}
      <button className="link" onClick={openTasks}>All tasks ({openCount} open) ›</button>
    </section>
    <section><h2>Active projects <small>{active.length}</small></h2>
      {!active.length && <p className="muted">No active projects.</p>}
      {active.map(j => {
        const open = top.filter(t => t.job_id === j.id && !t.done_at), behind = open.filter(t => lastDay(t) && lastDay(t) < now).length
        return <button key={j.id} className="item" onClick={() => openJob(j.id)}>
          <span><strong>{j.name || 'Untitled job'}</strong><br /><small>{[`${open.length} open`, j.pm && `PM: ${shown(data.members, j.pm)}`, j.target_date && `Finish: ${fmt(j.target_date)}`].filter(Boolean).join(' · ')}{!!behind && <span className="late"> · {behind} late</span>}</small></span><span>›</span>
        </button>
      })}
    </section>
    {!!soon.length && <section><h2>Kicking off soon <small>next 30 days</small></h2>
      {soon.map(({ job, date }) => <button key={job.id} className="item" onClick={() => openJob(job.id)}>
        <span><strong>{job.name || 'Untitled job'}</strong><br /><small>{job.pm && `PM: ${shown(data.members, job.pm)}`}</small></span>
        <span className={date < now ? 'late' : ''}>{fmt(date)}</span>
      </button>)}
    </section>}
    </div>
  </div>
}
