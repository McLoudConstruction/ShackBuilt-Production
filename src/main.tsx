import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Session } from '@supabase/supabase-js'
import { db, run, useData } from './db'
import { Dashboard } from './Dashboard'
import { JobDetail, JobList } from './Jobs'
import { Schedule } from './Schedule'
import { Meeting } from './Meeting'
import { Settings } from './Settings'
import { signOut } from './push'
import { UserMenu } from './UserMenu'
import { Add, addTask, TaskRow, Team } from './ui'
import './style.css'

const TRADES = ['Carpentry', 'Concrete', 'Drywall', 'Electrical', 'Flooring', 'HVAC', 'Insulation', 'Painting', 'Plumbing', 'Roofing', 'Siding', 'Tile']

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
    <label className="field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required /></label>
    <button className="primary">Sign in</button><p role="alert">{msg}</p>
  </form>
}

function App({ email }: { email: string }) {
  const data = useData()
  const [tab, setTab] = useState<'dashboard' | 'schedule' | 'meeting' | 'jobs' | 'checklist' | 'settings'>('dashboard')
  const [jobId, setJobId] = useState('')
  const [allowed, setAllowed] = useState<boolean | null>(null)
  useEffect(() => { db.rpc('is_member').then(({ data }) => setAllowed(!!data)) }, [])
  const openJob = (id: string) => { setJobId(id); setTab('jobs'); scrollTo(0, 0) }
  if (allowed === false) return <main><p>Your account isn't on the team list yet. Ask an admin to add your email.</p><button onClick={() => signOut()}>Sign out</button></main>
  if (!data || allowed === null) return <main><p>Loading…</p></main>
  const job = data.jobs.find(j => j.id === jobId)
  const me = data.members.find(m => m.email === email)
  const admin = me?.role === 'admin'
  const unread = data.notifications.filter(n => !n.read_at).length
  return <Team.Provider value={{ members: data.members, admin }}>
    <div className="brand"><img src="/logo.png" alt="Shack Built" /><UserMenu name={me?.name || email.split('@')[0]} settings={() => { setTab('settings'); setJobId(''); scrollTo(0, 0) }} /></div>
    <main>
    <nav>{(['dashboard', 'schedule', 'meeting', 'jobs', 'checklist'] as const).map(t => <button key={t} className={t === tab ? 'primary' : ''} onClick={() => { setTab(t); setJobId('') }}>{t[0].toUpperCase() + t.slice(1)}{t === 'dashboard' && unread > 0 && <span className="badge" aria-label={`${unread} unread`}>{unread}</span>}</button>)}</nav>
    <datalist id="trades">{TRADES.map(t => <option key={t} value={t} />)}</datalist>
    <datalist id="jobnames">{data.jobs.map(j => <option key={j.id} value={j.name} />)}</datalist>
    {tab === 'dashboard' && <Dashboard data={data} email={email} openJob={openJob} />}
    {tab === 'schedule' && <Schedule data={data} email={email} />}
    {tab === 'meeting' && <Meeting data={data} openJob={openJob} />}
    {tab === 'jobs' && (job ? <JobDetail key={job.id} data={data} job={job} back={() => setJobId('')} /> : <JobList data={data} open={setJobId} />)}
    {tab === 'checklist' && <>
      {[{ id: null, name: 'General' }, ...data.jobs.filter(j => j.status !== 'complete')].map(g => {
        const items = data.tasks.filter(t => t.kind === 'check' && t.job_id === g.id)
        return <section key={g.id ?? 'general'}><h3>{g.name}</h3>{items.map(t => <TaskRow key={t.id} t={t} />)}<Add placeholder="New item" onAdd={addTask('check', g.id)} /></section>
      })}
      {data.tasks.some(t => t.kind === 'check' && t.done_at) && <button onClick={() => confirm('Uncheck every checklist item?') && run(db.from('tasks').update({ done_at: null }).eq('kind', 'check'))}>Uncheck all</button>}
    </>}
    {tab === 'settings' && <Settings members={data.members} email={email} />}
  </main>
  </Team.Provider>
}

function Root() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [error, setError] = useState('')
  useEffect(() => {
    db.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = db.auth.onAuthStateChange((_, s) => setSession(s))
    const show = (e: Event) => setError((e as CustomEvent).detail)
    window.addEventListener('db-error', show)
    return () => { data.subscription.unsubscribe(); window.removeEventListener('db-error', show) }
  }, [])
  return <>
    {error && <div className="error" role="alert">Not saved: {error} <button onClick={() => setError('')}>Dismiss</button></div>}
    {session === undefined ? null : session ? <App key={session.user.id} email={(session.user.email ?? '').toLowerCase()} /> : <SignIn />}
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>)
