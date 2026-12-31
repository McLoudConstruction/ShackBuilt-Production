import { createPortal } from 'react-dom'
import { useContext, useEffect, useRef, useState } from 'react'
import { db, run, type Data, type ExtraBlock, type Job, type Member, type Task } from './db'
import { after, span, byDay, addDays, assignment, blocksOf, colorOf, displayName, isOn, peopleOn, byDate, clock, DAY, daysOn, finished, fmt, fullDays, layout, today, WORK_HOURS, WORKDAY, lastDay, byPosition, PARTS, timePatch } from './logic'
import { DateField, Me, DurationSelect, ExtraDays, MemberPicker, SubContact, TaskRow, Team, TimeField } from './ui'

/** A new task for anyone to add: on a job or the shop, optionally with a subcontractor, crew and day. */
export function AddTodo({ jobs, jobId, on = null, onClose }: { jobs: Job[]; jobId?: string; on?: string | null; onClose?: () => void }) {
  const { email } = useContext(Me)
  const [sub, setSub] = useState('')
  const [mine, setMine] = useState(false)
  const [open, setOpen] = useState(!!onClose) // with onClose, the caller supplies the button
  const close = () => { setOpen(false); onClose?.() }
  const [title, setTitle] = useState('')
  const [job, setJob] = useState(jobId ?? '')
  const [who, setWho] = useState<string[]>([])
  const [date, setDate] = useState<string | null>(on)
  const [start, setStart] = useState<string | null>(null)
  const [length, setLength] = useState<number | null>(null)
  const [extra, setExtra] = useState<ExtraBlock[]>([])
  useEffect(() => setDate(on), [on])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!open) return <button className="todo" onClick={() => setOpen(true)}>+ New Task</button>
  return <form className="grid todo" onSubmit={async e => {
    e.preventDefault()
    if (!title.trim() || !job || busy) return
    setBusy(true)
    const ok = await run(db.from('tasks').insert({ kind: 'todo', job_id: job === 'shop' ? null : job, title: title.trim(), assignee: sub.trim(), private_to: mine ? email : null, assigned_to: who[0] ?? null, ...(who.length > 1 ? assignment(who) : {}), scheduled_date: date, ...(start ? timePatch(start) : {}), duration_minutes: length, ...(extra.length ? { extra_blocks: extra } : {}) }))
    setBusy(false)
    setFailed(!ok)
    if (ok) { setTitle(''); setSub(''); setMine(false); setWho([]); setStart(null); setLength(null); setExtra([]); close() }
  }}>
    <label className="field wide"><span>Task</span><input value={title} onChange={e => setTitle(e.target.value)} required autoFocus /></label>
    {!jobId && <label className="field"><span>Job</span><select value={job} onChange={e => setJob(e.target.value)} required>
      <option value="">Choose a job</option>
      <option value="shop">Shop (no job)</option>
      {jobs.filter(j => j.status !== 'complete').map(j => <option key={j.id} value={j.id}>{j.name || 'Untitled job'}</option>)}
    </select></label>}
    <label className="field"><span>Subcontractor</span><input value={sub} list="subcontractors" onChange={e => setSub(e.target.value)} /></label>
    <SubContact name={sub} />
    <MemberPicker label="Our crew" value={who} onChange={setWho} />
    <PickDay crew={who} date={date} onPick={d => { setDate(d); setExtra(after(extra, d)) }} />
    <DateField label="Scheduled" value={date} onSave={d => { setDate(d); setExtra(after(extra, d)) }} />
    <DurationSelect value={length} onChange={v => { setLength(v); if ((v ?? 0) >= DAY) setStart(null) }} />
    {(length ?? 0) < DAY && <TimeField parts label="Start time" value={start} onSave={setStart} />}
    {date && <ExtraDays blocks={extra} first={date} minutes={length} start={start} onChange={setExtra} />}
    <label className="check wide"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} />Only I can see this</label>
    <button className="primary" disabled={busy}>Add Task</button>
    <button type="button" onClick={close}>Cancel</button>
    {failed && <p role="alert" className="wide late">That didn't save. Check your connection and try again.</p>}
  </form>
}

