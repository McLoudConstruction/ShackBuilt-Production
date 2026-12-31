import { PickDay } from './Schedule'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { db, run, type ExtraBlock, type ItemPhoto, type Task, type Job, type Member, type Sub } from './db'
import { hasEmail, byPosition, addedBy, byDate, endTime, finished, isOn, lineStatus, PARTS, timeOf, timePatch, minutes, after, addDays, shown, assignees, assignment, clock, colorOf, peopleOn, DAY, daysOn, displayName, fullDays, lastDay, span, today, when, WORK_HOURS } from './logic'

/** Downscale before upload: phone photos are large and storage is limited. */
export async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const k = Math.min(1, 2000 / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((ok, fail) => c.toBlob(b => b ? ok(b) : fail(new Error('encode')), 'image/jpeg', .82))
}

/** The person logged in. */
export const Me = createContext<{ name: string; email: string }>({ name: '', email: '' })
export const Team = createContext<{ members: Member[]; admin: boolean; tasks: Task[]; photos: ItemPhoto[]; jobs: Job[]; subs: Sub[] }>({ members: [], admin: false, tasks: [], photos: [], jobs: [], subs: [] })

const BUCKET = 'checklist-photos' // item photos; the name is from when only checklists had them

async function addPhotos(itemId: string, files: File[], after: boolean) {
  let failed = 0
  for (const f of files) {
    try {
      const path = `${itemId}/${crypto.randomUUID()}.jpg`
      const { error } = await db.storage.from(BUCKET).upload(path, await shrink(f), { contentType: 'image/jpeg' })
      if (error) throw error
      if (!await run(db.from('item_photos').insert({ item_id: itemId, path, after }))) failed++
    } catch { failed++ }
  }
  return failed
}

/** Before and after photos of one task. Signed links are only asked for while it's open. */
function TaskPhotos({ id, canDelete }: { id: string; canDelete: boolean }) {
  const photos = useContext(Team).photos.filter(p => p.item_id === id)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [status, setStatus] = useState('')
  const key = photos.map(p => p.path).join('|')
  useEffect(() => {
    if (!key) return
    db.storage.from(BUCKET).createSignedUrls(key.split('|'), 3600).then(({ data }) =>
      setUrls(Object.fromEntries((data ?? []).map(d => [d.path ?? '', d.signedUrl ?? '']))))
  }, [key])
  return <div className="wide">
    {([['Before', false], ['After', true]] as const).map(([label, after]) => <div key={label}>
      <div className="photos">{photos.filter(p => p.after === after).map(p => <figure key={p.id}>
        <small>{label}</small>
        {urls[p.path] && <a href={urls[p.path]} target="_blank" rel="noreferrer"><img src={urls[p.path]} alt={`${label} photo`} loading="lazy" /></a>}
        {canDelete && <button type="button" className="danger" onClick={async () => {
          if (!confirm('Delete this photo?')) return
          await run(db.storage.from(BUCKET).remove([p.path])); await run(db.from('item_photos').delete().eq('id', p.id))
        }}>Delete</button>}
      </figure>)}</div>
      <label className="upload">Add {label.toLowerCase()} photo<input type="file" accept="image/*" multiple onChange={async e => {
        const files = Array.from(e.target.files ?? [])
        e.target.value = ''
        if (!files.length) return
        setStatus('Uploading…')
        const failed = await addPhotos(id, files, after)
        setStatus(failed ? `${failed} photo(s) didn't upload. Try again.` : '')
      }} /></label>
    </div>)}
    {status && <p role="status" className="muted">{status}</p>}
  </div>
}

