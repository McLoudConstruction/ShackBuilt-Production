import type { Data, Job, Member, Meeting, Snapshot, Task } from './db'

export const displayName = (m: Member) => m.name || m.email.split('@')[0]
/** Adds the assignee's name, so closed meetings and printouts keep it even if the team changes. */
export function named(members: Member[]) {
  return (t: Task): Task => {
    const m = members.find(x => x.email === t.assigned_to)
    return m ? { ...t, who: displayName(m) } : t
  }
}
export const byDate = (a: { scheduled_date: string | null }, b: { scheduled_date: string | null }) => (a.scheduled_date ?? '9999').localeCompare(b.scheduled_date ?? '9999')

/** Upcoming jobs starting within `days` (or already past their date). Falls back to the date entered in a meeting. */
export function kickingOff(data: Data, days = 30) {
  const limit = addDays(today(), days)
  const fromMeeting = (j: Job) => data.events.filter(e => e.section === 'kick' && e.event_date && e.job.trim().toLowerCase() === j.name.trim().toLowerCase()).pop()?.event_date ?? null
  return data.jobs.filter(j => j.status === 'upcoming')
    .map(j => ({ job: j, date: j.kickoff_date ?? fromMeeting(j) }))
    .filter((x): x is { job: Job; date: string } => !!x.date && x.date <= limit)
    .sort((a, b) => a.date.localeCompare(b.date))
}

export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) }
export const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const fmt = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export function week(date: string, offset = 0) {
  const day = new Date(date + 'T12:00:00Z').getUTCDay()
  const mon = addDays(date, -((day + 6) % 7) + offset * 7)
  return `${fmt(mon)} to ${fmt(addDays(mon, 6))}`
}

/** What the open meeting shows: active jobs, tasks finished since the last closed meeting, open tasks. */
export function agenda(data: Data, meeting: Meeting): Snapshot {
  const since = data.meetings.filter(m => m.closed_at && m.id !== meeting.id).map(m => m.closed_at!).sort().pop() ?? ''
  const newly = (d: string | null) => !!d && (!since || Date.parse(d) > Date.parse(since))
  const name = named(data.members)
  return {
    jobs: data.jobs.filter(j => j.status === 'active').map(j => {
      const mine = data.tasks.filter(t => t.job_id === j.id && t.kind !== 'todo')
      const todos = data.tasks.filter(t => t.job_id === j.id && t.kind === 'todo' && (!t.done_at || newly(t.done_at))).sort(byDate)
      return { ...j, done: mine.filter(t => newly(t.done_at)).map(name), next: mine.filter(t => !t.done_at).map(name), todos: todos.map(name), meetingNotes: meeting.job_notes[j.id] ?? '' }
    }),
    events: data.events.filter(e => e.meeting_id === meeting.id),
    checklist: data.tasks.filter(t => t.kind === 'check' && !t.job_id && (!t.done_at || newly(t.done_at)))
      .map(t => ({ ...name(t), jobName: data.jobs.find(j => j.id === t.job_id)?.name ?? 'General' }))
      .sort((a, b) => a.jobName.localeCompare(b.jobName)),
  }
}