/** The team schedule, opened from a task so a day can be chosen around what people already have. */
export function PickDay({ crew, date, onPick }: { crew: string[]; date: string | null; onPick: (day: string) => void }) {
  const { members, tasks, jobs } = useContext(Team)
  const [open, setOpen] = useState(false)
  const [day, setDay] = useState(today)
  const [all, setAll] = useState(false)
  const [view, setView] = useState<'day' | 'list'>('day')
  const picked = members.filter(m => crew.includes(m.email))
  const team = [...all || !picked.length ? members : picked].sort(byPosition)
  const close = () => setOpen(false)
  const jobName = (t: Task) => t.job_id ? jobs.find(j => j.id === t.job_id)?.name || 'Untitled job' : 'Shop'
  const coming = tasks.filter(t => !finished(t) && lastDay(t) >= today() && team.some(m => isOn(t, m.email))).sort(byDate)
  return <>
    <button type="button" className="wide" onClick={() => { setDay(date ?? today()); setOpen(true) }}>See team schedule</button>
    {/* Outside the task's form, so none of the schedule's buttons can submit it. */}
    {open && createPortal(<dialog className="schedpick" aria-label="Team schedule" ref={d => { if (d && !d.open) d.showModal() }} onClose={e => { e.stopPropagation(); close() }}>
      <div className="heading"><h2>Team schedule</h2><button type="button" onClick={close}>Close</button></div>
      <div className="tabs">
        {(['day', 'list'] as const).map(v => <button type="button" key={v} className={view === v ? 'primary' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'day' ? 'Day' : 'Coming up'}</button>)}
        {!!picked.length && <label className="check"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />Show whole team</label>}
      </div>
      {view === 'day' ? <>
        <button type="button" className="primary usedday" onClick={() => { onPick(day); close() }}>Schedule for {fmt(day)}</button>
        <DayView team={team} items={[...tasks].sort(byDate)} day={day} setDay={setDay} jobName={jobName} />
      </> : <ListView items={coming} empty="Nothing coming up." />}
    </dialog>, document.body)}
  </>
}

/** A popup over the page. The browser keeps focus inside it and closes it on Escape. */
function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal() }, [])
  return <dialog ref={ref} aria-label={label} onClose={onClose}><h2>{label}</h2>{children}</dialog>
}


/** A computer with a mouse or trackpad. Matches the desktop block in style.css. */
export const DESKTOP = '(min-width: 1024px) and (hover: hover) and (pointer: fine)'

/** True while the screen matches, following rotation and window resizing. */
export function useMedia(query: string) {
  const [match, setMatch] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query), update = () => setMatch(m.matches)
    update()
    m.addEventListener('change', update)
    return () => m.removeEventListener('change', update)
  }, [query])
  return match
}