/** One day by default. With `many`, taps toggle days and Done returns them all. */
function Calendar({ label, value, onDone, onClose, many }: { label: string; value: string; onDone: (v: string | null) => void; onClose: () => void; many?: { chosen: string[]; after: string; done: (days: string[]) => void } }) {
  const [chosen, setChosen] = useState(many?.chosen ?? [])
  const dialog = useRef<HTMLDialogElement>(null)
  const [month, setMonth] = useState((value || many?.chosen[0] || many?.after || today()).slice(0, 7))
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  const first = new Date(month + '-01T12:00:00Z')
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const turn = (n: number) => setMonth(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + n, 1)).toISOString().slice(0, 7))
  const full = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  // Stops here, so closing this doesn't also close a popup underneath.
  return <dialog ref={dialog} className="timepick" aria-label={label} onClose={e => { e.stopPropagation(); onClose() }} onCancel={e => e.stopPropagation()}>
    <h2>{label}</h2>
    <div className="monthbar">
      <button type="button" aria-label="Previous month" onClick={() => turn(-1)}>‹</button>
      <strong>{first.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' })}</strong>
      <button type="button" aria-label="Next month" onClick={() => turn(1)}>›</button>
    </div>
    <div className="month">
      {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <small key={i}>{d}</small>)}
      {Array.from({ length: count }, (_, i) => {
        const day = `${month}-${String(i + 1).padStart(2, '0')}`
        return <button type="button" key={day} aria-label={full(day)} aria-pressed={many ? chosen.includes(day) : day === value} disabled={!!many && day <= many.after} aria-current={day === today() ? 'date' : undefined}
          style={i ? undefined : { gridColumnStart: first.getUTCDay() + 1 }} onClick={() => many ? setChosen(chosen.includes(day) ? chosen.filter(d => d !== day) : [...chosen, day]) : onDone(day)}>{i + 1}</button>
      })}
    </div>
    <div className="buttons">
      <button type="button" onClick={() => many ? setChosen([]) : onDone(null)}>Clear</button>
      <button type="button" onClick={onClose}>Cancel</button>
      {many && <button type="button" className="primary" onClick={() => many.done([...chosen].sort())}>Done</button>}
    </div>
  </dialog>
}

