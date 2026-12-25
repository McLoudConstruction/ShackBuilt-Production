import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { db, run, type Task, type Job, type Member } from './db'
import { displayName, fmt, today } from './logic'

export const Team = createContext<{ members: Member[]; admin: boolean }>({ members: [], admin: false })

/** Saves only complete dates: typing a year passes through values like 0002 that would notify people. */
export function DateField({ label, value, onSave, disabled }: { label: string; value: string | null; onSave: (v: string | null) => void; disabled?: boolean }) {
  const [v, setV] = useState(value ?? '')
  useEffect(() => setV(value ?? ''), [value])
  return <label className="field"><span>{label}</span><input type="date" value={v} disabled={disabled} onChange={e => {
    const next = e.target.value
    setV(next)
    if (!next || next >= '2000') onSave(next || null)
  }} /></label>
}

export function MemberSelect({ label, value, onChange, disabled }: { label: string; value: string | null; onChange: (v: string | null) => void; disabled?: boolean }) {
  const { members } = useContext(Team)
  return <label className="field"><span>{label}</span><select value={value ?? ''} disabled={disabled} onChange={e => onChange(e.target.value || null)}>
    <option value="">Unassigned</option>
    {members.map(m => <option key={m.email} value={m.email}>{displayName(m)}</option>)}
  </select></label>
}

/** Input that saves when you pause or leave it, and takes teammates' changes only while you're not typing. */
export function Field({ label, value, onSave, area, type = 'text', placeholder, list }: {
  label: string; value: string; onSave: (v: string) => void; area?: boolean; type?: string; placeholder?: string; list?: string
}) {
  const [v, setV] = useState(value)
  const focused = useRef(false), timer = useRef(0), pending = useRef<string | null>(null), save = useRef(onSave)
  save.current = onSave
  useEffect(() => { if (!focused.current && pending.current === null) setV(value) }, [value])
  const flush = () => { clearTimeout(timer.current); if (pending.current !== null) { save.current(pending.current); pending.current = null } }
  useEffect(() => flush, [])
  const props = {
    value: v, placeholder, 'aria-label': label,
    onFocus: () => { focused.current = true },
    onBlur: () => { focused.current = false; flush() },
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setV(e.target.value); pending.current = e.target.value
      clearTimeout(timer.current); timer.current = window.setTimeout(flush, 700)
    },
  }
  return <label className={area ? 'field wide' : 'field'}><span>{label}</span>{area ? <textarea rows={2} {...props} /> : <input type={type} list={list} {...props} />}</label>
}

export function Add({ placeholder, onAdd }: { placeholder: string; onAdd: (v: string) => Promise<boolean> }) {
  const [v, setV] = useState('')
  return <form className="add" onSubmit={async e => { e.preventDefault(); const t = v.trim(); if (t && await onAdd(t)) setV('') }}>
    <input value={v} onChange={e => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} /><button>Add</button>
  </form>
}

export function TaskRow({ t, plan, jobName }: { t: Task; plan?: boolean; jobName?: string }) {
  const [open, setOpen] = useState(false)
  const { members, admin } = useContext(Team)
  const locked = t.kind === 'todo' && !admin
  const set = (patch: Partial<Task>) => run(db.from('tasks').update(patch).eq('id', t.id))
  const member = members.find(m => m.email === t.assigned_to)
  const who = [t.assignee, member && displayName(member), t.internal].filter(Boolean).join(' / ')
  const late = !t.done_at && !!t.scheduled_date && t.scheduled_date < today()
  const scheduling = <>
    <MemberSelect label="Assigned to" value={t.assigned_to} disabled={locked} onChange={assigned_to => set({ assigned_to })} />
    <DateField label="Scheduled" value={t.scheduled_date} disabled={locked} onSave={scheduled_date => set({ scheduled_date })} />
  </>
  return <div className="task">
    <div className="line">
      <input type="checkbox" checked={!!t.done_at} aria-label={`Done: ${t.title}`} onChange={e => set({ done_at: e.target.checked ? new Date().toISOString() : null })} />
      <span className={t.done_at ? 'done' : ''}>{t.title}
        <small> {[jobName, who].filter(Boolean).join(' · ')}</small>
        {t.scheduled_date && <small className={late ? 'late' : ''}> · {late ? 'Overdue ' : ''}{fmt(t.scheduled_date)}</small>}
      </span>
      <button className="link" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Details'}</button>
    </div>
    {plan && !open && !t.done_at && !locked && <div className="plan">{scheduling}</div>}
    {open && <div className="grid">
      {!locked && <Field label="Task" value={t.title} onSave={title => title.trim() && set({ title })} />}
      {scheduling}
      {!locked && <>
        <Field label="Trade or PM" value={t.assignee} list="trades" onSave={assignee => set({ assignee })} />
        {t.internal && <Field label="Internal (earlier entry)" value={t.internal} onSave={internal => set({ internal })} />}
        <Field area label="Notes" value={t.note} onSave={note => set({ note })} />
        <button className="danger" onClick={() => confirm(`Delete "${t.title}"?`) && run(db.from('tasks').delete().eq('id', t.id))}>Delete</button>
      </>}
      {locked && t.note && <p className="wide pre">{t.note}</p>}
    </div>}
  </div>
}

export const addTask = (kind: Task['kind'], job_id: Job['id'] | null) => (title: string) => run(db.from('tasks').insert({ kind, job_id, title }))