/** A calendar day: untimed tasks on top, the rest on a scrollable hour grid. With `team`, one such schedule per person, side by side, scrolling together. */
export function DayView({ items, day, setDay, jobName, team }: { items: Task[]; day: string; setDay: (d: string) => void; jobName: (t: Task) => string; team?: Member[] }) {
  const [openId, setOpenId] = useState('')
  const [now, setNow] = useState(() => new Date())
  const scroller = useRef<HTMLDivElement>(null)
  // Taller hours on iPad and larger, so the working day fills the screen instead of the night.
  const [HOUR] = useState(() => matchMedia(DESKTOP).matches ? 56 : team ? 36 : matchMedia('(min-width: 700px)').matches ? 72 : 36) // pixels; side by side looks like the phone
  const { members } = useContext(Team)
  const busy = members.filter(m => items.some(t => isOn(t, m.email)))
  const minute = now.getHours() * 60 + now.getMinutes()
  const isToday = day === today()
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t) }, [])
  // Open at 7 AM. During today's working day, follow the current time; after hours, show the day's work, not the night.
  useEffect(() => {
    const d = new Date(), now = d.getHours() * 60 + d.getMinutes()
    const at = day === today() && now < WORKDAY.end ? Math.max(420, now - 60) : 420
    const scroll = () => { if (scroller.current) scroller.current.scrollTop = at / 60 * HOUR - 8 }
    scroll()
    // iPhones can drop a scroll made before the grid is painted, so set it again on the next frame.
    const frame = requestAnimationFrame(scroll)
    setOpenId('')
    return () => cancelAnimationFrame(frame)
  }, [day])
  // One entry per block that lands on this day, carrying that block's time.
  const list = items.flatMap(t => blocksOf(t).filter(b => daysOn(b).includes(day)).map((b, n) => ({ ...t, ...b, key: `${t.id}-${n}` })))
  const untimed = (of: typeof list) => of.filter(t => !t.start_time && !fullDays(t))
  const open = items.find(t => t.id === openId) // the saved item, not one day's copy of it
  const titled = (t: Task) => t.parent_id && t.assignee ? `${t.title}: ${t.assignee}` : t.title
  // Each line shrinks until its longest unbreakable piece fits the box (see .block in style.css).
  const fit = (chars: number) => ({ '--chars': chars }) as React.CSSProperties
  const longest = (text: string) => fit(Math.max(...text.split(/[\s-]+/).map(w => w.length)))
  // No start time: a one-line bar above the hours. It's on that day, without claiming the whole day.
  const bars = (t: Task, only?: Member) => {
    const part = PARTS[t.day_part ?? '']
    const people = only ? [only] : peopleOn(members, t), text = `${part ? `${part} · ` : ''}${jobName(t)}: ${titled(t)}${t.duration_minutes ? ` (${span(t.duration_minutes)})` : ''}`
    return (people.length ? people : [null]).map(m => <button key={m?.email ?? ''} className={`bar${finished(t) ? ' done' : ''}`}
      style={m ? { background: colorOf(members, m.email) } : undefined} onClick={() => setOpenId(t.id)}
      aria-label={m ? `${text}, ${displayName(m)}` : text} title={m ? `${text} · ${displayName(m)}` : text}>{text}</button>)
  }
  // One box per person, side by side; a single plain one when nobody is assigned.
  const boxes = (t: Task, only?: Member) => {
    const people = only ? [only] : peopleOn(members, t)
    return (people.length ? people : [null]).map(m => <button key={m?.email ?? ''} className={`block${finished(t) ? ' done' : ''}`}
      style={m ? { background: colorOf(members, m.email) } : undefined} onClick={() => setOpenId(t.id)}>
      <strong style={longest(jobName(t))}>{jobName(t)}</strong>
      <span style={longest(titled(t))}>{titled(t)}</span>
      {fullDays(t) > 1 && <span style={longest('day of')}>day {daysOn(t).indexOf(day) + 1} of {fullDays(t)}</span>}
      {!!fullDays(t) && <span className="hours" style={fit(WORK_HOURS.length)}>{WORK_HOURS}</span>}
      {m && !only && <em style={longest(displayName(m))}>{displayName(m)}</em>}
    </button>)
  }
  const grid = (of: typeof list, only?: Member) => <div className="grid-day" style={{ height: 24 * HOUR }}>
    {[[0, WORKDAY.start], [WORKDAY.end, DAY]].map(([a, b]) => <div key={a} className="offhours" style={{ top: a / 60 * HOUR, height: (b - a) / 60 * HOUR }} />)}
    {Array.from({ length: 24 }, (_, h) => <div key={h} className="hour" style={{ top: h * HOUR, height: HOUR }}><span>{h ? clock(`${String(h).padStart(2, '0')}:00`) : ''}</span></div>)}
    <div className="events">
      {layout(of).map(b => <div key={b.item.key} className="slot"
        style={{ top: b.start / 60 * HOUR, height: (b.end - b.start) / 60 * HOUR - 2, left: `${b.col / b.cols * 100}%`, width: `calc(${100 / b.cols}% - 2px)` }}>{boxes(b.item, only)}</div>)}
    </div>
    {isToday && <div className="now" style={{ top: minute / 60 * HOUR }} />}
  </div>
  const bar = (of: typeof list, only?: Member) => <div>{untimed(of).map(t => <div className="slot" key={t.key}>{bars(t, only)}</div>)}</div>
  const columns = team && [...team].sort(byPosition).map(m => ({ m, of: list.filter(t => isOn(t, m.email)) }))
  return <>
    {!team && !!busy.length && <ul className="legend">{busy.map(m => <li key={m.email}><i style={{ background: colorOf(members, m.email) }} />{displayName(m)}</li>)}</ul>}
    <div className="daybar">
      <button aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}>‹</button>
      <strong>{new Date(day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</strong>
      <button aria-label="Next day" onClick={() => setDay(addDays(day, 1))}>›</button>
      <button disabled={isToday} onClick={() => setDay(today())}>Today</button>
      <label className="pickday">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        <input type="date" aria-label="Go to date" value={day} onChange={e => e.target.value >= '2000' && setDay(e.target.value)} />
      </label>
    </div>
    {open && <section><TaskRow key={open.id} t={open} jobName={jobName(open)} /><button className="link" onClick={() => setOpenId('')}>Hide</button></section>}
    {columns ? <div className="calendar teamday">
      <div className="scroller" ref={scroller}>
        <div className="teamrow teamhead">{columns.map(({ m, of }) => <div key={m.email}>
          <h3><i className="dot" style={{ background: colorOf(members, m.email) }} />{displayName(m)}{m.position && <small>{m.position}</small>}</h3>
          <div className="allday">{bar(of, m)}</div>
        </div>)}</div>
        <div className="teamrow">{columns.map(({ m, of }) => <div key={m.email} aria-label={`${displayName(m)}'s schedule`} role="group">{grid(of, m)}</div>)}</div>
      </div>
    </div> : <div className="calendar">
      {!!untimed(list).length && <div className="allday"><small />{bar(list)}</div>}
      <div className="scroller" ref={scroller}>{grid(list)}</div>
    </div>}
  </>
}

/** Each item as a card, in the order given. */
export function ListView({ items, jobName, empty = 'No tasks to show.' }: { items: Task[]; jobName?: (t: Task) => string; empty?: string }) {
  if (!items.length) return <p className="muted">{empty}</p>
  return <div className="listview">{byDay(items).map(({ day, list }) => <div key={day}>
    <h3 className={day && day < today() ? 'late' : ''}>{day ? new Date(day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) : 'Not scheduled'}</h3>
    {list.map(({ item: t, time }, i) => <section key={`${t.id}-${i}`}>
      <TaskRow card t={t} jobName={jobName?.(t)} time={time} />
    </section>)}
  </div>)}</div>
}

/** Beside the calendar on wide screens: what's late, what has no date, and the week ahead. */
function Ahead({ items, day, jobName }: { items: Task[]; day: string; jobName: (t: Task) => string }) {
  const open = items.filter(t => !t.done_at)
  const coming = items.filter(t => !finished(t))
  const late = open.filter(t => lastDay(t) && lastDay(t) < today())
  const undated = open.filter(t => !blocksOf(t).length)
  const week = byDay(coming).filter(d => d.day > day && d.day <= addDays(day, 7))
  const card = (t: Task, key: string, time?: string) => <section key={key}><TaskRow card t={t} jobName={jobName(t)} time={time} /></section>
  return <aside className="ahead listview">
    {!!late.length && <><h3 className="late">Overdue</h3>{late.map(t => card(t, t.id, fmt(lastDay(t))))}</>}
    <h3>Next 7 days</h3>
    {!week.length && <p className="muted">Nothing scheduled.</p>}
    {week.map(d => <div key={d.day}>
      <h4>{new Date(d.day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</h4>
      {d.list.map(({ item, time }, i) => card(item, `${item.id}-${i}`, time))}
    </div>)}
    {!!undated.length && <><h3>Not scheduled</h3>{undated.map(t => card(t, t.id))}</>}
  </aside>
}

export function Schedule({ data, email }: { data: Data; email: string }) {
  const { admin } = useContext(Team)
  const [who, setWho] = useState(email)
  const [picked, setView] = useState<'day' | 'list' | 'team'>(() => matchMedia(DESKTOP).matches ? 'team' : 'day') // computers open on the whole team
  // Everyone side by side needs a wide screen: a computer, or an iPad held sideways. The height keeps sideways phones out.
  const desktop = useMedia(DESKTOP) // a short laptop window still counts
  const wide = useMedia('(min-width: 900px) and (min-height: 600px) and (orientation: landscape)') || desktop
  const canTeam = admin && wide
  const view = picked === 'team' && !canTeam ? 'day' : picked
  const [day, setDay] = useState(today)
  const [showDone, setShowDone] = useState(false)
  const [adding, setAdding] = useState(false)
  const jobName = (t: Task) => data.jobs.find(j => j.id === t.job_id)?.name ?? 'Shop'
  const mine = data.tasks.filter(t => !who || isOn(t, who)).sort(byDate)
  return <>
    <div className="tabs">
      {(['day', 'list', ...canTeam ? ['team' as const] : []] as const).map(v => <button key={v} className={view === v ? 'primary' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{{ day: 'Day', list: 'List', team: 'Team' }[v]}</button>)}
      {view !== 'team' && <select className="who" aria-label="Show" value={who} onChange={e => setWho(e.target.value)}>
        <option value={email}>My items</option><option value="">Everyone</option>
        {data.members.filter(m => m.email !== email).map(m => <option key={m.email} value={m.email}>{displayName(m)}</option>)}
      </select>}
       {<button className="plus" aria-label="New Task" title="New Task" aria-haspopup="dialog" onClick={() => setAdding(true)}>+</button>}
      {view === 'list' && <label className="check"><input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />Show completed</label>}
    </div>
    {adding && <Modal label="New Task" onClose={() => setAdding(false)}><AddTodo jobs={data.jobs} on={view === 'list' ? null : day} onClose={() => setAdding(false)} /></Modal>}
    {view === 'team'
      ? <DayView key="team" team={data.members} items={[...data.tasks].sort(byDate)} day={day} setDay={setDay} jobName={jobName} />
      : view === 'day'
      ? <div className="daysplit"><div><DayView items={mine} day={day} setDay={setDay} jobName={jobName} /></div><Ahead items={mine} day={day} jobName={jobName} /></div>
      : <ListView items={mine.filter(t => showDone || !finished(t))} jobName={jobName} />}
  </>
}