/** Our own calendar, not a date input: iPhones fill an empty date input with today as soon as it's tapped. Saves only when a day is chosen. */
export function DateField({ label, value, onSave, disabled }: { label: string; value: string | null; onSave: (v: string | null) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const v = value ?? ''
  const shownDate = v ? new Date(v + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'Not set'
  return <div className="field"><span>{label}</span>
    <button type="button" className="timebutton" aria-label={`${label}: ${shownDate}`} aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}>{shownDate}</button>
    {open && <Calendar label={label} value={v} onClose={() => setOpen(false)} onDone={next => { setOpen(false); if ((next ?? '') !== v) onSave(next) }} />}
  </div>
}

const ROW = 40 // pixels, matches .wheel button in style.css

/** One scrolling column. The row resting in the middle is the choice. */
function Wheel({ label, options, start, column }: { label: string; options: string[]; start: number; column: React.RefObject<HTMLDivElement | null> }) {
  // iPhones can drop a scroll made before the popup is painted, so set it again on the next frame.
  useEffect(() => {
    const scroll = () => { if (column.current) column.current.scrollTop = start * ROW }
    scroll()
    const frame = requestAnimationFrame(scroll)
    return () => cancelAnimationFrame(frame)
  }, [])
  return <div className="wheel" role="group" aria-label={label} ref={column}>
    {options.map((o, i) => <button type="button" key={o} onClick={() => { column.current!.scrollTop = i * ROW }}>{o}</button>)}
  </div>
}

const picked = (column: React.RefObject<HTMLDivElement | null>, options: string[]) =>
  options[Math.max(0, Math.min(options.length - 1, Math.round(column.current!.scrollTop / ROW)))]

function TimeWheels({ label, value, parts, onDone, onClose }: { label: string; value: string; /** Also offer Morning and Afternoon. */ parts?: boolean; onDone: (v: string | null) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const h = useRef<HTMLDivElement>(null), m = useRef<HTMLDivElement>(null), ap = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  // Opens on the saved time, or 8:00 AM.
  const [hour, minute] = (value === 'pm' ? '13:00' : value === 'am' || !value ? '08:00' : value).split(':')
  const hours = Array.from({ length: 12 }, (_, i) => String(i + 1)), halves = ['AM', 'PM']
  // Keeps an earlier off-quarter time selectable.
  const mins = [...new Set(['00', '15', '30', '45', minute])].sort()
  const done = () => {
    const hh = Number(picked(h, hours)) % 12 + (picked(ap, halves) === 'PM' ? 12 : 0)
    onDone(`${String(hh).padStart(2, '0')}:${picked(m, mins)}`)
  }
  // Stops here, so closing this doesn't also close a popup underneath.
  return <dialog ref={dialog} className="timepick" aria-label={label} onClose={e => { e.stopPropagation(); onClose() }} onCancel={e => e.stopPropagation()}>
    <h2>{label}</h2>
    {parts && <div className="dayparts">{Object.entries(PARTS).map(([v, name]) => <button type="button" key={v} className={value === v ? 'primary' : ''} aria-pressed={value === v} onClick={() => onDone(v)}>{name}</button>)}
      <small>or pick an exact time</small></div>}
    <div className="wheels">
      <Wheel label="Hour" options={hours} start={(Number(hour) + 11) % 12} column={h} />
      <Wheel label="Minutes" options={mins} start={mins.indexOf(minute)} column={m} />
      <Wheel label="AM or PM" options={halves} start={Number(hour) < 12 ? 0 : 1} column={ap} />
    </div>
    <div className="buttons">
      <button type="button" onClick={() => onDone(null)}>Clear</button>
      <button type="button" onClick={onClose}>Cancel</button>
      <button type="button" className="primary" onClick={done}>Done</button>
    </div>
  </dialog>
}

/** Scroll wheels, not a time input: iPhones fill a time input with the current time and ignore 15-minute steps. */
export function TimeField({ label, value, onSave, disabled, parts }: { label: string; value: string | null | undefined; onSave: (v: string | null) => void; disabled?: boolean; parts?: boolean }) {
  const [open, setOpen] = useState(false)
  const v = value?.slice(0, 5) ?? ''
  const shownAs = v ? PARTS[v] ?? clock(v) : 'Not set'
  return <div className="field"><span>{label}</span>
    <button type="button" className="timebutton" aria-label={`${label}: ${shownAs}`} aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}>{shownAs}</button>
    {open && <TimeWheels label={label} value={v} parts={parts} onClose={() => setOpen(false)} onDone={next => { setOpen(false); if ((next ?? '') !== v) onSave(next) }} />}
  </div>
}

const LENGTHS = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 420, 480, 600, 720, ...Array.from({ length: 10 }, (_, i) => (i + 1) * DAY)]
export function DurationSelect({ value, onChange, disabled }: { value: number | null | undefined; onChange: (v: number | null) => void; disabled?: boolean }) {
  // Keeps an unlisted length (converted from an end time) selectable.
  const options = value && !LENGTHS.includes(value) ? [...LENGTHS, value].sort((a, b) => a - b) : LENGTHS
  return <label className="field"><span>Duration</span><select value={value ?? ''} disabled={disabled} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}>
    <option value="">Not set</option>
    {options.map(m => <option key={m} value={m}>{span(m)}{m === 240 && ' (half day)'}{m >= DAY && `, ${WORK_HOURS}${m > DAY ? ' daily' : ''}`}</option>)}
  </select></label>
}

/** Puts "Reminder: task" in one teammate's notifications. */
function Remind({ t }: { t: Task }) {
  const { members } = useContext(Team)
  // Only people with a login have anywhere to see it.
  const people = members.filter(hasEmail).sort(byPosition)
  const [to, setTo] = useState(() => assignees(t).find(e => people.some(m => m.email === e)) ?? '')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  return <div className="wide">
    <div className="remind">
      <label className="field"><span>Remind someone</span><select value={to} onChange={e => { setTo(e.target.value); setMsg('') }}>
        <option value="">Choose a person</option>{people.map(m => <option key={m.email} value={m.email}>{displayName(m)}</option>)}</select></label>
      <button type="button" disabled={!to || busy} onClick={async () => {
        setBusy(true)
        const ok = await run(db.rpc('send_reminder', { task: t.id, person: to }))
        setBusy(false)
        const who = people.find(m => m.email === to)
        setMsg(ok && who ? `Reminder sent to ${displayName(who)}.` : "That didn't send. Try again.")
      }}>Send reminder</button>
    </div>
    {msg && <p role="status" className="muted">{msg}</p>}
  </div>
}

