import type { Data, Job, Member, Meeting, Snapshot, Task } from './db'

export const displayName = (m: Member) => m.nickname || m.name || m.email.split('@')[0]
/** Who added an item. Someone since removed from the team still shows by the start of their email. */
export const addedBy = (members: Member[], email: string | null | undefined) => {
  if (!email) return ''
  const m = members.find(m => m.email === email)
  return `Added by ${m ? displayName(m) : email.split('@')[0]}`
}
/** A typed name (PM, attendee, name from a sheet) as the person's nickname, if they have one. Handles "A & B". */
export function shown(members: Member[], text: string) {
  return text.split(/(\s*[&,/]\s*)/).map(part => members.find(m => m.nickname && m.name.trim().toLowerCase() === part.trim().toLowerCase())?.nickname ?? part).join('')
}
/** A meeting and its contents with nicknames in place of names, for history, PDF and text copy. */
export function withNicknames(members: Member[], meeting: Meeting, s: Snapshot) {
  const swap = (v: string) => shown(members, v)
  const task = (t: Task) => ({ ...t, who: t.who && swap(t.who), internal: swap(t.internal) })
  return {
    meeting: { ...meeting, attendees: swap(meeting.attendees) },
    snapshot: {
      ...s,
      jobs: s.jobs.map(j => ({ ...j, pm: swap(j.pm), done: j.done.map(task), next: j.next.map(task), todos: j.todos?.map(task) })),
      events: s.events.map(e => ({ ...e, pm: swap(e.pm) })),
      checklist: s.checklist.map(t => ({ ...t, ...task(t) })),
    },
  }
}
/** A confirmed line is still an upcoming visit, so only other items count as finished on a schedule. */
export const finished = (t: { done_at: string | null; parent_id?: string | null }) => !!t.done_at && !t.parent_id
export const lineStatus = (t: { done_at: string | null; scheduled_date: string | null }) => t.done_at ? 'Confirmed' : t.scheduled_date ? 'Scheduled' : 'Not scheduled'
/** The end of a time window, from its start and length. */
export const endTime = (start: string | null | undefined, length: number | null | undefined) => {
  if (!start || !length || length >= DAY) return null
  const end = Math.min(DAY - 1, minutes(start) + length)
  return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`
}

export const noticeLabel = (kind: string) => ({ assigned: 'Assigned to you', rescheduled: 'Date changed', checked: 'Checked off', completed: 'List finished', moved: 'Rescheduled', reminder: 'Reminder' })[kind] ?? 'Notice'

/** Names typed before, plus JobTread vendors: one of each, ignoring capitals. */
export const subcontractorNames = (data: { subcontractors: { name: string }[]; vendors: { name: string }[] }) =>
  [...new Map([...data.vendors, ...data.subcontractors].map(v => [v.name.trim().toLowerCase(), v.name.trim()])).values()].sort((a, b) => a.localeCompare(b))
const NO_EMAIL = '@no-email.invalid' // .invalid can never receive mail or sign in
export const hasEmail = (m: Member) => !m.email.endsWith(NO_EMAIL)
export const placeholderEmail = (id: string) => id + NO_EMAIL
type Assignable = { assigned_to: string | null; also_assigned?: string[] }
export const assignees = (t: Assignable) => [...new Set([t.assigned_to, ...t.also_assigned ?? []].filter((e): e is string => !!e))]
export const isOn = (t: Assignable, email: string) => assignees(t).includes(email)
/** Team members on an item, skipping anyone since removed. */
export const peopleOn = (members: Member[], t: Assignable) => assignees(t).flatMap(e => members.filter(m => m.email === e))
/** The first is the main assignee; the database keeps the rest separately. */
export const assignment = (emails: string[]) => ({ assigned_to: emails[0] ?? null, also_assigned: emails.slice(1) })

// Dark enough for white text, and none of them the red of the current-time line.
export const COLORS = { Blue: '#1d5fa8', Green: '#2f7d32', Orange: '#b45309', Purple: '#6d3fb5', Pink: '#b0306a', Teal: '#0f766e', Brown: '#795548', Navy: '#283593' }
/** The color an admin picked, or else one by the person's place on the team list. */
export function colorOf(members: Member[], email: string) {
  const all = Object.values(COLORS), i = members.findIndex(m => m.email === email)
  return members[i]?.color || all[Math.max(0, i) % all.length]
}

/** Adds the assignee's name, so closed meetings and printouts keep it even if the team changes. */
export function named(members: Member[]) {
  return (t: Task): Task => {
    const who = peopleOn(members, t).map(displayName).join(' & ')
    return who ? { ...t, who } : t
  }
}
type When = { scheduled_date: string | null; start_time?: string | null; day_part?: '' | 'am' | 'pm' }
export const PARTS: Record<string, string> = { am: 'Morning', pm: 'Afternoon' }
/** What a time picker shows and hands back: an exact time, 'am', 'pm' or nothing. */
export const timeOf = (start: string | null | undefined, part: string | undefined) => start || part || null
export const timePatch = (v: string | null) => v === 'am' || v === 'pm' ? { start_time: null, day_part: v as 'am' | 'pm' } : { start_time: v, day_part: '' as const }
// Morning sorts with the start of the workday, afternoon from noon.
const sortTime = (t: When) => t.start_time ?? ({ am: '08:00', pm: '12:00' } as Record<string, string>)[t.day_part ?? ''] ?? ''
/** By date, then time. Undated items go last; items with no time come first in their day. */
/** Job positions, in the order the team schedule and team list show them. */
export const POSITIONS = ['Senior PM', 'PM', 'Assistant PM', 'Apprentice']
const rank = (m: { position?: string }) => { const i = POSITIONS.indexOf(m.position ?? ''); return i < 0 ? POSITIONS.length : i }
/** By position, then name; anyone without a position comes last. */
export const byPosition = (a: Member, b: Member) => rank(a) - rank(b) || displayName(a).localeCompare(displayName(b))

export const byDate = (a: When, b: When) => (a.scheduled_date ?? '9999').localeCompare(b.scheduled_date ?? '9999') || sortTime(a).localeCompare(sortTime(b))

export const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
export function clock(time: string) {
  const m = minutes(time), h = Math.floor(m / 60)
  return `${h % 12 || 12}${m % 60 ? ':' + String(m % 60).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`
}

export const DAY = 1440 // a duration this long or longer is counted in full days
export const fullDays = (t: { duration_minutes?: number | null }) => (t.duration_minutes ?? 0) >= DAY ? t.duration_minutes! / DAY : 0
export const WORKDAY = { start: 8 * 60, end: 17 * 60 }
export const WORK_HOURS = '8 AM to 5 PM' // every full day runs these hours
export const span = (m: number) => m >= DAY ? (m === DAY ? 'Full day' : `${m / DAY} days`)
  : [Math.floor(m / 60) && `${Math.floor(m / 60)} hr`, m % 60 && `${m % 60} min`].filter(Boolean).join(' ')

/** The dates an item is on: its start date, then the following weekdays if it runs several days. */
export function daysOn(t: { scheduled_date: string | null; duration_minutes?: number | null }) {
  if (!t.scheduled_date) return []
  const days = [t.scheduled_date]
  for (let d = t.scheduled_date; days.length < fullDays(t);) {
    d = addDays(d, 1)
    if (new Date(d + 'T12:00:00Z').getUTCDay() % 6) days.push(d)
  }
  return days
}
/** "Dec 29", or "Dec 29 to Jan 4" when it runs several days. */
export function dates(t: { scheduled_date: string | null; duration_minutes?: number | null }) {
  const d = daysOn(t)
  return d.length > 1 ? `${fmt(d[0])} to ${fmt(d[d.length - 1])}` : d.length ? fmt(d[0]) : ''
}

export type Block<T> = { item: T; start: number; end: number; col: number; cols: number }
/** Places timed items on a day grid, side by side where they overlap. Without a duration, one hour. */
export function layout<T extends { start_time?: string | null; duration_minutes?: number | null }>(items: T[]): Block<T>[] {
  const blocks = items.filter(t => t.start_time || fullDays(t)).map(item => {
    if (fullDays(item)) return { item, ...WORKDAY, col: 0, cols: 1 }
    const start = minutes(item.start_time!)
    // At least half an hour tall, so short items can still be read and tapped.
    return { item, start, end: Math.min(1440, start + Math.max(30, item.duration_minutes ?? 60)), col: 0, cols: 1 }
  }).sort((a, b) => a.start - b.start || b.end - a.end)
  let group: Block<T>[] = [], ends: number[] = []
  const close = () => { group.forEach(b => b.cols = ends.length); group = []; ends = [] }
  for (const b of blocks) {
    if (ends.length && b.start >= Math.max(...ends)) close()
    const free = ends.findIndex(e => e <= b.start)
    b.col = free < 0 ? ends.length : free
    ends[b.col] = b.end
    group.push(b)
  }
  close()
  return blocks
}

/** Where a job is listed: one that hasn't kicked off yet is upcoming, whatever its saved status. */
export const stage = (j: Job): Job['status'] => j.status !== 'complete' && j.kickoff_date && j.kickoff_date > today() ? 'upcoming' : j.status

/** Jobs starting within `days`. Upcoming jobs stay listed once past their date; active ones drop off the day after.
    Falls back to the date entered in a meeting. */
export function kickingOff(data: Data, days = 30) {
  const limit = addDays(today(), days)
  const fromMeeting = (j: Job) => data.events.filter(e => e.section === 'kick' && e.event_date && e.job.trim().toLowerCase() === j.name.trim().toLowerCase()).pop()?.event_date ?? null
  return data.jobs.filter(j => j.status !== 'complete')
    .map(j => ({ job: j, date: j.kickoff_date ?? fromMeeting(j) }))
    .filter((x): x is { job: Job; date: string } => !!x.date && x.date <= limit && (x.job.status === 'upcoming' || x.date >= today()))
    .sort((a, b) => a.date.localeCompare(b.date))
}

export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) }
export const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
/** The first contact starts out as the client name until someone edits it. */
export const contactName = (j: { contact_name?: string | null; client: string }) => j.contact_name ?? j.client
export const contactNames = (j: { contact_name?: string | null; contact_name_2?: string; client: string }) => [contactName(j), j.contact_name_2].filter(Boolean).join(' & ')

export const fmt = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export function week(date: string, offset = 0) {
  const day = new Date(date + 'T12:00:00Z').getUTCDay()
  const mon = addDays(date, -((day + 6) % 7) + offset * 7)
  return `${fmt(mon)} to ${fmt(addDays(mon, 6))}`
}

/** What the open meeting shows: active jobs with what finished since the last closed meeting and what's still open. */
export function agenda(data: Data, meeting: Meeting): Snapshot {
  const since = data.meetings.filter(m => m.closed_at && m.id !== meeting.id).map(m => m.closed_at!).sort().pop() ?? ''
  const newly = (d: string | null) => !!d && (!since || Date.parse(d) > Date.parse(since))
  const name = named(data.members)
  // Private items never reach the meeting, its history or the printout.
  const shared = data.tasks.filter(t => !t.private_to && (!t.done_at || newly(t.done_at))).sort(byDate)
  // A line carries its task's title, so printouts say what it belongs to.
  const under = (t: Task) => t.parent_id ? { ...t, under: data.tasks.find(p => p.id === t.parent_id)?.title } : t
  return {
    jobs: data.jobs.filter(j => j.status === 'active').map(j => {
      const mine = shared.filter(t => t.job_id === j.id).map(t => name(under(t)))
      return { ...j, done: mine.filter(t => t.done_at), next: mine.filter(t => !t.done_at), meetingNotes: meeting.job_notes[j.id] ?? '' }
    }),
    events: data.events.filter(e => e.meeting_id === meeting.id),
    checklist: shared.filter(t => !t.job_id).map(t => ({ ...name(under(t)), jobName: 'Shop' })),
  }
}

/** A job's tasks as its list shows them. Lines sit under their task, so they aren't listed on their own. */
export function grouped<T extends Task>(items: T[], now = today()) {
  const top = items.filter(t => !t.parent_id).sort(byDate)
  const open = top.filter(t => !t.done_at), soon = addDays(now, 6)
  const end = (t: T) => lastDay(t)
  return [
    { name: 'Late', list: open.filter(t => end(t) && end(t) < now) },
    { name: 'This week', list: open.filter(t => end(t) >= now && t.scheduled_date! <= soon) },
    { name: 'Later', list: open.filter(t => end(t) >= now && t.scheduled_date! > soon) },
    { name: 'No date', list: open.filter(t => !t.scheduled_date) },
    { name: 'Done', list: top.filter(t => t.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!)) },
  ].filter(g => g.list.length)
}

type Scheduled = { scheduled_date: string | null; start_time?: string | null; day_part?: '' | 'am' | 'pm'; duration_minutes?: number | null; extra_blocks?: { date: string | null; start: string | null; minutes: number | null; part?: '' | 'am' | 'pm' }[] }
/** Every dated block of an assignment: the first day, then any added ones. */
export const blocksOf = (t: Scheduled) => [
  { scheduled_date: t.scheduled_date, start_time: t.start_time, day_part: t.day_part, duration_minutes: t.duration_minutes },
  ...(t.extra_blocks ?? []).map(b => ({ scheduled_date: b.date, start_time: b.start, day_part: b.part, duration_minutes: b.minutes })),
].filter(b => b.scheduled_date).sort(byDate)

export const lastDay = (t: Scheduled) => blocksOf(t).flatMap(daysOn).sort().pop() ?? ''

/** "Dec 28, 8 AM (4 hr); Dec 29, 8 AM to 5 PM (Full day)" */
export const when = (t: Scheduled) => blocksOf(t).map(b => dates(b)
  + (fullDays(b) ? `, ${WORK_HOURS} (${span(b.duration_minutes!)})`
    : b.start_time ? `, ${clock(b.start_time)}${b.duration_minutes ? ` (${span(b.duration_minutes)})` : ''}`
    : (PARTS[b.day_part ?? ''] ? `, ${PARTS[b.day_part!]}` : '') + (b.duration_minutes ? ` (${span(b.duration_minutes)})` : ''))).join('; ')

/** Assignments under each date they fall on, with that day's time; undated ones come last under ''. */
export function byDay<T extends Scheduled>(items: T[]) {
  const days = new Map<string, { item: T; time: string; at: number }[]>()
  const put = (day: string, item: T, time: string, at: number) => days.set(day, [...days.get(day) ?? [], { item, time, at }])
  for (const item of items) {
    const blocks = blocksOf(item)
    if (!blocks.length) put('', item, '', 0)
    for (const b of blocks) daysOn(b).forEach((day, n, all) => {
      const full = fullDays(b)
      const time = full ? `${WORK_HOURS}${all.length > 1 ? ` · day ${n + 1} of ${all.length}` : ''}`
        : [b.start_time ? clock(b.start_time) : PARTS[b.day_part ?? ''], b.duration_minutes && `(${span(b.duration_minutes)})`].filter(Boolean).join(' ')
      put(day, item, time, full ? WORKDAY.start : sortTime(b) ? minutes(sortTime(b)) : 1440)
    })
  }
  return [...days].sort(([a], [b]) => (a || '9999').localeCompare(b || '9999'))
    .map(([day, list]) => ({ day, list: list.sort((a, b) => a.at - b.at) }))
}

/** Added days have to come after the first one; with no first date there are none. */
export const after = <T extends { date: string | null }>(blocks: T[], day: string | null | undefined) =>
  day ? blocks.filter(b => !!b.date && b.date > day) : []
