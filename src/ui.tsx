import { useEffect, useRef, useState } from 'react'
import { db, run, type Task, type Job } from './db'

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

export function TaskRow({ t }: { t: Task }) {
  const [open, setOpen] = useState(false)
  const set = (patch: Partial<Task>) => run(db.from('tasks').update(patch).eq('id', t.id))
  const who = [t.assignee, t.internal].filter(Boolean).join(' / ')
  return <div className="task">
    <div className="line">
      <input type="checkbox" checked={!!t.done_at} aria-label={`Done: ${t.title}`} onChange={e => set({ done_at: e.target.checked ? new Date().toISOString() : null })} />
      <span className={t.done_at ? 'done' : ''}>{t.title}{who && <small> {who}</small>}</span>
      <button className="link" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Details'}</button>
    </div>
    {open && <div className="grid">
      <Field label="Task" value={t.title} onSave={title => title.trim() && set({ title })} />
      <Field label="Trade or PM" value={t.assignee} list="trades" onSave={assignee => set({ assignee })} />
      <Field label="Internal assignee" value={t.internal} onSave={internal => set({ internal })} />
      <Field area label="Notes" value={t.note} onSave={note => set({ note })} />
      <button className="danger" onClick={() => confirm(`Delete "${t.title}"?`) && run(db.from('tasks').delete().eq('id', t.id))}>Delete task</button>
    </div>}
  </div>
}

export const addTask = (kind: Task['kind'], job_id: Job['id'] | null) => (title: string) => run(db.from('tasks').insert({ kind, job_id, title }))