/** The person to reach at a subcontractor. Saved against the name, so it's typed once. */
export function SubContact({ name }: { name: string }) {
  const known = useContext(Team).subs.find(s => s.name.toLowerCase() === name.trim().toLowerCase())
  if (!name.trim()) return null
  const phone = known?.phone?.replace(/[^\d+]/g, ''), email = known?.email
  const save = (field: string) => (value: string) => { run(db.rpc('save_sub_contact', { sub: name, field, value })) }
  // Keyed by name, so switching subcontractors never carries one's details to another.
  return <div className="subcontact wide" key={name.trim().toLowerCase()}>
    <Field label="Contact" value={known?.contact ?? ''} onSave={save('contact')} onLeave />
    <Field label="Phone #" type="tel" value={known?.phone ?? ''} onSave={save('phone')} onLeave />
    <Field label="Email" type="email" value={known?.email ?? ''} onSave={save('email')} onLeave />
    {(phone || email) && <p className="reach">{phone && <><a href={`tel:${phone}`}>Call</a><a href={`sms:${phone}`}>Text</a></>}{email && <a href={`mailto:${email}`}>Email</a>}</p>}
  </div>
}

export function MemberPicker({ label, value, onChange, disabled }: { label: string; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const { members } = useContext(Team)
  const [adding, setAdding] = useState(false)
  const others = members.filter(m => !value.includes(m.email))
  // Only the people on it show; Add opens everyone else.
  return <fieldset className="attendees wide" disabled={disabled}><legend>{label}</legend>
    {members.filter(m => value.includes(m.email)).map(m => <label key={m.email}><input type="checkbox" checked
      onChange={() => onChange(value.filter(v => v !== m.email))} />{displayName(m)}</label>)}
    {!disabled && !!others.length && <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : '+ Add'}</button>}
    {adding && !disabled && !!others.length && <div className="choices">{others.map(m => <button type="button" key={m.email}
      onClick={() => { setAdding(false); onChange([...value, m.email]) }}>{displayName(m)}</button>)}</div>}
  </fieldset>
}

