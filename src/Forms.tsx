import { useCallback, useContext, useEffect, useState } from 'react'
import { db, run, type Job, type JobForm } from './db'
import { FORMS, formDef, type FormKind } from './forms'
import { formPdf } from './formPdf'
import { fmt, today } from './logic'
import { SignaturePad } from './Signature'
import { DateField, Field, Me } from './ui'

/** Loaded per job, not with everything else: signatures are images. */
function useForms(jobId: string) {
  const [forms, setForms] = useState<JobForm[] | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await db.from('job_forms').select('*').eq('job_id', jobId).order('created_at', { ascending: false })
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

const signedCount = (f: JobForm) => formDef(f.kind).signers.filter(([slot]) => f.signatures[slot]).length

function Form({ job, form, back }: { job: Job; form: JobForm; back: () => void }) {
  const me = useContext(Me)
  const def = formDef(form.kind)
  const [signing, setSigning] = useState<[string, string] | null>(null)
  const [msg, setMsg] = useState('')
  const [noting, setNoting] = useState<string[]>([])
  const locked = signedCount(form) > 0
  const open = def.sections.flatMap(s => s.items).filter(([id]) => !form.checks[id]).length
  const answer = (id: string, label: string, type?: 'date', area?: boolean) => {
    const value = form.answers[id] ?? ''
    const save = (next: string) => run(db.rpc('set_form_answer', { form: form.id, field: id, answer: next }))
    return type === 'date'
      ? <DateField key={id} label={label} value={value || null} disabled={locked} onSave={v => save(v ?? '')} />
      : <Field key={id} label={label} value={value} area={area} disabled={locked} onSave={save} />
  }
  const sign = (slot: string, signature: object | null) => run(db.rpc('set_form_signature', { form: form.id, slot, signature }))
  return <>
    <button className="link" onClick={back}>← All forms</button>
    <section>
      <h3>{def.title}</h3>
      <div className="summary">
        <p><strong>Project name:</strong> {job.name || 'Untitled job'}</p>
        <p><strong>{def.nameLabel}:</strong> {form.filled_by_name}</p>
      </div>
      <DateField label={def.dateLabel} value={form.form_date} disabled={locked} onSave={form_date => run(db.from('job_forms').update({ form_date: form_date ?? today() }).eq('id', form.id))} />
      {def.fields?.map(([id, label, type]) => answer(id, label, type))}
      {def.purpose && <p className="muted">{def.purpose}</p>}
      {def.sections.map((section, i) => <div key={i}>
        {section.title && <h3>{section.title}</h3>}
        <div className="formitems">{section.items.map(([id, label, extra]) => <div key={id}>
          <label><input type="checkbox" checked={!!form.checks[id]} disabled={locked} onChange={e => run(db.rpc('set_form_check', { form: form.id, item: id, checked: e.target.checked }))} />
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
        <button className="primary" onClick={() => formPdf(job.name || 'Untitled job', form).catch(() => setMsg("The PDF didn't generate. Try again."))}>Download PDF</button>
        {!locked && <button className="danger" onClick={async () => { if (confirm('Delete this form?') && await run(db.from('job_forms').delete().eq('id', form.id))) back() }}>Delete form</button>}
      </div>
      <p role="status" className="muted">{[open && `${open} item${open > 1 ? 's' : ''} not checked`, msg].filter(Boolean).join(' · ')}</p>
    </section>
    {signing && <SignaturePad label={signing[1]} onClose={() => setSigning(null)} onSave={async image => {
      if (await sign(signing[0], { image, name: me.name, at: new Date().toISOString() })) setSigning(null)
    }} />}
  </>
}

export function Forms({ job }: { job: Job }) {
  const me = useContext(Me)
  const forms = useForms(job.id)
  const [openId, setOpenId] = useState('')
  const [busy, setBusy] = useState(false)
  const form = forms?.find(f => f.id === openId)
  if (form) return <Form job={job} form={form} back={() => setOpenId('')} />
  async function start(kind: FormKind) {
    setBusy(true)
    const id = crypto.randomUUID()
    // Dates already on the job start the form off; they stay editable.
    const answers = formDef(kind).fields ? { start: job.kickoff_date ?? '', end: job.target_date ?? '' } : {}
    if (await run(db.from('job_forms').insert({ id, job_id: job.id, kind, form_date: today(), filled_by_name: me.name, answers }))) setOpenId(id)
    setBusy(false)
  }
  return <section><h3>Forms</h3>
    {!forms && <p className="muted">Loading…</p>}
    {forms && (Object.keys(FORMS) as FormKind[]).map(kind => <div key={kind} className="formkind">
      <strong>{FORMS[kind].title}</strong>
      {forms.filter(f => f.kind === kind).map(f => <button key={f.id} className="item" onClick={() => setOpenId(f.id)}>
        <span>{fmt(f.form_date)} · {f.filled_by_name}</span>
        <small>{signedCount(f) === FORMS[kind].signers.length ? 'Signed' : `${signedCount(f)} of ${FORMS[kind].signers.length} signed`}</small>
      </button>)}
      <button disabled={busy} onClick={() => start(kind)}>Start new</button>
    </div>)}
  </section>
}
