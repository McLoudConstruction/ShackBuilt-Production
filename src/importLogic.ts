import type { Data, Job, Snapshot, Task } from './db'

export type Item = { title: string; subcontractor: string; who: string; note: string; done: boolean }
export type ImportedJob = { name: string; pm: string; target_date: string; blockers: string; notes: string; completed: Item[]; upcoming: Item[] }
export type ImportedEvent = { section: 'kick' | 'meet'; job: string; pm: string; date: string; details: string; notes: string }
export type Imported = { meeting_date: string; lead?: string; attendees: string[]; notes: string; jobs: ImportedJob[]; events: ImportedEvent[] }

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
export function matchJob(jobs: Job[], name: string) {
  const n = name.trim().toLowerCase()
  if (!n) return ''
  const exact = jobs.find(j => same(j.name, n))
  if (exact) return exact.id
  // "McLean" also matches "McLean Kitchen", but only if one job does.
  const has = jobs.filter(j => j.name.toLowerCase().split(/[^a-z0-9&']+/).join(' ').includes(n) && j.name.toLowerCase().split(/[^a-z0-9&']+/).includes(n.split(' ')[0]))
  return has.length === 1 ? has[0].id : ''
}
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

/** Noon UTC on the meeting day, so an old meeting never counts as the most recent close. */
export const closedAt = (date: string) => `${date}T12:00:00.000Z`

/** The same shape a closed meeting stores, so history, PDF and text copy work unchanged. */
export function toSnapshot(m: Imported, jobIds: string[], meetingId: string, newId: () => string): Snapshot {
  const done = closedAt(m.meeting_date)
  return {
    imported: true,
    jobs: m.jobs.map((j, i) => {
      const id = jobIds[i] || newId()
      const task = (x: Item): Task => ({ id: newId(), job_id: id, kind: 'weekly', title: x.title, note: x.note, assignee: x.subcontractor, internal: '', done_at: x.done ? done : null, assigned_to: null, scheduled_date: null, who: x.who || undefined })
      return {
        id, name: j.name, client: '', contact_name: null, contact_name_2: '', address: '', pm: j.pm, status: 'active', kickoff_date: null,
        target_date: isDate(j.target_date) ? j.target_date : null, info: '', blockers: j.blockers,
        jobtread_id: null, jobtread_number: '', jobtread_closed: false, jobtread_synced_at: null,
        done: j.completed.filter(x => x.title.trim()).map(task), next: j.upcoming.filter(x => x.title.trim()).map(task), todos: [], meetingNotes: j.notes,
      }
    }),
    events: m.events.map(e => ({ id: newId(), meeting_id: meetingId, section: e.section, job: e.job, pm: e.pm, event_date: isDate(e.date) ? e.date : null, details: e.details, notes: e.notes })),
    checklist: [],
  }
}

/** Unfinished items on matched jobs that aren't already open there, ready to add as Assignments. */
export function carryOver(m: Imported, jobIds: string[], data: Data) {
  const rows: { job_id: string; kind: 'todo'; title: string; note: string; assignee: string; internal: string }[] = []
  m.jobs.forEach((j, i) => {
    const job_id = jobIds[i]
    if (!job_id) return
    for (const x of j.upcoming) {
      const title = x.title.trim()
      if (!title || x.done) continue
      if (data.tasks.some(t => t.job_id === job_id && !t.done_at && same(t.title, title)) || rows.some(r => r.job_id === job_id && same(r.title, title))) continue
      rows.push({ job_id, kind: 'todo', title, note: x.note, assignee: x.subcontractor, internal: x.who })
    }
  })
  return rows
}

/** Details for matched jobs, filling only what's blank so nothing entered in the app is replaced. */
export function fillBlanks(job: Job, j: ImportedJob) {
  const patch: Partial<Job> = {}
  if (!job.pm && j.pm) patch.pm = j.pm
  if (!job.target_date && isDate(j.target_date)) patch.target_date = j.target_date
  if (!job.blockers && j.blockers) patch.blockers = j.blockers
  return patch
}