/** More days on the same assignment: picked together on one calendar, then each can have its own length and time. */
export function ExtraDays({ blocks, first, minutes, start, onChange, disabled }: { blocks: ExtraBlock[]; first: string | null; minutes?: number | null; start?: string | null; onChange: (v: ExtraBlock[]) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const set = (i: number, patch: Partial<ExtraBlock>) => onChange(blocks.map((b, n) => n === i ? { ...b, ...patch } : b))
  // The first day, or the last one it runs to.
  const through = daysOn({ scheduled_date: first, duration_minutes: minutes }).pop() ?? today()
  const pick = (days: string[]) => {
    setOpen(false)
    // New days start with the first day's length and time.
    const first = timePatch(start ?? null)
    const like = (minutes ?? 0) > DAY ? { minutes: DAY, start: null } : { minutes: minutes ?? null, start: first.start_time, part: first.day_part }
    onChange(days.map(date => blocks.find(b => b.date === date) ?? { date, ...like }))
  }
  return <>
    {blocks.map((b, i) => <fieldset key={b.date ?? i} className="extraday wide"><legend>Also on {b.date && new Date(b.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</legend>
      <div className="grid">
        <DurationSelect value={b.minutes} disabled={disabled} onChange={minutes => set(i, (minutes ?? 0) >= DAY ? { minutes, start: null, part: '' } : { minutes })} />
        {(b.minutes ?? 0) < DAY && <TimeField parts label="Start time" value={timeOf(b.start, b.part)} disabled={disabled} onSave={v => { const p = timePatch(v); set(i, { start: p.start_time, part: p.day_part }) }} />}
      </div>
      {!disabled && <button type="button" className="danger" onClick={() => onChange(blocks.filter((_, n) => n !== i))}>Remove this day</button>}
    </fieldset>)}
    {!disabled && <button type="button" className="moredays wide" aria-haspopup="dialog" onClick={() => setOpen(true)}>{blocks.length ? 'Change added days' : '+ Add more days'}</button>}
    {open && <Calendar label="Also on" value="" onDone={() => {}} onClose={() => setOpen(false)} many={{ chosen: blocks.flatMap(b => b.date && b.date > through ? [b.date] : []), after: through, done: pick }} />}
  </>
}

/** Browser speech-to-text, offered on computers only. Phones have a microphone on the keyboard. */
const Speech = matchMedia('(hover: hover) and (pointer: fine)').matches
  ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null

function Dictate({ label, onText }: { label: string; onText: (text: string) => void }) {
  const [on, setOn] = useState(false)
  const [error, setError] = useState('')
  const rec = useRef<any>(null), send = useRef(onText)
  send.current = onText
  useEffect(() => () => { if (rec.current) { rec.current.onresult = null; rec.current.abort() } }, [])
  if (!Speech) return null
  const toggle = () => {
    if (on) return rec.current.stop()
    const r = rec.current = new Speech()
    r.lang = 'en-US'; r.continuous = true
    r.onresult = (e: any) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) send.current(e.results[i][0].transcript.trim())
    }
    r.onerror = (e: any) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') setError(e.error === 'not-allowed' ? 'Allow microphone access in your browser to dictate.' : "Dictation didn't work in this browser.")
    }
    r.onend = () => setOn(false)
    setError(''); setOn(true); r.start()
  }
  return <span className="dictate">
    <button type="button" aria-pressed={on} aria-label={`${on ? 'Stop dictating' : 'Dictate'} ${label}`} title={on ? 'Stop' : 'Dictate'} onClick={toggle}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
    </button>
    {error && <small role="alert">{error}</small>}
  </span>
}

/** Input that saves when you pause or leave it, and takes teammates' changes only while you're not typing. */
export function Field({ label, value, onSave, area, type = 'text', placeholder, list, disabled, onLeave }: {
  label: string; value: string; onSave: (v: string) => void; area?: boolean; type?: string; placeholder?: string; list?: string; disabled?: boolean; /** Save only on leaving the field, so half-typed names aren't remembered. */ onLeave?: boolean
}) {
  const [v, setV] = useState(value)
  const focused = useRef(false), timer = useRef(0), pending = useRef<string | null>(null), save = useRef(onSave)
  save.current = onSave
  useEffect(() => { if (!focused.current && pending.current === null) setV(value) }, [value])
  const flush = () => { clearTimeout(timer.current); if (pending.current !== null) { save.current(pending.current); pending.current = null } }
  useEffect(() => flush, [])
  const latest = useRef(v)
  latest.current = v
  const change = (next: string) => {
    latest.current = next
    setV(next); pending.current = next
    clearTimeout(timer.current); if (!onLeave) timer.current = window.setTimeout(flush, 700)
  }
  const props = {
    value: v, placeholder, disabled, 'aria-label': label,
    onFocus: () => { focused.current = true },
    onBlur: () => { focused.current = false; flush() },
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(e.target.value),
  }
  return <label className={area ? 'field wide' : 'field'}><span>{label}</span>{area ? <><textarea rows={2} {...props} />{!disabled && <Dictate label={label} onText={text => change([latest.current.trimEnd(), text].filter(Boolean).join(' '))} />}</> : <input type={type} list={list} {...props} />}</label>
}

export function Add({ placeholder, onAdd, optional, button = 'Add' }: { placeholder: string; optional?: boolean; button?: string; onAdd: (v: string) => Promise<boolean> }) {
  const [v, setV] = useState('')
  return <form className="add" onSubmit={async e => { e.preventDefault(); const t = v.trim(); if ((t || optional) && await onAdd(t)) setV('') }}>
    <input value={v} onChange={e => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} /><button>{button}</button>
  </form>
}

