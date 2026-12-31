import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Session } from '@supabase/supabase-js'
import { db, run, useData, type Notice } from './db'
import { Bell } from './Bell'
import { displayName, subcontractorNames } from './logic'
import { AcceptInvite, CreatePassword, inviteCode } from './Invite'
import { Dashboard } from './Dashboard'
import { JobDetail, JobList } from './Jobs'
import { Schedule } from './Schedule'
import { Meeting } from './Meeting'
import { Settings } from './Settings'
import { signOut } from './push'
import { NavMenu } from './NavMenu'
import { Tasks } from './Tasks'
import { Me, Team } from './ui'
import './style.css'
import { PasswordInput } from './PasswordInput'

function SignIn() {
  const [msg, setMsg] = useState('')
  return <form className="signin" onSubmit={async e => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const { error } = await db.auth.signInWithPassword({ email: String(f.get('email')), password: String(f.get('password')) })
    setMsg(error ? error.message : '')
  }}>
    <img src="/logo.png" alt="Shack Built" />
    <label className="field"><span>Email</span><input name="email" type="email" autoComplete="username" required /></label>
    <label className="field"><span>Password</span><PasswordInput name="password" autoComplete="current-password" required /></label>
    <button className="primary">Sign in</button><p role="alert">{msg}</p>
  </form>
}

function App({ email }: { email: string }) {
  const data = useData()
  const [tab, setTab] = useState<'dashboard' | 'schedule' | 'meeting' | 'jobs' | 'tasks' | 'settings'>('dashboard')
  const [fromMeeting, setFromMeeting] = useState(false)
  const [jobId, setJobId] = useState('')
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [focus, setFocus] = useState('') // a task a notification points at
  const [seq, setSeq] = useState(0) // a new number reopens the screen at the focus
  // The notification a phone alert was tapped on: in the address when the app was closed, or sent by the service worker.
  const [tapped, setTapped] = useState(() => new URLSearchParams(location.search).get('n') ?? '')
  useEffect(() => { db.rpc('is_member').then(({ data }) => setAllowed(!!data)) }, [])
  useEffect(() => {
    const got = (e: MessageEvent) => { if (e.data?.notice) setTapped(e.data.notice) }
    navigator.serviceWorker?.addEventListener('message', got)
    return () => navigator.serviceWorker?.removeEventListener('message', got)
  }, [])
  useEffect(() => {
    const n = data?.notifications.find(n => n.id === tapped)
    if (!n) return
    setTapped(''); history.replaceState(null, '', location.pathname)
    openNotice(n)
  }, [data, tapped])
  const openJob = (id: string) => { setFocus(''); setFromMeeting(tab === 'meeting'); setJobId(id); setTab('jobs'); scrollTo(0, 0) }
  const go = (t: typeof tab) => { setTab(t); setJobId(''); setFocus(''); setFromMeeting(false); scrollTo(0, 0) }
  const markRead = (ids: string[]) => run(db.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids))
  function openNotice(n: Notice) {
    if (!n.read_at) markRead([n.id])
    const task = data?.tasks.find(t => t.id === n.task_id)
    const job = task ? task.job_id : n.job_id
    // A line opens its task.
    const item = task?.parent_id ?? task?.id ?? ''
    if (!job && !item) return go('dashboard')
    setFocus(item); setSeq(s => s + 1); setFromMeeting(false); setJobId(job ?? ''); setTab(job ? 'jobs' : 'tasks')
    if (!item) scrollTo(0, 0)
  }
  if (allowed === false) return <main><p>Your account isn't on the team list yet. Ask an admin to add your email.</p><button onClick={() => signOut()}>Sign out</button></main>
  if (!data || allowed === null) return <main><p>Loading…</p></main>
  const job = data.jobs.find(j => j.id === jobId)
  const me = data.members.find(m => m.email === email)
  const admin = me?.role === 'admin'
  return <Me.Provider value={{ email, name: me?.name || (me ? displayName(me) : email.split('@')[0]) }}><Team.Provider value={{ members: data.members, admin, tasks: data.tasks, photos: data.item_photos, jobs: data.jobs, subs: data.subcontractors }}>
    <div className="brand"><img src="/logo.png" alt="Shack Built" />{tab !== 'meeting' && <nav className="topnav" aria-label="Main">{([['dashboard', 'Dashboard'], ['schedule', 'Schedule'], ['jobs', 'Jobs'], ['settings', 'Settings']] as const).map(([t, label]) => <button key={t} aria-current={tab === t || (t === 'dashboard' && tab === 'tasks') ? 'page' : undefined} onClick={() => go(t)}>{label}</button>)}</nav>}{tab !== 'meeting' && <div className="headbuttons"><Bell notices={data.notifications} open={openNotice} markRead={markRead} /><NavMenu name={me ? displayName(me) : email.split('@')[0]} items={[
      { label: 'Dashboard', active: tab === 'dashboard' || tab === 'tasks', go: () => go('dashboard') },
      { label: 'Schedule', active: tab === 'schedule', go: () => go('schedule') },
      { label: 'Jobs', active: tab === 'jobs', go: () => go('jobs') },
      { label: 'Settings', active: tab === 'settings', go: () => go('settings') },
    ]} /></div>}</div>
    <main>
    {tab === 'meeting' && <div className="exit"><button onClick={() => go('dashboard')}>✕ Exit meeting</button></div>}
    <datalist id="subcontractors">{subcontractorNames(data).map(n => <option key={n} value={n} />)}</datalist>
    <datalist id="jobnames">{data.jobs.map(j => <option key={j.id} value={j.name} />)}</datalist>
    {tab === 'dashboard' && <Dashboard data={data} email={email} openJob={openJob} openMeeting={() => go('meeting')} openTasks={() => go('tasks')} openNotice={openNotice} />}
    {tab === 'schedule' && <Schedule data={data} email={email} />}
    {tab === 'meeting' && <Meeting data={data} openJob={openJob} />}
    {tab === 'jobs' && (job ? <JobDetail key={job.id + seq} data={data} job={job} focus={focus} clearFocus={() => setFocus('')} back={() => fromMeeting ? go('meeting') : setJobId('')} backLabel={fromMeeting ? 'Back to meeting' : undefined} /> : <JobList data={data} open={openJob} />)}
    {tab === 'tasks' && <Tasks key={seq} data={data} focus={focus} back={() => go('dashboard')} />}
    {tab === 'settings' && <Settings members={data.members} email={email} />}
  </main>
  </Team.Provider></Me.Provider>
}

function Root() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [code, setCode] = useState(inviteCode)
  useEffect(() => {
    db.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = db.auth.onAuthStateChange((_, s) => setSession(s))
    const show = (e: Event) => setError((e as CustomEvent).detail)
    window.addEventListener('db-error', show)
    return () => { data.subscription.unsubscribe(); window.removeEventListener('db-error', show) }
  }, [])
  return <>
    {error && <div className="error" role="alert">Not saved: {error} <button onClick={() => setError('')}>Dismiss</button></div>}
    {code ? <AcceptInvite code={code} done={() => setCode(null)} /> : session === undefined ? null : session?.user.user_metadata.needs_password ? <CreatePassword email={session.user.email ?? ''} /> : session ? <App key={session.user.id} email={(session.user.email ?? '').toLowerCase()} /> : <SignIn />}
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>)
