import { useCallback, useContext, useEffect, useState } from 'react'
import { db, run, type Job, type JobForm } from './db'
import { FORMS, formDef, type FormKind } from './forms'
import { fmt, today } from './logic'
import { SignaturePad } from './Signature'
import { DateField, Field, Me, Team } from './ui'

/** Loaded per job, not with everything else: signatures are images. */
function useForms(jobId: string) {
  const [forms, setForms] = useState<JobForm[] | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await db.from('job_forms').select('*').eq('job_id', jobId).not('saved_at', 'is', null).order('created_at', { ascending: false })
    if (error) window.dispatchEvent(new CustomEvent('db-error', { detail: error.message }))
    else setForms(data as JobForm[])
  }, [jobId])
  useEffect(() => {
    load()
    const ch = db.channel(`forms-${jobId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'job_forms' }, load).subscribe()
    window.addEventListener('db-change', load)
    window.addEventListener('focus', load)
    return () => { db.removeChannel(ch); window.removeEventListener('db-change', load); window.removeEventListener('focus', load) }
  }, [load, jobId])
  return forms
}

const signedCount = (f: Pick<JobForm, 'kind' | 'signatures'>) => formDef(f.kind).signers.filter(([slot]) => f.signatures[slot]).length

type Draft = Pick<JobForm, 'id' | 'kind' | 'form_date' | 'filled_by_name' | 'checks' | 'answers' | 'signatures'> & { updated_at?: string }

// A new form is kept on this phone until it's saved, so switching apps doesn't lose it.
const draftKey = (jobId: string, kind: FormKind) => `form-draft:${jobId}:${kind}`
const readDraft = (key: string): Draft | null => { try { return JSON.parse(localStorage.getItem(key)!) } catch { return null } }

/** Changes stay on screen until Finish is pressed; nothing is recorded before that. */
function Form({ job, initial, back }: { job: Job; initial: Draft; back: () => void }) {
  const me = useContext(Me)
  const { admin } = useContext(Team)
  const [form, setForm] = useState(initial)
  const [busy, setBusy] = useState(false)
  const isNew = !initial.updated_at
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const key = draftKey(job.id, form.kind)
  useEffect(() => { if (isNew) try { localStorage.setItem(key, JSON.stringify(form)) } catch {} }, [form])
  const def = formDef(form.kind)
  const [signing, setSigning] = useState<[string, string] | null>(null)
  const [msg, setMsg] = useState('')
  const [noting, setNoting] = useState<string[]>([])
  const locked = signedCount(form) > 0
  const open = def.sections.flatMap(s => s.items).filter(([id]) => !form.checks[id]).length
  const answer = (id: string, label: string, type?: 'date', area?: boolean) => {
    const value = form.answers[id] ?? ''
    const save = (next: string) => setForm(f => ({ ...f, answers: { ...f.answers, [id]: next } }))
    return type === 'date'
      ? <DateField key={id} label={label} value={value || null} disabled={locked} onSave={v => save(v ?? '')} />
      : <Field key={id} label={label} value={value} area={area} disabled={locked} onSave={save} />
  }
  const sign = (slot: string, signature: JobForm['signatures'][string] | null) => setForm(f => {
    const { [slot]: _, ...rest } = f.signatures
    return { ...f, signatures: signature ? { ...rest, [slot]: signature } : rest }
  })
  const forget = () => { if (isNew) try { localStorage.removeItem(key) } catch {} }
  const leave = () => { if ((dirty || isNew) && !confirm("Leave without saving? Your changes will be discarded.")) return; forget(); back() }
  async function finish() {
    ;(document.activeElement as HTMLElement | null)?.blur()
    setBusy(true); setMsg('')
    const { id, kind, form_date, filled_by_name, checks, answers, signatures } = form
    const values = { form_date, checks, answers, signatures, saved_at: new Date().toISOString() }
    const { data, error } = isNew
      ? await db.from('job_forms').insert({ id, job_id: job.id, kind, filled_by_name, ...values }).select('id')
      : await db.from('job_forms').update(values).eq('id', id).eq('updated_at', initial.updated_at!).select('id')
    setBusy(false)
    if (error) return setMsg(`Not saved: ${error.message}`)
    if (!data.length) return setMsg('Not saved: someone else changed this form. Go back and open it again.')
    forget(); window.dispatchEvent(new Event('db-change')); back()
  }
  return <>
    <button className="link" onClick={leave}>← All forms</button>
    <section>
      <h3>{def.title}</h3>
      <div className="summary">
        <p><strong>Project name:</strong> {job.name || 'Untitled job'}</p>
        <p><strong>{def.nameLabel}:</strong> {form.filled_by_name}</p>
      </div>
      <DateField label={def.dateLabel} value={form.form_date} disabled={locked} onSave={form_date => setForm(f => ({ ...f, form_date: form_date ?? today() }))} />
      {def.fields?.map(([id, label, type]) => answer(id, label, type))}
      {def.purpose && <p className="muted">{def.purpose}</p>}
      {def.sections.map((section, i) => <div key={i}>
        {section.title && <h3>{section.title}</h3>}
        <div className="formitems">{section.items.map(([id, label, extra]) => <div key={id}>
          <label><input type="checkbox" checked={!!form.checks[id]} disabled={locked} onChange={e => { const on = e.target.checked; setForm(f => ({ ...f, checks: { ...f.checks, [id]: on } })) }} />
            <span>{label}{extra?.note && <em>{extra.note}</em>}</span></label>
          {extra?.bullets && <ul>{extra.bullets.map(b => <li key={b}>{b}</li>)}</ul>}
          {extra?.fields && <div className="writein">{extra.fields.map(([field, name, type]) => answer(field, name, type))}</div>}
          {form.answers[`note_${id}`] || noting.includes(id) ? <div className="writein">{answer(`note_${id}`, 'Note', undefined, true)}</div>
            : !locked && <button type="button" className="link addnote" aria-label={`Add note: ${label}`} onClick={() => setNoting([...noting, id])}>+ Add note</button>}
        </div>)}</div>
      </div>)}
      {def.notesLabel && answer('notes', def.notesLabel, undefined, true)}
      {locked && <p className="muted">Signed forms are locked. Remove the signatures to make a change.</p>}
      {def.note && <p className="muted">{def.note}</p>}
      {def.signers.map(([slot, role]) => {
        const s = form.signatures[slot]
        return <div key={slot} className="signline"><strong>{role}</strong>
          {s ? <>
            <img src={s.image} alt={`${role} signature`} />
            <div className="heading"><small>Signed {new Date(s.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} on {s.name}'s login</small>
              <button className="danger" onClick={() => { if (confirm(`Remove the ${role} signature?`)) sign(slot, null) }}>Remove</button></div>
          </> : <button type="button" className="tapsign" onClick={() => setSigning([slot, role])}>Tap here to sign</button>}
        </div>
      })}
      <div className="actions">
        <button className="primary finish" disabled={busy} onClick={finish}>{busy ? 'Saving…' : 'Finish & Send to JobTread'}</button>
        {!isNew && !locked && admin && <button className="danger" onClick={async () => { if (confirm('Delete this form?') && await run(db.from('job_forms').delete().eq('id', form.id))) back() }}>Delete form</button>}
      </div>
      <p className="muted">JobTread sending isn't connected yet. Finished forms are saved here and wait to be sent.</p>
      <p role="status" className="muted">{[open && `${open} item${open > 1 ? 's' : ''} not checked`, msg].filter(Boolean).join(' · ')}</p>
    </section>
    {signing && <SignaturePad label={signing[1]} onClose={() => setSigning(null)} onSave={image => { sign(signing[0], { image, name: me.name, at: new Date().toISOString() }); setSigning(null) }} />}
  </>
}

export function Forms({ job }: { job: Job }) {
  const me = useContext(Me)
  const forms = useForms(job.id)
  const [opened, setOpened] = useState<Draft | null>(null)
  if (opened) return <Form job={job} initial={opened} back={() => setOpened(null)} />
  function start(kind: FormKind) {
    // Dates already on the job start the form off; they stay editable.
    const answers: Record<string, string> = formDef(kind).fields ? { start: job.kickoff_date ?? '', end: job.target_date ?? '' } : {}
    setOpened(readDraft(draftKey(job.id, kind)) ?? { id: crypto.randomUUID(), kind, form_date: today(), filled_by_name: me.name, checks: {}, answers, signatures: {} })
  }
  return <section><h3>Forms</h3>
    {!forms && <p className="muted">Loading…</p>}
    {forms && (Object.keys(FORMS) as FormKind[]).map(kind => <div key={kind} className="formkind">
      <div className="heading"><strong>{FORMS[kind].title}</strong>
        <button className="addform" aria-label={`Start new ${FORMS[kind].title}`} title="Start new" onClick={() => start(kind)}>+</button></div>
      {forms.filter(f => f.kind === kind).map(f => <button key={f.id} className="item" onClick={() => setOpened(f)}>
        <span>{fmt(f.form_date)} · {f.filled_by_name}</span>
        <small>{signedCount(f) === FORMS[kind].signers.length ? 'Waiting for JobTread' : `${signedCount(f)} of ${FORMS[kind].signers.length} signed`}</small>
      </button>)}
    </div>)}
  </section>
}