/** Fields save as they change, and closing one saves what's still typed, so this only needs to close and say so. */
const SaveButton = ({ onClick }: { onClick: () => void }) => <button type="button" className="primary wide" onClick={onClick}>Save</button>

/** A line's editor: who, the day, a time window and a note. All of it is what the job's schedule shows. */
function LineFields({ t, set, save }: { t: Task; set: (patch: Partial<Task>) => void; save: () => void }) {
  const { admin } = useContext(Team)
  const end = endTime(t.start_time, t.duration_minutes)
  return <>
    <Field label="Line" value={t.title} onSave={title => title.trim() && set({ title })} />
    <Field label="Subcontractor" value={t.assignee} list="subcontractors" onLeave onSave={assignee => set({ assignee: assignee.trim() })} />
    <SubContact name={t.assignee} />
    <MemberPicker label="Our crew" value={assignees(t)} onChange={v => set(assignment(v))} />
    <DateField label="Day" value={t.scheduled_date} onSave={scheduled_date => set({ scheduled_date, extra_blocks: [] })} />
    <TimeField label="From" value={t.start_time} onSave={start_time => set(start_time ? { start_time } : { start_time, duration_minutes: null })} />
    <TimeField label="To" value={end} disabled={!t.start_time} onSave={to => {
      const length = to ? minutes(to) - minutes(t.start_time!) : null
      if (length !== null && length < 15) return alert('The end time needs to be after the start time.')
      set({ duration_minutes: length })
    }} />
    <Field area label="Notes" value={t.note} onSave={note => set({ note })} />
    <SaveButton onClick={save} />
    {admin && <button type="button" className="danger" onClick={() => confirm(`Delete "${t.title}"?`) && run(db.from('tasks').delete().eq('id', t.id))}>Delete</button>}
  </>
}

/** The optional breakdown under an Assignment. */
function Lines({ t }: { t: Task }) {
  const { tasks } = useContext(Team)
  const lines = tasks.filter(l => l.parent_id === t.id)
  const [open, setOpen] = useState(false)
  return <div className="lines">
    <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? '▾' : '▸'} {lines.length ? `${lines.filter(l => l.done_at).length} of ${lines.length} confirmed` : 'Break it down'}
    </button>
    {open && <>
      {[...lines].sort(byDate).map(l => <TaskRow key={l.id} t={l} nested />)}
      <Add placeholder="Add a line (plumber, electrician…)" onAdd={title => run(db.from('tasks').insert({ parent_id: t.id, job_id: t.job_id, kind: 'todo', title, private_to: t.private_to ?? null }))} />
    </>}
  </div>
}

/** Things everyone on site needs to know, pinned to the job: shoe booties, gate code, parking. */
export function JobNote({ job, set }: { job: Job; set: (patch: Partial<Job>) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  if (draft !== null) return <form className="jobnote" onSubmit={e => { e.preventDefault(); set({ info: draft.trim() }); setDraft(null) }}>
    <label className="field"><span>Good to know on this job</span><textarea autoFocus rows={4} value={draft} placeholder="Wear shoe booties. Gate code. Where to park." onChange={e => setDraft(e.target.value)} /></label>
    <div className="actions"><button type="button" onClick={() => setDraft(null)}>Cancel</button><button className="primary">Save</button></div>
  </form>
  return job.info.trim()
    ? <button type="button" className="jobnote filled" onClick={() => setDraft(job.info)}><strong>Good to know</strong><span className="pre">{job.info}</span></button>
    : <button type="button" className="jobnote" onClick={() => setDraft('')}>+ Add job note (shoe booties, gate code, parking)</button>
}

export function TaskRow({ t, jobName, summary, time, card, tag, nested, start }: { t: Task; tag?: string; jobName?: string; summary?: boolean; time?: string; card?: boolean; /** A line shown under its task. */ nested?: boolean; /** Opens and scrolls here, from a notification. */ start?: boolean }) {
  const [open, setOpen] = useState(!!start)
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => { if (start) { setOpen(true); row.current?.scrollIntoView({ block: 'center' }) } }, [start])
  const [more, setMore] = useState(false)
  const [saved, setSaved] = useState(false)
  const save = () => { setOpen(false); setSaved(true) }
  // "Saved" clears after a moment, or at once if the database turned a change down.
  useEffect(() => {
    if (!saved) return
    const clear = () => setSaved(false)
    const timer = setTimeout(clear, 2500)
    window.addEventListener('db-error', clear)
    return () => { clearTimeout(timer); window.removeEventListener('db-error', clear) }
  }, [saved])
  const { members, admin, tasks, photos, jobs } = useContext(Team)
  const jobInfo = jobs.find(j => j.id === t.job_id)?.info.trim()
  const { email } = useContext(Me)
  const canDelete = admin || t.private_to === email
  const isLine = !!t.parent_id
  const parts = tasks.filter(l => l.parent_id === t.id)
  const under = isLine && !nested ? tasks.find(p => p.id === t.parent_id)?.title : undefined
  const pictures = photos.filter(p => p.item_id === t.id).length
  const struck = finished(t) ? 'done' : ''
  // A line can't be confirmed without a day, and an Assignment with lines checks itself off.
  const box = <input type="checkbox" checked={!!t.done_at} disabled={isLine ? !t.done_at && !t.scheduled_date : parts.length > 0}
    aria-label={`${isLine ? 'Confirmed' : 'Done'}: ${t.title}`} onChange={e => set({ done_at: e.target.checked ? new Date().toISOString() : null })} />
  const set = (patch: Partial<Task>) => run(db.from('tasks').update(patch).eq('id', t.id))
  const people = peopleOn(members, t).map(displayName).join(' & ')
  const who = [t.assignee, people, shown(members, t.internal)].filter(Boolean).join(' / ')
  const late = !t.done_at && !!lastDay(t) && lastDay(t) < today()
  const added = addedBy(members, t.created_by)
  // The dot is the creator's calendar color. Someone since removed from the team has none.
  const creator = added && <small className="added wide">{members.some(m => m.email === t.created_by) && <i className="dot" style={{ background: colorOf(members, t.created_by!) }} />}{added}</small>
  const schedule = (scheduled_date: string | null) => {
    const extra = t.extra_blocks ?? [], kept = after(extra, scheduled_date), lost = extra.length - kept.length
    if (lost && !confirm(`This removes ${lost} added day${lost > 1 ? 's' : ''} that would no longer come after the scheduled date.`)) return
    set(lost ? { scheduled_date, extra_blocks: kept } : { scheduled_date })
  }
  const scheduling = <>
    <MemberPicker label="Our crew" value={assignees(t)} onChange={v => set(assignment(v))} />
    <PickDay crew={assignees(t)} date={t.scheduled_date} onPick={schedule} />
    <DateField label="Scheduled" value={t.scheduled_date} onSave={schedule} />
    <DurationSelect value={t.duration_minutes} onChange={duration_minutes => set((duration_minutes ?? 0) >= DAY ? { duration_minutes, start_time: null, day_part: '' } : { duration_minutes })} />
    {!fullDays(t) && <TimeField parts label="Start time" value={timeOf(t.start_time, t.day_part)} onSave={v => set(timePatch(v))} />}
    {t.scheduled_date && <ExtraDays blocks={t.extra_blocks ?? []} first={t.scheduled_date} minutes={t.duration_minutes} start={timeOf(t.start_time, t.day_part)} onChange={extra_blocks => set({ extra_blocks })} />}
  </>
  // A summary reads as plain text; only admins can open the editor from it.
  const facts = [['Job', jobName], ['When', when(t) && `${late ? 'Overdue: ' : ''}${when(t)}`], ['Our crew', people || shown(members, t.internal)], ['Subcontractor', t.assignee], ['Notes', t.note]]
  const status = isLine && <em className="tag">{lineStatus(t)}</em>
  const labels = <>{status}{t.private_to && <em className="tag">Only you</em>}{t.list_title && <em className="tag">{t.list_title}</em>}</>
  const extra = pictures ? ` · ${pictures} photo${pictures > 1 ? 's' : ''}` : ''
  const name = t.title || 'Untitled'
  return <div className="task" ref={row}>
    <div className="line">
      {box}
      {/* A card has no Details link: the whole box beside the checkbox opens it. */}
      {card ? <button type="button" className="open" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={struck}>{name}</span>
        <small>{labels}{[under, jobName, who].filter(Boolean).join(' · ')}{time && <span className={late ? 'late' : ''}> · {late ? 'Overdue ' : ''}{time}</span>}</small>
        {t.note && <small className="pre">{t.note}</small>}
      </button> : summary ? <span className={struck}>{name}</span>
      // The whole line opens the task; no hunting for a small link.
      : <button type="button" className="open flat" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={struck}>{name}</span>
        <small>{labels}{[under, jobName, who].filter(Boolean).join(' · ')}{/* Under a date header only that day's time is shown. */}
          {(time ?? when(t)) && <span className={late ? 'late' : ''}> · {late ? 'Overdue ' : ''}{time ?? when(t)}</span>}{extra}</small>
      </button>}
    </div>
    {summary && <div className="facts">
      {!more && <p className="muted">{status || (tag && <em className="tag">{tag}</em>)}{[under, jobName].filter(Boolean).join(' · ')}{when(t) && <span className={late ? 'late' : ''}> · {late ? 'Overdue ' : ''}{when(t)}</span>}</p>}
      {more && tag && <p><em className="tag">{tag}</em></p>}
      {more && facts.map(([label, value]) => value && <p key={label}><strong>{label}:</strong> <span className={label === 'When' && late ? 'late' : ''}>{value}</span></p>)}
      {!open && creator}
      <div className="actions">
        <button className="small" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Less ▴' : 'More ▾'}</button>
        {<button className="small" onClick={() => setOpen(!open)}>{open ? 'Done' : 'Edit'}</button>}
      </div>
    </div>}
    {saved && !open && <p role="status" className="saved">Saved ✓</p>}
    {open && jobInfo && <p className="jobnote filled"><strong>Good to know</strong><span className="pre">{jobInfo}</span></p>}
    {open && isLine && <div className="grid">{creator}<LineFields t={t} set={set} save={save} /></div>}
    {open && !isLine && <div className="grid">
      {creator}
      <Field label="Task" value={t.title} onSave={title => title.trim() && set({ title })} />
      <Field label="Subcontractor" value={t.assignee} list="subcontractors" onLeave onSave={assignee => set({ assignee: assignee.trim() })} />
      <SubContact name={t.assignee} />
      {scheduling}
      {t.internal && <Field label="Name from the sheet" value={t.internal} onSave={internal => set({ internal })} />}
      <Field area label="Notes" value={t.note} onSave={note => set({ note })} />
      <TaskPhotos id={t.id} canDelete={canDelete} />
      {!t.private_to && <Remind t={t} />}
      <SaveButton onClick={save} />
      {t.private_to && <button type="button" onClick={() => set({ private_to: null })}>Share with the team</button>}
      {canDelete && <button type="button" className="danger" onClick={async () => {
        if (!confirm(`Delete "${name}"${parts.length ? ' and its lines' : ''}?`)) return
        // Files go first: once the rows are gone, nobody is allowed to reach them.
        const ids = new Set([t.id, ...parts.map(p => p.id)]), files = photos.filter(p => ids.has(p.item_id)).map(p => p.path)
        if (files.length) await run(db.storage.from(BUCKET).remove(files))
        await run(db.from('tasks').delete().eq('id', t.id))
      }}>Delete</button>}
    </div>}
    {!isLine && (parts.length > 0 || open) && <Lines t={t} />}
  </div>
}

export const addTask = (job_id: Job['id'] | null) => (title: string) => run(db.from('tasks').insert({ kind: 'todo', job_id, title }))
